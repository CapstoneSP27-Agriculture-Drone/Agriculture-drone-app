package com.droneapp.module.admin.service;

import com.droneapp.module.admin.dto.AdminPartnerDtos;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.Notification;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.PushStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.partner.dto.PartnerDtos;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerDocument;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.DocumentReviewStatus;
import com.droneapp.module.partner.enums.DroneCropType;
import com.droneapp.module.partner.enums.DroneStatus;
import com.droneapp.module.partner.enums.OperationalStatus;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import com.droneapp.module.partner.enums.ReviewDecision;
import com.droneapp.module.partner.enums.SuspensionReason;
import com.droneapp.module.partner.enums.VerificationStatus;
import com.droneapp.module.partner.repository.DroneRepository;
import com.droneapp.module.partner.repository.PartnerDocumentRepository;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.module.partner.service.DocumentSlot;
import com.droneapp.module.partner.service.PartnerService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import com.droneapp.shared.util.Actor;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/** Phiên bản 0.1 (31/12/2026) · M_Đăng kí phi công v0.10: thêm duyệt riêng giấy phép mới (bước 14.3 - 14.4). */
@Service
public class AdminPartnerService {
    private final UserRepository users;
    private final PartnerProfileRepository partners;
    private final PartnerDocumentRepository documents;
    private final DroneRepository drones;
    private final AuditLogRepository auditLogs;
    private final NotificationRepository notifications;
    private final PartnerService partnerService;
    private final ObjectStorage storage;
    private final ObjectMapper json;
    private final Clock clock;

