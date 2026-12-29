package com.droneapp.module.payment.service;

import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.payment.entity.Payment;
import com.droneapp.shared.config.PaymentProperties;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

/**
 * Sandbox / mock payment gateway with real HMAC-SHA256 webhook signature verification.
 * Used when PAYMENT_PROVIDER=mock (and acts as the default gateway until VNPay/PayOS keys are configured).
 */
@Component
public class MockPaymentGateway implements PaymentGateway {
    private static final String HMAC_ALGO = "HmacSHA256";
    private final PaymentProperties properties;

    public MockPaymentGateway(PaymentProperties properties) {
        this.properties = properties;
    }

    @Override
    public String providerName() {
        return properties.provider();
    }

    @Override
    public CheckoutResult createDepositCheckout(Payment payment, ServiceOrder order) {
        String gatewayRef = "AGD-" + order.getOrderCode() + "-" + payment.getId().toString().substring(0, 8).toUpperCase();
        String checkoutUrl = properties.checkoutBaseUrl() + "/" + payment.getId() + "?ref=" + gatewayRef;
        return new CheckoutResult(gatewayRef, checkoutUrl);
    }

    @Override
    public boolean verifyWebhookSignature(String rawBody, String signatureHeader) {
        if (rawBody == null || signatureHeader == null || signatureHeader.isBlank()) {
            return false;
        }
        String expected = sign(rawBody);
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                signatureHeader.strip().toLowerCase().getBytes(StandardCharsets.UTF_8)
        );
    }

    public String sign(String rawBody) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALGO);
            mac.init(new SecretKeySpec(properties.webhookSecret().getBytes(StandardCharsets.UTF_8), HMAC_ALGO));
            byte[] digest = mac.doFinal(rawBody.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("Could not compute HMAC-SHA256 signature.", ex);
        }
    }

    public static String sha256Hex(String raw) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(raw.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException("Could not compute SHA-256 digest.", ex);
        }
    }
}
