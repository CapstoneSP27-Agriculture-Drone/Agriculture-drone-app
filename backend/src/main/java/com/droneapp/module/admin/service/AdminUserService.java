package com.droneapp.module.admin.service;

import com.droneapp.module.iam.dto.KycDtos;
import com.droneapp.module.iam.dto.UserResponse;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.Notification;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.AccountStatus;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.PushStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.partner.enums.ReviewDecision;
import com.droneapp.shared.exception.ApiException;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

@Service
public class AdminUserService {
    private final UserRepository users;
    private final UserService userService;
    private final AuditLogRepository auditLogs;
    private final NotificationRepository notifications;
    private final Clock clock;

    public AdminUserService(UserRepository users, UserService userService,
                            AuditLogRepository auditLogs, NotificationRepository notifications,
                            Clock clock) {
        this.users = users;
        this.userService = userService;
        this.auditLogs = auditLogs;
        this.notifications = notifications;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public UserPage list(int page, int size) {
        var result = users.findAllByOrderByCreatedAtDescIdAsc(PageRequest.of(page, size));
        return new UserPage(result.getContent().stream().map(userService::toResponse).toList(), page, size,
                result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public UserPage listByKycStatus(KycStatus kycStatus, int page, int size) {
        var pageable = PageRequest.of(page, size);
        var result = kycStatus == null
                ? users.findAllByOrderByCreatedAtDescIdAsc(pageable)
                : users.findByKycStatusAndDeletedAtIsNullOrderByUpdatedAtDesc(kycStatus, pageable);
        return new UserPage(result.getContent().stream().map(userService::toResponse).toList(), page, size,
                result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public UserResponse get(UUID id) {
        return userService.toResponse(users.findById(Objects.requireNonNull(id)).orElseThrow(UserService::notFound));
    }

    @Transactional
    public UserResponse changeStatus(UUID adminId, UUID id, AccountStatus status) {
        var user = users.lockById(id).orElseThrow(UserService::notFound);
        if (user.getRole() == Role.ADMIN) {
            throw new ApiException(HttpStatus.CONFLICT, "ADMIN_ACCOUNT_PROTECTED", "Admin accounts cannot be changed here.");
        }
        if (user.getStatus() != status) {
            user.changeStatus(status);
        }
        return userService.toResponse(user);
    }

    @Transactional
    public UserResponse reviewKyc(UUID adminId, UUID targetUserId, KycDtos.AdminKycReviewRequest request, String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminId)).orElseThrow(UserService::notFound);
        User target = users.lockById(Objects.requireNonNull(targetUserId)).orElseThrow(UserService::notFound);
        if (target.getKycStatus() == KycStatus.UNSUBMITTED || target.getKycStatus() == KycStatus.RETRY_REQUIRED) {
            throw new ApiException(HttpStatus.CONFLICT, "KYC_NOT_SUBMITTED", "Người dùng chưa gửi hồ sơ KYC.");
        }

        Instant now = clock.instant();
        String oldState = "{\"kycStatus\":\"" + target.getKycStatus().name() + "\"}";

        if (request.decision() == ReviewDecision.APPROVED) {
            target.approveKyc(admin, request.reason(), now);
            auditLogs.save(new AuditLog(
                    admin, ActorType.ADMIN, "USER_KYC_APPROVED", "APP_USER", target.getId(),
                    oldState, "{\"kycStatus\":\"APPROVED\"}", request.reason(), ipAddress, now));
            notifications.save(new Notification(
                    target, "KYC_APPROVED", "Xác thực danh tính KYC thành công",
                    "Hồ sơ CCCD & ảnh chân dung của bạn đã được duyệt.",
                    "APP_USER", target.getId(), PushStatus.NONE, now));
        } else {
            if (request.reason() == null || request.reason().isBlank()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "REJECTION_REASON_REQUIRED",
                        "Bắt buộc nhập lý do khi từ chối hồ sơ KYC.");
            }
            String reason = request.reason().strip();
            target.rejectKyc(admin, reason, now);
            auditLogs.save(new AuditLog(
                    admin, ActorType.ADMIN, "USER_KYC_REJECTED", "APP_USER", target.getId(),
                    oldState, "{\"kycStatus\":\"REJECTED\"}", reason, ipAddress, now));
            notifications.save(new Notification(
                    target, "KYC_REJECTED", "Hồ sơ xác thực KYC bị từ chối",
                    "Lý do: " + reason,
                    "APP_USER", target.getId(), PushStatus.NONE, now));
        }

        return userService.toResponse(target);
    }

    public record UserPage(List<UserResponse> items, int page, int size, long totalElements, int totalPages) { }
}
