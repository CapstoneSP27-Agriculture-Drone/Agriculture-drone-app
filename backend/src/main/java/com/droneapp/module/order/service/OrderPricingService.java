package com.droneapp.module.order.service;

import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.farm.service.GeoPolygonMath;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerProfile;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Computes line-item quote breakdown according to FLOWS_SPEC §9 (all monetary amounts rounded to VND).
 */
@Service
public class OrderPricingService {
    private final PlatformConfigService config;

    public OrderPricingService(PlatformConfigService config) {
        this.config = config;
    }

    public record PricingQuote(
            BigDecimal distanceKm,
            BigDecimal flyFee,
            BigDecimal travelFee,
            BigDecimal surcharge,
            BigDecimal quotedTotal,
            BigDecimal depositAmount,
            BigDecimal commissionAmount,
            BigDecimal estimatedPartnerEarning,
            BigDecimal estimatedFlightKm
    ) { }

    public PricingQuote calculate(Field field, PartnerProfile partner, Drone drone) {
        BigDecimal areaHa = field.getMeasuredAreaHa() != null ? field.getMeasuredAreaHa() : BigDecimal.ZERO;
        BigDecimal pricePerHa = config.getPricePerHa(field.getCropGroup());
        BigDecimal freeKm = config.getDecimal("FREE_KM");
        BigDecimal pricePerKm = config.getDecimal("PRICE_PER_KM");
        BigDecimal terrainRate = config.getDecimal("TERRAIN_SURCHARGE_RATE");
        BigDecimal minOrderFee = config.getDecimal("MIN_ORDER_FEE");
        BigDecimal depositRate = config.getDecimal("DEPOSIT_RATE");
        BigDecimal commissionRate = partner.getCommissionRateOverride() != null
                ? partner.getCommissionRateOverride()
                : config.getDecimal("COMMISSION_RATE");

        double rawDistKm = 0.0;
        if (partner.getBaseLat() != null && partner.getBaseLng() != null
                && field.getCentroidLat() != null && field.getCentroidLng() != null) {
            rawDistKm = GeoPolygonMath.distanceKm(
                    partner.getBaseLat(), partner.getBaseLng(),
                    field.getCentroidLat(), field.getCentroidLng());
        }
        BigDecimal distanceKm = BigDecimal.valueOf(rawDistKm).setScale(2, RoundingMode.HALF_UP);

        BigDecimal flyFee = areaHa.multiply(pricePerHa).setScale(0, RoundingMode.HALF_UP);
        BigDecimal billableKm = distanceKm.subtract(freeKm).max(BigDecimal.ZERO);
        BigDecimal travelFee = billableKm.multiply(pricePerKm).setScale(0, RoundingMode.HALF_UP);
        BigDecimal surcharge = field.isDifficultTerrain()
                ? flyFee.multiply(terrainRate).setScale(0, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;

        BigDecimal subtotal = flyFee.add(travelFee).add(surcharge);
        BigDecimal quotedTotal = subtotal.max(minOrderFee).setScale(0, RoundingMode.HALF_UP);
        BigDecimal depositAmount = quotedTotal.multiply(depositRate).setScale(0, RoundingMode.HALF_UP);
        BigDecimal commissionAmount = quotedTotal.multiply(commissionRate).setScale(0, RoundingMode.HALF_UP);
        BigDecimal estimatedEarning = quotedTotal.subtract(commissionAmount).max(BigDecimal.ZERO);

        BigDecimal swathWidthM = (drone != null && drone.getSwathWidthM() != null
                && drone.getSwathWidthM().compareTo(BigDecimal.ZERO) > 0)
                ? drone.getSwathWidthM()
                : BigDecimal.valueOf(8);
        BigDecimal estimatedFlightKm = areaHa
                .multiply(BigDecimal.valueOf(10)) // (areaHa * 10000) / 1000 == areaHa * 10
                .divide(swathWidthM, 2, RoundingMode.HALF_UP);

        return new PricingQuote(
                distanceKm,
                flyFee,
                travelFee,
                surcharge,
                quotedTotal,
                depositAmount,
                commissionAmount,
                estimatedEarning,
                estimatedFlightKm
        );
    }
}
