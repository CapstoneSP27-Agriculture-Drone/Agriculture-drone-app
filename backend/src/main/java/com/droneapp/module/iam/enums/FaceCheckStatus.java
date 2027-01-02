package com.droneapp.module.iam.enums;

/** Kết quả so khuôn mặt trước khi tạo tài khoản. */
public enum FaceCheckStatus {
    /** Chưa khớp, còn lượt chụp lại. */
    RETRY,
    /** Khớp, đăng ký sẽ được duyệt tự động. */
    PASSED,
    /** Hết lượt, vẫn đăng ký được nhưng hồ sơ chờ quản trị viên duyệt. */
    MANUAL_REVIEW
}
