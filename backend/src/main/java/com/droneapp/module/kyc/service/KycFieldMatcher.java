package com.droneapp.module.kyc.service;

import java.text.Normalizer;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Chuẩn hóa & đối chiếu thông tin CCCD Việt Nam giữa dữ liệu người dùng nhập và kết quả OCR.
 * Xử lý triệt để: Unicode NFC/NFD (iOS vs Android), chữ Đ/đ, viết hoa/thường, thừa khoảng trắng,
 * ký tự rác OCR, lỗi mất dấu tiếng Việt, nhầm O/0 - I/1 trong số CCCD, và ngày DD/MM/YYYY.
 */
public final class KycFieldMatcher {
    private static final Locale VI_LOCALE = Locale.forLanguageTag("vi-VN");
    private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");
    private static final Pattern MULTI_SPACE = Pattern.compile("\\s+");
    private static final Pattern EDGE_PUNCTUATION = Pattern.compile("^[\\p{Punct}\\s]+|[\\p{Punct}\\s]+$");
    private static final Pattern NAME_LABEL_PREFIX = Pattern.compile(
            "^(?:HỌ\\s+VÀ\\s+TÊN|HO\\s+VA\\s+TEN|FULL\\s+NAME|HỌ\\s+TÊN)\\s*[:/\\-]*\\s*",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern NON_DIGITS = Pattern.compile("[^0-9]");
    private static final List<DateTimeFormatter> VN_DATE_FORMATS = List.of(
            DateTimeFormatter.ISO_LOCAL_DATE,
            DateTimeFormatter.ofPattern("dd/MM/yyyy"),
            DateTimeFormatter.ofPattern("d/M/yyyy"),
            DateTimeFormatter.ofPattern("dd-MM-yyyy"),
            DateTimeFormatter.ofPattern("dd.MM.yyyy")
    );

    private KycFieldMatcher() { }

    public enum MatchLevel {
        EXACT,
        SOFT_MATCH,
        MISMATCH,
        UNREADABLE
    }

    public record MatchResult(MatchLevel level, String normalizedUser, String normalizedOcr, String detail) {
        public boolean isAccepted() {
            return level == MatchLevel.EXACT || level == MatchLevel.SOFT_MATCH;
        }
    }

    /** Chuẩn hóa tên tiếng Việt về Unicode NFC, gom khoảng trắng, bỏ dấu câu thừa và viết IN HOA. */
    public static String normalizeName(String raw) {
        if (raw == null) return null;
        String nfc = Normalizer.normalize(raw, Normalizer.Form.NFC);
        String collapsed = MULTI_SPACE.matcher(nfc.replace('\u00A0', ' ')).replaceAll(" ").trim();
        String stripped = EDGE_PUNCTUATION.matcher(collapsed).replaceAll("").trim();
        if (stripped.isEmpty() || "null".equalsIgnoreCase(stripped)) {
            return null;
        }
        return stripped.toUpperCase(VI_LOCALE);
    }

    /** Hậu xử lý tên từ OCR: loại bỏ nhãn tiêu đề nếu model vô tình lặp lại, rồi chuẩn hóa NFC. */
    public static String cleanOcrName(String raw) {
        String normalized = normalizeName(raw);
        if (normalized == null) return null;
        String withoutLabel = NAME_LABEL_PREFIX.matcher(normalized).replaceFirst("").trim();
        return normalizeName(withoutLabel);
    }

    /** Bỏ dấu tiếng Việt an toàn, xử lý riêng chữ Đ/đ (NFD của Java không tách Đ thành D). */
    public static String stripDiacritics(String raw) {
        if (raw == null) return null;
        String replacedD = raw.replace('Đ', 'D').replace('đ', 'd');
        String nfd = Normalizer.normalize(replacedD, Normalizer.Form.NFD);
        return COMBINING_MARKS.matcher(nfd).replaceAll("").toUpperCase(Locale.ROOT);
    }

    /**
     * Đối chiếu Họ và tên theo 3 tầng:
     * 1. EXACT: khớp tuyệt đối sau chuẩn hóa NFC + khoảng trắng + hoa/thường.
     * 2. SOFT_MATCH: cùng số từ, đúng thứ tự từ, khớp sau khi bỏ dấu (OCR mất dấu) hoặc
     *    sai khác tối đa 1 ký tự OCR với độ tương đồng >= 90% (tên dài >= 8 ký tự).
     * 3. MISMATCH: sai từ, thiếu/thừa từ hoặc đảo thứ tự họ-tên.
     */
    public static MatchResult matchFullName(String userInput, String ocrRaw) {
        String normUser = normalizeName(userInput);
        String normOcr = cleanOcrName(ocrRaw);
        if (normOcr == null) {
            return new MatchResult(MatchLevel.UNREADABLE, normUser, null,
                    "Không đọc được Họ và tên trên ảnh CCCD.");
        }
        if (normUser == null) {
            return new MatchResult(MatchLevel.MISMATCH, null, normOcr,
                    "Họ và tên không được để trống.");
        }
        if (normUser.equals(normOcr)) {
            return new MatchResult(MatchLevel.EXACT, normUser, normOcr, "Khớp tuyệt đối Họ và tên.");
        }

        String[] userTokens = normUser.split(" ");
        String[] ocrTokens = normOcr.split(" ");
        if (userTokens.length != ocrTokens.length) {
            return new MatchResult(MatchLevel.MISMATCH, normUser, normOcr,
                    "Họ và tên bạn nhập không khớp với CCCD (" + normOcr + ").");
        }

        String strippedUser = stripDiacritics(normUser);
        String strippedOcr = stripDiacritics(normOcr);
        if (strippedUser.equals(strippedOcr)) {
            return new MatchResult(MatchLevel.SOFT_MATCH, normUser, normOcr,
                    "Khớp Họ và tên (khác biệt nhỏ về dấu tiếng Việt từ OCR).");
        }

        // Kiểm tra từng từ phải cùng vị trí (chặn đảo thứ tự tên) và tổng khoảng cách <= 1 ký tự
        int totalDist = 0;
        for (int i = 0; i < userTokens.length; i++) {
            int tokenDist = levenshtein(stripDiacritics(userTokens[i]), stripDiacritics(ocrTokens[i]));
            if (tokenDist > 1) {
                return new MatchResult(MatchLevel.MISMATCH, normUser, normOcr,
                        "Họ và tên bạn nhập không khớp với CCCD (" + normOcr + ").");
            }
            totalDist += tokenDist;
        }

        int maxLen = Math.max(strippedUser.length(), strippedOcr.length());
        double similarity = maxLen == 0 ? 0.0 : 1.0 - ((double) totalDist / maxLen);
        if (totalDist <= 1 && maxLen >= 8 && similarity >= 0.90) {
            return new MatchResult(MatchLevel.SOFT_MATCH, normUser, normOcr,
                    "Khớp Họ và tên (sai khác 1 ký tự nhỏ do OCR).");
        }

        return new MatchResult(MatchLevel.MISMATCH, normUser, normOcr,
                "Họ và tên bạn nhập không khớp với CCCD (" + normOcr + ").");
    }

    /** Chuẩn hóa số CCCD/CMND từ OCR: sửa các nhầm lẫn O/0, I/l/1, S/5, B/8 rồi lọc chỉ giữ chữ số. */
    public static String normalizeOcrIdNumber(String raw) {
        if (raw == null) return null;
        String trimmed = raw.strip();
        if (trimmed.isEmpty() || "null".equalsIgnoreCase(trimmed)) {
            return null;
        }
        String mapped = trimmed
                .replace('O', '0').replace('o', '0')
                .replace('I', '1').replace('l', '1').replace('|', '1')
                .replace('S', '5').replace('s', '5')
                .replace('B', '8')
                .replace('Z', '2').replace('z', '2');
        String digits = NON_DIGITS.matcher(mapped).replaceAll("");
        return digits.isEmpty() ? null : digits;
    }

    public static MatchResult matchIdNumber(String userInput, String ocrRaw) {
        String cleanUser = userInput == null ? null : NON_DIGITS.matcher(userInput).replaceAll("");
        String cleanOcr = normalizeOcrIdNumber(ocrRaw);
        if (cleanOcr == null || cleanOcr.length() < 9 || cleanOcr.length() > 12) {
            return new MatchResult(MatchLevel.UNREADABLE, cleanUser, cleanOcr,
                    "Không đọc được đủ 9–12 chữ số CCCD trên ảnh mặt trước.");
        }
        if (cleanUser != null && cleanUser.equals(cleanOcr)) {
            return new MatchResult(MatchLevel.EXACT, cleanUser, cleanOcr, "Khớp tuyệt đối số CCCD.");
        }
        return new MatchResult(MatchLevel.MISMATCH, cleanUser, cleanOcr,
                "Số CCCD bạn nhập không khớp với số trên ảnh CCCD (" + cleanOcr + ").");
    }

    public static LocalDate parseIsoDateSafe(String raw) {
        if (raw == null) return null;
        String cleaned = raw.strip();
        if (cleaned.isEmpty() || "null".equalsIgnoreCase(cleaned)) {
            return null;
        }
        for (DateTimeFormatter fmt : VN_DATE_FORMATS) {
            try {
                return LocalDate.parse(cleaned, fmt);
            } catch (DateTimeParseException ignored) {
                // Thử định dạng tiếp theo
            }
        }
        return null;
    }

    public static String normalizeIsoDateString(String raw) {
        LocalDate parsed = parseIsoDateSafe(raw);
        return parsed == null ? null : parsed.toString();
    }

    private static int levenshtein(String a, String b) {
        int m = a.length();
        int n = b.length();
        int[] prev = new int[n + 1];
        int[] curr = new int[n + 1];
        for (int j = 0; j <= n; j++) {
            prev[j] = j;
        }
        for (int i = 1; i <= m; i++) {
            curr[0] = i;
            for (int j = 1; j <= n; j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                curr[j] = Math.min(Math.min(curr[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            int[] tmp = prev;
            prev = curr;
            curr = tmp;
        }
        return prev[n];
    }
}
