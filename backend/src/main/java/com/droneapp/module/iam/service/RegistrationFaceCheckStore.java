package com.droneapp.module.iam.service;

import com.droneapp.module.iam.entity.RegistrationFaceCheck;
import com.droneapp.module.iam.enums.FaceCheckStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.RegistrationFaceCheckRepository;
import com.droneapp.shared.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Phiên bản 0.1 (31/12/2026). Short transactions around the face comparison during sign-up;
 * the slow AI call itself runs outside of them so it never holds a database connection.
 */
@Service
public class RegistrationFaceCheckStore {
    private static final Duration LIFETIME = Duration.ofHours(24);

    /** The photos being compared, plus what was read from the front of the CCCD. */
    public record Photos(String frontHash, String selfieHash, String ocrFullName, LocalDate ocrDateOfBirth) { }

    private final RegistrationFaceCheckRepository checks;
    private final Clock clock;

    public RegistrationFaceCheckStore(RegistrationFaceCheckRepository checks, Clock clock) {
        this.checks = checks;
        this.clock = clock;
    }

    /** A result that has not expired yet. */
    @Transactional(readOnly = true)
    public Optional<RegistrationFaceCheck> find(Role role, String idHash) {
        return checks.findByRoleAndIdNumberHash(role, idHash).filter(this::isLive);
    }

    /**
     * Reserves one attempt.
     *
     * @return the final result when no comparison is needed, or empty when the caller must compare the faces
     */
    @Transactional
    public Optional<FaceCheckStatus> begin(Role role, String idHash, Photos photos) {
        Instant now = clock.instant();
        checks.deleteExpired(now);
        checks.insertIfAbsent(UUID.randomUUID(), role.name(), idHash, now.plus(LIFETIME));
        RegistrationFaceCheck check = lock(role, idHash);

        boolean samePhotos = photos.selfieHash().equals(check.getSelfieHash())
                && photos.frontHash().equals(check.getFrontHash());
        if (check.getStatus() == FaceCheckStatus.PASSED && samePhotos) {
            return Optional.of(FaceCheckStatus.PASSED);
        }
        if (check.getAttempts() >= UserService.MAX_FACE_VERIFY_ATTEMPTS) {
            check.recordPhotos(photos.frontHash(), photos.selfieHash(), photos.ocrFullName(), photos.ocrDateOfBirth());
            check.sendToManualReview(now.plus(LIFETIME));
            checks.save(check);
            return Optional.of(FaceCheckStatus.MANUAL_REVIEW);
        }
        if (samePhotos) {
            String message = "Vui lòng chụp ảnh chân dung mới rõ mặt hơn trước khi thử lại.";
            throw new ApiException(HttpStatus.BAD_REQUEST, "NEW_SELFIE_REQUIRED", message,
                    Map.of("selfieBase64", message));
        }
        check.startAttempt(photos.frontHash(), photos.selfieHash(), photos.ocrFullName(), photos.ocrDateOfBirth());
        checks.save(check);
        return Optional.empty();
    }

    @Transactional
    public void pass(Role role, String idHash, Photos photos, String note) {
        RegistrationFaceCheck check = lock(role, idHash);
        check.recordPhotos(photos.frontHash(), photos.selfieHash(), photos.ocrFullName(), photos.ocrDateOfBirth());
        check.pass(note, clock.instant().plus(LIFETIME));
        checks.save(check);
    }

    /** @return attempts left; 0 means the application goes to an admin */
    @Transactional
    public int fail(Role role, String idHash, String note) {
        RegistrationFaceCheck check = lock(role, idHash);
        check.fail(note);
        int remaining = Math.max(0, UserService.MAX_FACE_VERIFY_ATTEMPTS - check.getAttempts());
        if (remaining == 0) {
            check.sendToManualReview(clock.instant().plus(LIFETIME));
        }
        checks.save(check);
        return remaining;
    }

    @Transactional
    public void refund(Role role, String idHash) {
        RegistrationFaceCheck check = lock(role, idHash);
        check.refundAttempt();
        checks.save(check);
    }

    /** Joins the registration transaction, so a double tap on "Đăng ký" waits for the first one. */
    @Transactional
    public Optional<RegistrationFaceCheck> lockForRegistration(Role role, String idHash) {
        return checks.lockByRoleAndIdNumberHash(role, idHash).filter(this::isLive);
    }

    @Transactional
    public void delete(RegistrationFaceCheck check) {
        checks.delete(check);
    }

    private boolean isLive(RegistrationFaceCheck check) {
        return check.getExpiresAt().isAfter(clock.instant());
    }

    private RegistrationFaceCheck lock(Role role, String idHash) {
        return checks.lockByRoleAndIdNumberHash(role, idHash).orElseThrow(() -> new ApiException(
                HttpStatus.CONFLICT, "FACE_CHECK_REQUIRED",
                "Kết quả đối chiếu khuôn mặt đã hết hạn. Vui lòng chụp lại ảnh chân dung."));
    }
}
