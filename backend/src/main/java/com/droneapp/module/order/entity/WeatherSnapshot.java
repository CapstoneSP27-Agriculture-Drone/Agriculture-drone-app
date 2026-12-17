package com.droneapp.module.order.entity;

import com.droneapp.module.order.enums.Flyability;
import com.droneapp.module.order.enums.WeatherSnapshotType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "weather_snapshots")
public class WeatherSnapshot {
    @Id
    private UUID id;
    @Column(name = "order_id", nullable = false)
    private UUID orderId;
    @Column(name = "order_task_id")
    private UUID orderTaskId;
    @Enumerated(EnumType.STRING)
    @Column(name = "snapshot_type", nullable = false, length = 15)
    private WeatherSnapshotType snapshotType;
    @Column(nullable = false, length = 30)
    private String provider;
    @Column(nullable = false)
    private double lat;
    @Column(nullable = false)
    private double lng;
    @Column(name = "forecast_for", nullable = false)
    private Instant forecastFor;
    @Column(name = "temperature_c", precision = 4, scale = 1)
    private BigDecimal temperatureC;
    @Column(name = "humidity_pct")
    private Short humidityPct;
    @Column(name = "wind_speed_ms", precision = 4, scale = 1)
    private BigDecimal windSpeedMs;
    @Column(name = "wind_gust_ms", precision = 4, scale = 1)
    private BigDecimal windGustMs;
    @Column(name = "wind_direction_deg")
    private Short windDirectionDeg;
    @Column(name = "rain_probability_pct")
    private Short rainProbabilityPct;
    @Column(name = "precipitation_mm", precision = 6, scale = 2)
    private BigDecimal precipitationMm;
    @Column(name = "weather_code", length = 20)
    private String weatherCode;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private Flyability flyability;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "raw_payload", columnDefinition = "jsonb")
    private String rawPayload;
    @Column(name = "captured_at", nullable = false)
    private Instant capturedAt;

    protected WeatherSnapshot() { }

    public WeatherSnapshot(UUID orderId, UUID orderTaskId, WeatherSnapshotType snapshotType, String provider,
                           double lat, double lng, Instant forecastFor, Flyability flyability, Instant now) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.orderTaskId = orderTaskId;
        this.snapshotType = snapshotType;
        this.provider = provider;
        this.lat = lat;
        this.lng = lng;
        this.forecastFor = forecastFor;
        this.flyability = flyability;
        this.capturedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getOrderTaskId() { return orderTaskId; }
    public WeatherSnapshotType getSnapshotType() { return snapshotType; }
    public String getProvider() { return provider; }
    public double getLat() { return lat; }
    public double getLng() { return lng; }
    public Instant getForecastFor() { return forecastFor; }
    public BigDecimal getTemperatureC() { return temperatureC; }
    public Short getHumidityPct() { return humidityPct; }
    public BigDecimal getWindSpeedMs() { return windSpeedMs; }
    public BigDecimal getWindGustMs() { return windGustMs; }
    public Short getWindDirectionDeg() { return windDirectionDeg; }
    public Short getRainProbabilityPct() { return rainProbabilityPct; }
    public BigDecimal getPrecipitationMm() { return precipitationMm; }
    public String getWeatherCode() { return weatherCode; }
    public Flyability getFlyability() { return flyability; }
    public String getRawPayload() { return rawPayload; }
    public Instant getCapturedAt() { return capturedAt; }
}
