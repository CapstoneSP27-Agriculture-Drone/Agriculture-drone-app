// Phiên bản 0.1 (31/12/2026): bỏ qua giấy mới đang chờ khi xét hết hạn.
package com.droneapp.module.partner.service;

import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.Notification;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.PushStatus;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerDocument;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.OperationalStatus;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import com.droneapp.module.partner.enums.SuspensionReason;
import com.droneapp.module.partner.repository.DroneRepository;
import com.droneapp.module.partner.repository.PartnerDocumentRepository;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * Luồng 1 - Ngoại lệ E3:
 * - Nhắc trước 30 ngày khi giấy phép điều khiển hoặc giấy chứng nhận đăng ký drone sắp hết hạn.
 * - Khi hết hạn: chuyển Partner -> SUSPENDED hoặc Drone -> INACTIVE để tự động rời danh sách ghép đơn.
 */
@Service
public class PartnerDocumentExpiryScheduler {
    private static final Logger log = LoggerFactory.getLogger(PartnerDocumentExpiryScheduler.class);

    private final PartnerDocumentRepository documents;
    private final PartnerProfileRepository partners;
    private final DroneRepository drones;
    private final NotificationRepository notifications;
    private final AuditLogRepository auditLogs;
    private final Clock clock;

    public PartnerDocumentExpiryScheduler(PartnerDocumentRepository documents,
                                          PartnerProfileRepository partners,
                                          DroneRepository drones,
                                          NotificationRepository notifications,
                                          AuditLogRepository auditLogs,
                                          Clock clock) {
        this.documents = documents;
        this.partners = partners;
        this.drones = drones;
        this.notifications = notifications;
        this.auditLogs = auditLogs;
        this.clock = clock;
    }

    @Scheduled(cron = "0 0 0 * * *", zone = "Asia/Ho_Chi_Minh")
    @Transactional
    public void scheduledSweep() {
        var summary = runDailyCheck();
        if (summary.hasChanges()) {
            log.info("partner.expiry-sweep expiredLicenses={} expiringLicenses={} expiredDrones={} expiringDrones={}",
                    summary.expiredLicenses(), summary.expiringLicenses(),
                    summary.expiredDrones(), summary.expiringDrones());
        }
    }

    @Transactional
    public ExpirySweepResult runDailyCheck() {
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);
        LocalDate warnUntil = today.plusDays(PartnerService.EXPIRY_WARNING_DAYS);

        int expiredLicenses = 0;
        for (PartnerDocument doc : documents.findExpiredPilotLicenses(today)) {
            PartnerProfile profile = doc.getPartner();
            // Giấy mới đang chờ duyệt mà hết hạn thì không ảnh hưởng giấy đang dùng; Admin sẽ từ chối giấy đó.
            var slot = DocumentSlot.load(documents, profile.getUserId(), PartnerDocumentType.UAV_PILOT_LICENSE);
            if (slot.update() != null && slot.update().getId().equals(doc.getId())) {
                continue;
            }
            doc.markExpired(now);
            documents.save(doc);

            if (profile.getOperationalStatus() != OperationalStatus.SUSPENDED) {
                profile.suspend(SuspensionReason.LICENSE_EXPIRED, "Giấy phép điều khiển drone đã hết hạn vào ngày " + doc.getExpiryDate() + ".", now);
                partners.save(profile);

                auditLogs.save(new AuditLog(
                        null,
                        ActorType.SYSTEM,
                        "PARTNER_SUSPENDED_LICENSE_EXPIRED",
                        "PARTNER_PROFILE",
                        profile.getUserId(),
                        "{\"operationalStatus\":\"ACTIVE\"}",
                        "{\"operationalStatus\":\"SUSPENDED\"}",
                        "Tự động tạm ngưng do giấy phép điều khiển hết hạn.",
                        null,
                        now
                ));
            }

            notifications.save(new Notification(
                    profile.getUser(),
                    "LICENSE_EXPIRED",
                    "Giấy phép điều khiển drone đã hết hạn",
                    "Hồ sơ đối tác đã tạm ngưng nhận đơn (SUSPENDED). Vui lòng cập nhật giấy phép mới.",
                    "PARTNER_PROFILE",
                    profile.getUserId(),
                    PushStatus.NONE,
                    now
            ));
            expiredLicenses++;
        }

        int expiringLicenses = 0;
        for (PartnerDocument doc : documents.findExpiringPilotLicenses(today, warnUntil)) {
            long daysLeft = ChronoUnit.DAYS.between(today, doc.getExpiryDate());
            doc.markExpiryNotified(now);
            documents.save(doc);

            notifications.save(new Notification(
                    doc.getPartner().getUser(),
                    "LICENSE_EXPIRING_SOON",
                    "Giấy phép điều khiển sắp hết hạn",
                    "Giấy phép điều khiển số " + doc.getDocumentNo() + " sẽ hết hạn sau " + daysLeft + " ngày.",
                    "PARTNER_PROFILE",
                    doc.getPartner().getUserId(),
                    PushStatus.NONE,
                    now
            ));
            expiringLicenses++;
        }

        int expiredDrones = 0;
        for (Drone drone : drones.findExpiredActiveDrones(today)) {
            drone.deactivateDueToExpiry(now);
            drones.save(drone);

            auditLogs.save(new AuditLog(
                    null,
                    ActorType.SYSTEM,
                    "DRONE_INACTIVE_REGISTRATION_EXPIRED",
                    "DRONE",
                    drone.getId(),
                    "{\"status\":\"ACTIVE\"}",
                    "{\"status\":\"INACTIVE\",\"reason\":\"REGISTRATION_EXPIRED\"}",
                    "Tự động ngừng hoạt động (Hết giấy phép) do giấy chứng nhận đăng ký hết hạn.",
                    null,
                    now
            ));

            notifications.save(new Notification(
                    drone.getPartner().getUser(),
                    "DRONE_REGISTRATION_EXPIRED",
                    "Giấy đăng ký drone đã hết hạn",
                    "Drone " + drone.getBrand() + " " + drone.getModelName()
                            + " (" + drone.getSerialNumber() + ") đã chuyển sang INACTIVE.",
                    "DRONE",
                    drone.getId(),
                    PushStatus.NONE,
                    now
            ));
            expiredDrones++;
        }

        int expiringDrones = 0;
        for (Drone drone : drones.findExpiringActiveDrones(today, warnUntil)) {
            long daysLeft = ChronoUnit.DAYS.between(today, drone.getRegistrationExpiryDate());
            drone.markRegistrationExpiryNotified(now);
            drones.save(drone);

            notifications.save(new Notification(
                    drone.getPartner().getUser(),
                    "DRONE_REGISTRATION_EXPIRING_SOON",
                    "Giấy đăng ký drone sắp hết hạn",
                    "Giấy đăng ký drone " + drone.getModelName() + " (" + drone.getSerialNumber()
                            + ") sẽ hết hạn sau " + daysLeft + " ngày.",
                    "DRONE",
                    drone.getId(),
                    PushStatus.NONE,
                    now
            ));
            expiringDrones++;
        }

        return new ExpirySweepResult(expiredLicenses, expiringLicenses, expiredDrones, expiringDrones);
    }

    public record ExpirySweepResult(
            int expiredLicenses,
            int expiringLicenses,
            int expiredDrones,
            int expiringDrones
    ) {
        public boolean hasChanges() {
            return expiredLicenses > 0 || expiringLicenses > 0 || expiredDrones > 0 || expiringDrones > 0;
        }
    }
}
