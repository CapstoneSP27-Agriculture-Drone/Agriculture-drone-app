package com.droneapp.module.order.entity;

import com.droneapp.module.farm.entity.Farm;
import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.enums.CancelReason;
import com.droneapp.module.order.enums.CancellationSource;
import com.droneapp.module.order.enums.NoPartnerReason;
import com.droneapp.module.order.enums.OrderStatus;
import com.droneapp.module.order.enums.OrderType;
import com.droneapp.module.order.enums.PreferredTimeSlot;
import com.droneapp.module.partner.entity.Drone;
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
import jakarta.persistence.Version;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "service_orders")
public class ServiceOrder {
    @Id
    private UUID id;

    @Column(name = "order_code", nullable = false, unique = true, length = 20)
    private String orderCode;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "farmer_id", nullable = false)
    private User farmer;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "farm_id", nullable = false)
    private Farm farm;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "field_id")
    private Field field;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "partner_id")
    private PartnerProfile partner;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "drone_id")
    private Drone drone;

    @Enumerated(EnumType.STRING)
    @Column(name = "order_type", nullable = false, length = 15)
    private OrderType orderType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 25)
    private OrderStatus status = OrderStatus.DRAFT;

    @Column(name = "flight_date")
    private LocalDate flightDate;

    @Column(name = "pesticide_note", columnDefinition = "TEXT")
    private String pesticideNote;

    @Column(name = "preferred_start_date", nullable = false)
    private LocalDate preferredStartDate;

    @Column(name = "preferred_end_date", nullable = false)
    private LocalDate preferredEndDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "preferred_time_slot", nullable = false, length = 15)
    private PreferredTimeSlot preferredTimeSlot = PreferredTimeSlot.ANY;

    @Column(name = "service_lat", nullable = false)
    private double serviceLat;

    @Column(name = "service_lng", nullable = false)
    private double serviceLng;

    @Column(name = "service_province", length = 100)
    private String serviceProvince;

    @Column(name = "total_area_ha", nullable = false, precision = 10, scale = 4)
    private BigDecimal totalAreaHa;

    @Column(name = "distance_km", precision = 8, scale = 2)
    private BigDecimal distanceKm;

    @Column(name = "fly_fee", precision = 14, scale = 0)
    private BigDecimal flyFee;

    @Column(name = "travel_fee", precision = 14, scale = 0)
    private BigDecimal travelFee;

    @Column(name = "surcharge", precision = 14, scale = 0)
    private BigDecimal surcharge;

    @Column(name = "quoted_total", precision = 14, scale = 0)
    private BigDecimal quotedTotal;

    @Column(name = "deposit_amount", precision = 14, scale = 0)
    private BigDecimal depositAmount;

    @Column(name = "estimated_flight_km", precision = 8, scale = 2)
    private BigDecimal estimatedFlightKm;

    @Column(name = "planned_days", nullable = false)
    private int plannedDays = 1;

    @Column(name = "trip_fee", precision = 14, scale = 0)
    private BigDecimal tripFee;

    @Column(name = "extra_trip_fee", nullable = false, precision = 14, scale = 0)
    private BigDecimal extraTripFee = BigDecimal.ZERO;

    @Column(name = "sprayed_area_ha", nullable = false, precision = 10, scale = 4)
    private BigDecimal sprayedAreaHa = BigDecimal.ZERO;

    @Column(name = "days_flown", nullable = false)
    private int daysFlown = 0;

    @Column(name = "resume_date")
    private LocalDate resumeDate;

    @Column(name = "proposed_resume_date")
    private LocalDate proposedResumeDate;

    @Column(name = "resume_deadline")
    private LocalDate resumeDeadline;

    @Column(name = "first_unplanned_partial_at")
    private Instant firstUnplannedPartialAt;

    @Column(name = "progress_reminded_at")
    private Instant progressRemindedAt;

    @Column(name = "admin_contact_escalated_at")
    private Instant adminContactEscalatedAt;

    @Column(name = "early_settlement_total", precision = 14, scale = 0)
    private BigDecimal earlySettlementTotal;

    @Column(name = "early_settlement_final_due", precision = 14, scale = 0)
    private BigDecimal earlySettlementFinalDue;

    @Column(name = "early_settlement_confirmed_at")
    private Instant earlySettlementConfirmedAt;

    @Column(name = "early_settlement_dispute_note", columnDefinition = "TEXT")
    private String earlySettlementDisputeNote;

    @Column(name = "final_payment_due_at")
    private Instant finalPaymentDueAt;

    @Column(name = "partner_advance_released_at")
    private Instant partnerAdvanceReleasedAt;

    @Column(name = "contact_name", length = 100)
    private String contactName;

    @Column(name = "contact_phone", nullable = false, length = 20)
    private String contactPhone;

    @Column(columnDefinition = "TEXT")
    private String note;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "agronomy_checks", nullable = false, columnDefinition = "jsonb")
    private String agronomyChecks = "[]";

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "weather_snapshots", nullable = false, columnDefinition = "jsonb")
    private String weatherSnapshots = "[]";

    @Column(name = "matching_round_no", nullable = false)
    private short matchingRoundNo;

    @Enumerated(EnumType.STRING)
    @Column(name = "no_partner_reason", length = 25)
    private NoPartnerReason noPartnerReason;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "approved_quote_id")
    private Quote approvedQuote;

    @Column(name = "offer_expires_at")
    private Instant offerExpiresAt;

    @Column(name = "hold_expires_at")
    private Instant holdExpiresAt;

    @Column(name = "deposit_paid_at")
    private Instant depositPaidAt;

    @Column(name = "contract_confirmed_at")
    private Instant contractConfirmedAt;

    @Column(name = "scheduled_start_at")
    private Instant scheduledStartAt;

    @Column(name = "scheduled_end_at")
    private Instant scheduledEndAt;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    @Column(name = "matched_at")
    private Instant matchedAt;

    @Column(name = "started_at")
    private Instant startedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "accepted_at")
    private Instant acceptedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "accepted_by")
    private User acceptedBy;

    @Column(name = "accepted_is_auto", nullable = false)
    private boolean acceptedIsAuto;

    @Column(name = "acceptance_comment", columnDefinition = "TEXT")
    private String acceptanceComment;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "cancelled_by")
    private User cancelledBy;

    @Enumerated(EnumType.STRING)
    @Column(name = "cancellation_source", length = 10)
    private CancellationSource cancellationSource;

    @Enumerated(EnumType.STRING)
    @Column(name = "cancel_reason", length = 30)
    private CancelReason cancelReason;

    @Column(name = "cancellation_reason", columnDefinition = "TEXT")
    private String cancellationReason;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(nullable = false)
    private Long version;

    protected ServiceOrder() { }

    public ServiceOrder(String orderCode, User farmer, Farm farm, OrderType orderType,
                        LocalDate preferredStartDate, LocalDate preferredEndDate, double serviceLat, double serviceLng,
                        BigDecimal totalAreaHa, String contactPhone, Instant now) {
        this.id = UUID.randomUUID();
        this.orderCode = orderCode;
        this.farmer = farmer;
        this.farm = farm;
        this.orderType = orderType;
        this.status = OrderStatus.DRAFT;
        this.preferredStartDate = preferredStartDate;
        this.preferredEndDate = preferredEndDate;
        this.serviceLat = serviceLat;
        this.serviceLng = serviceLng;
        this.totalAreaHa = totalAreaHa;
        this.contactPhone = contactPhone;
        this.createdAt = now;
        this.updatedAt = now;
    }

    /** Factory for Flow 3 single-flight contracts (1 contract = 1 flight on 1 approved field). */
    public static ServiceOrder createFlow3Contract(String orderCode, User farmer, Field field,
                                                   LocalDate flightDate, String pesticideNote,
                                                   Instant offerExpiresAt, Instant now) {
        double lat = field.getCentroidLat() != null ? field.getCentroidLat() : 0.0;
        double lng = field.getCentroidLng() != null ? field.getCentroidLng() : 0.0;
        BigDecimal areaHa = field.getMeasuredAreaHa() != null ? field.getMeasuredAreaHa() : BigDecimal.ZERO;
        String phone = farmer.getPhone() != null && !farmer.getPhone().isBlank() ? farmer.getPhone() : "N/A";

        ServiceOrder order = new ServiceOrder(
                orderCode,
                farmer,
                field.getFarm(),
                OrderType.SINGLE_TASK,
                flightDate,
                flightDate,
                lat,
                lng,
                areaHa,
                phone,
                now
        );
        order.field = field;
        order.flightDate = flightDate;
        order.pesticideNote = pesticideNote == null || pesticideNote.isBlank() ? null : pesticideNote.strip();
        order.serviceProvince = field.getProvince();
        order.contactName = farmer.getFullName();
        order.status = OrderStatus.PENDING_PARTNER;
        order.matchingRoundNo = 1;
        order.submittedAt = now;
        order.offerExpiresAt = offerExpiresAt;
        return order;
    }

    public void assignAcceptedPartner(PartnerProfile partner, Drone drone,
                                      BigDecimal distanceKm, BigDecimal flyFee,
                                      BigDecimal travelFee, BigDecimal surcharge,
                                      BigDecimal quotedTotal, BigDecimal depositAmount,
                                      BigDecimal estimatedFlightKm,
                                      Instant matchedAt, Instant holdExpiresAt, Instant now) {
        this.partner = partner;
        this.drone = drone;
        this.distanceKm = distanceKm;
        this.flyFee = flyFee;
        this.travelFee = travelFee;
        this.surcharge = surcharge;
        this.quotedTotal = quotedTotal;
        this.depositAmount = depositAmount;
        this.estimatedFlightKm = estimatedFlightKm;
        this.status = OrderStatus.AWAITING_DEPOSIT;
        this.matchedAt = matchedAt;
        this.holdExpiresAt = holdExpiresAt;
        this.updatedAt = now;
    }

    public void confirmContract(Instant now) {
        this.contractConfirmedAt = now;
        this.updatedAt = now;
    }

    public void markScheduled(Instant depositPaidAt, Instant now) {
        this.status = OrderStatus.SCHEDULED;
        this.depositPaidAt = depositPaidAt;
        this.updatedAt = now;
    }

    public void startSpraying(Instant now) {
        this.status = OrderStatus.IN_PROGRESS;
        if (this.startedAt == null) {
            this.startedAt = now;
        }
        this.progressRemindedAt = null;
        this.adminContactEscalatedAt = null;
        this.updatedAt = now;
    }

    public void markPendingAcceptance(BigDecimal totalSprayedHa, Instant now) {
        this.sprayedAreaHa = totalSprayedHa;
        this.daysFlown = Math.max(1, this.daysFlown + 1);
        this.status = OrderStatus.PENDING_ACCEPTANCE;
        this.resumeDate = null;
        this.proposedResumeDate = null;
        this.updatedAt = now;
    }

    public void returnToScheduledForReschedule(Instant now) {
        this.status = OrderStatus.SCHEDULED;
        this.progressRemindedAt = null;
        this.adminContactEscalatedAt = null;
        this.updatedAt = now;
    }

    public void markPartiallyDone(BigDecimal newTotalSprayedHa, boolean unplanned, LocalDate deadlineIfFirstUnplanned,
                                  Instant now) {
        this.sprayedAreaHa = newTotalSprayedHa;
        this.daysFlown = this.daysFlown + 1;
        this.status = OrderStatus.PARTIALLY_DONE;
        this.proposedResumeDate = null;
        this.progressRemindedAt = null;
        this.adminContactEscalatedAt = null;
        if (unplanned && this.firstUnplannedPartialAt == null) {
            this.firstUnplannedPartialAt = now;
            this.resumeDeadline = deadlineIfFirstUnplanned;
        }
        this.updatedAt = now;
    }

    public void proposeResumeDate(LocalDate proposedDate, Instant now) {
        this.proposedResumeDate = proposedDate;
        this.updatedAt = now;
    }

    public void confirmResumeDate(LocalDate confirmedDate, Instant now) {
        this.resumeDate = confirmedDate;
        this.proposedResumeDate = null;
        this.updatedAt = now;
    }

    public void resumeSpraying(Drone selectedDrone, Instant now) {
        if (selectedDrone != null) {
            this.drone = selectedDrone;
        }
        this.status = OrderStatus.IN_PROGRESS;
        this.progressRemindedAt = null;
        this.adminContactEscalatedAt = null;
        this.updatedAt = now;
    }

    public void applyEarlySettlement(BigDecimal confirmedSprayedHa, BigDecimal earlyTotal, BigDecimal finalDue,
                                     OrderStatus nextStatus, Instant now) {
        this.sprayedAreaHa = confirmedSprayedHa;
        this.earlySettlementTotal = earlyTotal;
        this.earlySettlementFinalDue = finalDue;
        this.earlySettlementConfirmedAt = now;
        this.earlySettlementDisputeNote = null;
        this.status = nextStatus;
        if (nextStatus == OrderStatus.COMPLETED) {
            this.completedAt = now;
        } else if (nextStatus == OrderStatus.AWAITING_FINAL_PAYMENT) {
            this.finalPaymentDueAt = now;
        }
        this.updatedAt = now;
    }

    public void completeFinalPayment(Instant now) {
        this.status = OrderStatus.COMPLETED;
        this.completedAt = now;
        this.updatedAt = now;
    }

    public void markAccepted(User acceptedBy, boolean autoAccepted, String comment, OrderStatus nextStatus, Instant now) {
        this.acceptedBy = acceptedBy;
        this.acceptedIsAuto = autoAccepted;
        this.acceptanceComment = comment == null || comment.isBlank() ? null : comment.strip();
        this.acceptedAt = now;
        this.status = nextStatus;
        if (nextStatus == OrderStatus.COMPLETED) {
            this.completedAt = now;
        } else if (nextStatus == OrderStatus.AWAITING_FINAL_PAYMENT) {
            this.finalPaymentDueAt = now;
        }
        this.updatedAt = now;
    }

    public void rescheduleFlightDate(LocalDate newFlightDate, Instant now) {
        this.flightDate = newFlightDate;
        this.preferredStartDate = newFlightDate;
        this.preferredEndDate = newFlightDate;
        this.resumeDate = null;
        this.proposedResumeDate = null;
        this.updatedAt = now;
    }

    public void disputeEarlySettlement(String reason, Instant now) {
        this.status = OrderStatus.DISPUTED;
        this.earlySettlementDisputeNote = reason == null || reason.isBlank() ? null : reason.strip();
        this.updatedAt = now;
    }

    public void markProgressReminded(Instant now) {
        this.progressRemindedAt = now;
        this.updatedAt = now;
    }

    public void markAdminContactEscalated(Instant now) {
        this.adminContactEscalatedAt = now;
        this.updatedAt = now;
    }

    public void markPartnerAdvanceReleased(Instant now) {
        this.partnerAdvanceReleasedAt = now;
        this.updatedAt = now;
    }

    public void configurePlanForTest(int plannedDays, BigDecimal tripFee, BigDecimal extraTripFee) {
        this.plannedDays = Math.max(1, plannedDays);
        this.tripFee = tripFee;
        this.extraTripFee = extraTripFee == null ? BigDecimal.ZERO : extraTripFee;
    }

    public void cancel(CancellationSource source, User cancelledBy, CancelReason cancelReason,
                       String reasonNote, Instant now) {
        this.status = OrderStatus.CANCELLED;
        this.cancellationSource = source;
        this.cancelledBy = cancelledBy;
        this.cancelReason = cancelReason;
        this.cancellationReason = reasonNote;
        this.cancelledAt = now;
        this.updatedAt = now;
    }

    public void reopenForRebroadcast(Instant newOfferExpiresAt, Instant now) {
        this.partner = null;
        this.drone = null;
        this.distanceKm = null;
        this.flyFee = null;
        this.travelFee = null;
        this.surcharge = null;
        this.quotedTotal = null;
        this.depositAmount = null;
        this.estimatedFlightKm = null;
        this.matchedAt = null;
        this.holdExpiresAt = null;
        this.depositPaidAt = null;
        this.contractConfirmedAt = null;
        this.cancelledAt = null;
        this.cancelledBy = null;
        this.cancellationSource = null;
        this.cancelReason = null;
        this.cancellationReason = null;
        this.status = OrderStatus.PENDING_PARTNER;
        this.matchingRoundNo = (short) (this.matchingRoundNo + 1);
        this.offerExpiresAt = newOfferExpiresAt;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getOrderCode() { return orderCode; }
    public User getFarmer() { return farmer; }
    public Farm getFarm() { return farm; }
    public Field getField() { return field; }
    public PartnerProfile getPartner() { return partner; }
    public Drone getDrone() { return drone; }
    public OrderType getOrderType() { return orderType; }
    public OrderStatus getStatus() { return status; }
    public LocalDate getFlightDate() { return flightDate; }
    public String getPesticideNote() { return pesticideNote; }
    public LocalDate getPreferredStartDate() { return preferredStartDate; }
    public LocalDate getPreferredEndDate() { return preferredEndDate; }
    public PreferredTimeSlot getPreferredTimeSlot() { return preferredTimeSlot; }
    public double getServiceLat() { return serviceLat; }
    public double getServiceLng() { return serviceLng; }
    public String getServiceProvince() { return serviceProvince; }
    public BigDecimal getTotalAreaHa() { return totalAreaHa; }
    public BigDecimal getDistanceKm() { return distanceKm; }
    public BigDecimal getFlyFee() { return flyFee; }
    public BigDecimal getTravelFee() { return travelFee; }
    public BigDecimal getSurcharge() { return surcharge; }
    public BigDecimal getQuotedTotal() { return quotedTotal; }
    public BigDecimal getDepositAmount() { return depositAmount; }
    public BigDecimal getEstimatedFlightKm() { return estimatedFlightKm; }
    public int getPlannedDays() { return plannedDays; }
    public BigDecimal getTripFee() { return tripFee != null ? tripFee : (travelFee != null ? travelFee : BigDecimal.ZERO); }
    public BigDecimal getExtraTripFee() { return extraTripFee == null ? BigDecimal.ZERO : extraTripFee; }
    public BigDecimal getSprayedAreaHa() { return sprayedAreaHa == null ? BigDecimal.ZERO : sprayedAreaHa; }
    public int getDaysFlown() { return daysFlown; }
    public LocalDate getResumeDate() { return resumeDate; }
    public LocalDate getProposedResumeDate() { return proposedResumeDate; }
    public LocalDate getResumeDeadline() { return resumeDeadline; }
    public Instant getFirstUnplannedPartialAt() { return firstUnplannedPartialAt; }
    public Instant getProgressRemindedAt() { return progressRemindedAt; }
    public Instant getAdminContactEscalatedAt() { return adminContactEscalatedAt; }
    public BigDecimal getEarlySettlementTotal() { return earlySettlementTotal; }
    public BigDecimal getEarlySettlementFinalDue() { return earlySettlementFinalDue; }
    public Instant getEarlySettlementConfirmedAt() { return earlySettlementConfirmedAt; }
    public String getEarlySettlementDisputeNote() { return earlySettlementDisputeNote; }
    public Instant getFinalPaymentDueAt() { return finalPaymentDueAt; }
    public Instant getPartnerAdvanceReleasedAt() { return partnerAdvanceReleasedAt; }
    public String getContactName() { return contactName; }
    public String getContactPhone() { return contactPhone; }
    public String getNote() { return note; }
    public String getAgronomyChecks() { return agronomyChecks; }
    public String getWeatherSnapshots() { return weatherSnapshots; }
    public short getMatchingRoundNo() { return matchingRoundNo; }
    public NoPartnerReason getNoPartnerReason() { return noPartnerReason; }
    public Quote getApprovedQuote() { return approvedQuote; }
    public Instant getOfferExpiresAt() { return offerExpiresAt; }
    public Instant getHoldExpiresAt() { return holdExpiresAt; }
    public Instant getDepositPaidAt() { return depositPaidAt; }
    public Instant getContractConfirmedAt() { return contractConfirmedAt; }
    public Instant getScheduledStartAt() { return scheduledStartAt; }
    public Instant getScheduledEndAt() { return scheduledEndAt; }
    public Instant getSubmittedAt() { return submittedAt; }
    public Instant getMatchedAt() { return matchedAt; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public Instant getAcceptedAt() { return acceptedAt; }
    public User getAcceptedBy() { return acceptedBy; }
    public boolean isAcceptedIsAuto() { return acceptedIsAuto; }
    public String getAcceptanceComment() { return acceptanceComment; }
    public Instant getCancelledAt() { return cancelledAt; }
    public User getCancelledBy() { return cancelledBy; }
    public CancellationSource getCancellationSource() { return cancellationSource; }
    public CancelReason getCancelReason() { return cancelReason; }
    public String getCancellationReason() { return cancellationReason; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Long getVersion() { return version; }
}
