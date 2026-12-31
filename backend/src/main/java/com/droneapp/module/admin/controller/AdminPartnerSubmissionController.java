// Phiên bản 0.1 (31/12/2026): thêm API duyệt riêng giấy phép mới.
package com.droneapp.module.admin.controller;

import com.droneapp.module.admin.dto.AdminPartnerDtos;
import com.droneapp.module.admin.dto.AdminPartnerSubmissionDtos;
import com.droneapp.module.admin.service.AdminPartnerSubmissionService;
import com.droneapp.module.partner.enums.VerificationStatus;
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
@RequestMapping("/api/v1/admin/partner-submissions")
@PreAuthorize("hasRole('ADMIN')")
@Validated
public class AdminPartnerSubmissionController {
    private final AdminPartnerSubmissionService submissions;
    private final AuthProperties authProperties;

    public AdminPartnerSubmissionController(AdminPartnerSubmissionService submissions, AuthProperties authProperties) {
        this.submissions = submissions;
        this.authProperties = authProperties;
    }

    @GetMapping
    public AdminPartnerDtos.PageResponse<AdminPartnerSubmissionDtos.SubmissionRow> list(
            @RequestParam(defaultValue = "PENDING") VerificationStatus status,
            @RequestParam(required = false) @Size(max = 100) String search,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return submissions.list(status, search, page, size);
    }

    @GetMapping("/{partnerId}")
    public AdminPartnerSubmissionDtos.SubmissionDetail get(@PathVariable UUID partnerId) {
        return submissions.get(partnerId);
    }

    @PostMapping("/{partnerId}/review")
    public AdminPartnerSubmissionDtos.SubmissionDetail reviewPartner(
            Authentication auth,
            @PathVariable UUID partnerId,
            @Valid @RequestBody AdminPartnerSubmissionDtos.ReviewRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return submissions.reviewPartner(Actor.of(auth), partnerId, request, ip);
    }

    @PostMapping("/{partnerId}/documents/{documentId}/review")
    public AdminPartnerSubmissionDtos.SubmissionDetail reviewDocument(
            Authentication auth,
            @PathVariable UUID partnerId,
            @PathVariable UUID documentId,
            @Valid @RequestBody AdminPartnerSubmissionDtos.ReviewRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return submissions.reviewDocument(Actor.of(auth), partnerId, documentId, request, ip);
    }

    @PostMapping("/{partnerId}/drones/{droneId}/review")
    public AdminPartnerSubmissionDtos.SubmissionDetail reviewDrone(
            Authentication auth,
            @PathVariable UUID partnerId,
            @PathVariable UUID droneId,
            @Valid @RequestBody AdminPartnerSubmissionDtos.ReviewRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return submissions.reviewDrone(Actor.of(auth), partnerId, droneId, request, ip);
    }
}
