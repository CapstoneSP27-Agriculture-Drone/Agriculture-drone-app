package com.droneapp.module.payment.entity;

import com.droneapp.module.payment.enums.ContractStatus;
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
@Table(name = "contracts")
public class Contract {
    @Id
    private UUID id;
    @Column(name = "contract_no", nullable = false, unique = true, length = 30)
    private String contractNo;
    @Column(name = "order_id", nullable = false)
    private UUID orderId;
    @Column(name = "quote_id", nullable = false)
    private UUID quoteId;
    @Column(name = "template_id", nullable = false)
    private UUID templateId;
    @Column(name = "farmer_id", nullable = false)
    private UUID farmerId;
    @Column(name = "partner_id", nullable = false)
    private UUID partnerId;
    @Column(name = "content_snapshot", nullable = false, columnDefinition = "TEXT")
    private String contentSnapshot;
    @Column(name = "content_hash", nullable = false, length = 64)
    private String contentHash;
    @Column(name = "total_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal totalAmount;
    @Column(name = "document_url", columnDefinition = "TEXT")
    private String documentUrl;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ContractStatus status = ContractStatus.PENDING_SIGNATURES;
    @Column(name = "expires_at")
    private Instant expiresAt;
    @Column(name = "signed_at")
    private Instant signedAt;
    @Column(name = "voided_at")
    private Instant voidedAt;
    @Column(name = "void_reason", columnDefinition = "TEXT")
    private String voidReason;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Contract() { }

    public Contract(String contractNo, UUID orderId, UUID quoteId, UUID templateId, UUID farmerId, UUID partnerId,
                    String contentSnapshot, String contentHash, BigDecimal totalAmount, Instant expiresAt, Instant now) {
        this.id = UUID.randomUUID();
        this.contractNo = contractNo;
        this.orderId = orderId;
        this.quoteId = quoteId;
        this.templateId = templateId;
        this.farmerId = farmerId;
        this.partnerId = partnerId;
        this.contentSnapshot = contentSnapshot;
        this.contentHash = contentHash;
        this.totalAmount = totalAmount;
        this.status = ContractStatus.PENDING_SIGNATURES;
        this.expiresAt = expiresAt;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getContractNo() { return contractNo; }
    public UUID getOrderId() { return orderId; }
    public UUID getQuoteId() { return quoteId; }
    public UUID getTemplateId() { return templateId; }
    public UUID getFarmerId() { return farmerId; }
    public UUID getPartnerId() { return partnerId; }
    public String getContentSnapshot() { return contentSnapshot; }
    public String getContentHash() { return contentHash; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public String getDocumentUrl() { return documentUrl; }
    public ContractStatus getStatus() { return status; }
    public Instant getExpiresAt() { return expiresAt; }
    public Instant getSignedAt() { return signedAt; }
    public Instant getVoidedAt() { return voidedAt; }
    public String getVoidReason() { return voidReason; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
