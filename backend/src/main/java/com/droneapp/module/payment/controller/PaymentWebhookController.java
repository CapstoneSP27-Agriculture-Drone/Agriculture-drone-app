package com.droneapp.module.payment.controller;

import com.droneapp.module.order.dto.OrderDtos;
import com.droneapp.module.order.service.OrderService;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/webhooks/payments")
public class PaymentWebhookController {
    private final OrderService orders;

    public PaymentWebhookController(OrderService orders) {
        this.orders = orders;
    }

    @PostMapping("/{provider}")
    public OrderDtos.WebhookResponse handleWebhook(
            @PathVariable String provider,
            @RequestBody String rawBody,
            @RequestHeader(value = "X-Webhook-Signature", required = false) String signature) {
        return orders.handlePaymentWebhook(provider, rawBody, signature);
    }
}
