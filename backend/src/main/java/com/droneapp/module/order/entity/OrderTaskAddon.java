package com.droneapp.module.order.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.math.BigDecimal;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "order_task_addons")
public class OrderTaskAddon {
    @EmbeddedId
    private Id id;
    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal quantity = BigDecimal.ONE;
    @Column(length = 255)
    private String note;

    protected OrderTaskAddon() { }

    public OrderTaskAddon(UUID orderTaskId, UUID addonId, BigDecimal quantity, String note) {
        this.id = new Id(orderTaskId, addonId);
        this.quantity = quantity == null ? BigDecimal.ONE : quantity;
        this.note = note;
    }

    public Id getId() { return id; }
    public UUID getOrderTaskId() { return id.orderTaskId; }
    public UUID getAddonId() { return id.addonId; }
    public BigDecimal getQuantity() { return quantity; }
    public String getNote() { return note; }

    @Embeddable
    public static class Id implements Serializable {
        @Column(name = "order_task_id", nullable = false)
        private UUID orderTaskId;
        @Column(name = "addon_id", nullable = false)
        private UUID addonId;

        protected Id() { }

        public Id(UUID orderTaskId, UUID addonId) {
            this.orderTaskId = orderTaskId;
            this.addonId = addonId;
        }

        public UUID getOrderTaskId() { return orderTaskId; }
        public UUID getAddonId() { return addonId; }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof Id other)) return false;
            return Objects.equals(orderTaskId, other.orderTaskId) && Objects.equals(addonId, other.addonId);
        }

        @Override
        public int hashCode() { return Objects.hash(orderTaskId, addonId); }
    }
}
