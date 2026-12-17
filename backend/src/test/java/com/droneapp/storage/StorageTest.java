package com.droneapp.storage;

import com.droneapp.shared.storage.ImageSniffer;
import com.droneapp.shared.storage.LocalObjectStorage;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import com.droneapp.shared.storage.StorageProperties;
import com.droneapp.shared.storage.UploadController;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class StorageTest {
    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10, 'J', 'F', 'I', 'F', 0, 1};
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0, 0, 0, 0};

    @Test
    void imagesAreRecognisedByTheirBytesNotByAClaimedType() {
        assertThat(ImageSniffer.detect(JPEG)).isEqualTo("image/jpeg");
        assertThat(ImageSniffer.detect(PNG)).isEqualTo("image/png");
        assertThat(ImageSniffer.detect("RIFF\0\0\0\0WEBPVP8 ".getBytes())).isEqualTo("image/webp");
        assertThat(ImageSniffer.detect("\0\0\0\u0018ftypheic\0\0\0\0".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1))).isEqualTo("image/heic");
        assertThat(ImageSniffer.detect("<html><script>".getBytes())).isNull();
        assertThat(ImageSniffer.detect("GIF89a......".getBytes())).isNull();
        assertThat(ImageSniffer.detect(new byte[0])).isNull();
        assertThat(ImageSniffer.detect(null)).isNull();
    }

    @Test
    void kycKeysBelongToTheirUploaderOnly() {
        var me = UUID.randomUUID();
        var someoneElse = UUID.randomUUID();
        String key = StorageKeys.kycKey(me, "image/jpeg");
        assertThat(StorageKeys.isKycKeyOf(me, key)).isTrue();
        assertThat(StorageKeys.isKycKeyOf(someoneElse, key)).isFalse();
        assertThat(StorageKeys.isKycKey(key)).isTrue();
        for (String bad : new String[] {"kyc/front.jpg", "kyc/" + me + "/../x.jpg", "kyc/" + me + "/front.jpg", "photos/" + UUID.randomUUID() + ".jpg", "", null}) {
            assertThat(StorageKeys.isKycKeyOf(me, bad)).as(String.valueOf(bad)).isFalse();
        }
        assertThat(StorageKeys.isPhotoKey(StorageKeys.photoKey("image/png"))).isTrue();
        assertThat(StorageKeys.isPhotoKey("../../etc/passwd")).isFalse();
    }

    private LocalObjectStorage local(Path dir) {
        return new LocalObjectStorage(new UploadController.UploadProperties(dir.resolve("public").toString(), "http://localhost:8080/"),
                new StorageProperties("local", dir.resolve("private").toString(), null));
    }

    @Test
    void localStorageSeparatesPublicAndPrivateFiles(@TempDir Path dir) {
        var storage = local(dir);
        String photo = StorageKeys.photoKey("image/png");
        storage.put(ObjectStorage.Visibility.PUBLIC, photo, PNG, "image/png");
        assertThat(storage.publicUrl(photo)).isEqualTo("http://localhost:8080/uploads/" + photo);
        assertThat(storage.exists(ObjectStorage.Visibility.PUBLIC, photo)).isTrue();
        assertThat(storage.exists(ObjectStorage.Visibility.PRIVATE, photo)).isFalse();

        String doc = StorageKeys.kycKey(UUID.randomUUID(), "image/jpeg");
        storage.put(ObjectStorage.Visibility.PRIVATE, doc, JPEG, "image/jpeg");
        assertThat(storage.get(ObjectStorage.Visibility.PRIVATE, doc)).hasValueSatisfying(o -> {
            assertThat(o.bytes()).isEqualTo(JPEG);
            assertThat(o.contentType()).isEqualTo("image/jpeg");
        });
        assertThat(storage.exists(ObjectStorage.Visibility.PUBLIC, doc)).as("private files are not in the public folder").isFalse();
        assertThat(storage.get(ObjectStorage.Visibility.PRIVATE, StorageKeys.kycKey(UUID.randomUUID(), "image/jpeg"))).isEmpty();
    }

    @Test
    void localStorageRefusesAKeyThatEscapesItsFolder(@TempDir Path dir) {
        var storage = local(dir);
        assertThatThrownBy(() -> storage.exists(ObjectStorage.Visibility.PRIVATE, "../public/x.png"))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
