package com.droneapp.module.order.enums;

public enum OrderStatus {
    DRAFT,
    PENDING_MATCHING,
    MATCHING,
    QUOTED,
    CONTRACT_PENDING,
    AWAITING_PAYMENT,
    SCHEDULED,
    IN_PROGRESS,
    AWAITING_ACCEPTANCE,
    COMPLETED,
    DISPUTED,
    CANCELLED,
    NO_PARTNER_FOUND,
    EXPIRED
}
