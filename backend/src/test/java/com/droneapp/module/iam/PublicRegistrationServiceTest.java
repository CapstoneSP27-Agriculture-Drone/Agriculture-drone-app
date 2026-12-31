package com.droneapp.module.iam;

import com.droneapp.module.iam.dto.PublicRegistrationDtos;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.PublicRegistrationService;
import com.droneapp.module.iam.service.SupabaseAdminAuthClient;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.enums.KycDocType;
import com.droneapp.module.kyc.service.GeminiKycService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PublicRegistrationServiceTest {

    // Minimal valid JPEG header bytes (FFD8FFE0...)
    private static final String FAKE_JPEG_B64 = Base64.getEncoder().encodeToString(
            new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01});

    private UserRepository users;
    private ObjectStorage storage;
    private SupabaseAdminAuthClient supabaseAdminAuth;
    private GeminiKycService geminiKyc;
    private AuditLogRepository auditLogs;
    private PublicRegistrationService service;

    @BeforeEach
    void setUp() {
        users = mock(UserRepository.class);
        storage = mock(ObjectStorage.class);
        supabaseAdminAuth = mock(SupabaseAdminAuthClient.class);
        geminiKyc = mock(GeminiKycService.class);
        auditLogs = mock(AuditLogRepository.class);
        Clock clock = Clock.fixed(Instant.parse("2026-12-31T05:00:00Z"), ZoneOffset.UTC);
        service = new PublicRegistrationService(users, storage, supabaseAdminAuth, geminiKyc, auditLogs, clock);
        when(geminiKyc.isConfigured()).thenReturn(true);
    }

    @Test
    void registerWithValidKycAutoApprovesAndCreatesSupabaseUser() {
        UUID createdId = UUID.randomUUID();
        when(users.findByEmailIgnoreCaseAndDeletedAtIsNull("farmer@example.com")).thenReturn(Optional.empty());
        when(users.existsByKycIdNumberIgnoreCaseAndRoleAndDeletedAtIsNullAndKycStatusIn(
                "079099001234", Role.FARMER, UserService.LOCKED_ID_NUMBER_STATUSES)).thenReturn(false);
        when(geminiKyc.extractDocumentData(any(), eq("image/jpeg"), eq(KycDocType.CCCD_FRONT)))
                .thenReturn(new KycAiDtos.OcrDocumentResult(
                        true, null, 98.0, "079099001234", "NGUYEN VAN A", "1995-05-10",
                        null, null, null, null, null));
        when(geminiKyc.compareFaces(any(), eq("image/jpeg"), any(), eq("image/jpeg")))
                .thenReturn(new KycAiDtos.FaceCompareResult(true, 93.5, false, "Khuôn mặt trùng khớp."));
        when(supabaseAdminAuth.createConfirmedEmailUser(eq("farmer@example.com"), eq(Role.FARMER), any())).thenReturn(createdId);

        var resp = service.registerWithKyc(new PublicRegistrationDtos.RegisterWithKycRequest(
                "farmer@example.com", Role.FARMER, "Nguyen Van A", "079099001234",
                FAKE_JPEG_B64, FAKE_JPEG_B64, FAKE_JPEG_B64, 0));

        assertThat(resp.userId()).isEqualTo(createdId);
        assertThat(resp.role()).isEqualTo(Role.FARMER);
        assertThat(resp.kycStatus()).isEqualTo(KycStatus.APPROVED);

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(users).save(userCaptor.capture());
        assertThat(userCaptor.getValue().getId()).isEqualTo(createdId);
        assertThat(userCaptor.getValue().getEmail()).isEqualTo("farmer@example.com");
        assertThat(userCaptor.getValue().getFullName()).isEqualTo("Nguyen Van A");
        assertThat(userCaptor.getValue().getKycStatus()).isEqualTo(KycStatus.APPROVED);
        verify(storage, times(3)).put(eq(ObjectStorage.Visibility.PRIVATE), any(), any(), eq("image/jpeg"));
    }

    @Test
    void duplicateCccdForSameRoleIsBlockedBeforeSupabaseCreation() {
        when(users.findByEmailIgnoreCaseAndDeletedAtIsNull("farmer2@example.com")).thenReturn(Optional.empty());
        when(users.existsByKycIdNumberIgnoreCaseAndRoleAndDeletedAtIsNullAndKycStatusIn(
                "079099001234", Role.FARMER, UserService.LOCKED_ID_NUMBER_STATUSES)).thenReturn(true);

        assertThatThrownBy(() -> service.registerWithKyc(new PublicRegistrationDtos.RegisterWithKycRequest(
                "farmer2@example.com", Role.FARMER, "Nguyen Van A", "079099001234",
                FAKE_JPEG_B64, FAKE_JPEG_B64, FAKE_JPEG_B64, 0)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo("DUPLICATE_ID_NUMBER");
                });

        verify(supabaseAdminAuth, never()).createConfirmedEmailUser(any(), any(), any());
    }

    @Test
    void faceMismatchUnderThreeAttemptsThrowsWithoutCreatingUser() {
        when(users.findByEmailIgnoreCaseAndDeletedAtIsNull("pilot@example.com")).thenReturn(Optional.empty());
        when(users.existsByKycIdNumberIgnoreCaseAndRoleAndDeletedAtIsNullAndKycStatusIn(
                "079099001234", Role.PARTNER, UserService.LOCKED_ID_NUMBER_STATUSES)).thenReturn(false);
        when(geminiKyc.extractDocumentData(any(), eq("image/jpeg"), eq(KycDocType.CCCD_FRONT)))
                .thenReturn(new KycAiDtos.OcrDocumentResult(
                        true, null, 98.0, "079099001234", "NGUYEN VAN A", "1995-05-10",
                        null, null, null, null, null));
        when(geminiKyc.compareFaces(any(), eq("image/jpeg"), any(), eq("image/jpeg")))
                .thenReturn(new KycAiDtos.FaceCompareResult(false, 42.0, false, "Khuôn mặt chưa khớp."));

        assertThatThrownBy(() -> service.registerWithKyc(new PublicRegistrationDtos.RegisterWithKycRequest(
                "pilot@example.com", Role.PARTNER, "Nguyen Van A", "079099001234",
                FAKE_JPEG_B64, FAKE_JPEG_B64, FAKE_JPEG_B64, 0)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
                    assertThat(api.getCode()).isEqualTo("KYC_FACE_MISMATCH");
                    assertThat(api.getFieldErrors()).containsEntry("remainingAttempts", "2");
                });

        verify(supabaseAdminAuth, never()).createConfirmedEmailUser(any(), any(), any());
    }

    @Test
    void thirdFaceMismatchCreatesPendingAccountForAdminReview() {
        UUID createdId = UUID.randomUUID();
        when(users.findByEmailIgnoreCaseAndDeletedAtIsNull("pilot@example.com")).thenReturn(Optional.empty());
        when(users.existsByKycIdNumberIgnoreCaseAndRoleAndDeletedAtIsNullAndKycStatusIn(
                "079099001234", Role.PARTNER, UserService.LOCKED_ID_NUMBER_STATUSES)).thenReturn(false);
        when(geminiKyc.extractDocumentData(any(), eq("image/jpeg"), eq(KycDocType.CCCD_FRONT)))
                .thenReturn(new KycAiDtos.OcrDocumentResult(
                        true, null, 98.0, "079099001234", "NGUYEN VAN A", "1995-05-10",
                        null, null, null, null, null));
        when(geminiKyc.compareFaces(any(), eq("image/jpeg"), any(), eq("image/jpeg")))
                .thenReturn(new KycAiDtos.FaceCompareResult(false, 60.0, false, "Ảnh hơi tối."));
        when(supabaseAdminAuth.createConfirmedEmailUser(eq("pilot@example.com"), eq(Role.PARTNER), any())).thenReturn(createdId);

        var resp = service.registerWithKyc(new PublicRegistrationDtos.RegisterWithKycRequest(
                "pilot@example.com", Role.PARTNER, "Nguyen Van A", "079099001234",
                FAKE_JPEG_B64, FAKE_JPEG_B64, FAKE_JPEG_B64, 2));

        assertThat(resp.kycStatus()).isEqualTo(KycStatus.PENDING);
        verify(users).save(any(User.class));
    }
}
