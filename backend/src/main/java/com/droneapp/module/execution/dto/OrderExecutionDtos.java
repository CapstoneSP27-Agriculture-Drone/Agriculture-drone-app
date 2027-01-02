package com.droneapp.module.execution.dto;

import com.droneapp.module.order.enums.OrderStatus;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class OrderExecutionDtos {
    private OrderExecutionDtos() { }

    public record ReportProgressRequest(
            boolean completed,
            @NotNull @DecimalMin("0.0") BigDecimal sprayedAreaHa,
            @Size(max = 1000) String unfinishedReason,
            @Size(max = 2000) String flightLogPhotoUrl
    ) { }

    public record ProposeResumeDateRequest(
            @NotNull LocalDate resumeDate
    ) { }

    public record CustomerRespondResumeRequest(
            boolean accept
    ) { }

    public record ResumeSprayingRequest(
            UUID droneId
    ) { }

    public record AdminEarlySettlementRequest(
            @NotNull @DecimalMin("0.0001") BigDecimal confirmedSprayedAreaHa,
            boolean recordViolation,
            @Size(max = 1000) String violationReason,
            @DecimalMin("0") BigDecimal refundedAmount
    ) { }

    public record DisputeEarlySettlementRequest(
            @NotBlank @Size(max = 1000) String reason
    ) { }

    public record AcceptOrderRequest(
            boolean accepted,
            @Size(max = 1000) String comment
    ) { }

    public record RescheduleOrderRequest(
            @NotNull LocalDate newFlightDate,
            @Size(max = 500) String reason
    ) { }

    public record ReportNoShowRequest(
            @NotBlank @Size(max = 1000) String reason
    ) { }

    public record AdminResolveDisputeRequest(
            @NotNull @DecimalMin("0") BigDecimal finalTotalAmount,
            @DecimalMin("0") BigDecimal refundToCustomerAmount,
            boolean recordViolation,
            @Size(max = 1000) String violationReason,
            @NotBlank @Size(max = 1000) String resolutionNote
    ) { }

    public record ExecutionLogResponse(
            UUID id,
            UUID droneId,
            LocalDate flightDate,
            BigDecimal sprayedAreaHa,
            String unfinishedReason,
            String flightLogPhotoUrl,
            boolean plannedContinuation,
            Instant createdAt
    ) { }

    public record EarlySettlementCalculation(
            BigDecimal doneRatio,
            BigDecimal earlyTravel,
            BigDecimal earlyTotal,
            BigDecimal depositAmount,
            BigDecimal finalDue,
            BigDecimal commission,
            BigDecimal partnerEarning
    ) { }

    public record ExecutionStateResponse(
            UUID orderId,
            String orderCode,
            OrderStatus status,
            int plannedDays,
            int daysFlown,
            BigDecimal measuredAreaHa,
            BigDecimal sprayedAreaHa,
            BigDecimal remainingAreaHa,
            LocalDate resumeDate,
            LocalDate proposedResumeDate,
            LocalDate resumeDeadline,
            BigDecimal earlySettlementTotal,
            BigDecimal earlySettlementFinalDue,
            BigDecimal walletDeducted,
            BigDecimal bankRemainingDue,
            BigDecimal refundedToWallet,
            BigDecimal commissionAmount,
            BigDecimal partnerEarningAmount,
            String checkoutUrl,
            List<ExecutionLogResponse> logs
    ) { }
}
