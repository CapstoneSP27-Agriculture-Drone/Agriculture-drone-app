package com.droneapp.module.order.entity;

import com.droneapp.module.order.enums.QuoteStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "quotes")
public class Quote {
    @Id
    private UUID id;
    @Column(name = "order_id", nullable = false)
    private UUID orderId;
    @Column(name = "partner_id", nullable = false)
    private UUID partnerId;
    @Column(name = "matching_offer_id")
    private UUID matchingOfferId;
    @Column(name = "revision_no", nullable = false)
    private int revisionNo;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private QuoteStatus status = QuoteStatus.DRAFT;
    @Column(name = "service_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal serviceAmount = BigDecimal.ZERO;
    @Column(name = "addon_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal addonAmount = BigDecimal.ZERO;
    @Column(name = "travel_fee_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal travelFeeAmount = BigDecimal.ZERO;
    @Column(name = "surcharge_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal surchargeAmount = BigDecimal.ZERO;
    @Column(name = "combo_discount_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal comboDiscountAmount = BigDecimal.ZERO;
    @Column(name = "total_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal totalAmount;
    @Column(name = "travel_distance_km", precision = 8, scale = 2)
    private BigDecimal travelDistanceKm;
    @Column(name = "travel_fee_config_id")
    private UUID travelFeeConfigId;
    @Column(name = "combo_discount_rule_id")
    private UUID comboDiscountRuleId;
    @Column(name = "valid_until")
    private Instant validUntil;
    @Column(name = "sent_at")
    private Instant sentAt;
    @Column(name = "decided_by")
    private UUID decidedBy;
    @Column(name = "decided_at")
    private Instant decidedAt;
    @Column(name = "decline_reason", columnDefinition = "TEXT")
    private String declineReason;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Quote() { }

    public Quote(UUID orderId, UUID partnerId, UUID matchingOfferId, int revisionNo,
                 BigDecimal serviceAmount, BigDecimal addonAmount, BigDecimal travelFeeAmount,
                 BigDecimal surchargeAmount, BigDecimal comboDiscountAmount, Instant now) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.partnerId = partnerId;
        this.matchingOfferId = matchingOfferId;
        this.revisionNo = revisionNo;
        this.status = QuoteStatus.DRAFT;
        this.serviceAmount = serviceAmount;
        this.addonAmount = addonAmount;
        this.travelFeeAmount = travelFeeAmount;
        this.surchargeAmount = surchargeAmount;
        this.comboDiscountAmount = comboDiscountAmount;
        this.totalAmount = serviceAmount.add(addonAmount).add(travelFeeAmount).add(surchargeAmount).subtract(comboDiscountAmount);
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getPartnerId() { return partnerId; }
    public UUID getMatchingOfferId() { return matchingOfferId; }
    public int getRevisionNo() { return revisionNo; }
    public QuoteStatus getStatus() { return status; }
    public BigDecimal getServiceAmount() { return serviceAmount; }
    public BigDecimal getAddonAmount() { return addonAmount; }
    public BigDecimal getTravelFeeAmount() { return travelFeeAmount; }
    public BigDecimal getSurchargeAmount() { return surchargeAmount; }
    public BigDecimal getComboDiscountAmount() { return comboDiscountAmount; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public BigDecimal getTravelDistanceKm() { return travelDistanceKm; }
    public UUID getTravelFeeConfigId() { return travelFeeConfigId; }
    public UUID getComboDiscountRuleId() { return comboDiscountRuleId; }
    public Instant getValidUntil() { return validUntil; }
    public Instant getSentAt() { return sentAt; }
    public UUID getDecidedBy() { return decidedBy; }
    public Instant getDecidedAt() { return decidedAt; }
    public String getDeclineReason() { return declineReason; }
    public Instant getCreatedAt() { return createdAt; }
}
