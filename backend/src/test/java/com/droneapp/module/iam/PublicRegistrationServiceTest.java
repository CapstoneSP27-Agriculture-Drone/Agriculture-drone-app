package com.droneapp.module.iam;

import com.droneapp.module.iam.dto.PublicRegistrationDtos;
import com.droneapp.module.iam.entity.RegistrationFaceCheck;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.FaceCheckStatus;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.RegistrationFaceCheckRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.PublicRegistrationService;
import com.droneapp.module.iam.service.RegistrationFaceCheckStore;
import com.droneapp.module.iam.service.SupabaseAdminAuthClient;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.enums.KycDocType;
import com.droneapp.module.kyc.service.FaceVerificationService;
import com.droneapp.module.kyc.service.GeminiKycService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Phiên bản 0.2 (31/12/2026): so khuôn mặt ngay khi chụp, số điện thoại bắt buộc. */
class PublicRegistrationServiceTest {
    private static final String CCCD = "079099001234";
    private static final String NAME = "Nguyen Van A";
    private static final String FRONT = jpeg(1);
    private static final String BACK = jpeg(2);

    private UserRepository users;
    private ObjectStorage storage;
    private SupabaseAdminAuthClient supabaseAdminAuth;
    private GeminiKycService geminiKyc;
    private PublicRegistrationService service;
    private final Map<String, RegistrationFaceCheck> checks = new HashMap<>();

    @BeforeEach
    void setUp() {
        users = mock(UserRepository.class);
        storage = mock(ObjectStorage.class);
        supabaseAdminAuth = mock(SupabaseAdminAuthClient.class);
        geminiKyc = mock(GeminiKycService.class);
        Clock clock = Clock.fixed(Instant.parse("2026-12-31T05:00:00Z"), ZoneOffset.UTC);
        service = new PublicRegistrationService(users, storage, supabaseAdminAuth,
                new RegistrationFaceCheckStore(inMemoryChecks(), clock), geminiKyc, mock(AuditLogRepository.class), clock);

        when(geminiKyc.isConfigured()).thenReturn(true);
        when(geminiKyc.extractDocumentData(any(), eq("image/jpeg"), eq(KycDocType.CCCD_FRONT)))
                .thenReturn(new KycAiDtos.OcrDocumentResult(
                        true, null, 98.0, CCCD, "NGUYEN VAN A", "1995-05-10", null, null, null, null, null));
        when(supabaseAdminAuth.createConfirmedEmailUser(any(), any(), any())).thenReturn(UUID.randomUUID());
    }

    @Test
    void matchingFaceThenRegisterApprovesWithoutComparingAgain() {
        UUID createdId = UUID.randomUUID();
        when(supabaseAdminAuth.createConfirmedEmailUser(eq("farmer@example.com"), eq(Role.FARMER), any()))
                .thenReturn(createdId);
        faceMatches(true);

        var face = service.verifyFace(face(Role.FARMER, FRONT, jpeg(10)));
        assertThat(face.status()).isEqualTo(FaceCheckStatus.PASSED);
        var resp = service.registerWithKyc(register(Role.FARMER, FRONT, jpeg(10)));

        assertThat(resp.userId()).isEqualTo(createdId);
        assertThat(resp.kycStatus()).isEqualTo(KycStatus.APPROVED);
        User saved = savedUser();
        assertThat(saved.getId()).isEqualTo(createdId);
        assertThat(saved.getEmail()).isEqualTo("farmer@example.com");
        assertThat(saved.getFullName()).isEqualTo(NAME);
        assertThat(saved.getPhone()).isEqualTo("+84901234567");
        assertThat(saved.getKycDateOfBirth()).isEqualTo(LocalDate.of(1995, 5, 10));
        verify(storage, times(3)).put(eq(ObjectStorage.Visibility.PRIVATE), any(), any(), eq("image/jpeg"));
        verify(geminiKyc, times(1)).compareFaces(any(), any(), any(), any());
        assertThat(checks).isEmpty();
    }

