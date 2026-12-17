package com.droneapp.module.farm.entity;

import com.droneapp.module.farm.enums.MaterialSupplier;
import com.droneapp.module.farm.enums.MaterialType;
import com.droneapp.module.farm.enums.MaterialUnit;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.util.UUID;

@Entity
@Table(name = "farming_log_materials")
public class FarmingLogMaterial {
    @Id
    private UUID id;
    @Column(name = "farming_log_id", nullable = false)
    private UUID farmingLogId;
    @Enumerated(EnumType.STRING)
    @Column(name = "material_type", nullable = false, length = 20)
    private MaterialType materialType;
    @Column(name = "product_name", nullable = false, length = 150)
    private String productName;
    @Column(name = "active_ingredient", length = 200)
    private String activeIngredient;
    @Column(name = "dosage_per_ha", precision = 10, scale = 3)
    private BigDecimal dosagePerHa;
    @Column(name = "total_quantity", precision = 12, scale = 3)
    private BigDecimal totalQuantity;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private MaterialUnit unit;
    @Enumerated(EnumType.STRING)
    @Column(name = "supplied_by", nullable = false, length = 10)
    private MaterialSupplier suppliedBy = MaterialSupplier.FARMER;
    @Column(name = "pre_harvest_interval_days")
    private Short preHarvestIntervalDays;
    @Column(columnDefinition = "TEXT")
    private String note;

    protected FarmingLogMaterial() { }

    public FarmingLogMaterial(UUID farmingLogId, MaterialType materialType, String productName, String activeIngredient,
                              BigDecimal dosagePerHa, BigDecimal totalQuantity, MaterialUnit unit,
                              MaterialSupplier suppliedBy, Short preHarvestIntervalDays, String note) {
        this.id = UUID.randomUUID();
        this.farmingLogId = farmingLogId;
        this.materialType = materialType;
        this.productName = productName;
        this.activeIngredient = activeIngredient;
        this.dosagePerHa = dosagePerHa;
        this.totalQuantity = totalQuantity;
        this.unit = unit;
        this.suppliedBy = suppliedBy;
        this.preHarvestIntervalDays = preHarvestIntervalDays;
        this.note = note;
    }

    public UUID getId() { return id; }
    public UUID getFarmingLogId() { return farmingLogId; }
    public MaterialType getMaterialType() { return materialType; }
    public String getProductName() { return productName; }
    public String getActiveIngredient() { return activeIngredient; }
    public BigDecimal getDosagePerHa() { return dosagePerHa; }
    public BigDecimal getTotalQuantity() { return totalQuantity; }
    public MaterialUnit getUnit() { return unit; }
    public MaterialSupplier getSuppliedBy() { return suppliedBy; }
    public Short getPreHarvestIntervalDays() { return preHarvestIntervalDays; }
    public String getNote() { return note; }
}
