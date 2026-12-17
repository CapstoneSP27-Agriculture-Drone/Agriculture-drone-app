package com.droneapp.module.pricing.entity;

import com.droneapp.module.pricing.enums.ConfigScopeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "matching_policies")
public class MatchingPolicy {
    @Id
    private UUID id;
    @Enumerated(EnumType.STRING)
    @Column(name = "scope_type", nullable = false, length = 10)
    private ConfigScopeType scopeType;
    @Column(name = "scope_value", length = 10)
    private String scopeValue;
    @Column(name = "round_no", nullable = false)
    private int roundNo;
    @Column(name = "search_radius_km", nullable = false, precision = 6, scale = 2)
    private BigDecimal searchRadiusKm;
    @Column(name = "offer_timeout_seconds", nullable = false)
    private int offerTimeoutSeconds;
    @Column(name = "max_offers", nullable = false)
    private short maxOffers = 5;
    @Column(name = "include_lower_priority", nullable = false)
    private boolean includeLowerPriority;
    @Column(name = "is_final_round", nullable = false)
    private boolean finalRound;
    @Column(name = "weight_distance", nullable = false, precision = 4, scale = 3)
    private BigDecimal weightDistance = new BigDecimal("0.600");
    @Column(name = "weight_rating", nullable = false, precision = 4, scale = 3)
    private BigDecimal weightRating = new BigDecimal("0.400");
    @Column(name = "effective_from", nullable = false)
    private Instant effectiveFrom;
    @Column(name = "effective_to")
    private Instant effectiveTo;

    protected MatchingPolicy() { }

    public MatchingPolicy(ConfigScopeType scopeType, String scopeValue, int roundNo, BigDecimal searchRadiusKm,
                          int offerTimeoutSeconds, short maxOffers, boolean includeLowerPriority, boolean finalRound,
                          Instant effectiveFrom, Instant effectiveTo) {
        this.id = UUID.randomUUID();
        this.scopeType = scopeType;
        this.scopeValue = scopeValue;
        this.roundNo = roundNo;
        this.searchRadiusKm = searchRadiusKm;
        this.offerTimeoutSeconds = offerTimeoutSeconds;
        this.maxOffers = maxOffers;
        this.includeLowerPriority = includeLowerPriority;
        this.finalRound = finalRound;
        this.effectiveFrom = effectiveFrom;
        this.effectiveTo = effectiveTo;
    }

    public UUID getId() { return id; }
    public ConfigScopeType getScopeType() { return scopeType; }
    public String getScopeValue() { return scopeValue; }
    public int getRoundNo() { return roundNo; }
    public BigDecimal getSearchRadiusKm() { return searchRadiusKm; }
    public int getOfferTimeoutSeconds() { return offerTimeoutSeconds; }
    public short getMaxOffers() { return maxOffers; }
    public boolean isIncludeLowerPriority() { return includeLowerPriority; }
    public boolean isFinalRound() { return finalRound; }
    public BigDecimal getWeightDistance() { return weightDistance; }
    public BigDecimal getWeightRating() { return weightRating; }
    public Instant getEffectiveFrom() { return effectiveFrom; }
    public Instant getEffectiveTo() { return effectiveTo; }
}
