package com.droneapp.module.order.service;

import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.farm.enums.CropGroup;
import com.droneapp.module.farm.service.GeoPolygonMath;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.repository.ServiceOrderRepository;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerDocument;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.DocumentReviewStatus;
import com.droneapp.module.partner.enums.DroneCropType;
import com.droneapp.module.partner.enums.OperationalStatus;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import com.droneapp.module.partner.enums.VerificationStatus;
import com.droneapp.module.partner.repository.DroneRepository;
import com.droneapp.module.partner.repository.PartnerDocumentRepository;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.module.partner.service.PartnerService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * Filters partners eligible to receive a Flow 3 order broadcast (FLOWS_SPEC §8):
 * 1. Partner APPROVED & ACTIVE, not excluded (e.g., previously cancelled E6)
 * 2. Pilot license APPROVED and valid through flightDate
 * 3. Field lies inside partner service_area_geojson (if defined) OR within service_radius_km
 * 4. Has at least one APPROVED & ACTIVE drone with registration valid through flightDate
 * 5. Remaining daily capacity: bookedAreaHa + fieldAreaHa <= drone.productivityHaPerHour * DAILY_WORK_HOURS
 */
@Service
public class PartnerMatchingService {
    private final PartnerProfileRepository partners;
    private final PartnerDocumentRepository documents;
    private final DroneRepository drones;
    private final ServiceOrderRepository orders;
    private final OrderPricingService pricing;
    private final PlatformConfigService config;
    private final ObjectMapper json;

    public PartnerMatchingService(PartnerProfileRepository partners,
                                  PartnerDocumentRepository documents,
                                  DroneRepository drones,
                                  ServiceOrderRepository orders,
                                  OrderPricingService pricing,
                                  PlatformConfigService config,
                                  ObjectMapper json) {
        this.partners = partners;
        this.documents = documents;
        this.drones = drones;
        this.orders = orders;
        this.pricing = pricing;
        this.config = config;
        this.json = json;
    }

    public record EligibleCandidate(
            PartnerProfile partner,
            List<Drone> eligibleDrones,
            BigDecimal distanceKm,
            BigDecimal estimatedEarning
    ) { }

    @Transactional(readOnly = true)
    public List<EligibleCandidate> findEligiblePartners(Field field, LocalDate flightDate, Set<UUID> excludedPartnerIds) {
        if (field.getCentroidLat() == null || field.getCentroidLng() == null) {
            return List.of();
        }
        double fieldLat = field.getCentroidLat();
        double fieldLng = field.getCentroidLng();
        BigDecimal fieldAreaHa = field.getMeasuredAreaHa() != null ? field.getMeasuredAreaHa() : BigDecimal.ZERO;
        BigDecimal dailyHours = config.getDecimal("DAILY_WORK_HOURS");

        User farmer = field.getFarm() != null ? field.getFarm().getFarmer() : null;
        Instant now = Instant.now();

        List<EligibleCandidate> matched = new ArrayList<>();
        for (PartnerProfile partner : partners.findApprovedActivePartners()) {
            if (excludedPartnerIds != null && excludedPartnerIds.contains(partner.getUserId())) {
                continue;
            }
            if (partner.getVerificationStatus() != VerificationStatus.APPROVED
                    || partner.getOperationalStatus() != OperationalStatus.ACTIVE) {
                continue;
            }
            if (partner.isBookingSuspended(now)) {
                continue;
            }
            if (isSamePersonByIdOrCccd(farmer, partner.getUser())) {
                continue;
            }
            if (!hasValidLicenseOnDate(partner.getUserId(), flightDate)) {
                continue;
            }
            if (!coversFieldLocation(partner, fieldLat, fieldLng)) {
                continue;
            }

            BigDecimal bookedArea = computeOverlappingBookedArea(partner.getUserId(), flightDate, 1);
            BigDecimal requiredDailyCapacity = bookedArea.add(fieldAreaHa);
            DroneCropType fieldCrop = resolveDroneCropType(field);

            List<Drone> validDrones = drones.findApprovedActiveDronesByPartnerUserId(partner.getUserId()).stream()
                    .filter(d -> {
                        int days = computePlannedDays(d, fieldCrop, fieldAreaHa, dailyHours);
                        if (days <= 0 || days > 3) return false;
                        BigDecimal overlapArea = computeOverlappingBookedArea(partner.getUserId(), flightDate, days);
                        return isDroneValidForOrder(d, fieldCrop, flightDate, overlapArea.add(fieldAreaHa), dailyHours);
                    })
                    .toList();
            if (validDrones.isEmpty()) {
                continue;
            }

            var preview = pricing.calculate(field, partner, validDrones.get(0));
            matched.add(new EligibleCandidate(partner, validDrones, preview.distanceKm(), preview.estimatedPartnerEarning()));
        }

        matched.sort(Comparator.comparing(EligibleCandidate::distanceKm));
        return matched;
    }

