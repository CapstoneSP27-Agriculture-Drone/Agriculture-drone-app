package com.droneapp.module.admin.service;

import com.droneapp.module.admin.dto.AdminKycDtos;
import com.droneapp.module.admin.dto.AdminPartnerDtos;
import com.droneapp.module.iam.dto.KycDtos;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.repository.KycSubmissionRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.Actor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/** KYC review queue for the admin web app: list, open and decide submissions. */
@Service
public class AdminKycService {
    /** Pending: longest waiting first. Decided: most recently reviewed first. */
    private static final Sort PENDING_ORDER = Sort.by(Sort.Order.asc("updatedAt"), Sort.Order.asc("id"));
    private static final Sort REVIEWED_ORDER =
            Sort.by(Sort.Order.desc("kycReviewedAt").nullsLast(), Sort.Order.asc("id"));

    private final KycSubmissionRepository submissions;
    private final UserRepository users;
    private final AdminUserService adminUsers;

    public AdminKycService(KycSubmissionRepository submissions, UserRepository users, AdminUserService adminUsers) {
        this.submissions = submissions;
        this.users = users;
        this.adminUsers = adminUsers;
    }

    @Transactional(readOnly = true)
    public AdminPartnerDtos.PageResponse<AdminKycDtos.SubmissionRow> list(
            KycStatus status, String search, int page, int size) {
        if (status == KycStatus.UNSUBMITTED || status == KycStatus.RETRY_REQUIRED) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_KYC_STATUS",
                    "Chỉ lọc được theo PENDING, APPROVED hoặc REJECTED.");
        }
        var pageable = PageRequest.of(page, size, status == KycStatus.PENDING ? PENDING_ORDER : REVIEWED_ORDER);
        var terms = SearchPatterns.of(search);
        Page<User> result = search == null || search.isBlank()
                ? submissions.findByStatus(status, pageable)
                : submissions.search(status, terms.text(), terms.digits(), terms.altPhone(), pageable);
        return new AdminPartnerDtos.PageResponse<>(
                result.getContent().stream().map(AdminKycDtos.SubmissionRow::from).toList(),
                page, size, result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public AdminKycDtos.SubmissionDetail get(UUID userId) {
        User user = users.findById(userId).orElseThrow(UserService::notFound);
        requireSubmitted(user);
        return AdminKycDtos.SubmissionDetail.from(user);
    }

    @Transactional
    public AdminKycDtos.SubmissionDetail review(Actor actor, UUID userId, AdminKycDtos.ReviewRequest request,
                                                String ipAddress) {
        // Lock before checking, so two admins (or a resubmission) cannot pass the checks together.
        User user = users.lockById(userId).orElseThrow(UserService::notFound);
        requireSubmitted(user);
        if (user.getKycStatus() != KycStatus.PENDING) {
            throw new ApiException(HttpStatus.CONFLICT, "KYC_ALREADY_REVIEWED", "Hồ sơ KYC này đã được xử lý.");
        }
        if (!request.version().equals(user.getVersion())) {
            throw new ApiException(HttpStatus.CONFLICT, "KYC_SUBMISSION_CHANGED",
                    "Hồ sơ đã thay đổi sau khi bạn mở. Vui lòng tải lại và đối chiếu lại.");
        }
        // Status change, audit log and notification are shared with the existing review logic.
        adminUsers.reviewKyc(actor.userId(), userId,
                new KycDtos.AdminKycReviewRequest(request.decision(), request.reason()), ipAddress);
        users.flush();
        return AdminKycDtos.SubmissionDetail.from(user);
    }

    private static void requireSubmitted(User user) {
        if (user.getKycStatus() == KycStatus.UNSUBMITTED || user.getKycStatus() == KycStatus.RETRY_REQUIRED) {
            throw new ApiException(HttpStatus.CONFLICT, "KYC_NOT_SUBMITTED", "Người dùng chưa gửi hồ sơ KYC.");
        }
    }
}
