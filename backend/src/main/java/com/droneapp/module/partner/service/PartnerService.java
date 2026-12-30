package com.droneapp.module.partner.service;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.partner.dto.PartnerDtos;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerDocument;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.DocumentReviewStatus;
import com.droneapp.module.partner.enums.DroneCropType;
import com.droneapp.module.partner.enums.DroneStatus;
import com.droneapp.module.partner.enums.LicenseClass;
import com.droneapp.module.partner.enums.OperationalStatus;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import com.droneapp.module.partner.enums.PartnerType;
import com.droneapp.module.partner.enums.VerificationStatus;
import com.droneapp.module.partner.repository.DroneRepository;
import com.droneapp.module.partner.repository.PartnerDocumentRepository;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import com.droneapp.shared.util.Actor;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Service
public class PartnerService {
    public static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    public static final int EXPIRY_WARNING_DAYS = 30;
    private static final int MIN_PILOT_AGE_YEARS = 18;
    private static final ObjectMapper STATIC_JSON = new ObjectMapper();

    private final UserRepository users;
    private final PartnerProfileRepository partners;
    private final PartnerDocumentRepository documents;
    private final DroneRepository drones;
    private final ObjectStorage storage;
    private final ObjectMapper json;
    private final Clock clock;

    public PartnerService(UserRepository users, PartnerProfileRepository partners,
                          PartnerDocumentRepository documents, DroneRepository drones,
                          ObjectStorage storage, ObjectMapper json, Clock clock) {
        this.users = users;
        this.partners = partners;
        this.documents = documents;
        this.drones = drones;
        this.storage = storage;
        this.json = json;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PartnerDtos.PartnerMeResponse getMyProfile(Actor actor) {
        UUID userId = Objects.requireNonNull(actor.userId());
        var user = users.findById(userId).orElseThrow(UserService::notFound);
        var profileOpt = partners.findById(userId);
        if (profileOpt.isEmpty() || profileOpt.get().getDeletedAt() != null) {
            return new PartnerDtos.PartnerMeResponse(
                    false,
                    user.getId(),
                    user.getFullName(),
                    user.getPhone(),
                    null,
                    null,
                    null,
                    null,
                    null,
                    user.getProvince(),
                    user.getAddressText(),
                    null,
                    null,
                    "UNREGISTERED",
                    null,
                    null,
                    false,
                    null,
                    null,
                    List.of(),
                    List.of()
            );
        }
        return toPartnerMeResponse(profileOpt.get());
    }

    @Transactional
    public PartnerDtos.PartnerMeResponse submitFlightProfile(Actor actor,
                                                             PartnerDtos.SubmitFlightProfileRequest request) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.lockById(userId).orElseThrow(UserService::notFound);
        ensureActiveNonAdmin(user);
        if (!user.isKycApproved()) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "KYC_REQUIRED",
                    "Bạn cần hoàn tất và được duyệt xác thực danh tính KYC (CCCD & ảnh chân dung) trước khi đăng ký đối tác."
            );
        }

        validatePartnerCccdConsistency(user, request.idNumber());

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, VN_ZONE);

        validateFlightProfileInput(userId, request, today);

        PartnerProfile profile = partners.lockById(userId).orElse(null);
        if (profile == null) {
            profile = new PartnerProfile(
                    user,
                    PartnerType.INDIVIDUAL,
                    request.displayName(),
                    request.contactPhone(),
                    now
            );
        } else {
            // Nếu đã khai báo drone >= 2 kg thì không cho phép hạ hạng bằng xuống dưới 2 kg.
            var existingDrones = drones.findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(userId);
            boolean hasHeavyDrone = existingDrones.stream()
                    .filter(d -> d.getStatus() != DroneStatus.RETIRED)
                    .anyMatch(d -> !request.licenseClass().allowsTakeoffWeightKg(d.getMaxTakeoffWeightKg()));
            if (hasHeavyDrone) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "LICENSE_CLASS_INSUFFICIENT",
                        "Bạn đang có drone từ 2 kg trở lên nên giấy phép phải thuộc hạng điều khiển bằng thiết bị."
                );
            }
        }

        String resolvedServiceAreaGeoJson = resolveServiceAreaGeoJson(
                request.baseLat(),
                request.baseLng(),
                request.serviceRadiusKm(),
                request.serviceAreaGeojson()
        );

        profile.submitFlightProfile(
                request.displayName(),
                request.contactPhone(),
                request.dateOfBirth(),
                request.baseLat(),
                request.baseLng(),
                request.serviceRadiusKm(),
                resolvedServiceAreaGeoJson,
                request.province(),
                request.addressText(),
                now
        );
        partners.save(profile);

        // Giữ nguyên role FARMER khi mới nộp hồ sơ bay; chỉ nâng lên PARTNER khi Admin duyệt hồ sơ.

        PartnerDocument licenseDoc = documents
                .findFirstByPartnerUserIdAndDocumentTypeAndDeletedAtIsNullOrderByCreatedAtDesc(
                        userId, PartnerDocumentType.UAV_PILOT_LICENSE)
                .orElse(null);
        if (licenseDoc == null) {
            licenseDoc = new PartnerDocument(
                    profile,
                    user,
                    PartnerDocumentType.UAV_PILOT_LICENSE,
                    request.licenseNo(),
                    request.licenseClass(),
                    request.issuingAuthority(),
                    request.licenseIssuedDate(),
                    request.licenseExpiryDate(),
                    request.licenseStorageKey(),
                    now
            );
        } else {
            licenseDoc.resubmit(
                    request.licenseNo(),
                    request.licenseClass(),
                    request.issuingAuthority(),
                    request.licenseIssuedDate(),
                    request.licenseExpiryDate(),
                    request.licenseStorageKey(),
                    now
            );
        }
        documents.save(licenseDoc);

        if (hasFlightPermitFields(request)) {
            PartnerDocument permitDoc = documents
                    .findFirstByPartnerUserIdAndDocumentTypeAndDeletedAtIsNullOrderByCreatedAtDesc(
                            userId, PartnerDocumentType.OTHER)
                    .orElse(null);
            if (permitDoc == null) {
                permitDoc = new PartnerDocument(
                        profile,
                        user,
                        PartnerDocumentType.OTHER,
                        request.flightPermitNo(),
                        null,
                        null,
                        null,
                        request.flightPermitExpiryDate(),
                        request.flightPermitStorageKey(),
                        now
                );
            } else {
                permitDoc.resubmit(
                        request.flightPermitNo(),
                        null,
                        null,
                        null,
                        request.flightPermitExpiryDate(),
                        request.flightPermitStorageKey(),
                        now
                );
            }
            documents.save(permitDoc);
        }

        return toPartnerMeResponse(profile);
    }

    @Transactional(readOnly = true)
    public List<PartnerDtos.DroneResponse> listMyDrones(Actor actor) {
        UUID userId = Objects.requireNonNull(actor.userId());
        if (partners.findById(userId).filter(p -> p.getDeletedAt() == null).isEmpty()) {
            return List.of();
        }
        LocalDate today = currentDate();
        return drones.findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(userId).stream()
                .map(d -> toDroneResponse(d, today))
                .toList();
    }

    @Transactional(readOnly = true)
    public PartnerDtos.DroneResponse getMyDrone(Actor actor, UUID droneId) {
        UUID userId = Objects.requireNonNull(actor.userId());
        requireRegisteredPartner(userId);
        Drone drone = drones.findById(Objects.requireNonNull(droneId))
                .filter(d -> d.getDeletedAt() == null)
                .orElseThrow(PartnerService::droneNotFound);
        if (!drone.getPartner().getUserId().equals(userId)) {
            throw forbiddenDroneAccess();
        }
        return toDroneResponse(drone, currentDate());
    }

    @Transactional
    public PartnerDtos.DroneResponse addDrone(Actor actor, PartnerDtos.SubmitDroneRequest request) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.lockById(userId).orElseThrow(UserService::notFound);
        ensureActiveNonAdmin(user);

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, VN_ZONE);

        // Tạm thời cho phép thêm drone để test khi chưa nộp hồ sơ bay (tự tạo hồ sơ đối tác khung)
        PartnerProfile profile = partners.lockById(userId).orElseGet(() -> {
            String displayName = (user.getFullName() != null && !user.getFullName().isBlank())
                    ? user.getFullName().strip()
                    : "Đối tác bay";
            String phone = (user.getPhone() != null && !user.getPhone().isBlank())
                    ? user.getPhone().strip()
                    : "+84000000000";
            PartnerProfile created = new PartnerProfile(user, PartnerType.INDIVIDUAL, displayName, phone, now);
            return partners.save(created);
        });
        PartnerDocument licenseDoc = documents
                .findFirstByPartnerUserIdAndDocumentTypeAndDeletedAtIsNullOrderByCreatedAtDesc(
                        userId, PartnerDocumentType.UAV_PILOT_LICENSE)
                .orElse(null);

        validateDroneInput(userId, null, licenseDoc, request, today);

        Drone drone = new Drone(profile, request.brand(), request.modelName(), request.serialNumber(), now);
        drone.submitSpecs(
                request.brand(),
                request.modelName(),
                request.serialNumber(),
                request.registrationNo(),
                request.registrationExpiryDate(),
                request.registrationDocKey(),
                request.nickname(),
                request.maxTakeoffWeightKg(),
                request.tankCapacityL(),
                request.swathWidthM(),
                request.productivityHaPerHour(),
                request.imageUrl(),
                buildSprayingModulesJson(request),
                now
        );
        drones.save(drone);
        return toDroneResponse(drone, today);
    }

    @Transactional
    public PartnerDtos.DroneResponse updateDrone(Actor actor, UUID droneId, PartnerDtos.SubmitDroneRequest request) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.lockById(userId).orElseThrow(UserService::notFound);
        ensureActiveNonAdmin(user);

        partners.lockById(userId).orElseThrow(PartnerService::partnerProfileRequired);
        PartnerDocument licenseDoc = documents
                .findFirstByPartnerUserIdAndDocumentTypeAndDeletedAtIsNullOrderByCreatedAtDesc(
                        userId, PartnerDocumentType.UAV_PILOT_LICENSE)
                .orElse(null);

        Drone drone = drones.lockById(Objects.requireNonNull(droneId))
                .filter(d -> d.getDeletedAt() == null)
                .orElseThrow(PartnerService::droneNotFound);
        if (!drone.getPartner().getUserId().equals(userId)) {
            throw forbiddenDroneAccess();
        }

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, VN_ZONE);

        validateDroneInput(userId, droneId, licenseDoc, request, today);

        drone.submitSpecs(
                request.brand(),
                request.modelName(),
                request.serialNumber(),
                request.registrationNo(),
                request.registrationExpiryDate(),
                request.registrationDocKey(),
                request.nickname(),
                request.maxTakeoffWeightKg(),
                request.tankCapacityL(),
                request.swathWidthM(),
                request.productivityHaPerHour(),
                request.imageUrl(),
                buildSprayingModulesJson(request),
                now
        );
        drones.save(drone);
        return toDroneResponse(drone, today);
    }

    public PartnerDtos.PartnerMeResponse toPartnerMeResponse(PartnerProfile profile) {
        LocalDate today = currentDate();
        UUID partnerId = profile.getUserId();

        PartnerDocument licenseDoc = documents
                .findFirstByPartnerUserIdAndDocumentTypeAndDeletedAtIsNullOrderByCreatedAtDesc(
                        partnerId, PartnerDocumentType.UAV_PILOT_LICENSE)
                .orElse(null);
        PartnerDtos.LicenseInfoResponse licenseDto = licenseDoc == null ? null : toLicenseResponse(licenseDoc, today);

        PartnerDocument permitDoc = documents
                .findFirstByPartnerUserIdAndDocumentTypeAndDeletedAtIsNullOrderByCreatedAtDesc(
                        partnerId, PartnerDocumentType.OTHER)
                .orElse(null);
        PartnerDtos.FlightPermitInfoResponse permitDto = permitDoc == null ? null : toFlightPermitResponse(permitDoc, today);

        List<PartnerDtos.DroneResponse> droneDtos = drones
                .findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(partnerId)
                .stream()
                .map(d -> toDroneResponse(d, today))
                .toList();

        List<String> warnings = new ArrayList<>();
        if (licenseDto != null) {
            if (licenseDto.expired()) {
                warnings.add("Giấy phép điều khiển drone đã hết hạn vào ngày " + licenseDto.expiryDate() + ".");
            } else if (licenseDto.expiringSoon()) {
                warnings.add("Giấy phép điều khiển drone sẽ hết hạn sau " + licenseDto.daysUntilExpiry() + " ngày.");
            }
        }
        if (permitDto != null) {
            if (permitDto.expired()) {
                warnings.add("Giấy phép bay đã hết hạn vào ngày " + permitDto.expiryDate() + ".");
            } else if (permitDto.expiringSoon()) {
                warnings.add("Giấy phép bay sẽ hết hạn sau " + permitDto.daysUntilExpiry() + " ngày.");
            }
        }
        for (var d : droneDtos) {
            if (d.expired()) {
                warnings.add("Giấy đăng ký drone " + d.modelName() + " (" + d.serialNumber() + ") đã hết hạn.");
            } else if (d.expiringSoon()) {
                warnings.add("Giấy đăng ký drone " + d.modelName() + " (" + d.serialNumber()
                        + ") sẽ hết hạn sau " + d.daysUntilExpiry() + " ngày.");
            }
        }

        boolean licenseValid = licenseDto != null
                && !licenseDto.expired()
                && licenseDto.reviewStatus() != DocumentReviewStatus.REJECTED
                && licenseDto.reviewStatus() != DocumentReviewStatus.EXPIRED;
        boolean hasApprovedActiveDrone = droneDtos.stream()
                .anyMatch(d -> d.reviewStatus() == VerificationStatus.APPROVED
                        && d.status() == DroneStatus.ACTIVE
                        && !d.expired());
        boolean eligible = profile.getVerificationStatus() == VerificationStatus.APPROVED
                && profile.getOperationalStatus() == OperationalStatus.ACTIVE
                && licenseValid
                && hasApprovedActiveDrone;

        String effectiveServiceAreaGeoJson = resolveServiceAreaGeoJson(
                profile.getBaseLat(),
                profile.getBaseLng(),
                profile.getServiceRadiusKm(),
                profile.getServiceAreaGeojson()
        );

        return new PartnerDtos.PartnerMeResponse(
                true,
                partnerId,
                profile.getDisplayName(),
                profile.getContactPhone(),
                profile.getDateOfBirth(),
                profile.getBaseLat(),
                profile.getBaseLng(),
                profile.getServiceRadiusKm(),
                effectiveServiceAreaGeoJson,
                profile.getProvince(),
                profile.getAddressText(),
                profile.getVerificationStatus(),
                profile.getOperationalStatus(),
                partnerStateLabel(profile),
                profile.getVerificationNote(),
                profile.getVerifiedAt(),
                eligible,
                licenseDto,
                permitDto,
                droneDtos,
                warnings
        );
    }

    public static PartnerDtos.LicenseInfoResponse toLicenseResponse(PartnerDocument doc, LocalDate today) {
        LocalDate expiry = doc.getExpiryDate();
        long days = expiry == null ? Long.MAX_VALUE : ChronoUnit.DAYS.between(today, expiry);
        boolean expired = (expiry != null && expiry.isBefore(today)) || doc.getReviewStatus() == DocumentReviewStatus.EXPIRED;
        boolean expiringSoon = !expired && expiry != null && days <= EXPIRY_WARNING_DAYS;
        return new PartnerDtos.LicenseInfoResponse(
                doc.getId(),
                doc.getDocumentNo(),
                doc.getLicenseClass(),
                doc.getIssuingAuthority(),
                doc.getIssuedDate(),
                expiry,
                doc.getStorageKey(),
                doc.getReviewStatus(),
                doc.getReviewNote(),
                expiringSoon,
                expired,
                expiry == null ? -1 : days
        );
    }

    public static PartnerDtos.FlightPermitInfoResponse toFlightPermitResponse(PartnerDocument doc, LocalDate today) {
        LocalDate expiry = doc.getExpiryDate();
        long days = expiry == null ? Long.MAX_VALUE : ChronoUnit.DAYS.between(today, expiry);
        boolean expired = (expiry != null && expiry.isBefore(today)) || doc.getReviewStatus() == DocumentReviewStatus.EXPIRED;
        boolean expiringSoon = !expired && expiry != null && days <= EXPIRY_WARNING_DAYS;
        return new PartnerDtos.FlightPermitInfoResponse(
                doc.getId(),
                doc.getDocumentNo(),
                expiry,
                doc.getStorageKey(),
                doc.getReviewStatus(),
                doc.getReviewNote(),
                expiringSoon,
                expired,
                expiry == null ? -1 : days
        );
    }

    public static PartnerDtos.DroneResponse toDroneResponse(Drone drone, LocalDate today) {
        LocalDate expiry = drone.getRegistrationExpiryDate();
        long days = expiry == null ? Long.MAX_VALUE : ChronoUnit.DAYS.between(today, expiry);
        boolean expired = expiry != null && expiry.isBefore(today);
        boolean expiringSoon = !expired && expiry != null && days <= EXPIRY_WARNING_DAYS;
        return new PartnerDtos.DroneResponse(
                drone.getId(),
                drone.getBrand(),
                drone.getModelName(),
                drone.getSerialNumber(),
                drone.getRegistrationNo(),
                expiry,
                drone.getRegistrationDocKey(),
                drone.getNickname(),
                drone.getMaxTakeoffWeightKg(),
                drone.getTankCapacityL(),
                drone.getSwathWidthM(),
                drone.getProductivityHaPerHour(),
                drone.getImageUrl(),
                parseCropCapabilities(drone.getModules()),
                drone.getStatus(),
                drone.getReviewStatus(),
                droneStateLabel(drone),
                drone.getReviewNote(),
                drone.getReviewedAt(),
                expiringSoon,
                expired,
                expiry == null ? -1 : days,
                drone.getCreatedAt(),
                drone.getUpdatedAt()
        );
    }

    public static String partnerStateLabel(PartnerProfile profile) {
        if (profile.getOperationalStatus() == OperationalStatus.SUSPENDED) {
            return "SUSPENDED";
        }
        return switch (profile.getVerificationStatus()) {
            case APPROVED -> "ACTIVE";
            case REJECTED -> "DOC_REJECTED";
            case PENDING -> "SUBMITTED";
        };
    }

    public static String droneStateLabel(Drone drone) {
        if (drone.getStatus() == DroneStatus.INACTIVE) {
            return "INACTIVE";
        }
        return switch (drone.getReviewStatus()) {
            case APPROVED -> "APPROVED";
            case REJECTED -> "DOC_REJECTED";
            case PENDING -> "SUBMITTED";
        };
    }

    private void validatePartnerCccdConsistency(User user, String submittedIdNumber) {
        String verifiedId = user.getKycIdNumber() == null ? null : user.getKycIdNumber().strip();
        String incomingId = submittedIdNumber == null || submittedIdNumber.isBlank()
                ? null
                : submittedIdNumber.strip();

        if (incomingId != null && verifiedId != null && !verifiedId.equalsIgnoreCase(incomingId)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "KYC_ID_NUMBER_MISMATCH",
                    "Số CCCD không khớp với hồ sơ KYC đã được duyệt của tài khoản."
            );
        }

        String effectiveId = verifiedId != null ? verifiedId : incomingId;
        if (effectiveId != null && users.existsByKycIdNumberIgnoreCaseAndRoleAndIdNotAndDeletedAtIsNullAndKycStatusIn(
                effectiveId, user.getRole(), user.getId(), UserService.LOCKED_ID_NUMBER_STATUSES)) {
            String dupMsg = UserService.duplicateCccdMessageForRole(user.getRole());
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "DUPLICATE_ID_NUMBER",
                    dupMsg,
                    Map.of("idNumber", dupMsg)
            );
        }
    }

    private void validateFlightProfileInput(UUID userId, PartnerDtos.SubmitFlightProfileRequest req, LocalDate today) {
        if (req.dateOfBirth().isAfter(today.minusYears(MIN_PILOT_AGE_YEARS))) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "UNDERAGE_PILOT",
                    "Đối tác phải đủ 18 tuổi trở lên để đăng ký hồ sơ bay."
            );
        }
        if (!req.licenseExpiryDate().isAfter(today)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "LICENSE_EXPIRED",
                    "Giấy phép điều khiển drone phải còn thời hạn hiệu lực."
            );
        }
        if (req.licenseIssuedDate() != null) {
            if (req.licenseIssuedDate().isAfter(today)) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "INVALID_LICENSE_ISSUED_DATE",
                        "Ngày cấp giấy phép không được lớn hơn ngày hiện tại."
                );
            }
            if (req.licenseExpiryDate().isBefore(req.licenseIssuedDate())) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "INVALID_LICENSE_DATES",
                        "Ngày hết hạn giấy phép không được nhỏ hơn ngày cấp."
                );
            }
        }
        String licenseNo = req.licenseNo().strip();
        boolean duplicateLicense = documents
                .existsByDocumentTypeAndDocumentNoIgnoreCaseAndPartnerUserIdNotAndDeletedAtIsNullAndReviewStatusNot(
                        PartnerDocumentType.UAV_PILOT_LICENSE,
                        licenseNo,
                        userId,
                        DocumentReviewStatus.REJECTED
                );
        if (duplicateLicense) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "DUPLICATE_LICENSE_NUMBER",
                    "Số giấy phép điều khiển này đã được đăng ký bởi một đối tác khác."
            );
        }

        validatePrivateKycDocument(userId, req.licenseStorageKey(), "INVALID_LICENSE_DOCUMENT",
                "Ảnh giấy phép điều khiển không hợp lệ hoặc không thuộc tài khoản của bạn.");

        if (hasFlightPermitFields(req)) {
            if (req.flightPermitNo() == null || req.flightPermitNo().isBlank()
                    || req.flightPermitExpiryDate() == null
                    || req.flightPermitStorageKey() == null || req.flightPermitStorageKey().isBlank()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "FLIGHT_PERMIT_INCOMPLETE",
                        "Khi khai báo giấy phép bay, vui lòng nhập đầy đủ số giấy phép bay, ngày hết hạn và ảnh đính kèm."
                );
            }
            if (!req.flightPermitExpiryDate().isAfter(today)) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "FLIGHT_PERMIT_EXPIRED",
                        "Giấy phép bay phải còn thời hạn hiệu lực."
                );
            }
            validatePrivateKycDocument(userId, req.flightPermitStorageKey(), "INVALID_FLIGHT_PERMIT_DOCUMENT",
                    "Ảnh giấy phép bay không hợp lệ hoặc không thuộc tài khoản của bạn.");
        }

        if (req.serviceAreaGeojson() != null && !req.serviceAreaGeojson().isBlank()) {
            validateGeoJsonPolygon(req.serviceAreaGeojson());
        }
    }

    private void validateDroneInput(UUID userId, UUID existingDroneId, PartnerDocument licenseDoc,
                                    PartnerDtos.SubmitDroneRequest req, LocalDate today) {
        if (!req.registrationExpiryDate().isAfter(today)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "REGISTRATION_EXPIRED",
                    "Giấy chứng nhận đăng ký drone phải còn thời hạn hiệu lực."
            );
        }

        if (licenseDoc != null) {
            LicenseClass licenseClass = licenseDoc.getLicenseClass();
            if (licenseClass == null || !licenseClass.allowsTakeoffWeightKg(req.maxTakeoffWeightKg())) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "LICENSE_CLASS_INSUFFICIENT",
                        "Drone có khối lượng cất cánh từ 2 kg trở lên yêu cầu giấy phép hạng điều khiển bằng thiết bị."
                );
            }
        }

        String serial = req.serialNumber().strip();
        boolean duplicateSerial = existingDroneId == null
                ? drones.existsBySerialNumberIgnoreCaseAndDeletedAtIsNull(serial)
                : drones.existsBySerialNumberIgnoreCaseAndIdNotAndDeletedAtIsNull(serial, existingDroneId);
        if (duplicateSerial) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "DUPLICATE_DRONE_SERIAL",
                    "Số serial drone đã tồn tại trong hệ thống."
            );
        }

        String regNo = req.registrationNo().strip();
        boolean duplicateRegNo = existingDroneId == null
                ? drones.existsByRegistrationNoIgnoreCaseAndDeletedAtIsNull(regNo)
                : drones.existsByRegistrationNoIgnoreCaseAndIdNotAndDeletedAtIsNull(regNo, existingDroneId);
        if (duplicateRegNo) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "DUPLICATE_REGISTRATION_NO",
                    "Số giấy chứng nhận đăng ký drone đã tồn tại trong hệ thống."
            );
        }

        validatePrivateKycDocument(userId, req.registrationDocKey(), "INVALID_REGISTRATION_DOCUMENT",
                "Ảnh giấy chứng nhận đăng ký drone không hợp lệ hoặc không thuộc tài khoản của bạn.");

        if (req.crops() != null) {
            Set<DroneCropType> seen = EnumSet.noneOf(DroneCropType.class);
            for (var crop : req.crops()) {
                if (crop == null || crop.cropType() == null) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DRONE_CROP",
                            "Thông tin cây trồng phun được không hợp lệ.");
                }
                if (!seen.add(crop.cropType())) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "DUPLICATE_DRONE_CROP",
                            "Mỗi loại cây trồng chỉ được khai báo một lần cho mỗi drone.");
                }
            }
        }
    }

    private void validatePrivateKycDocument(UUID userId, String storageKey, String errorCode, String message) {
        String key = storageKey == null ? null : storageKey.strip();
        if (!StorageKeys.isKycKeyOf(userId, key) || !storage.exists(ObjectStorage.Visibility.PRIVATE, key)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, errorCode, message);
        }
    }

    private String resolveServiceAreaGeoJson(Double baseLat, Double baseLng, BigDecimal serviceRadiusKm,
                                             String rawGeoJson) {
        if (rawGeoJson != null && !rawGeoJson.isBlank()) {
            return rawGeoJson.strip();
        }
        if (baseLat == null || baseLng == null || serviceRadiusKm == null
                || serviceRadiusKm.doubleValue() <= 0) {
            return null;
        }
        return buildCirclePolygonGeoJson(baseLat, baseLng, serviceRadiusKm.doubleValue());
    }

    /**
     * Quy đổi hình tròn (Tâm + Bán kính km) sang GeoJSON Polygon chuẩn RFC 7946 (32 cạnh khép kín),
     * đảm bảo serviceAreaGeojson không bao giờ bị null khi đối tác chọn theo bán kính.
     */
    public static String buildCirclePolygonGeoJson(double centerLat, double centerLng, double radiusKm) {
        final int segments = 32;
        final double earthRadiusKm = 6371.0088;
        double latRad = Math.toRadians(centerLat);
        double cosLat = Math.max(0.01, Math.cos(latRad));
        double angularDist = radiusKm / earthRadiusKm;

        StringBuilder sb = new StringBuilder(640);
        sb.append("{\"type\":\"Polygon\",\"coordinates\":[[");
        double firstLat = 0;
        double firstLng = 0;
        for (int i = 0; i < segments; i++) {
            double bearing = (2.0 * Math.PI * i) / segments;
            double dLat = Math.toDegrees(angularDist * Math.cos(bearing));
            double dLng = Math.toDegrees((angularDist * Math.sin(bearing)) / cosLat);
            double ptLat = Math.max(-89.9999, Math.min(89.9999, centerLat + dLat));
            double ptLng = Math.max(-179.9999, Math.min(179.9999, centerLng + dLng));
            if (i == 0) {
                firstLat = ptLat;
                firstLng = ptLng;
            } else {
                sb.append(',');
            }
            sb.append('[').append(String.format(Locale.US, "%.6f,%.6f", ptLng, ptLat)).append(']');
        }
        sb.append(",[").append(String.format(Locale.US, "%.6f,%.6f", firstLng, firstLat)).append("]]]}");
        return sb.toString();
    }

    private void validateGeoJsonPolygon(String rawGeoJson) {
        try {
            JsonNode node = json.readTree(rawGeoJson);
            String type = node.path("type").asText("");
            String upper = type.toUpperCase(Locale.ROOT);
            if (!upper.equals("POLYGON") && !upper.equals("MULTIPOLYGON")) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "INVALID_SERVICE_AREA",
                        "Khu vực phục vụ GeoJSON phải là Polygon hoặc MultiPolygon."
                );
            }
        } catch (JsonProcessingException ex) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_SERVICE_AREA",
                    "Định dạng GeoJSON khu vực phục vụ không hợp lệ."
            );
        }
    }

    private String buildSprayingModulesJson(PartnerDtos.SubmitDroneRequest req) {
        List<PartnerDtos.CropCapabilityResponse> initialCrops = req.crops() == null
                ? List.of()
                : req.crops().stream()
                .map(c -> new PartnerDtos.CropCapabilityResponse(
                        c.cropType(),
                        c.swathWidthM(),
                        c.productivityHaPerHour(),
                        "SUBMITTED",
                        null
                ))
                .toList();
        return buildSprayingModulesJson(
                req.tankCapacityL(),
                req.swathWidthM(),
                req.productivityHaPerHour(),
                initialCrops
        );
    }

    public static String buildSprayingModulesJson(
            BigDecimal tankCapacityL,
            BigDecimal swathWidthM,
            BigDecimal productivityHaPerHour,
            List<PartnerDtos.CropCapabilityResponse> crops
    ) {
        try {
            List<Map<String, Object>> cropMaps = new ArrayList<>();
            if (crops != null) {
                for (var c : crops) {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("crop_type", c.cropType().name());
                    item.put("swath_width_m", c.swathWidthM());
                    item.put("productivity_ha_per_hour", c.productivityHaPerHour());
                    item.put("state", c.state() != null ? c.state() : "SUBMITTED");
                    item.put("review_note", c.reviewNote());
                    cropMaps.add(item);
                }
            }
            Map<String, Object> sprayingModule = new LinkedHashMap<>();
            sprayingModule.put("hardware_group_code", "SPRAYING");
            sprayingModule.put("tank_capacity_l", tankCapacityL);
            sprayingModule.put("swath_width_m", swathWidthM);
            sprayingModule.put("productivity_ha_per_hour", productivityHaPerHour);
            sprayingModule.put("status", "ACTIVE");
            sprayingModule.put("crop_capabilities", cropMaps);
            return STATIC_JSON.writeValueAsString(List.of(sprayingModule));
        } catch (JsonProcessingException ex) {
            return "[]";
        }
    }

    public static List<PartnerDtos.CropCapabilityResponse> parseCropCapabilities(String modulesJson) {
        if (modulesJson == null || modulesJson.isBlank()) {
            return List.of();
        }
        try {
            JsonNode root = STATIC_JSON.readTree(modulesJson);
            if (!root.isArray()) {
                return List.of();
            }
            List<PartnerDtos.CropCapabilityResponse> result = new ArrayList<>();
            for (JsonNode moduleNode : root) {
                JsonNode caps = moduleNode.path("crop_capabilities");
                if (!caps.isArray()) {
                    continue;
                }
                for (JsonNode item : caps) {
                    String rawType = item.path("crop_type").asText("");
                    if (rawType.isBlank()) {
                        continue;
                    }
                    DroneCropType cropType;
                    try {
                        cropType = DroneCropType.valueOf(rawType.toUpperCase(Locale.ROOT));
                    } catch (IllegalArgumentException ignored) {
                        continue;
                    }
                    BigDecimal swath = item.hasNonNull("swath_width_m")
                            ? item.get("swath_width_m").decimalValue()
                            : BigDecimal.ZERO;
                    BigDecimal productivity = item.hasNonNull("productivity_ha_per_hour")
                            ? item.get("productivity_ha_per_hour").decimalValue()
                            : BigDecimal.ZERO;
                    String state = item.path("state").asText("SUBMITTED");
                    String reviewNote = item.hasNonNull("review_note")
                            ? item.get("review_note").asText()
                            : null;
                    result.add(new PartnerDtos.CropCapabilityResponse(
                            cropType, swath, productivity, state, reviewNote));
                }
            }
            return List.copyOf(result);
        } catch (JsonProcessingException ex) {
            return List.of();
        }
    }

    private PartnerProfile requireRegisteredPartner(UUID userId) {
        PartnerProfile profile = partners.findById(Objects.requireNonNull(userId))
                .orElseThrow(PartnerService::partnerProfileRequired);
        if (profile.getDeletedAt() != null) {
            throw partnerProfileRequired();
        }
        return profile;
    }

    private static void ensureActiveNonAdmin(User user) {
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "Tài khoản của bạn đã bị khóa.");
        }
        if (user.getRole() == Role.ADMIN) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "ADMIN_CANNOT_REGISTER_PARTNER",
                    "Tài khoản quản trị viên không thể đăng ký làm đối tác bay."
            );
        }
    }

    private LocalDate currentDate() {
        return LocalDate.ofInstant(clock.instant(), VN_ZONE);
    }

    public static ApiException partnerProfileRequired() {
        return new ApiException(
                HttpStatus.CONFLICT,
                "PARTNER_PROFILE_REQUIRED",
                "Bạn cần hoàn tất khai báo hồ sơ bay trước khi quản lý drone."
        );
    }

    public static ApiException partnerNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "PARTNER_NOT_FOUND", "Không tìm thấy hồ sơ đối tác.");
    }

    private static boolean hasFlightPermitFields(PartnerDtos.SubmitFlightProfileRequest req) {
        return (req.flightPermitNo() != null && !req.flightPermitNo().isBlank())
                || req.flightPermitExpiryDate() != null
                || (req.flightPermitStorageKey() != null && !req.flightPermitStorageKey().isBlank());
    }

    public static ApiException droneNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "DRONE_NOT_FOUND", "Không tìm thấy thông tin drone.");
    }

    public static ApiException forbiddenDroneAccess() {
        return new ApiException(
                HttpStatus.FORBIDDEN,
                "FORBIDDEN_DRONE_ACCESS",
                "Bạn không có quyền truy cập hoặc chỉnh sửa thiết bị của đối tác khác."
        );
    }
}