    public boolean hasValidLicenseOnDate(UUID partnerId, LocalDate flightDate) {
        return documents
                .findFirstByPartnerUserIdAndDocumentTypeAndDeletedAtIsNullOrderByCreatedAtDesc(
                        partnerId, PartnerDocumentType.UAV_PILOT_LICENSE)
                .filter(d -> d.getReviewStatus() == DocumentReviewStatus.APPROVED)
                .map(PartnerDocument::getExpiryDate)
                .filter(exp -> !exp.isBefore(flightDate))
                .isPresent();
    }

    public boolean isDroneValidForOrder(Drone drone, LocalDate flightDate,
                                        BigDecimal requiredDailyCapacityHa, BigDecimal dailyWorkHours) {
        return isDroneValidForOrder(drone, null, flightDate, requiredDailyCapacityHa, dailyWorkHours);
    }

    public boolean isDroneValidForOrder(Drone drone, DroneCropType fieldCrop, LocalDate flightDate,
                                        BigDecimal requiredDailyCapacityHa, BigDecimal dailyWorkHours) {
        if (drone.getReviewStatus() != VerificationStatus.APPROVED
                || drone.getStatus() != com.droneapp.module.partner.enums.DroneStatus.ACTIVE
                || drone.getDeletedAt() != null) {
            return false;
        }
        if (drone.getRegistrationExpiryDate() == null || drone.getRegistrationExpiryDate().isBefore(flightDate)) {
            return false;
        }
        // Điều kiện 3 [CHỐT]: Cây của vườn nằm trong các cây APPROVED của drone (khi drone đã khai báo cây)
        var declaredCrops = PartnerService.parseCropCapabilities(drone.getModules());
        if (fieldCrop != null && !declaredCrops.isEmpty()) {
            boolean cropApproved = declaredCrops.stream()
                    .anyMatch(c -> c.cropType() == fieldCrop && "APPROVED".equals(c.state()));
            if (!cropApproved) {
                return false;
            }
        }
        BigDecimal baseProductivity = drone.getProductivityHaPerHour();
        if (baseProductivity == null || baseProductivity.compareTo(BigDecimal.ZERO) <= 0) {
            return false;
        }
        // Điều kiện 4 [CHỐT 30/12]: Năng suất theo từng cây; <= 8h/ngày, tối đa 3 ngày liền nhau, giấy còn hạn đến ngày phun cuối
        BigDecimal factor = fieldCrop != null ? config.getProductivityFactor(fieldCrop) : BigDecimal.ONE;
        if (factor == null || factor.compareTo(BigDecimal.ZERO) <= 0) {
            factor = BigDecimal.ONE;
        }
        BigDecimal cropProductivity = baseProductivity.multiply(factor);
        if (cropProductivity.compareTo(BigDecimal.ZERO) <= 0 || dailyWorkHours.compareTo(BigDecimal.ZERO) <= 0) {
            return false;
        }
        BigDecimal totalHoursNeeded = requiredDailyCapacityHa.divide(cropProductivity, 4, RoundingMode.CEILING);
        int daysNeeded = totalHoursNeeded.divide(dailyWorkHours, 0, RoundingMode.CEILING).intValue();
        if (daysNeeded < 1) {
            daysNeeded = 1;
        }
        if (daysNeeded > 3) {
            return false;
        }
        LocalDate lastSprayDate = flightDate.plusDays(daysNeeded - 1L);
        return !drone.getRegistrationExpiryDate().isBefore(lastSprayDate);
    }

    /** #13: Tính số ngày bay dự kiến (1..3 ngày) theo năng suất thực tế của từng loại cây. */
    public int computePlannedDays(Drone drone, DroneCropType fieldCrop,
                                  BigDecimal areaHa, BigDecimal dailyWorkHours) {
        if (drone == null || areaHa == null || dailyWorkHours == null
                || dailyWorkHours.compareTo(BigDecimal.ZERO) <= 0) {
            return 1;
        }
        BigDecimal baseProductivity = drone.getProductivityHaPerHour();
        if (baseProductivity == null || baseProductivity.compareTo(BigDecimal.ZERO) <= 0) {
            return 1;
        }
        BigDecimal factor = fieldCrop != null ? config.getProductivityFactor(fieldCrop) : BigDecimal.ONE;
        if (factor == null || factor.compareTo(BigDecimal.ZERO) <= 0) {
            factor = BigDecimal.ONE;
        }
        BigDecimal cropProductivity = baseProductivity.multiply(factor);
        if (cropProductivity.compareTo(BigDecimal.ZERO) <= 0) {
            return 1;
        }
        BigDecimal totalHoursNeeded = areaHa.divide(cropProductivity, 4, RoundingMode.CEILING);
        int days = totalHoursNeeded.divide(dailyWorkHours, 0, RoundingMode.CEILING).intValue();
        return Math.max(1, days);
    }

