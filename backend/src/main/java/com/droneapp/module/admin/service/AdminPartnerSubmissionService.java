package com.droneapp.module.admin.service;

import com.droneapp.module.admin.dto.AdminPartnerDtos;
import com.droneapp.module.admin.dto.AdminPartnerSubmissionDtos;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import com.droneapp.module.partner.enums.ReviewDecision;
import com.droneapp.module.partner.enums.VerificationStatus;
import com.droneapp.module.partner.repository.DroneRepository;
import com.droneapp.module.partner.repository.PartnerDocumentRepository;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.module.partner.repository.PartnerSubmissionRepository;
import com.droneapp.module.partner.service.PartnerService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.Actor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Partner review queue for the admin web app: flight profile, pilot license and drones. */
@Service
public class AdminPartnerSubmissionService {
    /** Pending: longest waiting first. Decided: most recently reviewed first. */
    private static final Sort PENDING_ORDER = Sort.by(Sort.Order.asc("updatedAt"), Sort.Order.asc("userId"));
    private static final Sort REVIEWED_ORDER =
            Sort.by(Sort.Order.desc("verifiedAt").nullsLast(), Sort.Order.asc("userId"));

    private final PartnerSubmissionRepository submissions;
    private final PartnerProfileRepository partners;
    private final PartnerDocumentRepository documents;
    private final DroneRepository drones;
    private final AdminPartnerService adminPartners;
    private final Clock clock;

