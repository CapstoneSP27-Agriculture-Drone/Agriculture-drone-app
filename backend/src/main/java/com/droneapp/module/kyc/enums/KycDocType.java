package com.droneapp.module.kyc.enums;

public enum KycDocType {
    CCCD_FRONT("Căn cước công dân (CCCD) mặt trước"),
    CCCD_BACK("Căn cước công dân (CCCD) mặt sau"),
    PILOT_LICENSE_B("Giấy phép điều khiển tàu bay không người lái (Bằng lái Drone)"),
    DRONE_REG("Giấy chứng nhận đăng ký tàu bay không người lái (Drone)"),
    FLIGHT_PERMIT("Giấy phép bay nông nghiệp do Cục Tác chiến / cơ quan có thẩm quyền cấp");

    private final String vietnameseLabel;

    KycDocType(String vietnameseLabel) {
        this.vietnameseLabel = vietnameseLabel;
    }

    public String vietnameseLabel() {
        return vietnameseLabel;
    }
}
