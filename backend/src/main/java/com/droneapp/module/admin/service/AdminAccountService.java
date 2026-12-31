package com.droneapp.module.admin.service;

import com.droneapp.module.admin.dto.AdminAccountDtos;
import com.droneapp.module.admin.dto.AdminPartnerDtos;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.AccountStatus;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AccountRepository;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.partner.enums.VerificationStatus;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.Actor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.EnumSet;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

/** Account list and role changes for the admin web app. */
@Service
public class AdminAccountService {
    private static final Sort NEWEST_FIRST = Sort.by(Sort.Order.desc("createdAt"), Sort.Order.asc("id"));

    private final AccountRepository accounts;
    private final UserRepository users;
    private final PartnerProfileRepository partners;
    private final AuditLogRepository auditLogs;
    private final Clock clock;

    public AdminAccountService(AccountRepository accounts, UserRepository users, PartnerProfileRepository partners,
                               AuditLogRepository auditLogs, Clock clock) {
        this.accounts = accounts;
        this.users = users;
        this.partners = partners;
        this.auditLogs = auditLogs;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public AdminPartnerDtos.PageResponse<AdminAccountDtos.AccountRow> list(
            Role role, AccountStatus status, String search, int page, int size) {
        var terms = SearchPatterns.of(search);
        // "%" does not match NULL columns, but every account has a phone or an email (ck_app_users_contact).
        var result = accounts.search(
                role == null ? EnumSet.allOf(Role.class) : Set.of(role),
                status == null ? EnumSet.allOf(AccountStatus.class) : Set.of(status),
                terms.text(), terms.digits(), terms.altPhone(), PageRequest.of(page, size, NEWEST_FIRST));
        return new AdminPartnerDtos.PageResponse<>(
                result.getContent().stream().map(AdminAccountDtos.AccountRow::from).toList(),
                page, size, result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public AdminAccountDtos.AccountDetail get(Actor actor, UUID id) {
        return toDetail(actor, existing(users.findById(id)));
    }

    @Transactional
    public AdminAccountDtos.AccountDetail changeRole(
            Actor actor, UUID id, AdminAccountDtos.ChangeRoleRequest request, String ipAddress) {
        if (actor.userId().equals(id)) {
            throw new ApiException(HttpStatus.CONFLICT, "CANNOT_CHANGE_OWN_ROLE",
                    "Bạn không thể tự đổi role của chính mình.");
        }
        // Lock both rows, always in the same order: two admins demoting each other at the same moment
        // must not both succeed, or no admin would be left.
        Stream.of(actor.userId(), id).sorted().forEach(users::lockById);
        User admin = existing(users.findById(actor.userId()));
        User target = existing(users.findById(id));
        if (admin.getRole() != Role.ADMIN || !admin.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "NOT_ADMIN", "Tài khoản của bạn không còn quyền quản lý.");
        }
        if (!request.version().equals(target.getVersion())) {
            throw new ApiException(HttpStatus.CONFLICT, "ACCOUNT_CHANGED",
                    "Tài khoản đã thay đổi sau khi bạn mở. Vui lòng tải lại.");
        }
        Role oldRole = target.getRole();
        Role newRole = request.role();
        if (oldRole == newRole) {
            return toDetail(actor, target);
        }
        refusal(target, newRole).ifPresent(ex -> {
            throw ex;
        });

        if (target.getPhone() != null && users.existsByPhoneAndRoleAndIdNotAndDeletedAtIsNull(
                target.getPhone(), newRole, target.getId())) {
            throw UserService.duplicatePhone(newRole);
        }

        target.changeRole(newRole);
        target.assignPartner(null); // only PILOT accounts may belong to a partner
        auditLogs.save(new AuditLog(
                admin, ActorType.ADMIN, "USER_ROLE_CHANGED", "APP_USER", target.getId(),
                "{\"role\":\"" + oldRole + "\"}", "{\"role\":\"" + newRole + "\"}",
                request.reason() == null || request.reason().isBlank() ? null : request.reason().strip(),
                ipAddress, clock.instant()));
        users.flush();
        return toDetail(actor, target);
    }

    /** Why this account cannot get the role, if anything. */
    private Optional<ApiException> refusal(User target, Role role) {
        return switch (role) {
            case FARMER -> Optional.empty();
            case PARTNER -> hasApprovedPartnerProfile(target) ? Optional.empty() : conflict("PARTNER_PROFILE_REQUIRED",
                    "Người này chưa có hồ sơ đối tác được duyệt nên chưa thể có role PARTNER.");
            case PILOT -> conflict("ROLE_NOT_ASSIGNABLE",
                    "Tài khoản phi công phải thuộc một doanh nghiệp, không gán trực tiếp ở đây.");
            // Admin accounts cannot be unlocked through the API, so a locked one would be stuck.
            case ADMIN -> target.isActive() ? Optional.empty() : conflict("ACCOUNT_NOT_ACTIVE",
                    "Cần mở khóa tài khoản trước khi cấp quyền quản lý.");
        };
    }

    private boolean hasApprovedPartnerProfile(User user) {
        return partners.findById(user.getId())
                .filter(p -> p.getDeletedAt() == null && p.getVerificationStatus() == VerificationStatus.APPROVED)
                .isPresent();
    }

    private AdminAccountDtos.AccountDetail toDetail(Actor actor, User user) {
        var assignable = actor.userId().equals(user.getId()) ? Stream.<Role>empty()
                : Stream.of(Role.values()).filter(r -> r != user.getRole() && refusal(user, r).isEmpty());
        return new AdminAccountDtos.AccountDetail(
                user.getId(), user.getFullName(), user.getPhone(), user.getEmail(), user.getRole(),
                user.getStatus(), user.getKycStatus(), user.getProvince(), user.getAddressText(),
                user.getCreatedAt(), user.getUpdatedAt(), user.getVersion(), assignable.toList());
    }

    private static User existing(Optional<User> user) {
        return user.filter(u -> u.getDeletedAt() == null).orElseThrow(UserService::notFound);
    }

    private static Optional<ApiException> conflict(String code, String message) {
        return Optional.of(new ApiException(HttpStatus.CONFLICT, code, message));
    }
}
