package com.droneapp.storage;

import com.droneapp.shared.storage.ImageSniffer;
import com.droneapp.shared.storage.StorageKeys;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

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
}
