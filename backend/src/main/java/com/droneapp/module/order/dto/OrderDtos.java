package com.droneapp.module.order.dto;

import com.droneapp.module.farm.enums.CropGroup;
import com.droneapp.module.order.enums.CancelReason;
import com.droneapp.module.order.enums.CancellationSource;
import com.droneapp.module.order.enums.MatchingOfferStatus;
import com.droneapp.module.order.enums.OrderStatus;
import com.droneapp.module.payment.enums.ContractStatus;
import com.droneapp.module.payment.enums.PaymentStatus;
import com.droneapp.module.payment.enums.PaymentType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class OrderDtos {
    private OrderDtos() { }

    public record CreateOrderRequest(
            @NotNull UUID fieldId,
            @NotNull LocalDate flightDate,
            @Size(max = 2000) String pesticideNote
    ) { }

    public record AcceptOfferRequest(
            @NotNull UUID droneId
    ) { }

    public record CancelOrderRequest(
            @Size(max = 1000) String reason
    ) { }

    public record OrderPricingBreakdown(
            BigDecimal distanceKm,
            BigDecimal flyFee,
            BigDecimal travelFee,
            BigDecimal surcharge,
            BigDecimal quotedTotal,
            BigDecimal depositAmount,
            BigDecimal estimatedFlightKm
    ) { }

    public record ContractSummary(
            UUID id,
            String contractNo,
            ContractStatus status,
            String contentSnapshot,
            String contentHash,
            BigDecimal totalAmount,
            Instant partnerSignedAt,
            Instant farmerSignedAt,
            Instant confirmedAt,
            Instant expiresAt
    ) { }

    public record PaymentSummary(
            UUID id,
            PaymentType type,
            BigDecimal amount,
            String provider,
            String gatewayRef,
            String checkoutUrl,
            PaymentStatus status,
            Instant paidAt,
            String note,
            Instant createdAt
    ) { }

    public record EligibleDroneOption(
            UUID id,
            String brand,
            String modelName,
            String serialNumber,
            BigDecimal tankCapacityL,
            BigDecimal swathWidthM,
            BigDecimal productivityHaPerHour
    ) { }

    public record OrderResponse(
            UUID id,
            String orderCode,
            OrderStatus status,
            CancelReason cancelReason,
            CancellationSource cancellationSource,
            String cancellationReason,
            UUID farmerId,
            String farmerName,
            String farmerPhone,
            UUID fieldId,
            String fieldName,
            CropGroup cropGroup,
            String cropType,
            boolean difficultTerrain,
            BigDecimal areaHa,
            String serviceProvince,
            String fieldAddress,
            double serviceLat,
            double serviceLng,
            LocalDate flightDate,
            String pesticideNote,
            UUID partnerId,
            String partnerDisplayName,
            String partnerPhone,
            UUID droneId,
            String droneModelName,
            String droneSerialNumber,
            int matchingRoundNo,
            int offeredPartnerCount,
            OrderPricingBreakdown pricing,
            ContractSummary contract,
            List<PaymentSummary> payments,
            boolean phonesUnlocked,
            Instant offerExpiresAt,
            Instant holdExpiresAt,
            Instant depositPaidAt,
            Instant contractConfirmedAt,
            Instant matchedAt,
            Instant cancelledAt,
            Instant createdAt,
            Instant updatedAt
    ) { }

    public record PartnerOfferResponse(
            UUID offerId,
            UUID orderId,
            String orderCode,
            MatchingOfferStatus offerStatus,
            UUID fieldId,
            String fieldName,
            CropGroup cropGroup,
            String cropType,
            boolean difficultTerrain,
            BigDecimal areaHa,
            String province,
            String addressText,
            double serviceLat,
            double serviceLng,
            LocalDate flightDate,
            String pesticideNote,
            BigDecimal distanceKm,
            BigDecimal estimatedEarning,
            Instant offeredAt,
            Instant offerExpiresAt,
            List<EligibleDroneOption> eligibleDrones
    ) { }

    public record DepositCheckoutResponse(
            UUID paymentId,
            UUID orderId,
            String orderCode,
            BigDecimal amount,
            String provider,
            String gatewayRef,
            String checkoutUrl,
            Instant holdExpiresAt
    ) { }

    public record WebhookResponse(
            boolean processed,
            boolean duplicate,
            String outcome,
            UUID orderId,
            OrderStatus orderStatus
    ) { }
}
