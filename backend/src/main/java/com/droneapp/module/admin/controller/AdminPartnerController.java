package com.droneapp.module.admin.controller;

import com.droneapp.module.admin.dto.AdminPartnerDtos;
import com.droneapp.module.admin.service.AdminPartnerService;
import com.droneapp.module.partner.dto.PartnerDtos;
import com.droneapp.module.partner.enums.DroneCropType;
import com.droneapp.module.partner.enums.VerificationStatus;
import com.droneapp.shared.config.AuthProperties;
import com.droneapp.shared.util.Actor;
import com.droneapp.shared.util.ClientIp;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Objects;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
@Validated
public class AdminPartnerController {
    private final AdminPartnerService adminPartners;
    private final AuthProperties authProperties;

    public AdminPartnerController(AdminPartnerService adminPartners, AuthProperties authProperties) {
        this.adminPartners = adminPartners;
        this.authProperties = authProperties;
    }

    @GetMapping("/partners")
    public AdminPartnerDtos.PageResponse<AdminPartnerDtos.PartnerSummaryRow> listPartners(
            @RequestParam(required = false) VerificationStatus status,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return adminPartners.listPartners(status, page, size);
    }

    @GetMapping("/partners/{partnerId}")
    public AdminPartnerDtos.PartnerDetailResponse getPartner(@PathVariable UUID partnerId) {
        return adminPartners.getPartnerDetail(partnerId);
    }

    @PostMapping("/partners/{partnerId}/review")
    public PartnerDtos.PartnerMeResponse reviewPartner(
            Authentication auth,
            @PathVariable UUID partnerId,
            @Valid @RequestBody AdminPartnerDtos.ReviewRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return adminPartners.reviewPartner(Actor.of(auth), partnerId, request, ip);
    }

    @PatchMapping("/partners/{partnerId}/operational-status")
    public PartnerDtos.PartnerMeResponse updateOperationalStatus(
            Authentication auth,
            @PathVariable UUID partnerId,
            @Valid @RequestBody AdminPartnerDtos.UpdateOperationalStatusRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return adminPartners.updateOperationalStatus(Actor.of(auth), partnerId, request, ip);
    }

    @PostMapping("/drones/{droneId}/review")
    public PartnerDtos.DroneResponse reviewDrone(
            Authentication auth,
            @PathVariable UUID droneId,
            @Valid @RequestBody AdminPartnerDtos.ReviewRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return adminPartners.reviewDrone(Actor.of(auth), droneId, request, ip);
    }

    @PostMapping("/drones/{droneId}/crops/{cropType}/review")
    public PartnerDtos.DroneResponse reviewDroneCrop(
            Authentication auth,
            @PathVariable UUID droneId,
            @PathVariable DroneCropType cropType,
            @Valid @RequestBody AdminPartnerDtos.ReviewRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return adminPartners.reviewDroneCrop(Actor.of(auth), droneId, cropType, request, ip);
    }

    @PostMapping("/drones/{droneId}/registration/review")
    public PartnerDtos.DroneResponse reviewDroneRegistration(
            Authentication auth,
            @PathVariable UUID droneId,
            @Valid @RequestBody AdminPartnerDtos.ReviewRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return adminPartners.reviewDroneRegistration(Actor.of(auth), droneId, request, ip);
    }

    @GetMapping("/documents/view")
    public ResponseEntity<byte[]> viewDocument(@RequestParam("key") @NotBlank String key) {
        var obj = adminPartners.readPrivateDocument(key);
        String rawType = obj.contentType();
        MediaType mediaType = MediaType.parseMediaType(
                rawType != null && !rawType.isBlank() ? rawType : "application/octet-stream");
        return ResponseEntity.ok()
                .contentType(Objects.requireNonNull(mediaType))
                .cacheControl(Objects.requireNonNull(CacheControl.noStore()))
                .body(obj.bytes());
    }
}