    /**
     * #13: Tính tổng diện tích đã đặt chồng lấn trong khoảng [startDate, startDate + plannedDays - 1],
     * tính cả các đơn nhiều ngày (flightDate .. flightDate + plannedDays - 1) và ngày phun tiếp (resumeDate).
     */
    public BigDecimal computeOverlappingBookedArea(UUID partnerId, LocalDate startDate, int plannedDays) {
        if (partnerId == null || startDate == null) {
            return BigDecimal.ZERO;
        }
        LocalDate endDate = startDate.plusDays(Math.max(1, plannedDays) - 1L);
        List<com.droneapp.module.order.entity.ServiceOrder> activeOrders =
                orders.findActiveScheduledOrdersForPartner(partnerId);
        if (activeOrders == null || activeOrders.isEmpty()) {
            BigDecimal fallback = orders.sumBookedAreaHaForPartnerOnDate(partnerId, startDate);
            return fallback == null ? BigDecimal.ZERO : fallback;
        }
        BigDecimal total = BigDecimal.ZERO;
        for (var o : activeOrders) {
            LocalDate oStart = o.getStatus() == com.droneapp.module.order.enums.OrderStatus.PARTIALLY_DONE
                    && o.getResumeDate() != null
                    ? o.getResumeDate()
                    : o.getFlightDate();
            if (oStart == null) {
                continue;
            }
            int oDays = Math.max(1, o.getPlannedDays());
            LocalDate oEnd = oStart.plusDays(oDays - 1L);
            boolean overlaps = !oEnd.isBefore(startDate) && !oStart.isAfter(endDate);
            if (overlaps && o.getTotalAreaHa() != null) {
                total = total.add(o.getTotalAreaHa());
            }
        }
        return total;
    }

    /**
     * Chặn tự đặt đơn – tự nhận đơn (self-dealing):
     * Trả về true nếu 2 tài khoản cùng userId hoặc cùng số CCCD (không phân biệt hoa/thường & khoảng trắng).
     */
    public static boolean isSamePersonByIdOrCccd(User a, User b) {
        if (a == null || b == null) {
            return false;
        }
        if (a.getId() != null && a.getId().equals(b.getId())) {
            return true;
        }
        String cccdA = normalizeCccd(a.getKycIdNumber());
        String cccdB = normalizeCccd(b.getKycIdNumber());
        return cccdA != null && cccdA.equals(cccdB);
    }

    private static String normalizeCccd(String raw) {
        if (raw == null) {
            return null;
        }
        String cleaned = raw.replaceAll("\\s+", "").trim().toLowerCase(Locale.ROOT);
        return cleaned.isEmpty() ? null : cleaned;
    }

    public static DroneCropType resolveDroneCropType(Field field) {
        if (field == null) {
            return null;
        }
        String raw = field.getCropType() == null ? "" : field.getCropType().trim().toLowerCase(Locale.ROOT);
        if (raw.contains("sầu riêng") || raw.contains("sau rieng") || raw.contains("durian")) {
            return DroneCropType.DURIAN;
        }
        if (raw.contains("xoài") || raw.contains("xoai") || raw.contains("mango")) {
            return DroneCropType.MANGO;
        }
        if (raw.contains("lúa") || raw.contains("lua") || raw.contains("rice")
                || field.getCropGroup() == CropGroup.RICE) {
            return DroneCropType.RICE;
        }
        return null;
    }

    private boolean coversFieldLocation(PartnerProfile partner, double fieldLat, double fieldLng) {
        String geoJson = partner.getServiceAreaGeojson();
        if (geoJson != null && !geoJson.isBlank()) {
            try {
                var poly = GeoPolygonMath.parsePolygonVertices(json, geoJson);
                if (GeoPolygonMath.isPointInsideOrNearPolygon(fieldLat, fieldLng, poly)) {
                    return true;
                }
            } catch (RuntimeException ignored) {
                // Fall back to base radius check if custom GeoJSON is unreadable
            }
        }
        if (partner.getBaseLat() == null || partner.getBaseLng() == null || partner.getServiceRadiusKm() == null) {
            return false;
        }
        double distKm = GeoPolygonMath.distanceKm(partner.getBaseLat(), partner.getBaseLng(), fieldLat, fieldLng);
        return distKm <= partner.getServiceRadiusKm().doubleValue();
    }
}
