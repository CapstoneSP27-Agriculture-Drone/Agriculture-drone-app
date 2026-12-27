package com.droneapp.module.admin.controller;

import com.droneapp.module.admin.service.AdminGardenService;
import com.droneapp.module.farm.dto.GardenDtos;
import com.droneapp.module.farm.enums.GardenReviewStatus;
import com.droneapp.shared.config.AuthProperties;
import com.droneapp.shared.util.Actor;
import com.droneapp.shared.util.ClientIp;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
@Validated
public class AdminGardenController {
    private final AdminGardenService adminGardens;
    private final AuthProperties authProperties;

    public AdminGardenController(AdminGardenService adminGardens, AuthProperties authProperties) {
        this.adminGardens = adminGardens;
        this.authProperties = authProperties;
    }

    @GetMapping("/gardens")
    public GardenDtos.PageResponse<GardenDtos.GardenResponse> listGardens(
            @RequestParam(required = false) GardenReviewStatus status,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return adminGardens.listGardens(status, page, size);
    }

    @GetMapping("/gardens/{gardenId}")
    public GardenDtos.GardenResponse getGarden(@PathVariable UUID gardenId) {
        return adminGardens.getGardenDetail(gardenId);
    }

    @PostMapping("/gardens/{gardenId}/review")
    public GardenDtos.GardenResponse reviewGarden(
            Authentication auth,
            @PathVariable UUID gardenId,
            @Valid @RequestBody GardenDtos.ReviewGardenRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return adminGardens.reviewGarden(Actor.of(auth), gardenId, request, ip);
    }

    @GetMapping("/no-fly-zones")
    public List<GardenDtos.NoFlyZoneResponse> listNoFlyZones() {
        return adminGardens.listNoFlyZones();
    }

    @PostMapping("/no-fly-zones")
    @ResponseStatus(HttpStatus.CREATED)
    public GardenDtos.NoFlyZoneResponse createNoFlyZone(
            Authentication auth,
            @Valid @RequestBody GardenDtos.SaveNoFlyZoneRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return adminGardens.createNoFlyZone(Actor.of(auth), request, ip);
    }

    @PatchMapping("/no-fly-zones/{zoneId}")
    public GardenDtos.NoFlyZoneResponse updateNoFlyZone(
            Authentication auth,
            @PathVariable UUID zoneId,
            @Valid @RequestBody GardenDtos.SaveNoFlyZoneRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return adminGardens.updateNoFlyZone(Actor.of(auth), zoneId, request, ip);
    }

    @DeleteMapping("/no-fly-zones/{zoneId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteNoFlyZone(
            Authentication auth,
            @PathVariable UUID zoneId,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        adminGardens.deleteNoFlyZone(Actor.of(auth), zoneId, ip);
    }
}
