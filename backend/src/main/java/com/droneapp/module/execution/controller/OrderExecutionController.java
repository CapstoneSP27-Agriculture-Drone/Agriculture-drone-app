package com.droneapp.module.execution.controller;

import com.droneapp.module.execution.dto.OrderExecutionDtos;
import com.droneapp.module.execution.service.OrderExecutionService;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/orders/{orderId}/execution")
public class OrderExecutionController {
    private final OrderExecutionService execution;

    public OrderExecutionController(OrderExecutionService execution) {
        this.execution = execution;
    }

    @GetMapping
    public OrderExecutionDtos.ExecutionStateResponse getState(Authentication auth, @PathVariable UUID orderId) {
        return execution.getExecutionState(Actor.of(auth), orderId);
    }

    @PostMapping("/start")
    public OrderExecutionDtos.ExecutionStateResponse startSpraying(Authentication auth, @PathVariable UUID orderId) {
        return execution.startSpraying(Actor.of(auth), orderId);
    }

    @PostMapping("/report-progress")
    public OrderExecutionDtos.ExecutionStateResponse reportProgress(
            Authentication auth,
            @PathVariable UUID orderId,
            @Valid @RequestBody OrderExecutionDtos.ReportProgressRequest request) {
        return execution.reportProgress(Actor.of(auth), orderId, request);
    }

    @PostMapping("/propose-resume")
    public OrderExecutionDtos.ExecutionStateResponse proposeResumeDate(
            Authentication auth,
            @PathVariable UUID orderId,
            @Valid @RequestBody OrderExecutionDtos.ProposeResumeDateRequest request) {
        return execution.proposeResumeDate(Actor.of(auth), orderId, request);
    }

    @PostMapping("/respond-resume")
    public OrderExecutionDtos.ExecutionStateResponse respondResumeDate(
            Authentication auth,
            @PathVariable UUID orderId,
            @Valid @RequestBody OrderExecutionDtos.CustomerRespondResumeRequest request) {
        return execution.respondResumeDate(Actor.of(auth), orderId, request);
    }

    @PostMapping("/resume")
    public OrderExecutionDtos.ExecutionStateResponse resumeSpraying(
            Authentication auth,
            @PathVariable UUID orderId,
            @RequestBody(required = false) OrderExecutionDtos.ResumeSprayingRequest request) {
        return execution.resumeSpraying(Actor.of(auth), orderId, request);
    }

    @PostMapping("/dispute-early-settlement")
    public OrderExecutionDtos.ExecutionStateResponse disputeEarlySettlement(
            Authentication auth,
            @PathVariable UUID orderId,
            @Valid @RequestBody OrderExecutionDtos.DisputeEarlySettlementRequest request) {
        return execution.disputeEarlySettlement(Actor.of(auth), orderId, request);
    }
}
