package com.droneapp.module.order;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.order.service.PartnerMatchingService;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class AntiSelfDealingTest {

    @Test
    void sameCccdAcrossFarmerAndPartnerAccountsIsBlocked() {
        Instant now = Instant.parse("2026-12-31T00:00:00Z");
        User farmer = new User(UUID.randomUUID(), Role.FARMER, "farmer@example.com", null, "Nguyen Van A", now);
        farmer.submitKyc("Nguyen Van A", "079099001234", "front", "back", "selfie", now);

        User partner = new User(UUID.randomUUID(), Role.PARTNER, "pilot@example.com", null, "Nguyen Van A", now);
        partner.submitKyc("Nguyen Van A", " 079099001234 ", "front2", "back2", "selfie2", now);

        assertThat(PartnerMatchingService.isSamePersonByIdOrCccd(farmer, partner)).isTrue();
    }

    @Test
    void sameUserIdIsBlockedEvenWithoutCccd() {
        Instant now = Instant.parse("2026-12-31T00:00:00Z");
        UUID sharedId = UUID.randomUUID();
        User a = new User(sharedId, Role.FARMER, "a@example.com", null, "User A", now);
        User b = new User(sharedId, Role.PARTNER, "a@example.com", null, "User A", now);

        assertThat(PartnerMatchingService.isSamePersonByIdOrCccd(a, b)).isTrue();
    }

    @Test
    void differentCccdAndDifferentUserIdIsAllowed() {
        Instant now = Instant.parse("2026-12-31T00:00:00Z");
        User farmer = new User(UUID.randomUUID(), Role.FARMER, "farmer@example.com", null, "Nguyen Van A", now);
        farmer.submitKyc("Nguyen Van A", "079099001234", "front", "back", "selfie", now);

        User partner = new User(UUID.randomUUID(), Role.PARTNER, "pilot@example.com", null, "Tran Van B", now);
        partner.submitKyc("Tran Van B", "079099009999", "front2", "back2", "selfie2", now);

        assertThat(PartnerMatchingService.isSamePersonByIdOrCccd(farmer, partner)).isFalse();
    }

    @Test
    void nullOrBlankCccdOnDifferentUsersDoesNotFalsePositive() {
        Instant now = Instant.parse("2026-12-31T00:00:00Z");
        User farmer = new User(UUID.randomUUID(), Role.FARMER, "farmer@example.com", null, "Nguyen Van A", now);
        User partner = new User(UUID.randomUUID(), Role.PARTNER, "pilot@example.com", null, "Tran Van B", now);

        assertThat(PartnerMatchingService.isSamePersonByIdOrCccd(farmer, partner)).isFalse();
        assertThat(PartnerMatchingService.isSamePersonByIdOrCccd(null, partner)).isFalse();
    }
}
