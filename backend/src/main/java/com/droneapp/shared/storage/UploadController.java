package com.droneapp.shared.storage;

import com.droneapp.module.iam.enums.Role;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.Actor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;

/**
 * Image uploads backed by Supabase Storage.
 * Public photos (avatars, drones, scene photos) go to the public bucket and return a direct HTTPS URL.
 * Private KYC documents & licenses go to the private KYC bucket and return a storageKey bound to the uploader;
 * authorized owners or admins can request a short-lived signed URL via GET /api/v1/uploads/kyc/signed-url.
 */
@RestController
@RequestMapping("/api/v1/uploads")
public class UploadController {
    private static final int SIGNED_URL_TTL_SECONDS = 3600;
    private static final int MAX_IMAGE_BYTES = 10 * 1024 * 1024;

    private final ObjectStorage storage;

    public UploadController(ObjectStorage storage) { this.storage = storage; }

    /** Public photo → direct Supabase public URL (multipart/form-data). */
    @PostMapping(consumes = "multipart/form-data")
    @ResponseStatus(HttpStatus.CREATED)
    public UploadResponse upload(@RequestParam("file") MultipartFile file) throws IOException {
        var image = readImage(file);
        String key = StorageKeys.photoKey(image.mime());
        storage.put(ObjectStorage.Visibility.PUBLIC, key, image.bytes(), image.mime());
        return new UploadResponse(storage.publicUrl(key));
    }

    /** Public photo → direct Supabase public URL via JSON Base64 (reliable fallback for React Native / Expo Go). */
    @PostMapping(consumes = "application/json")
    @ResponseStatus(HttpStatus.CREATED)
    public UploadResponse uploadBase64(@RequestBody Base64UploadRequest request) {
        var image = readBase64Image(request);
        String key = StorageKeys.photoKey(image.mime());
        storage.put(ObjectStorage.Visibility.PUBLIC, key, image.bytes(), image.mime());
        return new UploadResponse(storage.publicUrl(key));
    }

    /**
     * KYC / license document → private storage key in Supabase Storage, bound to the uploader's userId.
     */
    @PostMapping(path = "/kyc", consumes = "multipart/form-data")
    @ResponseStatus(HttpStatus.CREATED)
    public KycUploadResponse uploadKyc(Authentication auth, @RequestParam("file") MultipartFile file) throws IOException {
        var actor = Actor.of(auth);
        var image = readImage(file);
        String key = StorageKeys.kycKey(actor.userId(), image.mime());
        storage.put(ObjectStorage.Visibility.PRIVATE, key, image.bytes(), image.mime());
        return new KycUploadResponse(key);
    }

    /**
     * KYC / license document → private storage key via JSON Base64 (avoids React Native FormData issues on Expo Go).
     */
    @PostMapping(path = "/kyc", consumes = "application/json")
    @ResponseStatus(HttpStatus.CREATED)
    public KycUploadResponse uploadKycBase64(Authentication auth, @RequestBody Base64UploadRequest request) {
        var actor = Actor.of(auth);
        var image = readBase64Image(request);
        String key = StorageKeys.kycKey(actor.userId(), image.mime());
        storage.put(ObjectStorage.Visibility.PRIVATE, key, image.bytes(), image.mime());
        return new KycUploadResponse(key);
    }

    /**
     * Issues a short-lived Supabase Signed URL for a private KYC/license document.
     * Only the uploader (matching key prefix kyc/{userId}/...) or an ADMIN may access it.
     */
    @GetMapping("/kyc/signed-url")
    public UploadResponse kycSignedUrl(Authentication auth, @RequestParam("key") String rawKey) {
        var actor = Actor.of(auth);
        String key = rawKey == null ? "" : rawKey.strip();
        boolean isOwner = StorageKeys.isKycKeyOf(actor.userId(), key);
        boolean isAdmin = actor.role() == Role.ADMIN && StorageKeys.isKycKey(key);
        if (!isOwner && !isAdmin) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN_KYC_DOCUMENT", "Bạn không có quyền xem tài liệu này.");
        }
        String signedUrl = storage.createSignedUrl(ObjectStorage.Visibility.PRIVATE, key, SIGNED_URL_TTL_SECONDS);
        return new UploadResponse(signedUrl);
    }

    private record Image(byte[] bytes, String mime) { }

    public record Base64UploadRequest(String base64) { }

    private static Image readImage(MultipartFile file) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "Ảnh tải lên bị trống hoặc không đọc được dữ liệu.");
        }
        return validateImageBytes(file.getBytes());
    }

    private static Image readBase64Image(Base64UploadRequest request) {
        if (request == null || request.base64() == null || request.base64().isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "Ảnh tải lên bị trống hoặc không đọc được dữ liệu.");
        }
        String raw = request.base64().strip();
        int comma = raw.indexOf(',');
        if (raw.startsWith("data:") && comma >= 0) {
            raw = raw.substring(comma + 1);
        }
        raw = raw.replaceAll("\\s+", "");
        byte[] bytes;
        try {
            bytes = java.util.Base64.getDecoder().decode(raw);
        } catch (IllegalArgumentException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_BASE64", "Dữ liệu ảnh Base64 không hợp lệ.");
        }
        return validateImageBytes(bytes);
    }

    private static Image validateImageBytes(byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "Ảnh tải lên bị trống hoặc không đọc được dữ liệu.");
        }
        if (bytes.length > MAX_IMAGE_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE", "Ảnh tải lên vượt quá dung lượng tối đa 10MB.");
        }
        String mime = ImageSniffer.detect(bytes);
        if (mime == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_FILE", "Chỉ chấp nhận ảnh định dạng JPEG, PNG, WebP hoặc HEIC.");
        }
        return new Image(bytes, mime);
    }

    public record UploadResponse(String url) { }

    public record KycUploadResponse(String storageKey) { }
}
