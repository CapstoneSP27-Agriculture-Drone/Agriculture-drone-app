package com.droneapp.module.execution.entity;

import com.droneapp.module.execution.enums.WaypointAction;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.math.BigDecimal;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "flight_waypoints")
public class FlightWaypoint {
    @EmbeddedId
    private Id id;
    @Column(nullable = false)
    private double lat;
    @Column(nullable = false)
    private double lng;
    @Column(name = "altitude_m", nullable = false, precision = 5, scale = 2)
    private BigDecimal altitudeM;
    @Column(name = "speed_ms", precision = 5, scale = 2)
    private BigDecimal speedMs;
    @Column(name = "heading_deg", precision = 5, scale = 2)
    private BigDecimal headingDeg;
    @Column(name = "pass_no")
    private Integer passNo;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private WaypointAction action = WaypointAction.WAYPOINT;
    @Column(name = "hold_seconds", nullable = false)
    private short holdSeconds;

    protected FlightWaypoint() { }

    public FlightWaypoint(UUID missionId, int seqNo, double lat, double lng, BigDecimal altitudeM,
                          WaypointAction action) {
        this.id = new Id(missionId, seqNo);
        this.lat = lat;
        this.lng = lng;
        this.altitudeM = altitudeM;
        this.action = action;
    }

    public Id getId() { return id; }
    public UUID getMissionId() { return id.missionId; }
    public int getSeqNo() { return id.seqNo; }
    public double getLat() { return lat; }
    public double getLng() { return lng; }
    public BigDecimal getAltitudeM() { return altitudeM; }
    public BigDecimal getSpeedMs() { return speedMs; }
    public BigDecimal getHeadingDeg() { return headingDeg; }
    public Integer getPassNo() { return passNo; }
    public WaypointAction getAction() { return action; }
    public short getHoldSeconds() { return holdSeconds; }

    @Embeddable
    public static class Id implements Serializable {
        @Column(name = "mission_id", nullable = false)
        private UUID missionId;
        @Column(name = "seq_no", nullable = false)
        private int seqNo;

        protected Id() { }

        public Id(UUID missionId, int seqNo) {
            this.missionId = missionId;
            this.seqNo = seqNo;
        }

        public UUID getMissionId() { return missionId; }
        public int getSeqNo() { return seqNo; }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof Id other)) return false;
            return seqNo == other.seqNo && Objects.equals(missionId, other.missionId);
        }

        @Override
        public int hashCode() { return Objects.hash(missionId, seqNo); }
    }
}
