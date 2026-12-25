package com.droneapp.module.admin.controller;

import com.droneapp.module.admin.dto.AdminKycDtos;
import com.droneapp.module.admin.dto.AdminPartnerDtos;
import com.droneapp.module.admin.service.AdminKycService;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.shared.config.AuthProperties;
import com.droneapp.shared.util.Actor;
import com.droneapp.shared.util.ClientIp;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/kyc-submissions")
@PreAuthorize("hasRole('ADMIN')")
@Validated
public class AdminKycController {
    private final AdminKycService kyc;
    private final AuthProperties authProperties;

    public AdminKycController(AdminKycService kyc, AuthProperties authProperties) {
        this.kyc = kyc;
        this.authProperties = authProperties;
    }

    @GetMapping
    public AdminPartnerDtos.PageResponse<AdminKycDtos.SubmissionRow> list(
            @RequestParam(defaultValue = "PENDING") KycStatus status,
            @RequestParam(required = false) @Size(max = 100) String search,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return kyc.list(status, search, page, size);
    }

    @GetMapping("/{userId}")
    public AdminKycDtos.SubmissionDetail get(@PathVariable UUID userId) {
        return kyc.get(userId);
    }

    @PostMapping("/{userId}/review")
    public AdminKycDtos.SubmissionDetail review(
            Authentication auth,
            @PathVariable UUID userId,
            @Valid @RequestBody AdminKycDtos.ReviewRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return kyc.review(Actor.of(auth), userId, request, ip);
    }
}