    public AdminPartnerService(UserRepository users, PartnerProfileRepository partners,
                               PartnerDocumentRepository documents, DroneRepository drones,
                               AuditLogRepository auditLogs, NotificationRepository notifications,
                               PartnerService partnerService, ObjectStorage storage,
                               ObjectMapper json, Clock clock) {
        this.users = users;
        this.partners = partners;
        this.documents = documents;
        this.drones = drones;
        this.auditLogs = auditLogs;
        this.notifications = notifications;
        this.partnerService = partnerService;
        this.storage = storage;
        this.json = json;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public AdminPartnerDtos.PageResponse<AdminPartnerDtos.PartnerSummaryRow> listPartners(
            VerificationStatus status, int page, int size) {
        var pageable = PageRequest.of(page, size);
        Page<PartnerProfile> result = status == null
                ? partners.findByDeletedAtIsNullOrderByCreatedAtDesc(pageable)
                : partners.findByVerificationStatusAndDeletedAtIsNullOrderByCreatedAtDesc(status, pageable);

        List<AdminPartnerDtos.PartnerSummaryRow> rows = result.getContent().stream()
                .map(this::toSummaryRow)
                .toList();
        return new AdminPartnerDtos.PageResponse<>(
                rows, page, size, result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public AdminPartnerDtos.PartnerDetailResponse getPartnerDetail(UUID partnerId) {
        UUID id = Objects.requireNonNull(partnerId);
        PartnerProfile profile = partners.findById(id).orElseThrow(PartnerService::partnerNotFound);
        if (profile.getDeletedAt() != null) {
            throw PartnerService.partnerNotFound();
        }
        List<AdminPartnerDtos.PartnerDocumentRow> docRows = documents
                .findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtAsc(id)
                .stream()
                .map(AdminPartnerService::toDocumentRow)
                .toList();
        return new AdminPartnerDtos.PartnerDetailResponse(
                partnerService.toPartnerMeResponse(profile),
                docRows
        );
    }

    @Transactional
    public PartnerDtos.PartnerMeResponse reviewPartner(Actor adminActor, UUID partnerId,
                                                       AdminPartnerDtos.ReviewRequest request,
                                                       String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        PartnerProfile profile = partners.lockById(Objects.requireNonNull(partnerId))
                .orElseThrow(PartnerService::partnerNotFound);
        if (profile.getDeletedAt() != null) {
            throw PartnerService.partnerNotFound();
        }

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);

        String oldState = toJson(Map.of(
                "verificationStatus", profile.getVerificationStatus().name(),
                "operationalStatus", profile.getOperationalStatus().name()
        ));

        DocumentSlot license = DocumentSlot.load(documents, partnerId, PartnerDocumentType.UAV_PILOT_LICENSE);
        DocumentSlot permit = DocumentSlot.load(documents, partnerId, PartnerDocumentType.OTHER);
        PartnerDocument licenseDoc = license.toReview();
        PartnerDocument permitDoc = permit.toReview();

        if (request.decision() == ReviewDecision.APPROVED) {
            if (licenseDoc == null) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "PILOT_LICENSE_MISSING",
                        "Đối tác chưa nộp giấy phép điều khiển drone."
                );
            }
            if (licenseDoc.getExpiryDate() != null && licenseDoc.getExpiryDate().isBefore(today)) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "LICENSE_EXPIRED",
                        "Không thể duyệt vì giấy phép điều khiển của đối tác đã hết hạn."
                );
            }
            if (profile.getBaseLat() == null || profile.getBaseLng() == null) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "SERVICE_AREA_MISSING",
                        "Không thể duyệt vì hồ sơ đối tác thiếu tọa độ khu vực phục vụ."
                );
            }

            profile.approve(admin, request.reason(), now);
            // Hướng A: Vai trò gắn cố định lúc đăng ký, không ghi đè role FARMER -> PARTNER.
            approveDocument(license, licenseDoc, admin, request.reason(), now);
            if (permitDoc != null && (permitDoc.getExpiryDate() == null || !permitDoc.getExpiryDate().isBefore(today))) {
                approveDocument(permit, permitDoc, admin, request.reason(), now);
            }

            recordAudit(admin, "PARTNER_APPROVED", "PARTNER_PROFILE", partnerId,
                    oldState,
                    toJson(Map.of("verificationStatus", "APPROVED", "operationalStatus", "ACTIVE")),
                    request.reason(), ipAddress, now);

            notifyUser(profile.getUser(), "PARTNER_APPROVED",
                    "Hồ sơ đối tác đã được duyệt",
                    "Hồ sơ bay của bạn đã được duyệt và kích hoạt (ACTIVE).",
                    "PARTNER_PROFILE", partnerId, now);
        } else {
            String reason = requireReason(request.reason(), "REJECTION_REASON_REQUIRED",
                    "Bắt buộc nhập lý do khi từ chối hồ sơ đối tác.");
            profile.reject(admin, reason, now);
            // Giấy đã được duyệt trước đó thì giữ nguyên, chỉ từ chối giấy đang chờ duyệt.
            if (licenseDoc != null && !(license.isInUse() && licenseDoc == license.current())) {
                licenseDoc.reject(admin, reason, now);
                documents.save(licenseDoc);
            }
            if (permitDoc != null && !(permit.isInUse() && permitDoc == permit.current())) {
                permitDoc.reject(admin, reason, now);
                documents.save(permitDoc);
            }

            recordAudit(admin, "PARTNER_REJECTED", "PARTNER_PROFILE", partnerId,
                    oldState,
                    toJson(Map.of("verificationStatus", "REJECTED", "reason", reason)),
                    reason, ipAddress, now);

            notifyUser(profile.getUser(), "PARTNER_REJECTED",
                    "Hồ sơ đối tác cần bổ sung / chỉnh sửa",
                    "Lý do từ chối: " + reason,
                    "PARTNER_PROFILE", partnerId, now);
        }

        partners.save(profile);
        return partnerService.toPartnerMeResponse(profile);
    }

    /** Bước 14.3 - 14.4: duyệt thì giấy mới thay giấy cũ, từ chối thì giấy cũ vẫn dùng. {@code profile} đã được khóa. */
    @Transactional
    public void reviewDocument(Actor adminActor, PartnerProfile profile, UUID documentId,
                               AdminPartnerDtos.ReviewRequest request, String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        UUID partnerId = profile.getUserId();
        DocumentSlot license = DocumentSlot.load(documents, partnerId, PartnerDocumentType.UAV_PILOT_LICENSE);
        DocumentSlot permit = DocumentSlot.load(documents, partnerId, PartnerDocumentType.OTHER);
        boolean isLicense = license.toReview() != null && license.toReview().getId().equals(documentId);
        DocumentSlot slot = isLicense ? license : permit;
        PartnerDocument doc = slot.toReview();
        if (doc == null || !doc.getId().equals(documentId)
                || doc.getReviewStatus() != DocumentReviewStatus.PENDING) {
            throw new ApiException(HttpStatus.CONFLICT, "SUBMISSION_ALREADY_REVIEWED",
                    "Giấy phép này không còn chờ duyệt. Vui lòng tải lại trang.");
        }

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);
        String name = isLicense ? "Giấy phép điều khiển" : "Giấy phép bay";
        String event = isLicense ? "PARTNER_LICENSE_" : "PARTNER_FLIGHT_PERMIT_";
        String oldState = toJson(documentState(slot.current()));
        String newNumber = Objects.requireNonNullElse(doc.getDocumentNo(), "");

        if (request.decision() == ReviewDecision.APPROVED) {
            if (doc.getExpiryDate() != null && doc.getExpiryDate().isBefore(today)) {
                throw new ApiException(HttpStatus.CONFLICT, "LICENSE_EXPIRED",
                        "Không thể duyệt vì " + name.toLowerCase(Locale.ROOT) + " đã hết hạn.");
            }
            approveDocument(slot, doc, admin, request.reason(), now);
            if (isLicense) {
                profile.resumeAfterLicenseRenewal(now);
            }
            recordAudit(admin, event + "APPROVED", "PARTNER_PROFILE", partnerId, oldState,
                    toJson(documentState(doc)), request.reason(), ipAddress, now);
            notifyUser(profile.getUser(), event + "APPROVED", name + " mới đã được duyệt",
                    name + " số " + newNumber + " đã thay cho giấy cũ.", "PARTNER_PROFILE", partnerId, now);
        } else {
            String reason = requireReason(request.reason(), "REJECTION_REASON_REQUIRED",
                    "Bắt buộc nhập lý do khi từ chối giấy phép.");
            doc.reject(admin, reason, now);
            documents.save(doc);
            recordAudit(admin, event + "REJECTED", "PARTNER_PROFILE", partnerId, oldState,
                    toJson(documentState(doc)), reason, ipAddress, now);
            notifyUser(profile.getUser(), event + "REJECTED", name + " mới bị từ chối",
                    "Lý do: " + reason, "PARTNER_PROFILE", partnerId, now);
        }
        profile.markDocumentsChanged(now);
        partners.save(profile);
    }

    private void approveDocument(DocumentSlot slot, PartnerDocument doc, User admin, String note, Instant now) {
        if (doc.getDocumentType() == PartnerDocumentType.UAV_PILOT_LICENSE) {
            requireClassCoversDrones(doc);
        }
        if (slot.current() != doc) {
            // Ghi giấy cũ xuống trước: hai giấy thường trùng số, mà mỗi số chỉ có một giấy đang dùng.
            slot.current().retire(now);
            documents.saveAndFlush(slot.current());
        }
        doc.approve(admin, note, now);
        documents.save(doc);
    }

    /** Phi công có thể đã thêm drone nặng hơn sau khi gửi giấy phép này. */
    private void requireClassCoversDrones(PartnerDocument license) {
        boolean tooHeavy = drones
                .findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(license.getPartner().getUserId()).stream()
                .filter(d -> d.getStatus() != DroneStatus.RETIRED && d.getMaxTakeoffWeightKg() != null)
                .anyMatch(d -> license.getLicenseClass() == null
                        || !license.getLicenseClass().allowsTakeoffWeightKg(d.getMaxTakeoffWeightKg()));
        if (tooHeavy) {
            throw new ApiException(HttpStatus.CONFLICT, "LICENSE_CLASS_INSUFFICIENT",
                    "Không thể duyệt vì phi công đang có drone từ 2 kg trở lên, vượt hạng của giấy phép này.");
        }
    }

    private static Map<String, String> documentState(PartnerDocument doc) {
        return Map.of(
                "documentNo", Objects.requireNonNullElse(doc.getDocumentNo(), ""),
                "expiryDate", String.valueOf(doc.getExpiryDate()),
                "reviewStatus", doc.getReviewStatus().name());
    }

    @Transactional
    public PartnerDtos.DroneResponse reviewDrone(Actor adminActor, UUID droneId,
                                                 AdminPartnerDtos.ReviewRequest request,
                                                 String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        Drone drone = drones.lockById(Objects.requireNonNull(droneId)).orElseThrow(PartnerService::droneNotFound);

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);

        String oldState = toJson(Map.of(
                "reviewStatus", drone.getReviewStatus().name(),
                "status", drone.getStatus().name()
        ));

        if (request.decision() == ReviewDecision.APPROVED) {
            if (drone.getRegistrationExpiryDate() != null && drone.getRegistrationExpiryDate().isBefore(today)) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "REGISTRATION_EXPIRED",
                        "Không thể duyệt drone vì giấy chứng nhận đăng ký đã hết hạn."
                );
            }
            drone.approve(admin, request.reason(), now);
            applyDroneApprovalCrops(drone, request.rejectedCrops(), now);

            recordAudit(admin, "DRONE_APPROVED", "DRONE", drone.getId(),
                    oldState,
                    toJson(Map.of("reviewStatus", "APPROVED", "status", "ACTIVE")),
                    request.reason(), ipAddress, now);

            notifyUser(drone.getPartner().getUser(), "DRONE_APPROVED",
                    "Drone đã được duyệt",
                    "Drone " + drone.getBrand() + " " + drone.getModelName()
                            + " (" + drone.getSerialNumber() + ") đã được duyệt hoạt động.",
                    "DRONE", drone.getId(), now);
        } else {
            String reason = requireReason(request.reason(), "REJECTION_REASON_REQUIRED",
                    "Bắt buộc nhập lý do khi từ chối hồ sơ drone.");
            drone.reject(admin, reason, now);
            syncPendingCropsOnDroneReview(drone, "DOC_REJECTED", reason, now);

            recordAudit(admin, "DRONE_REJECTED", "DRONE", drone.getId(),
                    oldState,
                    toJson(Map.of("reviewStatus", "REJECTED", "reason", reason)),
                    reason, ipAddress, now);

            notifyUser(drone.getPartner().getUser(), "DRONE_REJECTED",
                    "Hồ sơ drone bị từ chối",
                    "Drone " + drone.getModelName() + " (" + drone.getSerialNumber() + "): " + reason,
                    "DRONE", drone.getId(), now);
        }

        drones.save(drone);
        return partnerService.toDroneResponseLive(drone, today);
    }

    @Transactional
    public PartnerDtos.DroneResponse reviewDroneRegistration(Actor adminActor, UUID droneId,
                                                             AdminPartnerDtos.ReviewRequest request,
                                                             String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        Drone drone = drones.lockById(Objects.requireNonNull(droneId)).orElseThrow(PartnerService::droneNotFound);

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);

        PartnerDtos.PendingRegistrationResponse pending = PartnerService.parsePendingRegistration(drone.getModules());
        if (pending == null || !"SUBMITTED".equals(pending.state())) {
            throw new ApiException(
                    HttpStatus.NOT_FOUND,
                    "PENDING_REGISTRATION_NOT_FOUND",
                    "Drone không có giấy chứng nhận đăng ký mới nào đang chờ duyệt."
            );
        }

        List<PartnerDtos.CropCapabilityResponse> existingCrops = PartnerService.parseCropCapabilities(drone.getModules());
        if (request.decision() == ReviewDecision.APPROVED) {
            if (pending.registrationExpiryDate() != null && pending.registrationExpiryDate().isBefore(today)) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "REGISTRATION_EXPIRED",
                        "Không thể duyệt vì giấy chứng nhận đăng ký mới đã hết hạn."
                );
            }
            String clearedModules = PartnerService.buildSprayingModulesJson(
                    drone.getTankCapacityL(),
                    drone.getSwathWidthM(),
                    drone.getProductivityHaPerHour(),
                    existingCrops,
                    null
            );
            drone.applyRenewedRegistration(
                    pending.registrationNo(),
                    pending.registrationExpiryDate(),
                    pending.registrationDocKey(),
                    clearedModules,
                    now
            );
            drones.save(drone);

            recordAudit(admin, "DRONE_REGISTRATION_APPROVED", "DRONE", drone.getId(),
                    toJson(Map.of("registrationNo", pending.registrationNo(), "state", "SUBMITTED")),
                    toJson(Map.of("registrationNo", pending.registrationNo(), "status", drone.getStatus().name())),
                    request.reason(), ipAddress, now);

            notifyUser(drone.getPartner().getUser(), "DRONE_REGISTRATION_APPROVED",
                    "Giấy đăng ký drone mới đã được duyệt",
                    "Giấy chứng nhận đăng ký mới của drone " + drone.getModelName()
                            + " đã được áp dụng. Drone sẵn sàng nhận đơn.",
                    "DRONE", drone.getId(), now);
        } else {
            String reason = requireReason(request.reason(), "REJECTION_REASON_REQUIRED",
                    "Bắt buộc nhập lý do khi từ chối giấy đăng ký gia hạn.");
            PartnerDtos.PendingRegistrationResponse rejectedPending = new PartnerDtos.PendingRegistrationResponse(
                    pending.registrationNo(),
                    pending.registrationExpiryDate(),
                    pending.registrationDocKey(),
                    "DOC_REJECTED",
                    reason
            );
            drone.updateModules(
                    PartnerService.buildSprayingModulesJson(
                            drone.getTankCapacityL(),
                            drone.getSwathWidthM(),
                            drone.getProductivityHaPerHour(),
                            existingCrops,
                            rejectedPending
                    ),
                    now
            );
            drones.save(drone);

            recordAudit(admin, "DRONE_REGISTRATION_REJECTED", "DRONE", drone.getId(),
                    toJson(Map.of("registrationNo", pending.registrationNo(), "state", "SUBMITTED")),
                    toJson(Map.of("registrationNo", pending.registrationNo(), "state", "DOC_REJECTED", "reason", reason)),
                    reason, ipAddress, now);

            notifyUser(drone.getPartner().getUser(), "DRONE_REGISTRATION_REJECTED",
                    "Giấy đăng ký drone mới bị từ chối",
                    "Drone " + drone.getModelName() + ": " + reason,
                    "DRONE", drone.getId(), now);
        }

        return partnerService.toDroneResponseLive(drone, today);
    }

    private void applyDroneApprovalCrops(Drone drone, List<AdminPartnerDtos.CropRejection> rejectedCrops, Instant now) {
        List<PartnerDtos.CropCapabilityResponse> existing = PartnerService.parseCropCapabilities(drone.getModules());
        if (existing.isEmpty()) {
            return;
        }
        Map<DroneCropType, String> rejectReasons = new java.util.EnumMap<>(DroneCropType.class);
        if (rejectedCrops != null) {
            for (var item : rejectedCrops) {
                if (item == null || item.cropType() == null) continue;
                String r = requireReason(item.reason(), "REJECTION_REASON_REQUIRED",
                        "Mỗi loại cây bị bỏ tick đều phải nhập lý do.");
                rejectReasons.put(item.cropType(), r);
            }
        }
        List<PartnerDtos.CropCapabilityResponse> updated = new java.util.ArrayList<>(existing.size());
        int approvedCount = 0;
        for (var c : existing) {
            if (rejectReasons.containsKey(c.cropType())) {
                updated.add(new PartnerDtos.CropCapabilityResponse(
                        c.cropType(), c.swathWidthM(), c.productivityHaPerHour(),
                        "DOC_REJECTED", rejectReasons.get(c.cropType())));
            } else if ("SUBMITTED".equals(c.state()) || "APPROVED".equals(c.state())) {
                updated.add(new PartnerDtos.CropCapabilityResponse(
                        c.cropType(), c.swathWidthM(), c.productivityHaPerHour(), "APPROVED", null));
                approvedCount++;
            } else {
                updated.add(c);
            }
        }
        if (approvedCount == 0) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "NO_APPROVED_CROPS_REMAINING",
                    "Không thể duyệt drone khi đã bỏ tick tất cả cây trồng. Hãy chọn Từ chối drone."
            );
        }
        PartnerDtos.PendingRegistrationResponse pendingReg = PartnerService.parsePendingRegistration(drone.getModules());
        drone.updateModules(
                PartnerService.buildSprayingModulesJson(
                        drone.getTankCapacityL(),
                        drone.getSwathWidthM(),
                        drone.getProductivityHaPerHour(),
                        updated,
                        pendingReg
                ),
                now
        );
    }

    @Transactional
    public PartnerDtos.DroneResponse reviewDroneCrop(Actor adminActor, UUID droneId, DroneCropType cropType,
                                                     AdminPartnerDtos.ReviewRequest request,
                                                     String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        Drone drone = drones.lockById(Objects.requireNonNull(droneId)).orElseThrow(PartnerService::droneNotFound);
        DroneCropType targetCrop = Objects.requireNonNull(cropType);

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);

        List<PartnerDtos.CropCapabilityResponse> existing = PartnerService.parseCropCapabilities(drone.getModules());
        PartnerDtos.CropCapabilityResponse current = existing.stream()
                .filter(c -> c.cropType() == targetCrop)
                .findFirst()
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND,
                        "DRONE_CROP_NOT_FOUND",
                        "Drone chưa khai báo khả năng phun cho loại cây này."
                ));

        String newState;
        String newNote;
        String auditAction;
        if (request.decision() == ReviewDecision.APPROVED) {
            newState = "APPROVED";
            newNote = request.reason() == null || request.reason().isBlank() ? null : request.reason().strip();
            auditAction = "DRONE_CROP_APPROVED";
        } else {
            newState = "DOC_REJECTED";
            newNote = requireReason(request.reason(), "REJECTION_REASON_REQUIRED",
                    "Bắt buộc nhập lý do khi từ chối khả năng phun theo loại cây.");
            auditAction = "DRONE_CROP_REJECTED";
        }

        List<PartnerDtos.CropCapabilityResponse> updated = existing.stream()
                .map(c -> c.cropType() == targetCrop
                        ? new PartnerDtos.CropCapabilityResponse(
                        c.cropType(), c.swathWidthM(), c.productivityHaPerHour(), newState, newNote)
                        : c)
                .toList();

        PartnerDtos.PendingRegistrationResponse pendingReg = PartnerService.parsePendingRegistration(drone.getModules());
        drone.updateModules(
                PartnerService.buildSprayingModulesJson(
                        drone.getTankCapacityL(),
                        drone.getSwathWidthM(),
                        drone.getProductivityHaPerHour(),
                        updated,
                        pendingReg
                ),
                now
        );
        drones.save(drone);

        recordAudit(admin, auditAction, "DRONE", drone.getId(),
                toJson(Map.of("cropType", targetCrop.name(), "state", current.state())),
                toJson(Map.of("cropType", targetCrop.name(), "state", newState,
                        "reason", newNote == null ? "" : newNote)),
                newNote, ipAddress, now);

        notifyUser(drone.getPartner().getUser(), auditAction,
                request.decision() == ReviewDecision.APPROVED
                        ? "Đã duyệt cây trồng phun được"
                        : "Từ chối cây trồng phun được",
                request.decision() == ReviewDecision.APPROVED
                        ? "Drone " + drone.getModelName() + " đã được duyệt phun cây " + targetCrop.name() + "."
                        : "Drone " + drone.getModelName() + " không được duyệt phun cây " + targetCrop.name()
                        + ": " + newNote,
                "DRONE", drone.getId(), now);

        return partnerService.toDroneResponseLive(drone, today);
    }

    private void syncPendingCropsOnDroneReview(Drone drone, String targetState, String note, Instant now) {
        List<PartnerDtos.CropCapabilityResponse> existing = PartnerService.parseCropCapabilities(drone.getModules());
        if (existing.isEmpty()) {
            return;
        }
        boolean changed = false;
        List<PartnerDtos.CropCapabilityResponse> updated = new java.util.ArrayList<>(existing.size());
        for (var c : existing) {
            if ("SUBMITTED".equals(c.state())) {
                updated.add(new PartnerDtos.CropCapabilityResponse(
                        c.cropType(), c.swathWidthM(), c.productivityHaPerHour(), targetState, note));
                changed = true;
            } else {
                updated.add(c);
            }
        }
        if (changed) {
            drone.updateModules(
                    PartnerService.buildSprayingModulesJson(
                            drone.getTankCapacityL(),
                            drone.getSwathWidthM(),
                            drone.getProductivityHaPerHour(),
                            updated
                    ),
                    now
            );
        }
    }

    @Transactional
    public PartnerDtos.PartnerMeResponse updateOperationalStatus(
            Actor adminActor, UUID partnerId,
            AdminPartnerDtos.UpdateOperationalStatusRequest request, String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        PartnerProfile profile = partners.lockById(Objects.requireNonNull(partnerId))
                .orElseThrow(PartnerService::partnerNotFound);
        if (profile.getDeletedAt() != null) {
            throw PartnerService.partnerNotFound();
        }

        Instant now = clock.instant();
        String oldState = toJson(Map.of("operationalStatus", profile.getOperationalStatus().name()));

        if (request.operationalStatus() == OperationalStatus.SUSPENDED) {
            String reason = requireReason(request.reason(), "SUSPENSION_REASON_REQUIRED",
                    "Bắt buộc nhập lý do khi tạm khóa đối tác.");
            profile.suspend(SuspensionReason.ADMIN, reason, now);

            recordAudit(admin, "PARTNER_SUSPENDED", "PARTNER_PROFILE", partnerId,
                    oldState,
                    toJson(Map.of("operationalStatus", "SUSPENDED", "reason", reason)),
                    reason, ipAddress, now);

            notifyUser(profile.getUser(), "PARTNER_SUSPENDED",
                    "Tài khoản đối tác bị tạm ngưng nhận đơn",
                    "Lý do: " + reason,
                    "PARTNER_PROFILE", partnerId, now);
        } else {
            profile.reactivate(request.reason(), now);

            recordAudit(admin, "PARTNER_REACTIVATED", "PARTNER_PROFILE", partnerId,
                    oldState,
                    toJson(Map.of("operationalStatus", request.operationalStatus().name())),
                    request.reason(), ipAddress, now);

            notifyUser(profile.getUser(), "PARTNER_REACTIVATED",
                    "Tài khoản đối tác đã được mở lại",
                    "Bạn có thể tiếp tục nhận đơn khi đủ điều kiện pháp lý.",
                    "PARTNER_PROFILE", partnerId, now);
        }

        partners.save(profile);
        return partnerService.toPartnerMeResponse(profile);
    }

    public ObjectStorage.StoredObject readPrivateDocument(String storageKey) {
        String key = storageKey == null ? null : storageKey.strip();
        if (!StorageKeys.isKycKey(key)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DOCUMENT_KEY", "Mã lưu trữ tài liệu không hợp lệ.");
        }
        return storage.get(ObjectStorage.Visibility.PRIVATE, key)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND, "DOCUMENT_NOT_FOUND", "Không tìm thấy tệp tài liệu trên kho lưu trữ."));
    }

    private AdminPartnerDtos.PartnerSummaryRow toSummaryRow(PartnerProfile profile) {
        UUID partnerId = profile.getUserId();
        PartnerDocument licenseDoc =
                DocumentSlot.load(documents, partnerId, PartnerDocumentType.UAV_PILOT_LICENSE).current();
        List<Drone> partnerDrones = drones.findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(partnerId);
        int approvedCount = (int) partnerDrones.stream()
                .filter(d -> d.getReviewStatus() == VerificationStatus.APPROVED && d.getStatus() == DroneStatus.ACTIVE)
                .count();

        return new AdminPartnerDtos.PartnerSummaryRow(
                partnerId,
                profile.getDisplayName(),
                profile.getContactPhone(),
                profile.getDateOfBirth(),
                profile.getProvince(),
                profile.getVerificationStatus(),
                profile.getOperationalStatus(),
                PartnerService.partnerStateLabel(profile),
                licenseDoc == null ? null : licenseDoc.getDocumentNo(),
                licenseDoc == null ? null : licenseDoc.getLicenseClass(),
                licenseDoc == null ? null : licenseDoc.getExpiryDate(),
                partnerDrones.size(),
                approvedCount,
                profile.getCreatedAt(),
                profile.getVerifiedAt()
        );
    }

    private static AdminPartnerDtos.PartnerDocumentRow toDocumentRow(PartnerDocument doc) {
        return new AdminPartnerDtos.PartnerDocumentRow(
                doc.getId(),
                doc.getDocumentType(),
                doc.getDocumentNo(),
                doc.getLicenseClass(),
                doc.getIssuingAuthority(),
                doc.getIssuedDate(),
                doc.getExpiryDate(),
                doc.getStorageKey(),
                doc.getReviewStatus(),
                doc.getReviewNote(),
                doc.getReviewedAt(),
                doc.getCreatedAt()
        );
    }

    private static String requireReason(String reason, String code, String message) {
        if (reason == null || reason.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, code, message);
        }
        return reason.strip();
    }

    private void recordAudit(User admin, String action, String entityType, UUID entityId,
                             String oldData, String newData, String note, String ipAddress, Instant now) {
        auditLogs.save(new AuditLog(
                admin,
                ActorType.ADMIN,
                action,
                entityType,
                entityId,
                oldData,
                newData,
                note == null || note.isBlank() ? null : note.strip(),
                ipAddress,
                now
        ));
    }

    private void notifyUser(User user, String type, String title, String body,
                            String refType, UUID refId, Instant now) {
        if (user == null) {
            return;
        }
        notifications.save(new Notification(
                user,
                type,
                title,
                body,
                refType,
                refId,
                PushStatus.NONE,
                now
        ));
    }

    private String toJson(Object data) {
        try {
            return json.writeValueAsString(data);
        } catch (JsonProcessingException ex) {
            return "{}";
        }
    }
}