    @Test
    void registerWithoutFaceCheckIsRefused() {
        assertRefused(() -> service.registerWithKyc(register(Role.FARMER, FRONT, jpeg(10))),
                HttpStatus.CONFLICT, "FACE_CHECK_REQUIRED");
    }

    @Test
    void changingEitherPhotoAfterTheMatchNeedsANewCheck() {
        faceMatches(true);
        service.verifyFace(face(Role.FARMER, FRONT, jpeg(10)));

        assertRefused(() -> service.registerWithKyc(register(Role.FARMER, jpeg(3), jpeg(10))),
                HttpStatus.CONFLICT, "FACE_CHECK_REQUIRED");
        assertRefused(() -> service.registerWithKyc(register(Role.FARMER, FRONT, jpeg(11))),
                HttpStatus.CONFLICT, "FACE_CHECK_REQUIRED");
    }

    @Test
    void resultOfOneRoleDoesNotCountForTheOther() {
        faceMatches(true);
        service.verifyFace(face(Role.FARMER, FRONT, jpeg(10)));

        assertRefused(() -> service.registerWithKyc(register(Role.PARTNER, FRONT, jpeg(10))),
                HttpStatus.CONFLICT, "FACE_CHECK_REQUIRED");
    }

    @Test
    void serverCountsAttemptsAndThirdMismatchGoesToAdmin() {
        faceMatches(false);

        var first = service.verifyFace(face(Role.PARTNER, FRONT, jpeg(10)));
        assertThat(first.status()).isEqualTo(FaceCheckStatus.RETRY);
        assertThat(first.remainingAttempts()).isEqualTo(2);
        assertThat(first.message()).isEqualTo("Khuôn mặt chưa khớp.");
        assertRefused(() -> service.registerWithKyc(register(Role.PARTNER, FRONT, jpeg(10))),
                HttpStatus.CONFLICT, "FACE_CHECK_REQUIRED");

        assertThat(service.verifyFace(face(Role.PARTNER, FRONT, jpeg(11))).remainingAttempts()).isEqualTo(1);
        assertThat(service.verifyFace(face(Role.PARTNER, FRONT, jpeg(12))).status())
                .isEqualTo(FaceCheckStatus.MANUAL_REVIEW);
        // A fourth photo is accepted for the admin, but is not compared any more
        assertThat(service.verifyFace(face(Role.PARTNER, FRONT, jpeg(13))).status())
                .isEqualTo(FaceCheckStatus.MANUAL_REVIEW);
        verify(geminiKyc, times(3)).compareFaces(any(), any(), any(), any());
        // The CCCD front did not change, so it was read only once
        verify(geminiKyc, times(1)).extractDocumentData(any(), any(), any());

        assertThat(service.registerWithKyc(register(Role.PARTNER, FRONT, jpeg(13))).kycStatus())
                .isEqualTo(KycStatus.PENDING);
    }

    @Test
    void sameFailedSelfieDoesNotUseAnotherAttempt() {
        faceMatches(false);
        service.verifyFace(face(Role.FARMER, FRONT, jpeg(10)));

        assertRefused(() -> service.verifyFace(face(Role.FARMER, FRONT, jpeg(10))),
                HttpStatus.BAD_REQUEST, "NEW_SELFIE_REQUIRED");
        assertThat(service.verifyFace(face(Role.FARMER, FRONT, jpeg(11))).remainingAttempts()).isEqualTo(1);
    }

    @Test
    void aiOutageGivesTheAttemptBack() {
        when(geminiKyc.compareFaces(any(), any(), any(), any()))
                .thenThrow(new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "KYC_AI_UNAVAILABLE", "Bận"))
                .thenReturn(new KycAiDtos.FaceCompareResult(false, 42.0, false, "Khuôn mặt chưa khớp."));

