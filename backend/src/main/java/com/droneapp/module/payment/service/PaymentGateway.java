package com.droneapp.module.payment.service;

import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.payment.entity.Payment;

public interface PaymentGateway {
    record CheckoutResult(String gatewayRef, String checkoutUrl) { }

    String providerName();

    CheckoutResult createDepositCheckout(Payment payment, ServiceOrder order);

    boolean verifyWebhookSignature(String rawBody, String signatureHeader);
}
