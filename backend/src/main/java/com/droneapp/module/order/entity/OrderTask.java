package com.droneapp.module.order.entity;

import com.droneapp.module.catalog.entity.ServiceCatalog;
import com.droneapp.module.farm.entity.CropSeason;
import com.droneapp.module.farm.entity.Farm;
import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.order.enums.MaterialSupplier;
import com.droneapp.module.order.enums.OrderTaskStatus;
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
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "order_tasks")
public class OrderTask {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false)
    private ServiceOrder order;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "farm_id", nullable = false)
    private Farm farm;

    @Column(name = "line_no", nullable = false)
    private short lineNo;

    @Column(name = "sequence_no", nullable = false)
    private short sequenceNo = 1;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "service_id", nullable = false)
    private ServiceCatalog service;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "field_id", nullable = false)
    private Field field;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "crop_season_id")
    private CropSeason cropSeason;

    @Column(name = "growth_stage_code", length = 40)
    private String growthStageCode;

    @Column(name = "area_ha", nullable = false, precision = 10, scale = 4)
    private BigDecimal areaHa;

    @Column(name = "planned_date")
    private LocalDate plannedDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "material_supplied_by", nullable = false, length = 10)
    private MaterialSupplier materialSuppliedBy = MaterialSupplier.NONE;

    @Column(name = "material_description", columnDefinition = "TEXT")
    private String materialDescription;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private String addons = "[]";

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

    public OrderTask(ServiceOrder order, Farm farm, short lineNo, short sequenceNo, ServiceCatalog service,
                     Field field, BigDecimal areaHa, Instant now) {
        this.id = UUID.randomUUID();
        this.order = order;
        this.farm = farm;
        this.lineNo = lineNo;
        this.sequenceNo = sequenceNo;
        this.service = service;
        this.field = field;
        this.areaHa = areaHa;
        this.status = OrderTaskStatus.PENDING;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public ServiceOrder getOrder() { return order; }
    public Farm getFarm() { return farm; }
    public short getLineNo() { return lineNo; }
    public short getSequenceNo() { return sequenceNo; }
    public ServiceCatalog getService() { return service; }
    public Field getField() { return field; }
    public CropSeason getCropSeason() { return cropSeason; }
    public String getGrowthStageCode() { return growthStageCode; }
    public BigDecimal getAreaHa() { return areaHa; }
    public LocalDate getPlannedDate() { return plannedDate; }
    public MaterialSupplier getMaterialSuppliedBy() { return materialSuppliedBy; }
    public String getMaterialDescription() { return materialDescription; }
    public String getAddons() { return addons; }
    public OrderTaskStatus getStatus() { return status; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public String getNote() { return note; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
