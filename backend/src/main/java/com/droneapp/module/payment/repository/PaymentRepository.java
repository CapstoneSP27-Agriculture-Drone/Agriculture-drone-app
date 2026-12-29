package com.droneapp.module.payment.repository;

import com.droneapp.module.payment.entity.Payment;
import com.droneapp.module.payment.enums.PaymentStatus;
import com.droneapp.module.payment.enums.PaymentType;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PaymentRepository extends JpaRepository<Payment, UUID> {
    Optional<Payment> findByWebhookPayloadHash(String webhookPayloadHash);

    Optional<Payment> findFirstByOrderIdAndTypeAndStatusOrderByCreatedAtDesc(
            UUID orderId, PaymentType type, PaymentStatus status);

    List<Payment> findByOrderIdOrderByCreatedAtDesc(UUID orderId);
}
