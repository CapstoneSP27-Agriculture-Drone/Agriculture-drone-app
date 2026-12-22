package com.droneapp.module.partner.enums;

import java.math.BigDecimal;

/**
 * Hạng giấy phép điều khiển phương tiện bay (Luồng 1 - Bước 2 & 3).
 * Drone có khối lượng cất cánh >= 2 kg bắt buộc phải có giấy phép hạng điều khiển bằng thiết bị.
 */
public enum LicenseClass {
    BASIC_UNDER_2KG,
    EQUIPMENT_CONTROL;

    private static final BigDecimal TWO_KG = BigDecimal.valueOf(2);

    public boolean allowsTakeoffWeightKg(BigDecimal takeoffWeightKg) {
        if (takeoffWeightKg == null) {
            return false;
        }
        return this == EQUIPMENT_CONTROL || takeoffWeightKg.compareTo(TWO_KG) < 0;
    }
}
