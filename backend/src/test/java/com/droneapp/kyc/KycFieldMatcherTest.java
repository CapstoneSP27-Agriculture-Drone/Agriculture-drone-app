package com.droneapp.kyc;

import com.droneapp.module.kyc.service.KycFieldMatcher;
import org.junit.jupiter.api.Test;

import java.text.Normalizer;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

class KycFieldMatcherTest {

    @Test
    void normalizesAndMatchesVietnameseNamesAcrossNfcNfdCaseAndWhitespace() {
        String nfcInput = "  nguyễn   văn đức  ";
        String nfdOcr = Normalizer.normalize("Họ và tên: NGUYỄN\nVĂN  ĐỨC.", Normalizer.Form.NFD);

        var result = KycFieldMatcher.matchFullName(nfcInput, nfdOcr);
        assertThat(result.level()).isEqualTo(KycFieldMatcher.MatchLevel.EXACT);
        assertThat(result.isAccepted()).isTrue();
        assertThat(result.normalizedUser()).isEqualTo("NGUYỄN VĂN ĐỨC");
        assertThat(result.normalizedOcr()).isEqualTo("NGUYỄN VĂN ĐỨC");
    }

    @Test
    void allowsSoftMatchWhenOcrDropsVietnameseDiacriticsOrHasSingleCharTypo() {
        // OCR mất dấu tiếng Việt & chữ Đ -> D
        var noAccent = KycFieldMatcher.matchFullName("Nguyễn Văn Đức", "NGUYEN VAN DUC");
        assertThat(noAccent.level()).isEqualTo(KycFieldMatcher.MatchLevel.SOFT_MATCH);
        assertThat(noAccent.isAccepted()).isTrue();

        // Sai 1 ký tự nhỏ trên tên dài >= 8 ký tự
        var minorTypo = KycFieldMatcher.matchFullName("Trần Thị Minh Phương", "TRAN THI MINH PHUONG".replace('G', 'Q'));
        assertThat(minorTypo.level()).isEqualTo(KycFieldMatcher.MatchLevel.SOFT_MATCH);
        assertThat(minorTypo.isAccepted()).isTrue();
    }

    @Test
    void rejectsDifferentNameMissingTokenOrReorderedTokens() {
        assertThat(KycFieldMatcher.matchFullName("Trần Văn B", "NGUYỄN VĂN A").level())
                .isEqualTo(KycFieldMatcher.MatchLevel.MISMATCH);
        assertThat(KycFieldMatcher.matchFullName("Nguyễn Đức", "NGUYỄN VĂN ĐỨC").level())
                .isEqualTo(KycFieldMatcher.MatchLevel.MISMATCH);
        assertThat(KycFieldMatcher.matchFullName("Đức Nguyễn Văn", "NGUYỄN VĂN ĐỨC").level())
                .isEqualTo(KycFieldMatcher.MatchLevel.MISMATCH);
        assertThat(KycFieldMatcher.matchFullName("Nguyễn Văn A", null).level())
                .isEqualTo(KycFieldMatcher.MatchLevel.UNREADABLE);
    }

    @Test
    void normalizesCommonOcrConfusionsInCccdIdNumberAndDates() {
        assertThat(KycFieldMatcher.normalizeOcrIdNumber("092O 98OO-123l"))
                .isEqualTo("092098001231");

        var idExact = KycFieldMatcher.matchIdNumber("092098001231", "092O98OO123l");
        assertThat(idExact.level()).isEqualTo(KycFieldMatcher.MatchLevel.EXACT);

        var idMismatch = KycFieldMatcher.matchIdNumber("092098001231", "092098009999");
        assertThat(idMismatch.level()).isEqualTo(KycFieldMatcher.MatchLevel.MISMATCH);

        var idUnreadable = KycFieldMatcher.matchIdNumber("092098001231", "12345");
        assertThat(idUnreadable.level()).isEqualTo(KycFieldMatcher.MatchLevel.UNREADABLE);

        assertThat(KycFieldMatcher.parseIsoDateSafe("15/05/1995")).isEqualTo(LocalDate.of(1995, 5, 15));
        assertThat(KycFieldMatcher.parseIsoDateSafe("1995-05-15")).isEqualTo(LocalDate.of(1995, 5, 15));
        assertThat(KycFieldMatcher.normalizeIsoDateString("5/3/2001")).isEqualTo("2001-03-05");
        assertThat(KycFieldMatcher.parseIsoDateSafe("không rõ")).isNull();
    }
}
