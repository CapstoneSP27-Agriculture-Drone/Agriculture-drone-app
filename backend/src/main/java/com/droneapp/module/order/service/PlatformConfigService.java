package com.droneapp.module.order.service;

import com.droneapp.module.farm.enums.CropGroup;
import com.droneapp.module.iam.entity.SystemSetting;
import com.droneapp.module.iam.repository.SystemSettingRepository;
import com.droneapp.module.partner.enums.DroneCropType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.EnumMap;
import java.util.Map;

/**
 * Reads Flow 3 operational & pricing parameters from system_settings with Option A defaults.
 */
@Service
public class PlatformConfigService {
    private static final Map<String, BigDecimal> DEFAULT_DECIMALS = Map.ofEntries(
            Map.entry("MIN_LEAD_DAYS", BigDecimal.valueOf(7)),
            Map.entry("OFFER_TIMEOUT_HOURS", BigDecimal.valueOf(12)),
            Map.entry("QUOTE_HOLD_MINUTES", BigDecimal.valueOf(30)),
            Map.entry("DEPOSIT_RATE", new BigDecimal("0.50")),
            Map.entry("FREE_CANCEL_HOURS", BigDecimal.valueOf(24)),
            Map.entry("LATE_CANCEL_FORFEIT_RATE", new BigDecimal("0.50")),
            Map.entry("COMMISSION_RATE", new BigDecimal("0.10")),
            Map.entry("DAILY_WORK_HOURS", BigDecimal.valueOf(8)),
            Map.entry("FREE_KM", BigDecimal.valueOf(5)),
            Map.entry("PRICE_PER_KM", BigDecimal.valueOf(10000)),
            Map.entry("TERRAIN_SURCHARGE_RATE", new BigDecimal("0.20")),
            Map.entry("MIN_ORDER_FEE", BigDecimal.valueOf(300000)),
            Map.entry("PRICE_PER_HA.RICE", BigDecimal.valueOf(250000)),
            Map.entry("PRICE_PER_HA.VEGETABLE", BigDecimal.valueOf(300000)),
            Map.entry("PRICE_PER_HA.INDUSTRIAL_CROP", BigDecimal.valueOf(350000)),
            Map.entry("PRICE_PER_HA.FRUIT_TREE", BigDecimal.valueOf(450000)),
            Map.entry("PRICE_PER_HA.OTHER", BigDecimal.valueOf(300000)),
            Map.entry("PRODUCTIVITY_FACTOR.RICE", new BigDecimal("1.00")),
            Map.entry("PRODUCTIVITY_FACTOR.DURIAN", new BigDecimal("0.10")),
            Map.entry("PRODUCTIVITY_FACTOR.MANGO", new BigDecimal("0.15")),
            Map.entry("RESUME_MAX_DAYS", BigDecimal.valueOf(3)),
            Map.entry("UNFINISHED_REPLY_HOURS", BigDecimal.valueOf(24)),
            Map.entry("MAX_SPRAY_DAYS", BigDecimal.valueOf(3)),
            Map.entry("UNPAID_LOCK_DAYS", BigDecimal.valueOf(3)),
            Map.entry("UNPAID_RELEASE_DAYS", BigDecimal.valueOf(7))
    );

    private final SystemSettingRepository settings;

    public PlatformConfigService(SystemSettingRepository settings) {
        this.settings = settings;
    }

    @Transactional(readOnly = true)
    public int getInt(String key) {
        return getDecimal(key).intValueExact();
    }

    @Transactional(readOnly = true)
    public BigDecimal getDecimal(String key) {
        BigDecimal fallback = DEFAULT_DECIMALS.getOrDefault(key, BigDecimal.ZERO);
        return settings.findById(key)
                .map(SystemSetting::getValueText)
                .map(PlatformConfigService::parseOrNull)
                .orElse(fallback);
    }

    @Transactional(readOnly = true)
    public BigDecimal getPricePerHa(CropGroup cropGroup) {
        String key = "PRICE_PER_HA." + (cropGroup == null ? CropGroup.OTHER.name() : cropGroup.name());
        return getDecimal(key);
    }

    @Transactional(readOnly = true)
    public BigDecimal getProductivityFactor(DroneCropType cropType) {
        if (cropType == null) {
            return BigDecimal.ONE;
        }
        return getDecimal("PRODUCTIVITY_FACTOR." + cropType.name());
    }

    @Transactional(readOnly = true)
    public Map<DroneCropType, BigDecimal> getProductivityFactors() {
        Map<DroneCropType, BigDecimal> map = new EnumMap<>(DroneCropType.class);
        for (DroneCropType type : DroneCropType.values()) {
            map.put(type, getProductivityFactor(type));
        }
        return map;
    }

    private static BigDecimal parseOrNull(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return new BigDecimal(raw.strip());
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}
