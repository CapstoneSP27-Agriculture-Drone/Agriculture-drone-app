package com.droneapp.module.order.controller;

import com.droneapp.module.order.dto.OrderDtos;
import com.droneapp.module.order.service.OrderService;
import com.droneapp.shared.config.AuthProperties;
import com.droneapp.shared.util.Actor;
import com.droneapp.shared.util.ClientIp;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {
    private final OrderService orders;
    private final AuthProperties authProperties;

    public OrderController(OrderService orders, AuthProperties authProperties) {
        this.orders = orders;
        this.authProperties = authProperties;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public OrderDtos.OrderResponse create(Authentication auth,
                                          @Valid @RequestBody OrderDtos.CreateOrderRequest request) {
        return orders.createOrder(Actor.of(auth), request);
    }

    @GetMapping
    public List<OrderDtos.OrderResponse> listMine(Authentication auth) {
        return orders.listMyOrders(Actor.of(auth));
    }

    @GetMapping("/{orderId}")
    public OrderDtos.OrderResponse detail(Authentication auth, @PathVariable UUID orderId) {
        return orders.getOrderDetail(Actor.of(auth), orderId);
    }

    @PostMapping("/{orderId}/confirm-deposit")
    public OrderDtos.DepositCheckoutResponse confirmAndInitDeposit(Authentication auth,
                                                                     @PathVariable UUID orderId,
                                                                     HttpServletRequest http) {
        String clientIp = ClientIp.resolve(http, authProperties.trustedProxyHops());
        String userAgent = http.getHeader("User-Agent");
        return orders.confirmAndInitDeposit(Actor.of(auth), orderId, clientIp, userAgent);
    }

    @PostMapping("/{orderId}/final-payment")
    public OrderDtos.DepositCheckoutResponse initiateFinalPayment(Authentication auth,
                                                                  @PathVariable UUID orderId) {
        return orders.initiateFinalPayment(Actor.of(auth), orderId);
    }

    @PostMapping("/{orderId}/cancel")
    public OrderDtos.OrderResponse cancel(Authentication auth,
                                          @PathVariable UUID orderId,
                                          @RequestBody(required = false) @Valid OrderDtos.CancelOrderRequest request) {
        return orders.cancelOrder(Actor.of(auth), orderId, request);
    }
}
