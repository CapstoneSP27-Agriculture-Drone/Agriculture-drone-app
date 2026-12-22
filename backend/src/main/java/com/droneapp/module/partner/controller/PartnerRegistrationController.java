package com.droneapp.module.partner.controller;

import com.droneapp.module.partner.dto.PartnerDtos;
import com.droneapp.module.partner.service.PartnerService;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/partner-registration")
public class PartnerRegistrationController {
    private final PartnerService partners;

    public PartnerRegistrationController(PartnerService partners) {
        this.partners = partners;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PartnerDtos.PartnerMeResponse register(Authentication auth,
                                                  @Valid @RequestBody PartnerDtos.SubmitFlightProfileRequest request) {
        return partners.submitFlightProfile(Actor.of(auth), request);
    }
}
