package com.droneapp.module.partner.controller;

import com.droneapp.module.partner.dto.PartnerDtos;
import com.droneapp.module.partner.service.PartnerService;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/partner")
public class PartnerController {
    private final PartnerService partners;

    public PartnerController(PartnerService partners) {
        this.partners = partners;
    }

    @GetMapping("/me")
    public PartnerDtos.PartnerMeResponse me(Authentication auth) {
        return partners.getMyProfile(Actor.of(auth));
    }

    @PutMapping("/profile")
    public PartnerDtos.PartnerMeResponse updateProfile(
            Authentication auth,
            @Valid @RequestBody PartnerDtos.SubmitFlightProfileRequest request) {
        return partners.submitFlightProfile(Actor.of(auth), request);
    }

    @GetMapping("/drones")
    public List<PartnerDtos.DroneResponse> listDrones(Authentication auth) {
        return partners.listMyDrones(Actor.of(auth));
    }

    @GetMapping("/drones/eligibility")
    public PartnerDtos.DroneEligibilityResponse droneEligibility(Authentication auth) {
        return partners.checkDroneEligibility(Actor.of(auth));
    }

    @PostMapping("/drones")
    @ResponseStatus(HttpStatus.CREATED)
    public PartnerDtos.DroneResponse addDrone(Authentication auth,
                                              @Valid @RequestBody PartnerDtos.SubmitDroneRequest request) {
        return partners.addDrone(Actor.of(auth), request);
    }

    @GetMapping("/drones/{droneId}")
    public PartnerDtos.DroneResponse getDrone(Authentication auth, @PathVariable UUID droneId) {
        return partners.getMyDrone(Actor.of(auth), droneId);
    }

    @PutMapping("/drones/{droneId}")
    public PartnerDtos.DroneResponse updateDrone(Authentication auth,
                                                 @PathVariable UUID droneId,
                                                 @Valid @RequestBody PartnerDtos.SubmitDroneRequest request) {
        return partners.updateDrone(Actor.of(auth), droneId, request);
    }
}
