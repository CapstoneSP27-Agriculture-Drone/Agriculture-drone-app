package com.droneapp.module.iam.enums;

import com.droneapp.module.partner.enums.PartnerType;

public enum AppRole {
    FARMER, P_IND, P_BIZ, PILOT, ADMIN;

    public static AppRole of(Role role, PartnerType partnerType) {
        return switch (role) {
            case FARMER -> FARMER;
            case PILOT -> PILOT;
            case ADMIN -> ADMIN;
            case PARTNER -> partnerType == PartnerType.BUSINESS ? P_BIZ : P_IND;
        };
    }
}
