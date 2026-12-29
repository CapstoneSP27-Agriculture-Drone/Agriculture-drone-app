package com.droneapp.module.payment.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.entity.Quote;
import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.payment.enums.ContractStatus;
import com.droneapp.module.payment.enums.SignatureMethod;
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
import java.util.UUID;

@Entity
@Table(name = "contracts")
public class Contract {
    @Id
    private UUID id;

    @Column(name = "contract_no", nullable = false, unique = true, length = 30)
    private String contractNo;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false)
    private ServiceOrder order;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "quote_id")
    private Quote quote;

    @Column(name = "template_version", nullable = false, length = 20)
    private String templateVersion;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "farmer_id", nullable = false)
    private User farmer;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @Column(name = "content_snapshot", nullable = false, columnDefinition = "TEXT")
    private String contentSnapshot;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "content_hash", nullable = false, length = 64, columnDefinition = "CHAR(64)")
    private String contentHash;

    @Column(name = "total_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal totalAmount;

    @Column(name = "document_url", columnDefinition = "TEXT")
    private String documentUrl;

    @Enumerated(EnumType.STRING)
    @Column(name = "signature_method", nullable = false, length = 10)
    private SignatureMethod signatureMethod = SignatureMethod.CLICKWRAP;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ContractStatus status = ContractStatus.PENDING_SIGNATURES;

    @Column(name = "farmer_signed_at")
    private Instant farmerSignedAt;

    @Column(name = "farmer_sign_ip", length = 45)
    private String farmerSignIp;

    @Column(name = "farmer_sign_user_agent", length = 255)
    private String farmerSignUserAgent;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "partner_signed_by")
    private User partnerSignedBy;

    @Column(name = "partner_signed_at")
    private Instant partnerSignedAt;

    @Column(name = "partner_sign_ip", length = 45)
    private String partnerSignIp;

    @Column(name = "partner_sign_user_agent", length = 255)
    private String partnerSignUserAgent;

    @Column(name = "expires_at")
    private Instant expiresAt;

    @Column(name = "confirmed_at")
    private Instant confirmedAt;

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

    public Contract(String contractNo, ServiceOrder order, Quote quote, String templateVersion, User farmer,
                    PartnerProfile partner, String contentSnapshot, String contentHash, BigDecimal totalAmount,
                    Instant expiresAt, Instant now) {
        this.id = UUID.randomUUID();
        this.contractNo = contractNo;
        this.order = order;
        this.quote = quote;
        this.templateVersion = templateVersion;
        this.farmer = farmer;
        this.partner = partner;
        this.contentSnapshot = contentSnapshot;
        this.contentHash = contentHash;
        this.totalAmount = totalAmount;
        this.signatureMethod = SignatureMethod.CLICKWRAP;
        this.status = ContractStatus.PENDING_SIGNATURES;
        this.expiresAt = expiresAt;
        this.createdAt = now;
        this.updatedAt = now;
    }

    /** Flow 3 constructor: partner has already accepted (partner signed), awaiting farmer confirmation + deposit. */
    public static Contract createForAcceptedOrder(String contractNo, ServiceOrder order, User partnerUser,
                                                  String templateVersion, String contentSnapshot, String contentHash,
                                                  BigDecimal totalAmount, Instant expiresAt, Instant now) {
        Contract c = new Contract(contractNo, order, null, templateVersion, order.getFarmer(),
                order.getPartner(), contentSnapshot, contentHash, totalAmount, expiresAt, now);
        c.status = ContractStatus.PARTIALLY_SIGNED;
        c.partnerSignedBy = partnerUser;
        c.partnerSignedAt = now;
        return c;
    }

    public void confirmByFarmer(String ip, String userAgent, Instant now) {
        this.farmerSignedAt = now;
        this.farmerSignIp = ip;
        this.farmerSignUserAgent = userAgent == null ? null : (userAgent.length() > 255 ? userAgent.substring(0, 255) : userAgent);
        this.confirmedAt = now;
        if (this.partnerSignedAt != null) {
            this.status = ContractStatus.SIGNED;
            this.signedAt = now;
        }
        this.updatedAt = now;
    }

    public void voidContract(String reason, Instant now) {
        this.status = ContractStatus.VOIDED;
        this.voidedAt = now;
        this.voidReason = reason;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getContractNo() { return contractNo; }
    public ServiceOrder getOrder() { return order; }
    public Quote getQuote() { return quote; }
    public String getTemplateVersion() { return templateVersion; }
    public User getFarmer() { return farmer; }
    public PartnerProfile getPartner() { return partner; }
    public String getContentSnapshot() { return contentSnapshot; }
    public String getContentHash() { return contentHash; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public String getDocumentUrl() { return documentUrl; }
    public SignatureMethod getSignatureMethod() { return signatureMethod; }
    public ContractStatus getStatus() { return status; }
    public Instant getFarmerSignedAt() { return farmerSignedAt; }
    public String getFarmerSignIp() { return farmerSignIp; }
    public String getFarmerSignUserAgent() { return farmerSignUserAgent; }
    public User getPartnerSignedBy() { return partnerSignedBy; }
    public Instant getPartnerSignedAt() { return partnerSignedAt; }
    public String getPartnerSignIp() { return partnerSignIp; }
    public String getPartnerSignUserAgent() { return partnerSignUserAgent; }
    public Instant getExpiresAt() { return expiresAt; }
    public Instant getConfirmedAt() { return confirmedAt; }
    public Instant getSignedAt() { return signedAt; }
    public Instant getVoidedAt() { return voidedAt; }
    public String getVoidReason() { return voidReason; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
