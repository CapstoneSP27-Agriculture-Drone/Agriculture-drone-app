package com.droneapp.module.admin.service;

import com.droneapp.module.admin.dto.AdminLoginDtos;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.service.JwtUserProvisioningService;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.shared.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.stereotype.Service;

import java.util.Locale;
import java.util.UUID;

/**
 * Email OTP login of the admin web app: BPMN "W_Đăng Nhập", with email in place of phone + SMS.
 * Step numbers below follow the diagram.
 */
@Service
public class AdminLoginService {
    private final OtpRequestLimiter limiter;
    private final SupabaseOtpClient otpClient;
    private final JwtDecoder jwtDecoder;
    private final JwtUserProvisioningService provisioning;
    private final UserService userService;

    public AdminLoginService(OtpRequestLimiter limiter, SupabaseOtpClient otpClient, JwtDecoder jwtDecoder,
                             JwtUserProvisioningService provisioning, UserService userService) {
        this.limiter = limiter;
        this.otpClient = otpClient;
        this.jwtDecoder = jwtDecoder;
        this.provisioning = provisioning;
        this.userService = userService;
    }

    public void sendOtp(AdminLoginDtos.SendOtpRequest request) {
        String email = normalize(request.email());
        // 1.1 + 1.2
        if (!limiter.tryAcquire(email)) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "OTP_HOURLY_LIMIT",
                    "Bạn đã xin mã quá nhiều lần trong 1 giờ. Vui lòng thử lại sau.");
        }
        // 2
        try {
            otpClient.sendCode(email);
        } catch (ApiException ex) {
            limiter.release(email);
            throw ex;
        }
    }

    public AdminLoginDtos.LoginResponse verifyOtp(AdminLoginDtos.VerifyOtpRequest request) {
        // 3.1 + 3.2
        var session = otpClient.verifyCode(normalize(request.email()), request.otp());
        // 4: any failure from here on must not leave a usable session behind
        try {
            var jwt = jwtDecoder.decode(session.accessToken());
            User user = provisioning.resolveOrProvision(UUID.fromString(jwt.getSubject()), jwt);
            if (!user.isActive()) {
                throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");
            }
            // 4.1
            if (user.getRole() != Role.ADMIN) {
                throw new ApiException(HttpStatus.FORBIDDEN, "NOT_ADMIN",
                        "Tài khoản này không có quyền vào web quản lý.");
            }
            // 5
            return new AdminLoginDtos.LoginResponse(session.accessToken(), session.refreshToken(),
                    session.expiresIn(), userService.toResponse(user));
        } catch (RuntimeException ex) {
            otpClient.revoke(session);
            throw ex;
        }
    }

    private static String normalize(String email) {
        return email.strip().toLowerCase(Locale.ROOT);
    }
}
