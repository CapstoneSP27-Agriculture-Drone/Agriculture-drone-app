package com.droneapp.module.admin.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;

/**
 * How many login codes one email may request in a sliding hour. Kept in memory: a restart clears it and each
 * instance counts on its own. Supabase still applies its own project-wide email limits behind this.
 */
@Component
public class OtpRequestLimiter {
    private static final Duration WINDOW = Duration.ofHours(1);

    private final Clock clock;
    private final int maxPerHour;
    private final Map<String, Deque<Instant>> requests = new HashMap<>();

    public OtpRequestLimiter(Clock clock, @Value("${agridrone.admin-login.otp-max-per-hour:5}") int maxPerHour) {
        this.clock = clock;
        this.maxPerHour = maxPerHour;
    }

    /** Takes one slot, or returns false when the email has none left. */
    public synchronized boolean tryAcquire(String email) {
        Instant now = clock.instant();
        Instant cutoff = now.minus(WINDOW);
        requests.values().removeIf(times -> {
            while (!times.isEmpty() && !times.peekFirst().isAfter(cutoff)) {
                times.removeFirst();
            }
            return times.isEmpty();
        });
        Deque<Instant> times = requests.computeIfAbsent(email, key -> new ArrayDeque<>());
        if (times.size() >= maxPerHour) {
            return false;
        }
        times.addLast(now);
        return true;
    }

    /** Gives the latest slot back when no code was sent. */
    public synchronized void release(String email) {
        Deque<Instant> times = requests.get(email);
        if (times != null) {
            times.pollLast();
        }
    }
}
