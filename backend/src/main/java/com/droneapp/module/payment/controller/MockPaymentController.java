package com.droneapp.module.payment.controller;

import com.droneapp.module.order.dto.OrderDtos;
import com.droneapp.module.order.service.OrderService;
import com.droneapp.shared.util.Actor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/payments/mock")
@ConditionalOnProperty(name = "agridrone.payment.provider", havingValue = "mock", matchIfMissing = true)
public class MockPaymentController {
    private final OrderService orders;

    public MockPaymentController(OrderService orders) {
        this.orders = orders;
    }

    @PostMapping("/{paymentId}/complete")
    public OrderDtos.WebhookResponse complete(Authentication auth, @PathVariable UUID paymentId) {
        return orders.completeMockDeposit(Actor.of(auth), paymentId);
    }
}
