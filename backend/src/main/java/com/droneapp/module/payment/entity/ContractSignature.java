package com.droneapp.module.payment.entity;

import com.droneapp.module.payment.enums.ContractParty;
import com.droneapp.module.payment.enums.SignatureMethod;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "contract_signatures")
public class ContractSignature {
    @Id
    private UUID id;
    @Column(name = "contract_id", nullable = false)
    private UUID contractId;
    @Column(name = "signer_user_id", nullable = false)
    private UUID signerUserId;
    @Enumerated(EnumType.STRING)
    @Column(name = "signer_party", nullable = false, length = 10)
    private ContractParty signerParty;
    @Enumerated(EnumType.STRING)
    @Column(name = "signature_method", nullable = false, length = 10)
    private SignatureMethod signatureMethod;
    @Column(name = "otp_challenge_id")
    private UUID otpChallengeId;
    @Column(name = "signature_image_url", columnDefinition = "TEXT")
    private String signatureImageUrl;
    @Column(name = "signed_content_hash", nullable = false, length = 64)
    private String signedContentHash;
    @Column(name = "ip_address", length = 45)
    private String ipAddress;
    @Column(name = "user_agent", length = 255)
    private String userAgent;
    @Column(name = "device_id")
    private UUID deviceId;
    @Column(name = "signed_at", nullable = false)
    private Instant signedAt;

    protected ContractSignature() { }

    public ContractSignature(UUID contractId, UUID signerUserId, ContractParty signerParty,
                             SignatureMethod signatureMethod, UUID otpChallengeId, String signedContentHash,
                             String ipAddress, String userAgent, UUID deviceId, Instant now) {
        this.id = UUID.randomUUID();
        this.contractId = contractId;
        this.signerUserId = signerUserId;
        this.signerParty = signerParty;
        this.signatureMethod = signatureMethod;
        this.otpChallengeId = otpChallengeId;
        this.signedContentHash = signedContentHash;
        this.ipAddress = ipAddress;
        this.userAgent = userAgent;
        this.deviceId = deviceId;
        this.signedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getContractId() { return contractId; }
    public UUID getSignerUserId() { return signerUserId; }
    public ContractParty getSignerParty() { return signerParty; }
    public SignatureMethod getSignatureMethod() { return signatureMethod; }
    public UUID getOtpChallengeId() { return otpChallengeId; }
    public String getSignatureImageUrl() { return signatureImageUrl; }
    public String getSignedContentHash() { return signedContentHash; }
    public String getIpAddress() { return ipAddress; }
    public String getUserAgent() { return userAgent; }
    public UUID getDeviceId() { return deviceId; }
    public Instant getSignedAt() { return signedAt; }
}
