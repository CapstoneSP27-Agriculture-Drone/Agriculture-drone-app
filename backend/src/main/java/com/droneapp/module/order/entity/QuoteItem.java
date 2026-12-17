package com.droneapp.module.order.entity;

import com.droneapp.module.order.enums.QuoteItemType;
import com.droneapp.module.order.enums.QuoteItemUnit;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.util.UUID;

@Entity
@Table(name = "quote_items")
public class QuoteItem {
    @Id
    private UUID id;
    @Column(name = "quote_id", nullable = false)
    private UUID quoteId;
    @Column(name = "line_no", nullable = false)
    private int lineNo;
    @Enumerated(EnumType.STRING)
    @Column(name = "item_type", nullable = false, length = 10)
    private QuoteItemType itemType;
    @Column(name = "order_task_id")
    private UUID orderTaskId;
    @Column(name = "service_id")
    private UUID serviceId;
    @Column(name = "addon_id")
    private UUID addonId;
    @Column(nullable = false, length = 255)
    private String description;
    @Column(nullable = false, precision = 12, scale = 4)
    private BigDecimal quantity;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private QuoteItemUnit unit;
    @Column(name = "unit_price", nullable = false, precision = 14, scale = 0)
    private BigDecimal unitPrice;
    @Column(name = "line_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal lineAmount;

    protected QuoteItem() { }

    public QuoteItem(UUID quoteId, int lineNo, QuoteItemType itemType, UUID orderTaskId, UUID serviceId, UUID addonId,
                     String description, BigDecimal quantity, QuoteItemUnit unit, BigDecimal unitPrice,
                     BigDecimal lineAmount) {
        this.id = UUID.randomUUID();
        this.quoteId = quoteId;
        this.lineNo = lineNo;
        this.itemType = itemType;
        this.orderTaskId = orderTaskId;
        this.serviceId = serviceId;
        this.addonId = addonId;
        this.description = description;
        this.quantity = quantity;
        this.unit = unit;
        this.unitPrice = unitPrice;
        this.lineAmount = lineAmount;
    }

    public UUID getId() { return id; }
    public UUID getQuoteId() { return quoteId; }
    public int getLineNo() { return lineNo; }
    public QuoteItemType getItemType() { return itemType; }
    public UUID getOrderTaskId() { return orderTaskId; }
    public UUID getServiceId() { return serviceId; }
    public UUID getAddonId() { return addonId; }
    public String getDescription() { return description; }
    public BigDecimal getQuantity() { return quantity; }
    public QuoteItemUnit getUnit() { return unit; }
    public BigDecimal getUnitPrice() { return unitPrice; }
    public BigDecimal getLineAmount() { return lineAmount; }
}
