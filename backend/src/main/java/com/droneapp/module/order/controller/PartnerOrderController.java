package com.droneapp.module.order.controller;

import com.droneapp.module.order.dto.OrderDtos;
import com.droneapp.module.order.service.OrderService;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/partner/offers")
@PreAuthorize("hasAnyRole('PARTNER','PILOT')")
public class PartnerOrderController {
    private final OrderService orders;

    public PartnerOrderController(OrderService orders) {
        this.orders = orders;
    }

    @GetMapping
    public List<OrderDtos.PartnerOfferResponse> listOffers(Authentication auth) {
        return orders.listPartnerOffers(Actor.of(auth));
    }

    @PostMapping("/{orderId}/accept")
    public OrderDtos.OrderResponse acceptOffer(Authentication auth,
                                               @PathVariable UUID orderId,
                                               @Valid @RequestBody OrderDtos.AcceptOfferRequest request) {
        return orders.acceptOffer(Actor.of(auth), orderId, request);
    }
}
