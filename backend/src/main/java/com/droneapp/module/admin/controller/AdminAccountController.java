package com.droneapp.module.admin.controller;

import com.droneapp.module.admin.dto.AdminAccountDtos;
import com.droneapp.module.admin.dto.AdminPartnerDtos;
import com.droneapp.module.admin.service.AdminAccountService;
import com.droneapp.module.iam.enums.AccountStatus;
import com.droneapp.module.iam.enums.Role;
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
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/accounts")
@PreAuthorize("hasRole('ADMIN')")
@Validated
public class AdminAccountController {
    private final AdminAccountService accounts;
    private final AuthProperties authProperties;

    public AdminAccountController(AdminAccountService accounts, AuthProperties authProperties) {
        this.accounts = accounts;
        this.authProperties = authProperties;
    }

    @GetMapping
    public AdminPartnerDtos.PageResponse<AdminAccountDtos.AccountRow> list(
            @RequestParam(required = false) Role role,
            @RequestParam(required = false) AccountStatus status,
            @RequestParam(required = false) @Size(max = 100) String search,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return accounts.list(role, status, search, page, size);
    }

    @GetMapping("/{id}")
    public AdminAccountDtos.AccountDetail get(Authentication auth, @PathVariable UUID id) {
        return accounts.get(Actor.of(auth), id);
    }

    @PatchMapping("/{id}/role")
    public AdminAccountDtos.AccountDetail changeRole(
            Authentication auth,
            @PathVariable UUID id,
            @Valid @RequestBody AdminAccountDtos.ChangeRoleRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return accounts.changeRole(Actor.of(auth), id, request, ip);
    }
}
