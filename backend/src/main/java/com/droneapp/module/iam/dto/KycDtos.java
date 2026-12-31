package com.droneapp.module.iam.dto;

import com.droneapp.module.partner.enums.ReviewDecision;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class KycDtos {
    private KycDtos() { }

    public record SubmitKycRequest(
            @NotBlank @Size(max = 100) String fullName,
            @NotBlank @Pattern(regexp = "^[0-9]{9,12}$", message = "Số CCCD/CMND phải gồm 9 đến 12 chữ số.")
            String idNumber,
            @Pattern(regexp = PublicRegistrationDtos.VN_PHONE,
                    message = "Số điện thoại không hợp lệ (ví dụ 0901234567).")
            String phone,
            @NotBlank @Size(max = 500) String idFrontKey,
            @NotBlank @Size(max = 500) String idBackKey,
            @NotBlank @Size(max = 500) String selfieKey
    ) { }

    public record AdminKycReviewRequest(
            @NotNull ReviewDecision decision,
            @Size(max = 1000) String reason
    ) { }
}