    public AdminPartnerSubmissionService(PartnerSubmissionRepository submissions, PartnerProfileRepository partners,
                                         PartnerDocumentRepository documents, DroneRepository drones,
                                         AdminPartnerService adminPartners, Clock clock) {
        this.submissions = submissions;
        this.partners = partners;
        this.documents = documents;
        this.drones = drones;
        this.adminPartners = adminPartners;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public AdminPartnerDtos.PageResponse<AdminPartnerSubmissionDtos.SubmissionRow> list(
            VerificationStatus status, String search, int page, int size) {
        var terms = SearchPatterns.of(search);
        Page<PartnerProfile> result = status == VerificationStatus.PENDING
                ? submissions.findAwaitingReview(terms.text(), terms.digits(), terms.altPhone(),
                        PageRequest.of(page, size, PENDING_ORDER))
                : submissions.findByStatus(status, terms.text(), terms.digits(), terms.altPhone(),
                        PageRequest.of(page, size, REVIEWED_ORDER));

        var ids = result.getContent().stream().map(PartnerProfile::getUserId).toList();
        Map<UUID, PartnerSubmissionRepository.DroneCount> counts = ids.isEmpty() ? Map.of()
                : submissions.countDrones(ids).stream().collect(Collectors.toMap(
                        PartnerSubmissionRepository.DroneCount::getPartnerId, Function.identity()));
        return new AdminPartnerDtos.PageResponse<>(
                result.getContent().stream().map(p -> toRow(p, counts.get(p.getUserId()))).toList(),
                page, size, result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public AdminPartnerSubmissionDtos.SubmissionDetail get(UUID partnerId) {
        return toDetail(partners.findById(partnerId)
                .filter(p -> p.getDeletedAt() == null)
                .orElseThrow(PartnerService::partnerNotFound));
    }

    @Transactional
    public AdminPartnerSubmissionDtos.SubmissionDetail reviewPartner(
            Actor actor, UUID partnerId, AdminPartnerSubmissionDtos.ReviewRequest request, String ipAddress) {
        // Lock before checking, so two admins (or a resubmission) cannot pass the checks together.
        PartnerProfile profile = partners.lockById(partnerId)
                .filter(p -> p.getDeletedAt() == null)
                .orElseThrow(PartnerService::partnerNotFound);
        requireReviewable(profile.getVerificationStatus(), profile.getVersion(), request.version());
        if (request.decision() == ReviewDecision.APPROVED && !profile.getUser().isKycApproved()) {
            throw new ApiException(HttpStatus.CONFLICT, "KYC_NOT_APPROVED",
                    "Cần duyệt KYC của người này trước khi duyệt hồ sơ đối tác.");
        }
        // Checks on the license, audit log and notification are shared with the existing review logic.
        adminPartners.reviewPartner(actor, partnerId, toSharedRequest(request), ipAddress);
        partners.flush();
        return toDetail(profile);
    }

    @Transactional
    public AdminPartnerSubmissionDtos.SubmissionDetail reviewDrone(
            Actor actor, UUID partnerId, UUID droneId, AdminPartnerSubmissionDtos.ReviewRequest request,
            String ipAddress) {
        var drone = drones.lockById(droneId)
                .filter(d -> d.getPartner().getUserId().equals(partnerId))
                .orElseThrow(PartnerService::droneNotFound);
        requireReviewable(drone.getReviewStatus(), drone.getVersion(), request.version());
        adminPartners.reviewDrone(actor, droneId, toSharedRequest(request), ipAddress);
        drones.flush();
        return toDetail(drone.getPartner());
    }

    private static void requireReviewable(VerificationStatus status, Long currentVersion, Long reviewedVersion) {
        if (status != VerificationStatus.PENDING) {
            throw new ApiException(HttpStatus.CONFLICT, "SUBMISSION_ALREADY_REVIEWED", "Hồ sơ này đã được xử lý.");
        }
        if (!reviewedVersion.equals(currentVersion)) {
            throw new ApiException(HttpStatus.CONFLICT, "SUBMISSION_CHANGED",
                    "Hồ sơ đã thay đổi sau khi bạn mở. Vui lòng tải lại và đối chiếu lại.");
        }
    }

    private static AdminPartnerDtos.ReviewRequest toSharedRequest(AdminPartnerSubmissionDtos.ReviewRequest request) {
        return new AdminPartnerDtos.ReviewRequest(request.decision(), request.reason());
    }

    private static AdminPartnerSubmissionDtos.SubmissionRow toRow(
            PartnerProfile profile, PartnerSubmissionRepository.DroneCount count) {
        User user = profile.getUser();
        return new AdminPartnerSubmissionDtos.SubmissionRow(
                profile.getUserId(), profile.getDisplayName(), profile.getPartnerType(), profile.getContactPhone(),
                user.getEmail(), profile.getProvince(), user.getKycStatus(), profile.getVerificationStatus(),
                profile.getOperationalStatus(),
                count == null ? 0 : count.getTotal(), count == null ? 0 : count.getPending(),
                profile.getUpdatedAt(), profile.getVerifiedAt());
    }

    private AdminPartnerSubmissionDtos.SubmissionDetail toDetail(PartnerProfile profile) {
        LocalDate today = LocalDate.ofInstant(clock.instant(), PartnerService.VN_ZONE);
        UUID partnerId = profile.getUserId();
        User user = profile.getUser();
        User reviewer = profile.getVerifiedBy();
        var license = documents.findFirstByPartnerUserIdAndDocumentTypeAndDeletedAtIsNullOrderByCreatedAtDesc(
                        partnerId, PartnerDocumentType.UAV_PILOT_LICENSE)
                .map(doc -> PartnerService.toLicenseResponse(doc, today))
                .orElse(null);
        var droneRows = drones.findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(partnerId).stream()
                .map(d -> new AdminPartnerSubmissionDtos.DroneSubmission(
                        d.getVersion(), PartnerService.toDroneResponse(d, today)))
                .toList();
        return new AdminPartnerSubmissionDtos.SubmissionDetail(
                partnerId, profile.getDisplayName(), profile.getPartnerType(), user.getFullName(),
                profile.getContactPhone(), user.getEmail(), profile.getDateOfBirth(), profile.getProvince(),
                profile.getAddressText(), profile.getBaseLat(), profile.getBaseLng(), profile.getServiceRadiusKm(),
                profile.getServiceAreaGeojson(), user.getKycStatus(), profile.getVerificationStatus(),
                profile.getOperationalStatus(), profile.getVerificationNote(),
                reviewer == null ? null : reviewer.getId(),
                reviewer == null ? null : reviewer.getFullName(),
                profile.getVerifiedAt(), profile.getUpdatedAt(), profile.getVersion(), license, droneRows);
    }
}
