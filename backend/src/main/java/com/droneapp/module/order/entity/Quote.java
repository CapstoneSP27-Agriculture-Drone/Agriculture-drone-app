package com.droneapp.module.order.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.enums.QuoteStatus;
import com.droneapp.module.partner.entity.PartnerProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "quotes")
public class Quote {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false)
    private ServiceOrder order;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "matching_offer_id")
    private MatchingOffer matchingOffer;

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

    @Column(name = "combo_code", length = 40)
    private String comboCode;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "line_items", nullable = false, columnDefinition = "jsonb")
    private String lineItems = "[]";

    @Column(name = "valid_until")
    private Instant validUntil;

    @Column(name = "sent_at")
    private Instant sentAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "decided_by")
    private User decidedBy;

    @Column(name = "decided_at")
    private Instant decidedAt;

    @Column(name = "decline_reason", columnDefinition = "TEXT")
    private String declineReason;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Quote() { }

    public Quote(ServiceOrder order, PartnerProfile partner, MatchingOffer matchingOffer, int revisionNo,
                 BigDecimal serviceAmount, BigDecimal addonAmount, BigDecimal travelFeeAmount,
                 BigDecimal surchargeAmount, BigDecimal comboDiscountAmount, Instant now) {
        this.id = UUID.randomUUID();
        this.order = order;
        this.partner = partner;
        this.matchingOffer = matchingOffer;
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
    public ServiceOrder getOrder() { return order; }
    public PartnerProfile getPartner() { return partner; }
    public MatchingOffer getMatchingOffer() { return matchingOffer; }
    public int getRevisionNo() { return revisionNo; }
    public QuoteStatus getStatus() { return status; }
    public BigDecimal getServiceAmount() { return serviceAmount; }
    public BigDecimal getAddonAmount() { return addonAmount; }
    public BigDecimal getTravelFeeAmount() { return travelFeeAmount; }
    public BigDecimal getSurchargeAmount() { return surchargeAmount; }
    public BigDecimal getComboDiscountAmount() { return comboDiscountAmount; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public BigDecimal getTravelDistanceKm() { return travelDistanceKm; }
    public String getComboCode() { return comboCode; }
    public String getLineItems() { return lineItems; }
    public Instant getValidUntil() { return validUntil; }
    public Instant getSentAt() { return sentAt; }
    public User getDecidedBy() { return decidedBy; }
    public Instant getDecidedAt() { return decidedAt; }
    public String getDeclineReason() { return declineReason; }
    public Instant getCreatedAt() { return createdAt; }
}
