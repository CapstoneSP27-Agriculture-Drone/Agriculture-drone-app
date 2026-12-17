package com.droneapp.module.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "service_addon_applicability")
public class ServiceAddonApplicability {
    @EmbeddedId
    private Id id;

    protected ServiceAddonApplicability() { }

    public ServiceAddonApplicability(UUID serviceId, UUID addonId) {
        this.id = new Id(serviceId, addonId);
    }

    public Id getId() { return id; }
    public UUID getServiceId() { return id.serviceId; }
    public UUID getAddonId() { return id.addonId; }

    @Embeddable
    public static class Id implements Serializable {
        @Column(name = "service_id", nullable = false)
        private UUID serviceId;
        @Column(name = "addon_id", nullable = false)
        private UUID addonId;

        protected Id() { }

        public Id(UUID serviceId, UUID addonId) {
            this.serviceId = serviceId;
            this.addonId = addonId;
        }

        public UUID getServiceId() { return serviceId; }
        public UUID getAddonId() { return addonId; }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof Id other)) return false;
            return Objects.equals(serviceId, other.serviceId) && Objects.equals(addonId, other.addonId);
        }

        @Override
        public int hashCode() { return Objects.hash(serviceId, addonId); }
    }
}
