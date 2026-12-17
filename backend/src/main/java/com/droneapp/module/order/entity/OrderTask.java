package com.droneapp.module.order.entity;

import com.droneapp.module.farm.enums.MaterialSupplier;
import com.droneapp.module.order.enums.OrderTaskStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "order_tasks")
public class OrderTask {
    @Id
    private UUID id;
    @Column(name = "order_id", nullable = false)
    private UUID orderId;
    @Column(name = "farm_id", nullable = false)
    private UUID farmId;
    @Column(name = "line_no", nullable = false)
    private short lineNo;
    @Column(name = "sequence_no", nullable = false)
    private short sequenceNo = 1;
    @Column(name = "service_id", nullable = false)
    private UUID serviceId;
    @Column(name = "field_id", nullable = false)
    private UUID fieldId;
    @Column(name = "crop_season_id")
    private UUID cropSeasonId;
    @Column(name = "growth_stage_id")
    private UUID growthStageId;
    @Column(name = "area_ha", nullable = false, precision = 10, scale = 4)
    private BigDecimal areaHa;
    @Column(name = "planned_date")
    private LocalDate plannedDate;
    @Enumerated(EnumType.STRING)
    @Column(name = "material_supplied_by", nullable = false, length = 10)
    private MaterialSupplier materialSuppliedBy = MaterialSupplier.NONE;
    @Column(name = "material_description", columnDefinition = "TEXT")
    private String materialDescription;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private OrderTaskStatus status = OrderTaskStatus.PENDING;
    @Column(name = "started_at")
    private Instant startedAt;
    @Column(name = "completed_at")
    private Instant completedAt;
    @Column(columnDefinition = "TEXT")
    private String note;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected OrderTask() { }

    public OrderTask(UUID orderId, UUID farmId, short lineNo, short sequenceNo, UUID serviceId, UUID fieldId,
                     BigDecimal areaHa, Instant now) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.farmId = farmId;
        this.lineNo = lineNo;
        this.sequenceNo = sequenceNo;
        this.serviceId = serviceId;
        this.fieldId = fieldId;
        this.areaHa = areaHa;
        this.status = OrderTaskStatus.PENDING;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getFarmId() { return farmId; }
    public short getLineNo() { return lineNo; }
    public short getSequenceNo() { return sequenceNo; }
    public UUID getServiceId() { return serviceId; }
    public UUID getFieldId() { return fieldId; }
    public UUID getCropSeasonId() { return cropSeasonId; }
    public UUID getGrowthStageId() { return growthStageId; }
    public BigDecimal getAreaHa() { return areaHa; }
    public LocalDate getPlannedDate() { return plannedDate; }
    public MaterialSupplier getMaterialSuppliedBy() { return materialSuppliedBy; }
    public String getMaterialDescription() { return materialDescription; }
    public OrderTaskStatus getStatus() { return status; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public String getNote() { return note; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
