package com.droneapp.module.admin.service;

import java.util.Locale;

/**
 * LIKE patterns (escaped with '!') for one admin search box. An empty pattern matches nothing.
 *
 * @param text     lower-cased, contains
 * @param digits   contains, only when the term looks like a phone or ID number
 * @param altPhone the same phone in the other notation: 09... for +849... and the reverse
 */
record SearchPatterns(String text, String digits, String altPhone) {
    private static final String NOTHING = "";

    static SearchPatterns of(String rawTerm) {
        if (rawTerm == null || rawTerm.isBlank()) {
            return new SearchPatterns("%", NOTHING, NOTHING);
        }
        String term = rawTerm.strip();
        String text = contains(term.toLowerCase(Locale.ROOT));
        String digits = term.replaceAll("[\\s.()+-]", "");
        if (!digits.matches("[0-9]+")) {
            return new SearchPatterns(text, NOTHING, NOTHING);
        }
        String altPhone = NOTHING;
        if (digits.startsWith("0")) {
            altPhone = "+84" + digits.substring(1) + "%";
        } else if (digits.startsWith("84")) {
            altPhone = "0" + digits.substring(2) + "%";
        }
        return new SearchPatterns(text, contains(digits), altPhone);
    }

    private static String contains(String value) {
        return "%" + value.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
    }
}
