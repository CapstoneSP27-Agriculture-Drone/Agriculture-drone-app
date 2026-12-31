package com.droneapp.module.partner.service;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.order.repository.ServiceOrderRepository;
import com.droneapp.module.order.service.PlatformConfigService;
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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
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

/**
 * Phiên bản 0.1 (31/12/2026) · M_Đăng kí phi công v0.10: ngày sinh theo CCCD (bước 9.1), giấy phép mới không ghi đè
 * giấy đang dùng (bước 14.2).
 */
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
    private final ServiceOrderRepository orders;
    private final PlatformConfigService platformConfig;

    public PartnerService(UserRepository users, PartnerProfileRepository partners,
                          PartnerDocumentRepository documents, DroneRepository drones,
                          ObjectStorage storage, ObjectMapper json, Clock clock) {
        this(users, partners, documents, drones, storage, json, clock, null, null);
    }

    @Autowired
    public PartnerService(UserRepository users, PartnerProfileRepository partners,
                          PartnerDocumentRepository documents, DroneRepository drones,
                          ObjectStorage storage, ObjectMapper json, Clock clock,
                          @Nullable ServiceOrderRepository orders,
                          @Nullable PlatformConfigService platformConfig) {
        this.users = users;
        this.partners = partners;
        this.documents = documents;
        this.drones = drones;
        this.storage = storage;
        this.json = json;
        this.clock = clock;
        this.orders = orders;
        this.platformConfig = platformConfig;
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
        ensurePilotOrPartnerRole(user);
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

        // Ngày sinh lấy từ CCCD; chỉ dùng ngày phi công nhập khi CCCD không đọc được.
        LocalDate dateOfBirth = user.getKycDateOfBirth() != null ? user.getKycDateOfBirth() : request.dateOfBirth();
        validateFlightProfileInput(userId, request, dateOfBirth, today);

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

        // Hồ sơ đã duyệt mà chỉ đổi giấy phép thì giữ "Đã duyệt": giấy mới được duyệt riêng, giấy cũ vẫn dùng.
        boolean reviewWholeProfile = profile.getVerificationStatus() != VerificationStatus.APPROVED
                || profileInfoChanged(user, profile, request, resolvedServiceAreaGeoJson);
        if (reviewWholeProfile) {
            profile.submitFlightProfile(
                    request.displayName(),
                    request.contactPhone(),
                    dateOfBirth,
                    request.baseLat(),
                    request.baseLng(),
                    request.serviceRadiusKm(),
                    resolvedServiceAreaGeoJson,
                    request.province(),
                    request.addressText(),
                    now
            );
        } else if (!dateOfBirth.equals(profile.getDateOfBirth())) {
            profile.updateDateOfBirth(dateOfBirth, now);
        }
        partners.save(profile);

        // Giữ nguyên role FARMER khi mới nộp hồ sơ bay; chỉ nâng lên PARTNER khi Admin duyệt hồ sơ.

        boolean documentsChanged = submitDocument(profile, user, PartnerDocumentType.UAV_PILOT_LICENSE,
                request.licenseNo(), request.licenseClass(), request.issuingAuthority(),
                request.licenseIssuedDate(), request.licenseExpiryDate(), request.licenseStorageKey(), now);
        if (hasFlightPermitFields(request)) {
            documentsChanged |= submitDocument(profile, user, PartnerDocumentType.OTHER,
                    request.flightPermitNo(), null, null,
                    null, request.flightPermitExpiryDate(), request.flightPermitStorageKey(), now);
        }
        if (documentsChanged && !reviewWholeProfile) {
            profile.markDocumentsChanged(now);
            partners.save(profile);
        }

        return toPartnerMeResponse(profile);
    }

    /**
     * Lưu giấy tờ phi công gửi lên. Giấy đã từng được duyệt không bị ghi đè: giấy mới nằm cạnh, chờ duyệt.
     *
     * @return false khi giấy gửi lên giống hệt giấy đang có
     */
    private boolean submitDocument(PartnerProfile profile, User user, PartnerDocumentType type, String documentNo,
                                   LicenseClass licenseClass, String issuingAuthority, LocalDate issuedDate,
                                   LocalDate expiryDate, String storageKey, Instant now) {
        DocumentSlot slot = DocumentSlot.load(documents, profile.getUserId(), type);
        PartnerDocument current = slot.current();
        if (slot.isInUse() && current.hasSameContent(
                documentNo, licenseClass, issuingAuthority, issuedDate, expiryDate, storageKey)) {
            if (!slot.hasPendingUpdate()) {
                return false;
            }
            // Phi công nhập lại đúng giấy đang dùng: bỏ giấy đang chờ duyệt.
            slot.update().retire(now);
            documents.save(slot.update());
            return true;
        }

        PartnerDocument editable = slot.isInUse() ? (slot.hasPendingUpdate() ? slot.update() : null) : current;
        if (editable == null) {
            documents.save(new PartnerDocument(profile, user, type, documentNo, licenseClass, issuingAuthority,
                    issuedDate, expiryDate, storageKey, now));
            return true;
        }
        if (editable.getReviewStatus() == DocumentReviewStatus.PENDING && editable.hasSameContent(
                documentNo, licenseClass, issuingAuthority, issuedDate, expiryDate, storageKey)) {
            return false;
        }
        editable.resubmit(documentNo, licenseClass, issuingAuthority, issuedDate, expiryDate, storageKey, now);
        documents.save(editable);
        return true;
    }

    /** Thông tin ngoài giấy tờ: đổi bất kỳ mục nào thì cả hồ sơ phải duyệt lại. */
    private boolean profileInfoChanged(User user, PartnerProfile profile, PartnerDtos.SubmitFlightProfileRequest req,
                                       String serviceAreaGeojson) {
        return !sameText(profile.getDisplayName(), req.displayName())
                || !sameText(profile.getContactPhone(), req.contactPhone())
                || (user.getKycDateOfBirth() == null && !req.dateOfBirth().equals(profile.getDateOfBirth()))
                || !Objects.equals(profile.getBaseLat(), req.baseLat())
                || !Objects.equals(profile.getBaseLng(), req.baseLng())
                || !decimalsEqual(profile.getServiceRadiusKm(), req.serviceRadiusKm())
                || !sameText(profile.getProvince(), req.province())
                || !sameText(profile.getAddressText(), req.addressText())
                || !sameArea(resolveServiceAreaGeoJson(profile.getBaseLat(), profile.getBaseLng(),
                        profile.getServiceRadiusKm(), profile.getServiceAreaGeojson()), serviceAreaGeojson);
    }

    private static boolean sameText(String a, String b) {
        return (a == null ? "" : a.strip()).equals(b == null ? "" : b.strip());
    }

    /** Postgres lưu JSONB theo thứ tự khóa và cách viết số riêng, nên so theo nội dung chứ không so chuỗi. */
    private static boolean sameArea(String a, String b) {
        if (a == null || b == null) {
            return Objects.equals(a, b);
        }
        try {
            return STATIC_JSON.readTree(a).equals(PartnerService::compareCoordinates, STATIC_JSON.readTree(b));
        } catch (JsonProcessingException ex) {
            return a.equals(b);
        }
    }

    private static int compareCoordinates(JsonNode a, JsonNode b) {
        if (a.isNumber() && b.isNumber()) {
            return Math.abs(a.doubleValue() - b.doubleValue()) < 1e-7 ? 0 : 1;
        }
        return a.equals(b) ? 0 : 1;
    }

    @Transactional(readOnly = true)
    public PartnerDtos.DroneEligibilityResponse checkDroneEligibility(Actor actor) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.findById(userId).orElseThrow(UserService::notFound);
        if (!user.isActive()) {
            return new PartnerDtos.DroneEligibilityResponse(
                    false, "ACCOUNT_LOCKED", "Tài khoản của bạn đã bị khóa.", null);
        }
        if (user.getRole() == Role.ADMIN) {
            return new PartnerDtos.DroneEligibilityResponse(
                    false, "ADMIN_CANNOT_REGISTER_PARTNER",
                    "Tài khoản quản trị viên không thể đăng ký máy bay.", null);
        }
        if (user.getRole() == Role.FARMER) {
            return new PartnerDtos.DroneEligibilityResponse(
                    false, "FARMER_CANNOT_REGISTER_PARTNER",
                    "Tài khoản Khách hàng không thể đổi thành Phi công. Vui lòng tạo tài khoản Phi công riêng (có thể dùng cùng số CCCD).",
                    null);
        }
        if (!user.isKycApproved()) {
            return new PartnerDtos.DroneEligibilityResponse(
                    false, "KYC_REQUIRED",
                    "Bạn cần hoàn tất và được duyệt xác thực danh tính KYC trước khi thêm máy bay.", null);
        }
        PartnerProfile profile = partners.findById(userId)
                .filter(p -> p.getDeletedAt() == null)
                .orElse(null);
        PartnerDocument licenseDoc =
                DocumentSlot.load(documents, userId, PartnerDocumentType.UAV_PILOT_LICENSE).current();
        if (profile == null || licenseDoc == null) {
            return new PartnerDtos.DroneEligibilityResponse(
                    false, "PARTNER_PROFILE_REQUIRED",
                    "Bạn cần nộp hồ sơ bay (kèm giấy phép điều khiển) trước khi thêm máy bay.", null);
        }
        if (profile.getVerificationStatus() == VerificationStatus.REJECTED) {
            return new PartnerDtos.DroneEligibilityResponse(
                    false, "PARTNER_PROFILE_REJECTED",
                    "Hồ sơ bay của bạn đang bị từ chối. Vui lòng sửa và gửi lại hồ sơ bay trước khi thêm máy bay.",
                    profile.getVerificationNote());
        }
        if (profile.getOperationalStatus() == OperationalStatus.SUSPENDED) {
            return new PartnerDtos.DroneEligibilityResponse(
                    false, "PARTNER_SUSPENDED",
                    "Hồ sơ đối tác đang bị tạm khóa, không thể thêm máy bay lúc này.",
                    profile.getVerificationNote());
        }
        return new PartnerDtos.DroneEligibilityResponse(true, null, null, null);
    }

    @Transactional(readOnly = true)
    public List<PartnerDtos.DroneResponse> listMyDrones(Actor actor) {
        UUID userId = Objects.requireNonNull(actor.userId());
        if (partners.findById(userId).filter(p -> p.getDeletedAt() == null).isEmpty()) {
            return List.of();
        }
        LocalDate today = currentDate();
        return drones.findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(userId).stream()
                .map(d -> toDroneResponseLive(d, today))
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
        return toDroneResponseLive(drone, currentDate());
    }

    @Transactional
    public PartnerDtos.DroneResponse addDrone(Actor actor, PartnerDtos.SubmitDroneRequest request) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.lockById(userId).orElseThrow(UserService::notFound);
        ensureActiveNonAdmin(user);

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, VN_ZONE);

        // Bước 1.1 [CHỐT 30/12]: KYC phải APPROVED, hồ sơ bay đã nộp kèm giấy phép, không bị từ chối / khóa.
        var eligibility = requireEligibleForDroneMutation(user, userId);
        PartnerProfile profile = eligibility.profile();
        PartnerDocument licenseDoc = eligibility.licenseDoc();

        List<DroneCropType> selectedCrops = resolveSelectedCropTypes(request);
        validateDroneInput(userId, null, licenseDoc, request, selectedCrops, today);

        Drone drone = new Drone(profile, request.brand(), request.modelName(), request.serialNumber(), now);
        List<PartnerDtos.CropCapabilityResponse> initialCrops = selectedCrops.stream()
                .map(ct -> new PartnerDtos.CropCapabilityResponse(
                        ct, request.swathWidthM(), request.productivityHaPerHour(), "SUBMITTED", null))
                .toList();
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
                buildSprayingModulesJson(
                        request.tankCapacityL(),
                        request.swathWidthM(),
                        request.productivityHaPerHour(),
                        initialCrops,
                        null
                ),
                now
        );
        drones.save(drone);
        return toDroneResponseLive(drone, today);
    }

    @Transactional
    public PartnerDtos.DroneResponse updateDrone(Actor actor, UUID droneId, PartnerDtos.SubmitDroneRequest request) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.lockById(userId).orElseThrow(UserService::notFound);
        ensureActiveNonAdmin(user);

        var eligibility = requireEligibleForDroneMutation(user, userId);
        PartnerDocument licenseDoc = eligibility.licenseDoc();

        Drone drone = drones.lockById(Objects.requireNonNull(droneId))
                .filter(d -> d.getDeletedAt() == null)
                .orElseThrow(PartnerService::droneNotFound);
        if (!drone.getPartner().getUserId().equals(userId)) {
            throw forbiddenDroneAccess();
        }

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, VN_ZONE);
        List<DroneCropType> selectedCrops = resolveSelectedCropTypes(request);

        // Bước 10 [CHỐT 30/12]: Phân 3 mức thay đổi khi sửa drone ĐÃ DUYỆT (hoặc Hết giấy phép)
        if (drone.getReviewStatus() == VerificationStatus.APPROVED) {
            boolean specsChanged = hasTechnicalSpecsChanged(drone, request);
            if (specsChanged) {
                // Mức nặng (thông số): chặn nếu drone đang có đơn hoạt động (Bước 10.2)
                if (orders != null && orders.existsActiveOrderForDrone(drone.getId())) {
                    throw new ApiException(
                            HttpStatus.CONFLICT,
                            "DRONE_HAS_ACTIVE_ORDER",
                            "Không thể sửa thông số khi máy bay đang có đơn hoạt động. Vui lòng thử lại sau khi hoàn tất hoặc hủy đơn."
                    );
                }
                // Bước 10.3 -> 3.1 -> 4: kiểm tra đủ 9 luật rồi mới đưa cả drone về SUBMITTED
                validateDroneInput(userId, droneId, licenseDoc, request, selectedCrops, today);
                List<PartnerDtos.CropCapabilityResponse> resetCrops = selectedCrops.stream()
                        .map(ct -> new PartnerDtos.CropCapabilityResponse(
                                ct, request.swathWidthM(), request.productivityHaPerHour(), "SUBMITTED", null))
                        .toList();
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
                        buildSprayingModulesJson(
                                request.tankCapacityL(),
                                request.swathWidthM(),
                                request.productivityHaPerHour(),
                                resetCrops,
                                null
                        ),
                        now
                );
                drones.save(drone);
                return toDroneResponseLive(drone, today);
            }

            // Mức vừa (thêm cây mới / gia hạn giấy đăng ký) hoặc Mức nhẹ (tên, ảnh, bớt cây)
            if (selectedCrops.isEmpty()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "DRONE_CROP_REQUIRED",
                        "Vui lòng chọn ít nhất 1 loại cây trồng máy bay nhận phun.",
                        Map.of("cropTypes", "Vui lòng chọn ít nhất 1 loại cây trồng máy bay nhận phun.")
                );
            }

            List<PartnerDtos.CropCapabilityResponse> existingCrops = parseCropCapabilities(drone.getModules());
            Map<DroneCropType, PartnerDtos.CropCapabilityResponse> existingByType = new LinkedHashMap<>();
            for (var c : existingCrops) {
                existingByType.put(c.cropType(), c);
            }
            List<PartnerDtos.CropCapabilityResponse> mergedCrops = new ArrayList<>();
            for (DroneCropType ct : selectedCrops) {
                PartnerDtos.CropCapabilityResponse prev = existingByType.get(ct);
                if (prev != null && "APPROVED".equals(prev.state())) {
                    mergedCrops.add(prev);
                } else {
                    // Cây mới thêm (hoặc cây từng bị từ chối được chọn lại) -> chỉ cây này SUBMITTED
                    mergedCrops.add(new PartnerDtos.CropCapabilityResponse(
                            ct, drone.getSwathWidthM(), drone.getProductivityHaPerHour(), "SUBMITTED", null));
                }
            }

            PartnerDtos.PendingRegistrationResponse pendingReg = parsePendingRegistration(drone.getModules());
            if (hasRegistrationChanged(drone, request)) {
                validateRegistrationRenewal(userId, droneId, request, today);
                pendingReg = new PartnerDtos.PendingRegistrationResponse(
                        request.registrationNo().strip(),
                        request.registrationExpiryDate(),
                        request.registrationDocKey().strip(),
                        "SUBMITTED",
                        null
                );
            }

            String updatedModules = buildSprayingModulesJson(
                    drone.getTankCapacityL(),
                    drone.getSwathWidthM(),
                    drone.getProductivityHaPerHour(),
                    mergedCrops,
                    pendingReg
            );
            drone.updateLightMetadata(request.nickname(), request.imageUrl(), updatedModules, now);
            drones.save(drone);
            return toDroneResponseLive(drone, today);
        }

        // Drone đang SUBMITTED hoặc DOC_REJECTED: sửa và gửi lại toàn bộ
        validateDroneInput(userId, droneId, licenseDoc, request, selectedCrops, today);
        List<PartnerDtos.CropCapabilityResponse> resetCrops = selectedCrops.stream()
                .map(ct -> new PartnerDtos.CropCapabilityResponse(
                        ct, request.swathWidthM(), request.productivityHaPerHour(), "SUBMITTED", null))
                .toList();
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
                buildSprayingModulesJson(
                        request.tankCapacityL(),
                        request.swathWidthM(),
                        request.productivityHaPerHour(),
                        resetCrops,
                        null
                ),
                now
        );
        drones.save(drone);
        return toDroneResponseLive(drone, today);
    }

    public PartnerDtos.PartnerMeResponse toPartnerMeResponse(PartnerProfile profile) {
        LocalDate today = currentDate();
        UUID partnerId = profile.getUserId();

        DocumentSlot license = DocumentSlot.load(documents, partnerId, PartnerDocumentType.UAV_PILOT_LICENSE);
        DocumentSlot permit = DocumentSlot.load(documents, partnerId, PartnerDocumentType.OTHER);
        PartnerDtos.LicenseInfoResponse licenseDto = toLicenseResponse(license.current(), today);
        PartnerDtos.FlightPermitInfoResponse permitDto = toFlightPermitResponse(permit.current(), today);

        List<PartnerDtos.DroneResponse> droneDtos = drones
                .findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(partnerId)
                .stream()
                .map(d -> toDroneResponseLive(d, today))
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
                toLicenseResponse(license.update(), today),
                toFlightPermitResponse(permit.update(), today),
                droneDtos,
                warnings
        );
    }

    public static PartnerDtos.LicenseInfoResponse toLicenseResponse(PartnerDocument doc, LocalDate today) {
        if (doc == null) {
            return null;
        }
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
        if (doc == null) {
            return null;
        }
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

    public PartnerDtos.DroneResponse toDroneResponseLive(Drone drone, LocalDate today) {
        Map<DroneCropType, BigDecimal> factors = platformConfig != null
                ? platformConfig.getProductivityFactors()
                : defaultProductivityFactors();
        return toDroneResponse(drone, today, factors);
    }

    public static PartnerDtos.DroneResponse toDroneResponse(Drone drone, LocalDate today) {
        return toDroneResponse(drone, today, defaultProductivityFactors());
    }

    public static PartnerDtos.DroneResponse toDroneResponse(
            Drone drone, LocalDate today, Map<DroneCropType, BigDecimal> factors) {
        LocalDate expiry = drone.getRegistrationExpiryDate();
        long days = expiry == null ? Long.MAX_VALUE : ChronoUnit.DAYS.between(today, expiry);
        boolean expired = expiry != null && expiry.isBefore(today);
        boolean expiringSoon = !expired && expiry != null && days <= EXPIRY_WARNING_DAYS;
        String inactiveReason = (drone.getStatus() == DroneStatus.INACTIVE && expired)
                ? "REGISTRATION_EXPIRED"
                : null;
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
                computeCropCapabilities(drone, factors),
                drone.getStatus(),
                drone.getReviewStatus(),
                droneStateLabel(drone),
                inactiveReason,
                drone.getReviewNote(),
                drone.getReviewedAt(),
                parsePendingRegistration(drone.getModules()),
                expiringSoon,
                expired,
                expiry == null ? -1 : days,
                drone.getCreatedAt(),
                drone.getUpdatedAt()
        );
    }

    public static Map<DroneCropType, BigDecimal> defaultProductivityFactors() {
        return Map.of(
                DroneCropType.RICE, new BigDecimal("1.00"),
                DroneCropType.DURIAN, new BigDecimal("0.10"),
                DroneCropType.MANGO, new BigDecimal("0.15")
        );
    }

    public static List<PartnerDtos.CropCapabilityResponse> computeCropCapabilities(
            Drone drone, Map<DroneCropType, BigDecimal> factors) {
        List<PartnerDtos.CropCapabilityResponse> stored = parseCropCapabilities(drone.getModules());
        BigDecimal baseRiceProd = drone.getProductivityHaPerHour();
        BigDecimal swath = drone.getSwathWidthM();
        List<PartnerDtos.CropCapabilityResponse> computed = new ArrayList<>(stored.size());
        for (var c : stored) {
            BigDecimal factor = factors.getOrDefault(c.cropType(), BigDecimal.ONE);
            BigDecimal effectiveProd;
            if (baseRiceProd != null && baseRiceProd.compareTo(BigDecimal.ZERO) > 0
                    && factor != null && factor.compareTo(BigDecimal.ZERO) > 0) {
                effectiveProd = baseRiceProd.multiply(factor).setScale(2, RoundingMode.HALF_UP);
            } else {
                effectiveProd = c.productivityHaPerHour() != null ? c.productivityHaPerHour() : BigDecimal.ZERO;
            }
            BigDecimal hoursPerHa = effectiveProd.compareTo(BigDecimal.ZERO) > 0
                    ? BigDecimal.ONE.divide(effectiveProd, 2, RoundingMode.HALF_UP)
                    : null;
            computed.add(new PartnerDtos.CropCapabilityResponse(
                    c.cropType(),
                    swath != null ? swath : c.swathWidthM(),
                    effectiveProd,
                    hoursPerHa,
                    c.state(),
                    c.reviewNote()
            ));
        }
        return List.copyOf(computed);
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

    private void validateFlightProfileInput(UUID userId, PartnerDtos.SubmitFlightProfileRequest req,
                                            LocalDate dateOfBirth, LocalDate today) {
        if (dateOfBirth.isAfter(today.minusYears(MIN_PILOT_AGE_YEARS))) {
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

    private record DroneEligibilityContext(PartnerProfile profile, PartnerDocument licenseDoc) { }

    private DroneEligibilityContext requireEligibleForDroneMutation(User user, UUID userId) {
        ensurePilotOrPartnerRole(user);
        if (!user.isKycApproved()) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "KYC_REQUIRED",
                    "Bạn cần hoàn tất và được duyệt xác thực danh tính KYC trước khi thêm hoặc sửa máy bay."
            );
        }
        PartnerProfile profile = partners.lockById(userId)
                .filter(p -> p.getDeletedAt() == null)
                .orElseThrow(PartnerService::partnerProfileRequired);
        PartnerDocument licenseDoc = DocumentSlot.load(documents, userId, PartnerDocumentType.UAV_PILOT_LICENSE).current();
        if (licenseDoc == null) {
            throw partnerProfileRequired();
        }
        if (profile.getVerificationStatus() == VerificationStatus.REJECTED) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "PARTNER_PROFILE_REJECTED",
                    "Hồ sơ bay của bạn đang bị từ chối. Vui lòng sửa và gửi lại hồ sơ bay trước khi thêm máy bay."
            );
        }
        if (profile.getOperationalStatus() == OperationalStatus.SUSPENDED) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "PARTNER_SUSPENDED",
                    "Hồ sơ đối tác đang bị tạm khóa, không thể thao tác máy bay."
            );
        }
        return new DroneEligibilityContext(profile, licenseDoc);
    }

    private List<DroneCropType> resolveSelectedCropTypes(PartnerDtos.SubmitDroneRequest req) {
        List<DroneCropType> raw = new ArrayList<>();
        if (req.cropTypes() != null && !req.cropTypes().isEmpty()) {
            raw.addAll(req.cropTypes());
        } else if (req.crops() != null && !req.crops().isEmpty()) {
            for (var c : req.crops()) {
                if (c == null || c.cropType() == null) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DRONE_CROP",
                            "Thông tin cây trồng phun được không hợp lệ.");
                }
                raw.add(c.cropType());
            }
        }
        Set<DroneCropType> seen = EnumSet.noneOf(DroneCropType.class);
        for (DroneCropType ct : raw) {
            if (ct == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DRONE_CROP",
                        "Thông tin cây trồng phun được không hợp lệ.");
            }
            if (!seen.add(ct)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "DUPLICATE_DRONE_CROP",
                        "Mỗi loại cây trồng chỉ được khai báo một lần cho mỗi drone.");
            }
        }
        return List.copyOf(raw);
    }

    private static boolean hasTechnicalSpecsChanged(Drone drone, PartnerDtos.SubmitDroneRequest req) {
        return !Objects.equals(drone.getBrand(), req.brand().strip())
                || !Objects.equals(drone.getModelName(), req.modelName().strip())
                || !drone.getSerialNumber().equalsIgnoreCase(req.serialNumber().strip())
                || !decimalsEqual(drone.getMaxTakeoffWeightKg(), req.maxTakeoffWeightKg())
                || !decimalsEqual(drone.getTankCapacityL(), req.tankCapacityL())
                || !decimalsEqual(drone.getSwathWidthM(), req.swathWidthM())
                || !decimalsEqual(drone.getProductivityHaPerHour(), req.productivityHaPerHour());
    }

    private static boolean hasRegistrationChanged(Drone drone, PartnerDtos.SubmitDroneRequest req) {
        String currentRegNo = drone.getRegistrationNo() == null ? "" : drone.getRegistrationNo().strip();
        String currentDocKey = drone.getRegistrationDocKey() == null ? "" : drone.getRegistrationDocKey().strip();
        return !currentRegNo.equalsIgnoreCase(req.registrationNo().strip())
                || !Objects.equals(drone.getRegistrationExpiryDate(), req.registrationExpiryDate())
                || !currentDocKey.equals(req.registrationDocKey().strip());
    }

    private static boolean decimalsEqual(BigDecimal a, BigDecimal b) {
        if (a == null && b == null) return true;
        if (a == null || b == null) return false;
        return a.compareTo(b) == 0;
    }

    private void validateRegistrationRenewal(UUID userId, UUID existingDroneId,
                                             PartnerDtos.SubmitDroneRequest req, LocalDate today) {
        if (!req.registrationExpiryDate().isAfter(today)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "REGISTRATION_EXPIRED",
                    "Giấy chứng nhận đăng ký mới phải còn thời hạn hiệu lực.",
                    Map.of("registrationExpiryDate", "Giấy chứng nhận đăng ký mới phải còn thời hạn hiệu lực.")
            );
        }
        String regNo = req.registrationNo().strip();
        if (drones.existsByRegistrationNoIgnoreCaseAndIdNotAndDeletedAtIsNull(regNo, existingDroneId)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "DUPLICATE_REGISTRATION_NO",
                    "Số giấy chứng nhận đăng ký drone đã tồn tại trong hệ thống.",
                    Map.of("registrationNo", "Số giấy chứng nhận đăng ký drone đã tồn tại trong hệ thống.")
            );
        }
        validatePrivateKycDocument(userId, req.registrationDocKey(), "INVALID_REGISTRATION_DOCUMENT",
                "Ảnh giấy chứng nhận đăng ký drone không hợp lệ hoặc không thuộc tài khoản của bạn.");
    }

    private void validateDroneInput(UUID userId, UUID existingDroneId, PartnerDocument licenseDoc,
                                    PartnerDtos.SubmitDroneRequest req, List<DroneCropType> selectedCrops,
                                    LocalDate today) {
        if (!req.registrationExpiryDate().isAfter(today)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "REGISTRATION_EXPIRED",
                    "Giấy chứng nhận đăng ký drone phải còn thời hạn hiệu lực.",
                    Map.of("registrationExpiryDate", "Giấy chứng nhận đăng ký drone phải còn thời hạn hiệu lực.")
            );
        }

        if (licenseDoc != null) {
            LicenseClass licenseClass = licenseDoc.getLicenseClass();
            if (licenseClass == null || !licenseClass.allowsTakeoffWeightKg(req.maxTakeoffWeightKg())) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "LICENSE_CLASS_INSUFFICIENT",
                        "Drone có khối lượng cất cánh từ 2 kg trở lên yêu cầu giấy phép hạng điều khiển bằng thiết bị.",
                        Map.of("maxTakeoffWeightKg", "Drone từ 2 kg trở lên yêu cầu giấy phép hạng điều khiển bằng thiết bị.")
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
                    "Số serial drone đã tồn tại trong hệ thống.",
                    Map.of("serialNumber", "Số serial drone đã tồn tại trong hệ thống.")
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
                    "Số giấy chứng nhận đăng ký drone đã tồn tại trong hệ thống.",
                    Map.of("registrationNo", "Số giấy chứng nhận đăng ký drone đã tồn tại trong hệ thống.")
            );
        }

        validatePrivateKycDocument(userId, req.registrationDocKey(), "INVALID_REGISTRATION_DOCUMENT",
                "Ảnh giấy chứng nhận đăng ký drone không hợp lệ hoặc không thuộc tài khoản của bạn.");

        if (selectedCrops == null || selectedCrops.isEmpty()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "DRONE_CROP_REQUIRED",
                    "Vui lòng chọn ít nhất 1 loại cây trồng máy bay nhận phun.",
                    Map.of("cropTypes", "Vui lòng chọn ít nhất 1 loại cây trồng máy bay nhận phun.")
            );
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

    public static String buildSprayingModulesJson(
            BigDecimal tankCapacityL,
            BigDecimal swathWidthM,
            BigDecimal productivityHaPerHour,
            List<PartnerDtos.CropCapabilityResponse> crops
    ) {
        return buildSprayingModulesJson(tankCapacityL, swathWidthM, productivityHaPerHour, crops, null);
    }

    public static String buildSprayingModulesJson(
            BigDecimal tankCapacityL,
            BigDecimal swathWidthM,
            BigDecimal productivityHaPerHour,
            List<PartnerDtos.CropCapabilityResponse> crops,
            PartnerDtos.PendingRegistrationResponse pendingRegistration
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
            if (pendingRegistration != null) {
                Map<String, Object> pendingMap = new LinkedHashMap<>();
                pendingMap.put("registration_no", pendingRegistration.registrationNo());
                pendingMap.put("registration_expiry_date",
                        pendingRegistration.registrationExpiryDate() == null
                                ? null : pendingRegistration.registrationExpiryDate().toString());
                pendingMap.put("registration_doc_key", pendingRegistration.registrationDocKey());
                pendingMap.put("state", pendingRegistration.state() != null ? pendingRegistration.state() : "SUBMITTED");
                pendingMap.put("review_note", pendingRegistration.reviewNote());
                sprayingModule.put("pending_registration", pendingMap);
            }
            return STATIC_JSON.writeValueAsString(List.of(sprayingModule));
        } catch (JsonProcessingException ex) {
            return "[]";
        }
    }

    public static PartnerDtos.PendingRegistrationResponse parsePendingRegistration(String modulesJson) {
        if (modulesJson == null || modulesJson.isBlank()) {
            return null;
        }
        try {
            JsonNode root = STATIC_JSON.readTree(modulesJson);
            if (!root.isArray()) {
                return null;
            }
            for (JsonNode moduleNode : root) {
                JsonNode pr = moduleNode.path("pending_registration");
                if (pr.isObject()) {
                    String regNo = pr.hasNonNull("registration_no") ? pr.get("registration_no").asText() : null;
                    String rawExp = pr.hasNonNull("registration_expiry_date") ? pr.get("registration_expiry_date").asText() : null;
                    LocalDate exp = (rawExp != null && !rawExp.isBlank()) ? LocalDate.parse(rawExp) : null;
                    String docKey = pr.hasNonNull("registration_doc_key") ? pr.get("registration_doc_key").asText() : null;
                    String state = pr.path("state").asText("SUBMITTED");
                    String note = pr.hasNonNull("review_note") ? pr.get("review_note").asText() : null;
                    return new PartnerDtos.PendingRegistrationResponse(regNo, exp, docKey, state, note);
                }
            }
            return null;
        } catch (RuntimeException | JsonProcessingException ex) {
            return null;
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

    private static void ensurePilotOrPartnerRole(User user) {
        if (user.getRole() == Role.FARMER) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "FARMER_CANNOT_REGISTER_PARTNER",
                    "Tài khoản Khách hàng không thể đổi thành Phi công. Vui lòng tạo tài khoản Phi công riêng (có thể dùng cùng số CCCD)."
            );
        }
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
