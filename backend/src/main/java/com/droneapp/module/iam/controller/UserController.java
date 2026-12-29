package com.droneapp.module.iam.controller;

import com.droneapp.module.iam.dto.KycDtos;
import com.droneapp.module.iam.dto.UserProfileDtos;
import com.droneapp.module.iam.dto.UserResponse;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/users/me")
public class UserController {
    private final UserService users;

    public UserController(UserService users) {
        this.users = users;
    }

    @GetMapping
    public UserResponse me(Authentication auth) {
        return users.get(Actor.of(auth).userId());
    }

    @PatchMapping
    public UserResponse update(Authentication auth,
                               @Valid @RequestBody UserProfileDtos.UpdateProfileRequest request) {
        return users.updateProfile(Actor.of(auth).userId(), request);
    }

    @PutMapping("/kyc")
    public UserResponse submitKyc(Authentication auth, @Valid @RequestBody KycDtos.SubmitKycRequest request) {
        return users.submitKyc(Actor.of(auth).userId(), request);
    }

    @PutMapping("/push-token")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updatePushToken(Authentication auth,
                                @Valid @RequestBody UserProfileDtos.PushTokenRequest request) {
        users.updatePushToken(Actor.of(auth).userId(), request.expoPushToken());
    }
}
