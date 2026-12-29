package com.droneapp.module.order.service;

import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.service.NotificationDispatchService;
import com.droneapp.module.order.entity.MatchingOffer;
import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.order.enums.CancelReason;
import com.droneapp.module.order.enums.CancellationSource;
import com.droneapp.module.order.enums.MatchingOfferStatus;
import com.droneapp.module.order.enums.OrderStatus;
import com.droneapp.module.order.repository.MatchingOfferRepository;
import com.droneapp.module.order.repository.ServiceOrderRepository;
import com.droneapp.module.payment.repository.ContractRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;

/**
 * FLOWS_SPEC §10 background jobs for Flow 3 (idempotent + AuditLog):
 * - J1: PENDING_PARTNER past 12h offer_expires_at -> CANCELLED (NO_PARTNER)
 * - J2: AWAITING_DEPOSIT past 30m hold_expires_at -> CANCELLED (HOLD_EXPIRED)
 */
@Service
public class OrderLifecycleScheduler {
    private static final Logger log = LoggerFactory.getLogger(OrderLifecycleScheduler.class);

    private final ServiceOrderRepository orders;
    private final MatchingOfferRepository offers;
    private final ContractRepository contracts;
    private final AuditLogRepository auditLogs;
    private final NotificationDispatchService notifier;
    private final Clock clock;

    public OrderLifecycleScheduler(ServiceOrderRepository orders,
                                   MatchingOfferRepository offers,
                                   ContractRepository contracts,
                                   AuditLogRepository auditLogs,
                                   NotificationDispatchService notifier,
                                   Clock clock) {
        this.orders = orders;
        this.offers = offers;
        this.contracts = contracts;
        this.auditLogs = auditLogs;
        this.notifier = notifier;
        this.clock = clock;
    }

    @Scheduled(fixedDelay = 60_000)
    @Transactional
    public void scheduledSweep() {
        int expiredOffers = expireTimedOutOffers();
        int expiredHolds = expireUnpaidHolds();
        if (expiredOffers > 0 || expiredHolds > 0) {
            log.info("order.lifecycle-sweep expiredOffers={} expiredHolds={}", expiredOffers, expiredHolds);
        }
    }

    @Transactional
    public int expireTimedOutOffers() {
        Instant now = clock.instant();
        int count = 0;
        for (ServiceOrder order : orders.findExpiredPendingPartnerOrders(now)) {
            if (order.getStatus() != OrderStatus.PENDING_PARTNER) {
                continue;
            }
            order.cancel(CancellationSource.SYSTEM, null, CancelReason.NO_PARTNER,
                    "Quá 12 giờ chưa có đối tác nhận đơn.", now);
            orders.save(order);

            for (MatchingOffer o : offers.findByOrderIdAndStatus(order.getId(), MatchingOfferStatus.OFFERED)) {
                o.markTimeout(now);
                offers.save(o);
            }

            auditLogs.save(new AuditLog(null, ActorType.SYSTEM, "ORDER_OFFER_TIMEOUT",
                    "SERVICE_ORDER", order.getId(),
                    "{\"status\":\"PENDING_PARTNER\"}", "{\"status\":\"CANCELLED\"}",
                    "J1: Hết hạn 12 giờ không có đối tác nhận.", null, now));

            notifier.notifyUser(order.getFarmer(), "ORDER_NO_PARTNER",
                    "Hợp đồng " + order.getOrderCode() + " hết hạn chờ đối tác",
                    "Sau 12 giờ chưa có đối tác nhận đơn. Vui lòng chọn ngày bay khác.",
                    "SERVICE_ORDER", order.getId(), now);
            count++;
        }
        return count;
    }

    @Transactional
    public int expireUnpaidHolds() {
        Instant now = clock.instant();
        int count = 0;
        for (ServiceOrder order : orders.findExpiredAwaitingDepositOrders(now)) {
            if (order.getStatus() != OrderStatus.AWAITING_DEPOSIT) {
                continue;
            }
            order.cancel(CancellationSource.SYSTEM, null, CancelReason.HOLD_EXPIRED,
                    "Quá 30 phút chưa hoàn tất thanh toán cọc 50%.", now);
            orders.save(order);

            contracts.findCurrentActiveByOrderId(order.getId()).ifPresent(c -> {
                c.voidContract("Hết hạn giữ chỗ 30 phút chưa cọc.", now);
                contracts.save(c);
            });

            for (MatchingOffer o : offers.findByOrderIdAndStatus(order.getId(), MatchingOfferStatus.ACCEPTED)) {
                o.markTimeout(now);
                offers.save(o);
            }

            auditLogs.save(new AuditLog(null, ActorType.SYSTEM, "ORDER_HOLD_EXPIRED",
                    "SERVICE_ORDER", order.getId(),
                    "{\"status\":\"AWAITING_DEPOSIT\"}", "{\"status\":\"CANCELLED\"}",
                    "J2: Hết hạn giữ chỗ 30 phút; giải phóng sức chứa đối tác.", null, now));

            notifier.notifyUser(order.getFarmer(), "ORDER_HOLD_EXPIRED",
                    "Hợp đồng " + order.getOrderCode() + " đã hết hạn giữ chỗ",
                    "Quá 30 phút chưa nhận được cọc 50%. Vui lòng tạo lại hợp đồng mới nếu cần.",
                    "SERVICE_ORDER", order.getId(), now);

            if (order.getPartner() != null) {
                notifier.notifyUser(order.getPartner().getUser(), "ORDER_HOLD_EXPIRED",
                        "Đã giải phóng giữ chỗ đơn " + order.getOrderCode(),
                        "Khách hàng không đặt cọc trong 30 phút. Sức chứa ngày bay của bạn đã được mở lại.",
                        "SERVICE_ORDER", order.getId(), now);
            }
            count++;
        }
        return count;
    }
}
