package com.droneapp.module.iam.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class UserProfileDtos {
    private UserProfileDtos() { }

    public record UpdateProfileRequest(
            @NotBlank(message = "Họ và tên không được để trống.")
            @Size(min = 2, max = 100, message = "Họ và tên phải từ 2 đến 100 ký tự.")
            String fullName,
            @Size(max = 20, message = "Số điện thoại tối đa 20 ký tự.")
            String phone,
            @Email(message = "Địa chỉ email không hợp lệ.")
            @Size(max = 254, message = "Email tối đa 254 ký tự.")
            String email,
            @Size(max = 2000, message = "Đường dẫn ảnh đại diện tối đa 2000 ký tự.")
            String avatarUrl,
            @Size(max = 100, message = "Tỉnh/Thành phố tối đa 100 ký tự.")
            String province,
            @Size(max = 500, message = "Địa chỉ liên hệ tối đa 500 ký tự.")
            String addressText
    ) { }

    public record PushTokenRequest(
            @NotBlank(message = "Push token không được để trống.")
            @Size(max = 500, message = "Push token tối đa 500 ký tự.")
            String expoPushToken
    ) { }
}
