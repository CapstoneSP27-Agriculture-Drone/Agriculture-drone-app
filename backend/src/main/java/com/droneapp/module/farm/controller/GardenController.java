package com.droneapp.module.farm.controller;

import com.droneapp.module.farm.dto.GardenDtos;
import com.droneapp.module.farm.enums.GardenReviewStatus;
import com.droneapp.module.farm.service.GardenService;
import com.droneapp.module.order.service.PlatformConfigService;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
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
@RequestMapping("/api/v1")
public class GardenController {
    private final GardenService gardens;
    private final PlatformConfigService config;

    public GardenController(GardenService gardens, PlatformConfigService config) {
        this.gardens = gardens;
        this.config = config;
    }

    @GetMapping("/gardens")
    public List<GardenDtos.GardenResponse> listMyGardens(
            Authentication auth,
            @RequestParam(required = false) GardenReviewStatus status) {
        return gardens.listMyGardens(Actor.of(auth), status);
    }

    /** Mức phụ phí địa hình khó đang dùng để tính đơn, để app báo trước cho khách (BPMN M_Thêm Vườn 4.2). */
    @GetMapping("/gardens/terrain-surcharge")
    public GardenDtos.TerrainSurchargeResponse getTerrainSurcharge() {
        return new GardenDtos.TerrainSurchargeResponse(config.getDecimal("TERRAIN_SURCHARGE_RATE"));
    }

    @GetMapping("/gardens/{gardenId}")
    public GardenDtos.GardenResponse getMyGarden(Authentication auth, @PathVariable UUID gardenId) {
        return gardens.getMyGarden(Actor.of(auth), gardenId);
    }

    @PostMapping("/gardens")
    @ResponseStatus(HttpStatus.CREATED)
    public GardenDtos.GardenResponse createGarden(
            Authentication auth,
            @Valid @RequestBody GardenDtos.SaveGardenRequest request) {
        return gardens.createGardenDraft(Actor.of(auth), request);
    }

    @PostMapping("/gardens/boundary-check")
    public GardenDtos.BoundaryCheckResponse checkBoundary(
            Authentication auth,
            @Valid @RequestBody GardenDtos.CheckBoundaryRequest request) {
        return gardens.checkBoundary(Actor.of(auth), request);
    }

    @PatchMapping("/gardens/{gardenId}")
    public GardenDtos.GardenResponse updateGarden(
            Authentication auth,
            @PathVariable UUID gardenId,
            @Valid @RequestBody GardenDtos.SaveGardenRequest request) {
        return gardens.updateGarden(Actor.of(auth), gardenId, request);
    }

    @DeleteMapping("/gardens/{gardenId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteGarden(Authentication auth, @PathVariable UUID gardenId) {
        gardens.deleteGarden(Actor.of(auth), gardenId);
    }

    @PostMapping("/gardens/{gardenId}/photos")
    @ResponseStatus(HttpStatus.CREATED)
    public GardenDtos.GardenPhotoResponse addGardenPhoto(
            Authentication auth,
            @PathVariable UUID gardenId,
            @Valid @RequestBody GardenDtos.AddGardenPhotoRequest request) {
        return gardens.addGardenPhoto(Actor.of(auth), gardenId, request);
    }

    @DeleteMapping("/gardens/{gardenId}/photos/{photoId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteGardenPhoto(
            Authentication auth,
            @PathVariable UUID gardenId,
            @PathVariable UUID photoId) {
        gardens.deleteGardenPhoto(Actor.of(auth), gardenId, photoId);
    }

    @PostMapping("/gardens/{gardenId}/submit")
    public GardenDtos.GardenResponse submitGarden(Authentication auth, @PathVariable UUID gardenId) {
        return gardens.submitGardenForReview(Actor.of(auth), gardenId);
    }

    @PostMapping("/gardens/{gardenId}/withdraw")
    public GardenDtos.GardenResponse withdrawGarden(Authentication auth, @PathVariable UUID gardenId) {
        return gardens.withdrawGarden(Actor.of(auth), gardenId);
    }

    @GetMapping("/no-fly-zones")
    public List<GardenDtos.NoFlyZoneResponse> listActiveNoFlyZones() {
        return gardens.listActiveNoFlyZones();
    }
}
