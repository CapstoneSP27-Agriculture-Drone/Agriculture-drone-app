package com.droneapp.module.iam.dto;

import com.droneapp.module.iam.enums.FaceCheckStatus;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.kyc.enums.KycDocType;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public final class PublicRegistrationDtos {
    /** Accepts what people type; {@code PhoneNumbers.toE164} then stores +84… */
    public static final String VN_PHONE = "^(0|84|\\+84)[0-9]{9}$";

    private PublicRegistrationDtos() { }

    public record OcrCccdRequest(
            @NotBlank(message = "Thiếu dữ liệu ảnh CCCD.") String base64,
            @NotNull(message = "Vui lòng chọn vai trò tài khoản.") Role role,
            @NotNull(message = "Thiếu loại giấy tờ.") KycDocType docType
    ) { }

    public record RegisterWithKycRequest(
            @NotBlank(message = "Vui lòng nhập email.")
            @Email(message = "Email không đúng định dạng.")
            @Size(max = 254)
            String email,

            @NotNull(message = "Vui lòng chọn vai trò tài khoản.")
            Role role,

            @NotBlank(message = "Vui lòng nhập số điện thoại.")
            @Pattern(regexp = VN_PHONE, message = "Số điện thoại không hợp lệ (ví dụ 0901234567).")
            String phone,

            @NotBlank(message = "Vui lòng nhập họ và tên.")
            @Size(min = 2, max = 100, message = "Họ và tên phải từ 2 đến 100 ký tự.")
            String fullName,

            @NotBlank(message = "Vui lòng nhập số CCCD.")
            @Pattern(regexp = "^[0-9]{9,12}$", message = "Số CCCD/CMND phải gồm 9 đến 12 chữ số.")
            String idNumber,

            @NotBlank(message = "Vui lòng chụp ảnh mặt trước CCCD.")
            String idFrontBase64,

            @NotBlank(message = "Vui lòng chụp ảnh mặt sau CCCD.")
            String idBackBase64,

            @NotBlank(message = "Vui lòng chụp ảnh chân dung xác thực.")
            String selfieBase64
    ) { }

    public record VerifyFaceRequest(
            @NotNull(message = "Vui lòng chọn vai trò tài khoản.")
            Role role,

            @NotBlank(message = "Vui lòng nhập họ và tên.")
            @Size(min = 2, max = 100, message = "Họ và tên phải từ 2 đến 100 ký tự.")
            String fullName,

            @NotBlank(message = "Vui lòng nhập số CCCD.")
            @Pattern(regexp = "^[0-9]{9,12}$", message = "Số CCCD/CMND phải gồm 9 đến 12 chữ số.")
            String idNumber,

            @NotBlank(message = "Vui lòng chụp ảnh mặt trước CCCD.")
            String idFrontBase64,

            @NotBlank(message = "Vui lòng chụp ảnh chân dung xác thực.")
            String selfieBase64
    ) { }

    public record VerifyFaceResponse(
            FaceCheckStatus status,
            int remainingAttempts,
            String message
    ) { }

    public record RegisterWithKycResponse(
            UUID userId,
            String email,
            Role role,
            KycStatus kycStatus,
            String message
    ) { }
}
