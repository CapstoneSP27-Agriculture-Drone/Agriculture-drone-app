package com.droneapp.module.admin.controller;

import com.droneapp.module.execution.dto.OrderExecutionDtos;
import com.droneapp.module.execution.service.OrderExecutionService;
import com.droneapp.shared.config.AuthProperties;
import com.droneapp.shared.util.Actor;
import com.droneapp.shared.util.ClientIp;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/orders")
@PreAuthorize("hasRole('ADMIN')")
public class AdminOrderExecutionController {
    private final OrderExecutionService execution;
    private final AuthProperties authProperties;

    public AdminOrderExecutionController(OrderExecutionService execution, AuthProperties authProperties) {
        this.execution = execution;
        this.authProperties = authProperties;
    }

    @GetMapping("/{orderId}/execution")
    public OrderExecutionDtos.ExecutionStateResponse getExecution(Authentication auth, @PathVariable UUID orderId) {
        return execution.getExecutionState(Actor.of(auth), orderId);
    }

    @PostMapping("/{orderId}/early-settlement")
    public OrderExecutionDtos.ExecutionStateResponse settleEarly(
            Authentication auth,
            @PathVariable UUID orderId,
            @Valid @RequestBody OrderExecutionDtos.AdminEarlySettlementRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return execution.settleEarlyByAdmin(Actor.of(auth), orderId, request, ip);
    }
}
