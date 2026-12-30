package com.droneapp.module.admin.controller;

import com.droneapp.module.admin.dto.AdminLoginDtos;
import com.droneapp.module.admin.service.AdminLoginService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Public endpoints (see SecurityConfig): the caller has no token yet. */
@RestController
@RequestMapping("/api/v1/admin/auth")
public class AdminLoginController {
    private final AdminLoginService login;

    public AdminLoginController(AdminLoginService login) {
        this.login = login;
    }

    @PostMapping("/otp")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void sendOtp(@Valid @RequestBody AdminLoginDtos.SendOtpRequest request) {
        login.sendOtp(request);
    }

    @PostMapping("/verify")
    public AdminLoginDtos.LoginResponse verifyOtp(@Valid @RequestBody AdminLoginDtos.VerifyOtpRequest request) {
        return login.verifyOtp(request);
    }
}
