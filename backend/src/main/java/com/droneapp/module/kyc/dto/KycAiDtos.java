package com.droneapp.module.kyc.dto;

import com.droneapp.module.kyc.enums.KycDocType;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public final class KycAiDtos {
    private KycAiDtos() { }

    public record ExtractDocumentRequest(
            @NotBlank @Size(max = 500) String storageKey,
            @NotNull KycDocType expectedDocType
    ) { }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record OcrDocumentResult(
            @JsonProperty("is_valid_format") boolean isValidFormat,
            @JsonProperty("validation_error") String validationError,
            @JsonProperty("ocr_confidence") double ocrConfidence,
            @JsonProperty("document_number") String documentNumber,
            @JsonProperty("full_name") String fullName,
            @JsonProperty("date_of_birth") String dateOfBirth,
            @JsonProperty("issue_date") String issueDate,
            @JsonProperty("expiry_date") String expiryDate,
            @JsonProperty("drone_model") String droneModel,
            @JsonProperty("tracking_device_id") String trackingDeviceId,
            @JsonProperty("permit_area_description") String permitAreaDescription
    ) { }

    public record CompareFacesRequest(
            @NotBlank @Size(max = 500) String cccdFrontKey,
            @NotBlank @Size(max = 500) String selfieKey
    ) { }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record FaceCompareResult(
            @JsonProperty("isMatch") boolean isMatch,
            @JsonProperty("similarity") double similarity,
            @JsonProperty("isBothImgIDCard") boolean isBothImgIDCard,
            @JsonProperty("reason") String reason
    ) { }

    public record DocumentAnalysisItem(
            @NotBlank @Size(max = 500) String storageKey,
            @NotNull KycDocType expectedDocType
    ) { }

    public record VerifySubmissionRequest(
            @NotBlank @Size(max = 500) String cccdFrontKey,
            @NotBlank @Size(max = 500) String selfieKey,
            @Valid List<DocumentAnalysisItem> additionalDocuments
    ) { }

    public record DocumentAnalysisEntry(
            KycDocType docType,
            String storageKey,
            OcrDocumentResult ocr
    ) { }

    public record SubmissionVerificationResponse(
            FaceCompareResult faceComparison,
            List<DocumentAnalysisEntry> documents,
            double overallConfidence,
            String recommendation,
            List<String> flags
    ) { }
}
