package com.droneapp.module.order.entity;

import com.droneapp.module.order.enums.CancellationSource;
import com.droneapp.module.order.enums.OrderStatus;
import com.droneapp.module.order.enums.OrderType;
import com.droneapp.module.order.enums.PreferredTimeSlot;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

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
    @Column(name = "farmer_id", nullable = false)
    private UUID farmerId;
    @Column(name = "farm_id", nullable = false)
    private UUID farmId;
    @Column(name = "partner_id")
    private UUID partnerId;
    @Enumerated(EnumType.STRING)
    @Column(name = "order_type", nullable = false, length = 15)
    private OrderType orderType;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 25)
    private OrderStatus status = OrderStatus.DRAFT;
    @Column(name = "preferred_start_date", nullable = false)
    private LocalDate preferredStartDate;
    @Column(name = "preferred_end_date", nullable = false)
    private LocalDate preferredEndDate;
    @Enumerated(EnumType.STRING)
    @Column(name = "preferred_time_slot", nullable = false, length = 10)
    private PreferredTimeSlot preferredTimeSlot = PreferredTimeSlot.ANY;
    @Column(name = "service_lat", nullable = false)
    private double serviceLat;
    @Column(name = "service_lng", nullable = false)
    private double serviceLng;
    @Column(name = "service_area_code", length = 10)
    private String serviceAreaCode;
    @Column(name = "total_area_ha", nullable = false, precision = 10, scale = 4)
    private BigDecimal totalAreaHa;
    @Column(name = "contact_name", length = 100)
    private String contactName;
    @Column(name = "contact_phone", nullable = false, length = 20)
    private String contactPhone;
    @Column(columnDefinition = "TEXT")
    private String note;
    @Column(name = "approved_quote_id")
    private UUID approvedQuoteId;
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
    @Column(name = "cancelled_at")
    private Instant cancelledAt;
    @Column(name = "cancelled_by")
    private UUID cancelledBy;
    @Enumerated(EnumType.STRING)
    @Column(name = "cancellation_source", length = 10)
    private CancellationSource cancellationSource;
    @Column(name = "cancellation_reason", columnDefinition = "TEXT")
    private String cancellationReason;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Version
    @Column(nullable = false)
    private long version;

    protected ServiceOrder() { }

    public ServiceOrder(String orderCode, UUID farmerId, UUID farmId, OrderType orderType,
                        LocalDate preferredStartDate, LocalDate preferredEndDate, double serviceLat, double serviceLng,
                        BigDecimal totalAreaHa, String contactPhone, Instant now) {
        this.id = UUID.randomUUID();
        this.orderCode = orderCode;
        this.farmerId = farmerId;
        this.farmId = farmId;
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

    public UUID getId() { return id; }
    public String getOrderCode() { return orderCode; }
    public UUID getFarmerId() { return farmerId; }
    public UUID getFarmId() { return farmId; }
    public UUID getPartnerId() { return partnerId; }
    public OrderType getOrderType() { return orderType; }
    public OrderStatus getStatus() { return status; }
    public LocalDate getPreferredStartDate() { return preferredStartDate; }
    public LocalDate getPreferredEndDate() { return preferredEndDate; }
    public PreferredTimeSlot getPreferredTimeSlot() { return preferredTimeSlot; }
    public double getServiceLat() { return serviceLat; }
    public double getServiceLng() { return serviceLng; }
    public String getServiceAreaCode() { return serviceAreaCode; }
    public BigDecimal getTotalAreaHa() { return totalAreaHa; }
    public String getContactName() { return contactName; }
    public String getContactPhone() { return contactPhone; }
    public String getNote() { return note; }
    public UUID getApprovedQuoteId() { return approvedQuoteId; }
    public Instant getScheduledStartAt() { return scheduledStartAt; }
    public Instant getScheduledEndAt() { return scheduledEndAt; }
    public Instant getSubmittedAt() { return submittedAt; }
    public Instant getMatchedAt() { return matchedAt; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public Instant getCancelledAt() { return cancelledAt; }
    public UUID getCancelledBy() { return cancelledBy; }
    public CancellationSource getCancellationSource() { return cancellationSource; }
    public String getCancellationReason() { return cancellationReason; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public long getVersion() { return version; }
}
