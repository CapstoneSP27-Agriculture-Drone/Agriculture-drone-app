package com.droneapp.module.admin.dto;

import com.droneapp.module.iam.dto.UserResponse;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class AdminLoginDtos {
    private AdminLoginDtos() { }

    public record SendOtpRequest(@NotBlank @Email(message = "Email không hợp lệ.") @Size(max = 255) String email) { }

    public record VerifyOtpRequest(
            @NotBlank @Email(message = "Email không hợp lệ.") @Size(max = 255) String email,
            @NotNull @Pattern(regexp = "^[0-9]{6,10}$", message = "Mã OTP chỉ gồm chữ số.") String otp
    ) { }

    /** Supabase session tokens, handed out only after the ADMIN role check. */
    public record LoginResponse(String accessToken, String refreshToken, long expiresIn, UserResponse user) { }
}