        assertRefused(() -> service.verifyFace(face(Role.FARMER, FRONT, jpeg(10))),
                HttpStatus.SERVICE_UNAVAILABLE, "KYC_AI_UNAVAILABLE");
        assertThat(service.verifyFace(face(Role.FARMER, FRONT, jpeg(10))).remainingAttempts()).isEqualTo(2);
    }

    @Test
    void duplicateCccdOrPhoneForSameRoleIsBlockedBeforeSupabaseCreation() {
        when(users.existsByPhoneAndRoleAndDeletedAtIsNull("+84901234567", Role.FARMER)).thenReturn(true);
        assertRefused(() -> service.registerWithKyc(register(Role.FARMER, FRONT, jpeg(10))),
                HttpStatus.CONFLICT, "DUPLICATE_PHONE");

        when(users.existsByKycIdNumberIgnoreCaseAndRoleAndDeletedAtIsNullAndKycStatusIn(
                CCCD, Role.FARMER, UserService.LOCKED_ID_NUMBER_STATUSES)).thenReturn(true);
        assertRefused(() -> service.registerWithKyc(register(Role.FARMER, FRONT, jpeg(10))),
                HttpStatus.CONFLICT, "DUPLICATE_ID_NUMBER");
        assertRefused(() -> service.verifyFace(face(Role.FARMER, FRONT, jpeg(10))),
                HttpStatus.CONFLICT, "DUPLICATE_ID_NUMBER");
    }

    @Test
    void withoutAiEveryoneGoesToAdminReview() {
        when(geminiKyc.isConfigured()).thenReturn(false);

        assertThat(service.verifyFace(face(Role.FARMER, FRONT, jpeg(10))).status())
                .isEqualTo(FaceCheckStatus.MANUAL_REVIEW);
        assertThat(service.registerWithKyc(register(Role.FARMER, FRONT, jpeg(10))).kycStatus())
                .isEqualTo(KycStatus.PENDING);
    }

    @Test
    void verifyFaceApprovesSamePersonOn100ScaleAboveThreshold() {
        when(geminiKyc.compareFaces(any(), any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(true, 86.0, false, "Cùng một người"));

        var res = service.verifyFace(face(Role.FARMER, FRONT, jpeg(20)));
        assertThat(res.status()).isEqualTo(FaceCheckStatus.PASSED);
        assertThat(res.remainingAttempts()).isEqualTo(0);
    }

    @Test
    void verifyFaceNormalizesZeroToOneSimilarityAndApproves() {
        when(geminiKyc.compareFaces(any(), any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(true, 0.88, false, "Cùng một người"));

        var res = service.verifyFace(face(Role.FARMER, FRONT, jpeg(21)));
        assertThat(res.status()).isEqualTo(FaceCheckStatus.PASSED);
        assertThat(res.remainingAttempts()).isEqualTo(0);
    }

    @Test
    void verifyFaceRejectsWhenBothImagesAreIdCards() {
        when(geminiKyc.compareFaces(any(), any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(true, 95.0, true, "Cả hai đều là thẻ CCCD"));

        var res = service.verifyFace(face(Role.FARMER, FRONT, jpeg(22)));
        assertThat(res.status()).isEqualTo(FaceCheckStatus.RETRY);
        assertThat(res.remainingAttempts()).isEqualTo(2);
        assertThat(res.message()).contains("thẻ CCCD");
    }

    @Test
    void verifyFaceRejectsGenuinelyDifferentPerson() {
        when(geminiKyc.compareFaces(any(), any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(false, 40.0, false, "Hai người khác nhau"));

        var res = service.verifyFace(face(Role.FARMER, FRONT, jpeg(23)));
        assertThat(res.status()).isEqualTo(FaceCheckStatus.RETRY);
        assertThat(res.remainingAttempts()).isEqualTo(2);
        assertThat(res.message()).contains("Hai người khác nhau");
    }

    @Test
    void verifyFaceUsesSeparateOnnxFaceServiceWhileGeminiHandlesOcr() {
        FaceVerificationService mockOnnx = mock(FaceVerificationService.class);
        when(mockOnnx.isConfigured()).thenReturn(true);
        when(mockOnnx.compareFaces(any(), any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(true, 90.0, false, "Khuôn mặt trùng khớp với ảnh CCCD (điểm sinh trắc học 90.0%)."));

        Clock clock = Clock.fixed(Instant.parse("2026-12-31T05:00:00Z"), ZoneOffset.UTC);
        PublicRegistrationService hybrid = new PublicRegistrationService(
                users, storage, supabaseAdminAuth,
                new RegistrationFaceCheckStore(inMemoryChecks(), clock),
                geminiKyc, mockOnnx, mock(AuditLogRepository.class), clock);

        var res = hybrid.verifyFace(face(Role.FARMER, FRONT, jpeg(30)));
        assertThat(res.status()).isEqualTo(FaceCheckStatus.PASSED);
        verify(mockOnnx, times(1)).compareFaces(any(), any(), any(), any());
        verify(geminiKyc, times(1)).extractDocumentData(any(), eq("image/jpeg"), eq(KycDocType.CCCD_FRONT));
        verify(geminiKyc, never()).compareFaces(any(), any(), any(), any());
    }

    private void faceMatches(boolean match) {
        when(geminiKyc.compareFaces(any(), any(), any(), any())).thenReturn(match
                ? new KycAiDtos.FaceCompareResult(true, 93.5, false, "Khuôn mặt trùng khớp.")
                : new KycAiDtos.FaceCompareResult(false, 42.0, false, "Khuôn mặt chưa khớp."));
    }

    private void assertRefused(ThrowingCallable call, HttpStatus status, String code) {
        ApiException ex = catchThrowableOfType(ApiException.class, call);
        assertThat(ex).isNotNull();
        assertThat(ex.getStatus()).isEqualTo(status);
        assertThat(ex.getCode()).isEqualTo(code);
        verify(supabaseAdminAuth, never()).createConfirmedEmailUser(any(), any(), any());
    }

    private User savedUser() {
        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(users).save(captor.capture());
        return captor.getValue();
    }

    private static PublicRegistrationDtos.VerifyFaceRequest face(Role role, String front, String selfie) {
        return new PublicRegistrationDtos.VerifyFaceRequest(role, NAME, CCCD, front, selfie);
    }

    private static PublicRegistrationDtos.RegisterWithKycRequest register(Role role, String front, String selfie) {
        return new PublicRegistrationDtos.RegisterWithKycRequest(
                "farmer@example.com", role, "0901234567", NAME, CCCD, front, BACK, selfie);
    }

    /** Minimal JPEG header plus one byte that makes each photo different. */
    private static String jpeg(int seed) {
        return Base64.getEncoder().encodeToString(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0,
                0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, (byte) seed});
    }

    private RegistrationFaceCheckRepository inMemoryChecks() {
        var repo = mock(RegistrationFaceCheckRepository.class);
        when(repo.insertIfAbsent(any(), any(), any(), any())).thenAnswer(inv -> {
            Role role = Role.valueOf(inv.getArgument(1));
            String hash = inv.getArgument(2);
            return checks.putIfAbsent(role + hash, new RegistrationFaceCheck(
                    inv.getArgument(0), role, hash, inv.getArgument(3))) == null ? 1 : 0;
        });
        when(repo.findByRoleAndIdNumberHash(any(), any())).thenAnswer(inv ->
                Optional.ofNullable(checks.get(inv.getArgument(0).toString() + inv.getArgument(1))));
        when(repo.lockByRoleAndIdNumberHash(any(), any())).thenAnswer(inv ->
                Optional.ofNullable(checks.get(inv.getArgument(0).toString() + inv.getArgument(1))));
        doAnswer(inv -> checks.values().remove(inv.<RegistrationFaceCheck>getArgument(0)))
                .when(repo).delete(any());
        return repo;
    }
}
