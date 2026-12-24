package com.droneapp.module.partner.enums;

import com.fasterxml.jackson.annotation.JsonAlias;

import java.math.BigDecimal;

/**
 * Hạng giấy phép điều khiển phương tiện bay (Luồng 1 - Bước 2 & 3).
 * Hỗ trợ bí danh VISUAL (tương đương BASIC_UNDER_2KG) và INSTRUMENT (tương đương EQUIPMENT_CONTROL).
 */
public enum LicenseClass {
    @JsonAlias("VISUAL")
    BASIC_UNDER_2KG,

    @JsonAlias("INSTRUMENT")
    EQUIPMENT_CONTROL;

    private static final BigDecimal TWO_KG = BigDecimal.valueOf(2);

    public boolean allowsTakeoffWeightKg(BigDecimal takeoffWeightKg) {
        if (takeoffWeightKg == null) {
            return false;
        }
        return this == EQUIPMENT_CONTROL || takeoffWeightKg.compareTo(TWO_KG) < 0;
    }
}
