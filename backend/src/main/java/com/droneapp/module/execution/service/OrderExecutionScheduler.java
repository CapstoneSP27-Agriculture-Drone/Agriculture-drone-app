package com.droneapp.module.execution.service;

import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.NotificationDispatchService;
import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.order.enums.OrderStatus;
import com.droneapp.module.order.repository.ServiceOrderRepository;
import com.droneapp.module.order.service.PlatformConfigService;
import com.droneapp.module.partner.service.PartnerService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;

/**
 * Job nền cho M_Đơn Chưa Hoàn Thành v0.5:
 * - J7 (Bước 1.1 – 1.2): Cuối ngày bay, đơn vẫn IN_PROGRESS -> nhắc phi công chọn "Hoàn thành" hoặc "Chưa hoàn thành"
 *   (KHÔNG tự đổi trạng thái). Quá UNFINISHED_REPLY_HOURS (24h) chưa trả lời -> báo Admin liên hệ phi công.
 * - Quá hạn thanh toán cuối (Bước 8):
 *   + Quá 3 ngày -> khóa khách đặt đơn mới.
 *   + Quá 7 ngày (UNPAID_RELEASE_DAYS) -> trả trước cho phi công từ tiền đã thu, khách vẫn nợ.
 */
@Service
public class OrderExecutionScheduler {
    private static final Logger log = LoggerFactory.getLogger(OrderExecutionScheduler.class);

    private final ServiceOrderRepository orders;
    private final UserRepository users;
    private final PlatformConfigService config;
    private final AuditLogRepository auditLogs;
    private final NotificationDispatchService notifier;
    private final Clock clock;

    public OrderExecutionScheduler(ServiceOrderRepository orders,
                                   UserRepository users,
                                   PlatformConfigService config,
                                   AuditLogRepository auditLogs,
                                   NotificationDispatchService notifier,
                                   Clock clock) {
        this.orders = orders;
        this.users = users;
        this.config = config;
        this.auditLogs = auditLogs;
        this.notifier = notifier;
        this.clock = clock;
    }

    @Scheduled(cron = "0 0 * * * *", zone = "Asia/Ho_Chi_Minh")
    @Transactional
    public void scheduledSweep() {
        var result = runExecutionSweep();
        if (result.hasChanges()) {
            log.info("order.execution-sweep reminded={} escalated={} lockedCustomers={} releasedPartnerAdvances={}",
                    result.remindedPilots(), result.escalatedToAdmin(),
                    result.lockedCustomers(), result.releasedPartnerAdvances());
        }
    }

    @Transactional
    public ExecutionSweepResult runExecutionSweep() {
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);
        int replyHours = config.getInt("UNFINISHED_REPLY_HOURS");
        int lockDays = config.getInt("UNPAID_LOCK_DAYS");
        int releaseDays = config.getInt("UNPAID_RELEASE_DAYS");

        int reminded = 0;
        int escalated = 0;
        for (ServiceOrder order : orders.findByStatus(OrderStatus.IN_PROGRESS)) {
            LocalDate activeDate = order.getResumeDate() != null ? order.getResumeDate() : order.getFlightDate();
            if (activeDate == null || !today.isAfter(activeDate)) {
                continue;
            }
            if (order.getProgressRemindedAt() == null) {
                order.markProgressReminded(now);
                orders.save(order);
                if (order.getPartner() != null) {
                    notifier.notifyUser(order.getPartner().getUser(), "ORDER_PROGRESS_REMINDER",
                            "Nhắc cập nhật kết quả đơn " + order.getOrderCode(),
                            "Đã hết ngày bay. Vui lòng chọn \"Hoàn thành\" hoặc \"Chưa hoàn thành\" cho đơn hàng.",
                            "SERVICE_ORDER", order.getId(), now);
                }
                reminded++;
            } else if (order.getAdminContactEscalatedAt() == null
                    && order.getProgressRemindedAt().plusSeconds(replyHours * 3600L).isBefore(now)) {
                order.markAdminContactEscalated(now);
                orders.save(order);
                auditLogs.save(new AuditLog(null, ActorType.SYSTEM, "ORDER_PROGRESS_ADMIN_ESCALATED",
                        "SERVICE_ORDER", order.getId(),
                        "{\"status\":\"IN_PROGRESS\"}", "{\"escalatedToAdmin\":true}",
                        "J7: Phi công không cập nhật sau " + replyHours + " giờ kể từ lúc nhắc, báo Admin liên hệ.",
                        null, now));
                escalated++;
            }
        }

        int lockedCustomers = 0;
        int releasedAdvances = 0;
        for (ServiceOrder order : orders.findByStatus(OrderStatus.AWAITING_FINAL_PAYMENT)) {
            if (order.getFinalPaymentDueAt() == null) {
                continue;
            }
            if (!order.getFarmer().isOrderBookingLocked()
                    && order.getFinalPaymentDueAt().plusSeconds(lockDays * 86400L).isBefore(now)) {
                User farmer = order.getFarmer();
                farmer.lockOrderBooking(now);
                users.save(farmer);
                auditLogs.save(new AuditLog(null, ActorType.SYSTEM, "CUSTOMER_LOCKED_UNPAID_FINAL",
                        "USER", farmer.getId(),
                        "{\"orderBookingLocked\":false}", "{\"orderBookingLocked\":true}",
                        "Quá " + lockDays + " ngày chưa thanh toán phần còn thiếu đơn " + order.getOrderCode(),
                        null, now));
                lockedCustomers++;
            }
            if (order.getPartnerAdvanceReleasedAt() == null
                    && order.getFinalPaymentDueAt().plusSeconds(releaseDays * 86400L).isBefore(now)) {
                order.markPartnerAdvanceReleased(now);
                orders.save(order);
                auditLogs.save(new AuditLog(null, ActorType.SYSTEM, "PARTNER_ADVANCE_RELEASED",
                        "SERVICE_ORDER", order.getId(),
                        "{\"status\":\"AWAITING_FINAL_PAYMENT\"}", "{\"partnerAdvanceReleased\":true}",
                        "Quá " + releaseDays + " ngày khách chưa trả đủ: trả trước cho phi công từ tiền đã thu.",
                        null, now));
                releasedAdvances++;
            }
        }

        return new ExecutionSweepResult(reminded, escalated, lockedCustomers, releasedAdvances);
    }

    public record ExecutionSweepResult(
            int remindedPilots,
            int escalatedToAdmin,
            int lockedCustomers,
            int releasedPartnerAdvances
    ) {
        public boolean hasChanges() {
            return remindedPilots > 0 || escalatedToAdmin > 0
                    || lockedCustomers > 0 || releasedPartnerAdvances > 0;
        }
    }
}
