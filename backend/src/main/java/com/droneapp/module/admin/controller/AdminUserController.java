package com.droneapp.module.admin.controller;

import com.droneapp.module.admin.service.AdminUserService;
import com.droneapp.module.iam.dto.UserResponse;
import com.droneapp.module.iam.enums.AccountStatus;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
@Validated
public class AdminUserController {
    private final AdminUserService users;

    public AdminUserController(AdminUserService users) {
        this.users = users;
    }

    @GetMapping("/users")
    public AdminUserService.UserPage list(@RequestParam(defaultValue = "0") @Min(0) int page,
                                          @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return users.list(page, size);
    }

    @GetMapping("/users/{id}")
    public UserResponse get(@PathVariable UUID id) {
        return users.get(id);
    }

    @PatchMapping("/users/{id}/status")
    public UserResponse status(Authentication auth, @PathVariable UUID id, @Valid @RequestBody StatusRequest request) {
        return users.changeStatus(Actor.of(auth).userId(), id, request.status());
    }

    public record StatusRequest(@NotNull AccountStatus status) { }
}
