package com.droneapp.module.pricing.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "combo_discount_rule_services")
public class ComboDiscountRuleService {
    @EmbeddedId
    private Id id;

    protected ComboDiscountRuleService() { }

    public ComboDiscountRuleService(UUID ruleId, UUID serviceId) {
        this.id = new Id(ruleId, serviceId);
    }

    public Id getId() { return id; }
    public UUID getRuleId() { return id.ruleId; }
    public UUID getServiceId() { return id.serviceId; }

    @Embeddable
    public static class Id implements Serializable {
        @Column(name = "rule_id", nullable = false)
        private UUID ruleId;
        @Column(name = "service_id", nullable = false)
        private UUID serviceId;

        protected Id() { }

        public Id(UUID ruleId, UUID serviceId) {
            this.ruleId = ruleId;
            this.serviceId = serviceId;
        }

        public UUID getRuleId() { return ruleId; }
        public UUID getServiceId() { return serviceId; }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof Id other)) return false;
            return Objects.equals(ruleId, other.ruleId) && Objects.equals(serviceId, other.serviceId);
        }

        @Override
        public int hashCode() { return Objects.hash(ruleId, serviceId); }
    }
}
