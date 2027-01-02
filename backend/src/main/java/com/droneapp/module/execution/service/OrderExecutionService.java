package com.droneapp.module.execution.service;

import com.droneapp.module.execution.dto.OrderExecutionDtos;
import com.droneapp.module.execution.entity.ExecutionLog;
import com.droneapp.module.execution.repository.ExecutionLogRepository;
import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.farm.entity.NoFlyZone;
import com.droneapp.module.farm.repository.NoFlyZoneRepository;
import com.droneapp.module.farm.service.GeoPolygonMath;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.NotificationDispatchService;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.order.enums.CancelReason;
import com.droneapp.module.order.enums.CancellationSource;
import com.droneapp.module.order.enums.OrderStatus;
import com.droneapp.module.order.repository.ServiceOrderRepository;
import com.droneapp.module.order.service.PartnerMatchingService;
import com.droneapp.module.order.service.PlatformConfigService;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.entity.PartnerViolation;
import com.droneapp.module.partner.enums.DroneCropType;
import com.droneapp.module.partner.repository.DroneRepository;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.module.partner.repository.PartnerViolationRepository;
import com.droneapp.module.partner.service.PartnerService;
import com.droneapp.module.payment.entity.PartnerEarning;
import com.droneapp.module.payment.entity.Payment;
import com.droneapp.module.payment.enums.PartnerEarningStatus;
import com.droneapp.module.payment.enums.PaymentStatus;
import com.droneapp.module.payment.enums.PaymentType;
import com.droneapp.module.payment.repository.PartnerEarningRepository;
import com.droneapp.module.payment.repository.PaymentRepository;
import com.droneapp.module.payment.service.PaymentGateway;
import com.droneapp.module.wallet.enums.WalletTxCategory;
import com.droneapp.module.wallet.service.WalletService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.Actor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Nghiệp vụ M_Đơn Chưa Hoàn Thành (Phiên bản 0.5 · 30/12/2026):
 * Bước 1 -> 8.1: Bắt đầu phun, báo hoàn thành / chưa hoàn thành (0 ha -> dời lịch; > 0 ha -> PARTIALLY_DONE),
 * kế hoạch nhiều ngày, đề xuất ngày phun tiếp trong 3 ngày, khách đồng ý, chọn drone khác phun tiếp,
 * kết thúc sớm (tính tiền theo phần đã phun, trừ ví trước / hoàn cọc dư, ghi vi phạm 3/90 ngày -> khóa 30 ngày).
 */
@Service
public class OrderExecutionService {
    private final ServiceOrderRepository orders;
    private final ExecutionLogRepository logs;
    private final UserRepository users;
    private final PartnerProfileRepository partners;
    private final DroneRepository drones;
    private final PartnerViolationRepository violations;
    private final NoFlyZoneRepository noFlyZones;
    private final PaymentRepository payments;
    private final PartnerEarningRepository earnings;
    private final PartnerMatchingService matching;
    private final PlatformConfigService config;
    private final PaymentGateway paymentGateway;
    private final AuditLogRepository auditLogs;
    private final NotificationDispatchService notifier;
    private final ObjectMapper json;
    private final Clock clock;
    private final WalletService walletService;

    public OrderExecutionService(ServiceOrderRepository orders,
                                 ExecutionLogRepository logs,
                                 UserRepository users,
                                 PartnerProfileRepository partners,
                                 DroneRepository drones,
                                 PartnerViolationRepository violations,
                                 NoFlyZoneRepository noFlyZones,
                                 PaymentRepository payments,
                                 PartnerEarningRepository earnings,
                                 PartnerMatchingService matching,
                                 PlatformConfigService config,
                                 PaymentGateway paymentGateway,
                                 AuditLogRepository auditLogs,
                                 NotificationDispatchService notifier,
                                 ObjectMapper json,
                                 Clock clock) {
        this(orders, logs, users, partners, drones, violations, noFlyZones, payments, earnings,
                matching, config, paymentGateway, auditLogs, notifier, json, clock, null);
    }

    @Autowired
    public OrderExecutionService(ServiceOrderRepository orders,
                                 ExecutionLogRepository logs,
                                 UserRepository users,
                                 PartnerProfileRepository partners,
                                 DroneRepository drones,
                                 PartnerViolationRepository violations,
                                 NoFlyZoneRepository noFlyZones,
                                 PaymentRepository payments,
                                 PartnerEarningRepository earnings,
                                 PartnerMatchingService matching,
                                 PlatformConfigService config,
                                 PaymentGateway paymentGateway,
                                 AuditLogRepository auditLogs,
                                 NotificationDispatchService notifier,
                                 ObjectMapper json,
                                 Clock clock,
                                 @Nullable WalletService walletService) {
        this.orders = orders;
        this.logs = logs;
        this.users = users;
        this.partners = partners;
        this.drones = drones;
        this.violations = violations;
        this.noFlyZones = noFlyZones;
        this.payments = payments;
        this.earnings = earnings;
        this.matching = matching;
        this.config = config;
        this.paymentGateway = paymentGateway;
        this.auditLogs = auditLogs;
        this.notifier = notifier;
        this.json = json;
        this.clock = clock;
        this.walletService = walletService;
    }

    @Transactional(readOnly = true)
    public OrderExecutionDtos.ExecutionStateResponse getExecutionState(Actor actor, UUID orderId) {
        ServiceOrder order = orders.findDetailById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderExecutionService::orderNotFound);
        assertOrderParticipantOrAdmin(actor, order);
        return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, null, null);
    }

    /** Bước 0 -> 1: Phi công bấm "Bắt đầu phun" (SCHEDULED -> IN_PROGRESS). */
    @Transactional
    public OrderExecutionDtos.ExecutionStateResponse startSpraying(Actor actor, UUID orderId) {
        ServiceOrder order = lockOrderForPartner(actor, orderId);
        if (order.getStatus() != OrderStatus.SCHEDULED) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATE",
                    "Chỉ đơn ở trạng thái Đã lên lịch (SCHEDULED) mới được bấm Bắt đầu phun.");
        }
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);

        // #12: Không cho bấm Bắt đầu phun trước ngày hẹn bay
        if (order.getFlightDate() != null && today.isBefore(order.getFlightDate())) {
            throw new ApiException(HttpStatus.CONFLICT, "TOO_EARLY_TO_START",
                    "Chưa đến ngày hẹn bay (" + order.getFlightDate() + "), không thể bắt đầu phun trước ngày hẹn.");
        }
        // #12: Kiểm tra giấy phép điều khiển & giấy đăng ký drone còn hiệu lực vào ngày bắt đầu phun
        if (order.getPartner() != null && !matching.hasValidLicenseOnDate(order.getPartner().getUserId(), today)) {
            throw new ApiException(HttpStatus.CONFLICT, "LICENSE_EXPIRED",
                    "Giấy phép điều khiển drone của bạn đã hết hiệu lực, không thể bắt đầu phun.");
        }
        Drone drone = order.getDrone();
        if (drone != null && (drone.getReviewStatus() != com.droneapp.module.partner.enums.VerificationStatus.APPROVED
                || drone.getStatus() != com.droneapp.module.partner.enums.DroneStatus.ACTIVE
                || drone.getRegistrationExpiryDate() == null
                || drone.getRegistrationExpiryDate().isBefore(today))) {
            throw new ApiException(HttpStatus.CONFLICT, "DRONE_REGISTRATION_EXPIRED",
                    "Giấy đăng ký của máy bay đã hết hạn hoặc máy bay không còn ở trạng thái hoạt động.");
        }

        order.startSpraying(now);
        orders.save(order);

        recordAudit(order.getPartner().getUser(), ActorType.PARTNER, "ORDER_STARTED", order.getId(),
                "{\"status\":\"SCHEDULED\"}", "{\"status\":\"IN_PROGRESS\"}", "Phi công bắt đầu phun", now);
        notifier.notifyUser(order.getFarmer(), "ORDER_STARTED",
                "Phi công đã bắt đầu phun đơn " + order.getOrderCode(),
                "Phi công đang tiến hành phun thuốc tại vườn của bạn.",
                "SERVICE_ORDER", order.getId(), now);

        return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, null, null);
    }

    /**
     * Bước 2 -> 3.1: Phi công báo "Hoàn thành" hoặc "Chưa hoàn thành".
     * - completed = true -> cộng nhật ký -> PENDING_ACCEPTANCE (Bước 2.1).
     * - completed = false && sprayedAreaHa == 0 -> đưa đơn về SCHEDULED (Bước 2.2 - luồng dời lịch).
     * - completed = false && sprayedAreaHa > 0 -> kiểm tra tổng < measuredAreaHa, lưu ExecutionLog, PARTIALLY_DONE.
     *   + Nếu còn ngày theo kế hoạch (planned_days > days_flown) -> tự set resume_date ngày hôm sau (Bước 5.1).
     *   + Nếu ngoài kế hoạch -> lưu deadline 3 ngày (lần đầu), báo Admin xem xét vi phạm.
     */
    @Transactional
    public OrderExecutionDtos.ExecutionStateResponse reportProgress(Actor actor, UUID orderId,
                                                                    OrderExecutionDtos.ReportProgressRequest req) {
        ServiceOrder order = lockOrderForPartner(actor, orderId);
        if (order.getStatus() != OrderStatus.IN_PROGRESS) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATE",
                    "Chỉ đơn đang phun (IN_PROGRESS) mới có thể cập nhật kết quả phun.");
        }

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);
        BigDecimal measuredArea = resolveMeasuredArea(order);

        // Bước 2.1: Phun hết vườn -> PENDING_ACCEPTANCE
        if (req.completed()) {
            BigDecimal added = req.sprayedAreaHa().compareTo(BigDecimal.ZERO) > 0
                    ? req.sprayedAreaHa()
                    : measuredArea.subtract(order.getSprayedAreaHa()).max(BigDecimal.ZERO);
            BigDecimal nextTotal = order.getSprayedAreaHa().add(added);
            if (nextTotal.compareTo(measuredArea) > 0) {
                nextTotal = measuredArea;
            }
            logs.save(new ExecutionLog(order, order.getDrone(), order.getPartner(), today,
                    added, null, req.flightLogPhotoUrl(), false, now));
            order.markPendingAcceptance(nextTotal, now);
            orders.save(order);

            recordAudit(order.getPartner().getUser(), ActorType.PARTNER, "ORDER_SPRAYING_COMPLETED", order.getId(),
                    "{\"status\":\"IN_PROGRESS\"}", "{\"status\":\"PENDING_ACCEPTANCE\"}",
                    "Phi công báo đã phun xong toàn bộ vườn", now);
            notifier.notifyUser(order.getFarmer(), "ORDER_PENDING_ACCEPTANCE",
                    "Đơn " + order.getOrderCode() + " đã phun xong",
                    "Phi công đã hoàn tất phun thuốc. Vui lòng kiểm tra và nghiệm thu đơn hàng.",
                    "SERVICE_ORDER", order.getId(), now);

            return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, null, null);
        }

        // Bước 2.2: Chưa phun được phần nào (area == 0) -> về SCHEDULED, sang luồng dời lịch
        if (req.sprayedAreaHa().compareTo(BigDecimal.ZERO) == 0 && order.getSprayedAreaHa().compareTo(BigDecimal.ZERO) == 0) {
            order.returnToScheduledForReschedule(now);
            orders.save(order);

            recordAudit(order.getPartner().getUser(), ActorType.PARTNER, "ORDER_RETURNED_TO_SCHEDULED", order.getId(),
                    "{\"status\":\"IN_PROGRESS\"}", "{\"status\":\"SCHEDULED\"}",
                    "Chưa phun được phần nào (0 ha), chuyển sang luồng dời lịch", now);
            notifier.notifyUser(order.getFarmer(), "ORDER_RESCHEDULE_NEEDED",
                    "Đơn " + order.getOrderCode() + " cần dời lịch phun",
                    "Phi công chưa thể phun trong hôm nay (0 ha). Đơn đã chuyển về Đã lên lịch để hai bên hẹn ngày mới.",
                    "SERVICE_ORDER", order.getId(), now);

            return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, null, null);
        }

        // Bước 3 -> 3.1: Đã phun được một phần (> 0 và tổng < measured_area_ha)
        BigDecimal nextTotal = order.getSprayedAreaHa().add(req.sprayedAreaHa());
        if (req.sprayedAreaHa().compareTo(BigDecimal.ZERO) <= 0 || nextTotal.compareTo(measuredArea) >= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SPRAYED_AREA",
                    "Tổng diện tích đã phun phải lớn hơn 0 và nhỏ hơn diện tích vườn (" + measuredArea + " ha).");
        }

        int nextDaysFlown = order.getDaysFlown() + 1;
        boolean hasPlannedDaysLeft = order.getPlannedDays() > 1 && nextDaysFlown < order.getPlannedDays();

        if (!hasPlannedDaysLeft && (req.unfinishedReason() == null || req.unfinishedReason().isBlank())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UNFINISHED_REASON_REQUIRED",
                    "Vui lòng nhập lý do chưa hoàn thành trong ngày bay.");
        }

        logs.save(new ExecutionLog(order, order.getDrone(), order.getPartner(), today,
                req.sprayedAreaHa(), req.unfinishedReason(), req.flightLogPhotoUrl(), hasPlannedDaysLeft, now));

        int resumeMaxDays = config.getInt("RESUME_MAX_DAYS");
        LocalDate deadline = today.plusDays(resumeMaxDays);
        order.markPartiallyDone(nextTotal, !hasPlannedDaysLeft, deadline, now);

        if (hasPlannedDaysLeft) {
            // Đơn nhiều ngày còn ngày kế hoạch -> tự set resume_date ngày hôm sau, không hỏi lại khách
            LocalDate tomorrow = today.plusDays(1);
            order.confirmResumeDate(tomorrow, now);
            orders.save(order);

            notifier.notifyUser(order.getFarmer(), "ORDER_PLANNED_NEXT_DAY",
                    "Đơn " + order.getOrderCode() + " đã phun ngày " + nextDaysFlown + "/" + order.getPlannedDays(),
                    "Đã phun " + nextTotal + "/" + measuredArea + " ha. Phi công sẽ tiếp tục phun vào ngày " + tomorrow + ".",
                    "SERVICE_ORDER", order.getId(), now);
        } else {
            orders.save(order);
            // Ngoài kế hoạch -> báo Admin lý do để xem xét vi phạm (không tự ghi, không chặn phun tiếp)
            recordAudit(order.getPartner().getUser(), ActorType.PARTNER, "ORDER_PARTIALLY_DONE_UNPLANNED", order.getId(),
                    "{\"status\":\"IN_PROGRESS\"}",
                    "{\"status\":\"PARTIALLY_DONE\",\"sprayedAreaHa\":" + nextTotal + "}",
                    req.unfinishedReason(), now);
            notifier.notifyUser(order.getFarmer(), "ORDER_PARTIALLY_DONE",
                    "Đơn " + order.getOrderCode() + " chưa hoàn thành trong ngày",
                    "Đã phun " + nextTotal + "/" + measuredArea + " ha. Lý do: " + req.unfinishedReason(),
                    "SERVICE_ORDER", order.getId(), now);
        }

        return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, null, null);
    }

    /** Bước 4 -> 4.1: Phi công chọn ngày phun tiếp (trong hạn RESUME_MAX_DAYS = 3 ngày, không áp 7 ngày). */
    @Transactional
    public OrderExecutionDtos.ExecutionStateResponse proposeResumeDate(Actor actor, UUID orderId,
                                                                       OrderExecutionDtos.ProposeResumeDateRequest req) {
        ServiceOrder order = lockOrderForPartner(actor, orderId);
        if (order.getStatus() != OrderStatus.PARTIALLY_DONE) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATE",
                    "Chỉ đơn ở trạng thái Chưa hoàn thành (PARTIALLY_DONE) mới được chọn ngày phun tiếp.");
        }

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);
        LocalDate target = req.resumeDate();

        if (!target.isAfter(today)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RESUME_DATE",
                    "Ngày phun tiếp phải sau ngày hôm nay.");
        }
        LocalDate deadline = order.getResumeDeadline() != null
                ? order.getResumeDeadline()
                : today.plusDays(config.getInt("RESUME_MAX_DAYS"));
        if (target.isAfter(deadline)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "RESUME_DEADLINE_EXCEEDED",
                    "Ngày phun tiếp vượt quá hạn tối đa " + deadline + " (tối đa 3 ngày kể từ lần báo đầu tiên).");
        }

        // Kiểm tra vùng cấm bay trên ngày target
        Field field = order.getField();
        if (field != null && field.getCentroidLat() != null && field.getCentroidLng() != null) {
            if (isPointInActiveNoFlyZone(target, field.getCentroidLat(), field.getCentroidLng())) {
                throw new ApiException(HttpStatus.CONFLICT, "NO_FLY_ON_DATE",
                        "Vườn nằm trong vùng cấm bay vào ngày " + target + ". Vui lòng chọn ngày khác.");
            }
        }

        // Kiểm tra giấy phép điều khiển còn hạn đến ngày target
        if (!matching.hasValidLicenseOnDate(order.getPartner().getUserId(), target)) {
            throw new ApiException(HttpStatus.CONFLICT, "LICENSE_EXPIRED",
                    "Giấy phép điều khiển không còn hiệu lực vào ngày " + target + ".");
        }

        // Kiểm tra năng lực giờ trống trong ngày target
        BigDecimal remainingHa = resolveMeasuredArea(order).subtract(order.getSprayedAreaHa()).max(BigDecimal.ZERO);
        BigDecimal rawBooked = orders.sumBookedAreaHaForPartnerOnDate(order.getPartner().getUserId(), target);
        BigDecimal totalNeededHa = (rawBooked == null ? BigDecimal.ZERO : rawBooked).add(remainingHa);
        BigDecimal dailyHours = config.getDecimal("DAILY_WORK_HOURS");
        DroneCropType fieldCrop = PartnerMatchingService.resolveDroneCropType(field);
        boolean hasEligibleDrone = drones.findApprovedActiveDronesByPartnerUserId(order.getPartner().getUserId())
                .stream()
                .anyMatch(d -> matching.isDroneValidForOrder(d, fieldCrop, target, totalNeededHa, dailyHours));
        if (!hasEligibleDrone) {
            throw new ApiException(HttpStatus.CONFLICT, "CAPACITY_EXCEEDED",
                    "Không có máy bay đủ giờ trống hoặc còn hạn giấy đăng ký cho ngày " + target + ".");
        }

        order.proposeResumeDate(target, now);
        orders.save(order);

        notifier.notifyUser(order.getFarmer(), "ORDER_RESUME_PROPOSED",
                "Phi công đề xuất phun tiếp đơn " + order.getOrderCode(),
                "Đã phun " + order.getSprayedAreaHa() + "/" + resolveMeasuredArea(order)
                        + " ha. Ngày phun tiếp đề xuất: " + target + ". Vui lòng xác nhận trước ngày hẹn.",
                "SERVICE_ORDER", order.getId(), now);

        return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, null, null);
    }

    /** Bước 5 -> 5.1: Khách hàng đồng ý hoặc từ chối ngày phun tiếp trước ngày hẹn. */
    @Transactional
    public OrderExecutionDtos.ExecutionStateResponse respondResumeDate(Actor actor, UUID orderId,
                                                                       OrderExecutionDtos.CustomerRespondResumeRequest req) {
        ServiceOrder order = orders.lockById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderExecutionService::orderNotFound);
        if (!order.getFarmer().getId().equals(actor.userId())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Bạn không phải chủ đơn hàng này.");
        }
        if (order.getStatus() != OrderStatus.PARTIALLY_DONE || order.getProposedResumeDate() == null) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATE",
                    "Đơn hàng không có đề xuất ngày phun tiếp nào đang chờ xác nhận.");
        }

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);
        LocalDate proposed = order.getProposedResumeDate();

        if (!today.isBefore(proposed)) {
            throw new ApiException(HttpStatus.CONFLICT, "RESUME_RESPONSE_EXPIRED",
                    "Đã quá hạn xác nhận trước ngày hẹn " + proposed + ". Đơn sẽ chuyển sang kết thúc sớm.");
        }

        if (req.accept()) {
            order.confirmResumeDate(proposed, now);
            orders.save(order);
            recordAudit(order.getFarmer(), ActorType.FARMER, "ORDER_RESUME_ACCEPTED", order.getId(),
                    "{\"proposedResumeDate\":\"" + proposed + "\"}",
                    "{\"resumeDate\":\"" + proposed + "\"}",
                    "Khách hàng đồng ý ngày phun tiếp", now);
            notifier.notifyUser(order.getPartner().getUser(), "ORDER_RESUME_ACCEPTED",
                    "Khách hàng đã đồng ý phun tiếp đơn " + order.getOrderCode(),
                    "Lịch phun tiếp đã chốt vào ngày " + proposed + ".",
                    "SERVICE_ORDER", order.getId(), now);
        } else {
            order.proposeResumeDate(null, now);
            orders.save(order);
            recordAudit(order.getFarmer(), ActorType.FARMER, "ORDER_RESUME_REJECTED", order.getId(),
                    "{\"proposedResumeDate\":\"" + proposed + "\"}",
                    "{\"earlySettlementRequested\":true}",
                    "Khách hàng từ chối ngày phun tiếp, chuyển Admin kết thúc sớm", now);
            notifier.notifyUser(order.getPartner().getUser(), "ORDER_RESUME_REJECTED",
                    "Khách hàng không đồng ý ngày phun tiếp " + order.getOrderCode(),
                    "Đơn sẽ được Quản trị viên xác nhận diện tích đã phun để kết thúc sớm.",
                    "SERVICE_ORDER", order.getId(), now);
        }

        return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, null, null);
    }

    /** Bước 6: Đến ngày hẹn, phi công chọn drone (được dùng drone KHÁC hợp lệ) và bấm "Phun tiếp". */
    @Transactional
    public OrderExecutionDtos.ExecutionStateResponse resumeSpraying(Actor actor, UUID orderId,
                                                                    OrderExecutionDtos.ResumeSprayingRequest req) {
        ServiceOrder order = lockOrderForPartner(actor, orderId);
        if (order.getStatus() != OrderStatus.PARTIALLY_DONE) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATE",
                    "Chỉ đơn ở trạng thái Chưa hoàn thành (PARTIALLY_DONE) mới có thể bấm Phun tiếp.");
        }
        if (order.getResumeDate() == null) {
            throw new ApiException(HttpStatus.CONFLICT, "RESUME_DATE_NOT_CONFIRMED",
                    "Chưa có ngày phun tiếp được xác nhận.");
        }

        Instant now = clock.instant();
        LocalDate targetDate = order.getResumeDate();
        UUID targetDroneId = (req != null && req.droneId() != null)
                ? req.droneId()
                : (order.getDrone() != null ? order.getDrone().getId() : null);
        if (targetDroneId == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "DRONE_NOT_ELIGIBLE", "Vui lòng chọn máy bay để phun tiếp.");
        }

        Drone selectedDrone = drones.findById(targetDroneId)
                .filter(d -> d.getDeletedAt() == null
                        && d.getPartner().getUserId().equals(order.getPartner().getUserId()))
                .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "DRONE_NOT_ELIGIBLE",
                        "Máy bay không tồn tại hoặc không thuộc tài khoản của bạn."));

        BigDecimal remainingHa = resolveMeasuredArea(order).subtract(order.getSprayedAreaHa()).max(BigDecimal.ZERO);
        BigDecimal dailyHours = config.getDecimal("DAILY_WORK_HOURS");
        DroneCropType fieldCrop = PartnerMatchingService.resolveDroneCropType(order.getField());

        if (!matching.isDroneValidForOrder(selectedDrone, fieldCrop, targetDate, remainingHa, dailyHours)) {
            throw new ApiException(HttpStatus.CONFLICT, "DRONE_NOT_ELIGIBLE",
                    "Máy bay đã chọn không đủ điều kiện (chưa duyệt, hết hạn giấy đăng ký, không hỗ trợ loại cây hoặc không đủ giờ).");
        }

        order.resumeSpraying(selectedDrone, now);
        orders.save(order);

        recordAudit(order.getPartner().getUser(), ActorType.PARTNER, "ORDER_RESUMED", order.getId(),
                "{\"status\":\"PARTIALLY_DONE\"}",
                "{\"status\":\"IN_PROGRESS\",\"droneId\":\"" + selectedDrone.getId() + "\"}",
                "Phi công bắt đầu phun tiếp", now);
        notifier.notifyUser(order.getFarmer(), "ORDER_RESUMED",
                "Phi công đang phun tiếp đơn " + order.getOrderCode(),
                "Phi công đã bắt đầu phun phần diện tích còn lại.",
                "SERVICE_ORDER", order.getId(), now);

        return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, null, null);
    }

    /**
     * Bước 7 -> 7.1 -> 8 / 8.1: Admin xác nhận diện tích đã phun để Kết thúc sớm + tùy chọn ghi vi phạm phi công.
     * Công thức [CHỐT 30/12] (không áp MIN_ORDER_FEE):
     *   done_ratio   = sprayed_area_ha / measured_area_ha
     *   early_travel = trip_fee * min(days_flown, planned_days)
     *   early_total  = (fly_fee + surcharge) * done_ratio + early_travel + extra_trip_fee
     *   final_due    = early_total - deposit
     *   commission   = (early_total - refunded) * COMMISSION_RATE
     *   earning      = early_total - refunded - commission
     */
    @Transactional
    public OrderExecutionDtos.ExecutionStateResponse settleEarlyByAdmin(Actor adminActor, UUID orderId,
                                                                        OrderExecutionDtos.AdminEarlySettlementRequest req,
                                                                        String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        ServiceOrder order = orders.lockById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderExecutionService::orderNotFound);
        if (order.getStatus() != OrderStatus.PARTIALLY_DONE && order.getStatus() != OrderStatus.IN_PROGRESS) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATE",
                    "Chỉ đơn đang phun hoặc chưa hoàn thành mới có thể kết thúc sớm.");
        }

        BigDecimal measuredArea = resolveMeasuredArea(order);
        if (req.confirmedSprayedAreaHa().compareTo(measuredArea) > 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SPRAYED_AREA",
                    "Diện tích xác nhận không được lớn hơn diện tích vườn (" + measuredArea + " ha).");
        }

        Instant now = clock.instant();

        // Ghi vi phạm phi công nếu Admin chọn (3 vi phạm trong 90 ngày -> khóa nhận đơn mới 30 ngày)
        if (req.recordViolation()) {
            if (req.violationReason() == null || req.violationReason().isBlank()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "VIOLATION_REASON_REQUIRED",
                        "Bắt buộc nhập lý do khi ghi vi phạm cho phi công.");
            }
            PartnerProfile partner = partners.lockById(order.getPartner().getUserId())
                    .orElse(order.getPartner());
            violations.save(new PartnerViolation(partner, order, admin, req.violationReason(), now));
            long recentViolations = violations.countByPartnerUserIdAndCreatedAtAfter(
                    partner.getUserId(), now.minusSeconds(90L * 24 * 3600));
            partner.recordViolation(recentViolations, now);
            partners.save(partner);
        }

        BigDecimal commissionRate = config.getDecimal("COMMISSION_RATE");
        BigDecimal refunded = req.refundedAmount() == null ? BigDecimal.ZERO : req.refundedAmount();
        int effectiveDaysFlown = Math.max(1, order.getDaysFlown());

        var calc = calculateEarlySettlement(
                order.getFlyFee(),
                order.getSurcharge(),
                order.getTripFee(),
                order.getPlannedDays(),
                effectiveDaysFlown,
                order.getExtraTripFee(),
                order.getDepositAmount(),
                req.confirmedSprayedAreaHa(),
                measuredArea,
                refunded,
                commissionRate
        );

        User farmer = users.lockById(order.getFarmer().getId()).orElse(order.getFarmer());
        BigDecimal walletDeducted = BigDecimal.ZERO;
        BigDecimal bankRemaining = BigDecimal.ZERO;
        BigDecimal refundedToWallet = BigDecimal.ZERO;
        String checkoutUrl = null;
        OrderStatus nextStatus;

        if (calc.finalDue().compareTo(BigDecimal.ZERO) > 0) {
            // Bước 8 [CHỐT 30/12]: Trừ ví trước. Ví đủ -> COMPLETED ngay; thiếu -> trừ hết ví, AWAITING_FINAL_PAYMENT
            BigDecimal beforeDebit = farmer.getWalletBalance();
            walletDeducted = farmer.debitWalletUpTo(calc.finalDue(), now);
            users.save(farmer);
            if (walletService != null && walletDeducted.compareTo(BigDecimal.ZERO) > 0) {
                walletService.recordCustomerWalletDebitLedger(farmer, walletDeducted, beforeDebit,
                        WalletTxCategory.ORDER_FINAL, "SERVICE_ORDER", order.getId(),
                        "Trừ ví quyết toán kết thúc sớm đơn " + order.getOrderCode(), now);
            }
            bankRemaining = calc.finalDue().subtract(walletDeducted);
            if (bankRemaining.compareTo(BigDecimal.ZERO) == 0) {
                nextStatus = OrderStatus.COMPLETED;
                payments.save(new Payment(order, farmer, PaymentType.FINAL, walletDeducted, "WALLET",
                        PaymentStatus.PAID, "Thanh toán kết thúc sớm từ ví", now));
            } else {
                nextStatus = OrderStatus.AWAITING_FINAL_PAYMENT;
                String provider = paymentGateway != null ? paymentGateway.providerName() : "MOCK_BANK";
                Payment bankPayment = new Payment(order, farmer, PaymentType.FINAL, bankRemaining, provider,
                        PaymentStatus.PENDING, "Thanh toán phần còn thiếu kết thúc sớm", now);
                if (paymentGateway != null) {
                    var init = paymentGateway.createDepositCheckout(bankPayment, order);
                    checkoutUrl = init.checkoutUrl();
                    bankPayment.attachCheckout(init.gatewayRef(), init.checkoutUrl(), now);
                }
                payments.save(bankPayment);
            }
        } else {
            // Bước 8.1: final_due <= 0 -> nếu < 0 thì hoàn cọc dư vào ví khách; đơn COMPLETED ngay
            nextStatus = OrderStatus.COMPLETED;
            if (calc.finalDue().compareTo(BigDecimal.ZERO) < 0) {
                refundedToWallet = calc.finalDue().abs();
                BigDecimal beforeCredit = farmer.getWalletBalance();
                farmer.creditWallet(refundedToWallet, now);
                users.save(farmer);
                if (walletService != null) {
                    walletService.recordCustomerWalletCreditLedger(farmer, refundedToWallet, beforeCredit,
                            WalletTxCategory.ORDER_REFUND, "SERVICE_ORDER", order.getId(),
                            "Hoàn cọc dư kết thúc sớm đơn " + order.getOrderCode(), now);
                }
                payments.save(Payment.completedRefund(order, farmer, refundedToWallet, "WALLET",
                        "REFUND-EARLY-" + order.getOrderCode(), "Hoàn cọc dư kết thúc sớm", now));
            }
        }

        order.applyEarlySettlement(
                req.confirmedSprayedAreaHa(),
                calc.earlyTotal(),
                calc.finalDue(),
                nextStatus,
                now
        );
        orders.save(order);

        PartnerEarningStatus earningStatus = nextStatus == OrderStatus.COMPLETED
                ? PartnerEarningStatus.RELEASED
                : PartnerEarningStatus.HELD;
        earnings.save(new PartnerEarning(
                order,
                order.getPartner(),
                calc.earlyTotal(),
                calc.commission(),
                calc.partnerEarning(),
                earningStatus,
                "Kết thúc sớm: đã phun " + req.confirmedSprayedAreaHa() + "/" + measuredArea + " ha",
                now
        ));
        if (earningStatus == PartnerEarningStatus.RELEASED && walletService != null && order.getPartner() != null) {
            walletService.creditPartnerWallet(order.getPartner().getUserId(), calc.partnerEarning(),
                    WalletTxCategory.EARNING_RELEASE, admin, "SERVICE_ORDER", order.getId(),
                    "Giải ngân kết thúc sớm đơn " + order.getOrderCode(), now);
            walletService.creditPlatformCommission(calc.commission(), admin, "SERVICE_ORDER", order.getId(),
                    "Hoa hồng sàn kết thúc sớm đơn " + order.getOrderCode(), now);
        }

        auditLogs.save(new AuditLog(
                admin, ActorType.ADMIN, "ORDER_EARLY_SETTLED", "SERVICE_ORDER", order.getId(),
                "{\"status\":\"PARTIALLY_DONE\"}",
                "{\"status\":\"" + nextStatus.name() + "\",\"earlyTotal\":" + calc.earlyTotal()
                        + ",\"finalDue\":" + calc.finalDue() + "}",
                "Admin xác nhận " + req.confirmedSprayedAreaHa() + " ha",
                ipAddress, now
        ));

        notifier.notifyUser(farmer, "ORDER_EARLY_SETTLED",
                "Đơn " + order.getOrderCode() + " đã được quyết toán kết thúc sớm",
                calc.finalDue().compareTo(BigDecimal.ZERO) > 0
                        ? "Tổng thanh toán phần đã phun: " + calc.earlyTotal() + " đ. Cần trả thêm: " + bankRemaining + " đ."
                        : "Tổng phần đã phun: " + calc.earlyTotal() + " đ. Đã hoàn cọc dư " + refundedToWallet + " đ vào ví.",
                "SERVICE_ORDER", order.getId(), now);

        return toStateResponse(order, walletDeducted, bankRemaining, refundedToWallet,
                calc.commission(), calc.partnerEarning(), checkoutUrl);
    }

    /** Phương án tối ưu cho câu hỏi chưa chốt #2: Khách bấm "Không đồng ý" diện tích Admin xác nhận -> DISPUTED. */
    @Transactional
    public OrderExecutionDtos.ExecutionStateResponse disputeEarlySettlement(Actor actor, UUID orderId,
                                                                            OrderExecutionDtos.DisputeEarlySettlementRequest req) {
        ServiceOrder order = orders.lockById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderExecutionService::orderNotFound);
        if (!order.getFarmer().getId().equals(actor.userId())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Bạn không phải chủ đơn hàng này.");
        }
        if (order.getEarlySettlementConfirmedAt() == null
                || (order.getStatus() != OrderStatus.AWAITING_FINAL_PAYMENT && order.getStatus() != OrderStatus.COMPLETED)) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATE",
                    "Đơn hàng không ở trạng thái có thể khiếu nại quyết toán kết thúc sớm.");
        }
        Instant now = clock.instant();
        order.disputeEarlySettlement(req.reason(), now);
        orders.save(order);

        recordAudit(order.getFarmer(), ActorType.FARMER, "ORDER_EARLY_SETTLEMENT_DISPUTED", order.getId(),
                "{\"earlySettlementTotal\":" + order.getEarlySettlementTotal() + "}",
                "{\"status\":\"DISPUTED\"}", req.reason(), now);
        return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, null, null);
    }

    /** #1: Khách hàng nghiệm thu đơn sau khi phi công hoàn thành phun (PENDING_ACCEPTANCE / AWAITING_ACCEPTANCE). */
    @Transactional
    public OrderExecutionDtos.ExecutionStateResponse acceptOrder(Actor actor, UUID orderId,
                                                                 OrderExecutionDtos.AcceptOrderRequest req) {
        ServiceOrder order = orders.lockById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderExecutionService::orderNotFound);
        if (!order.getFarmer().getId().equals(actor.userId())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Bạn không phải chủ đơn hàng này.");
        }
        if (order.getStatus() != OrderStatus.PENDING_ACCEPTANCE
                && order.getStatus() != OrderStatus.AWAITING_ACCEPTANCE) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATE",
                    "Chỉ đơn ở trạng thái Chờ nghiệm thu mới có thể nghiệm thu.");
        }

        Instant now = clock.instant();
        if (!req.accepted()) {
            String reason = (req.comment() == null || req.comment().isBlank())
                    ? "Khách hàng không đồng ý nghiệm thu đơn hàng."
                    : req.comment().strip();
            order.disputeEarlySettlement(reason, now);
            orders.save(order);
            recordAudit(order.getFarmer(), ActorType.FARMER, "ORDER_ACCEPTANCE_DISPUTED", order.getId(),
                    "{\"status\":\"PENDING_ACCEPTANCE\"}", "{\"status\":\"DISPUTED\"}", reason, now);
            if (order.getPartner() != null) {
                notifier.notifyUser(order.getPartner().getUser(), "ORDER_DISPUTED",
                        "Đơn " + order.getOrderCode() + " có khiếu nại nghiệm thu",
                        "Khách hàng chưa đồng ý nghiệm thu: " + reason + ". Quản trị viên sẽ hỗ trợ giải quyết.",
                        "SERVICE_ORDER", order.getId(), now);
            }
            return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, null, null);
        }

        BigDecimal total = order.getQuotedTotal() != null ? order.getQuotedTotal() : BigDecimal.ZERO;
        BigDecimal deposit = order.getDepositAmount() != null ? order.getDepositAmount() : BigDecimal.ZERO;
        BigDecimal finalDue = total.subtract(deposit).max(BigDecimal.ZERO);

        User farmer = users.lockById(order.getFarmer().getId()).orElse(order.getFarmer());
        BigDecimal walletDeducted = BigDecimal.ZERO;
        BigDecimal bankRemaining = BigDecimal.ZERO;
        String checkoutUrl = null;
        OrderStatus nextStatus;

        if (finalDue.compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal beforeDebit = farmer.getWalletBalance();
            walletDeducted = farmer.debitWalletUpTo(finalDue, now);
            users.save(farmer);
            if (walletService != null && walletDeducted.compareTo(BigDecimal.ZERO) > 0) {
                walletService.recordCustomerWalletDebitLedger(farmer, walletDeducted, beforeDebit,
                        WalletTxCategory.ORDER_FINAL, "SERVICE_ORDER", order.getId(),
                        "Trừ ví thanh toán sau nghiệm thu đơn " + order.getOrderCode(), now);
            }
            bankRemaining = finalDue.subtract(walletDeducted);
            if (bankRemaining.compareTo(BigDecimal.ZERO) == 0) {
                nextStatus = OrderStatus.COMPLETED;
                payments.save(new Payment(order, farmer, PaymentType.FINAL, walletDeducted, "WALLET",
                        PaymentStatus.PAID, "Thanh toán phần còn lại sau nghiệm thu từ ví", now));
            } else {
                nextStatus = OrderStatus.AWAITING_FINAL_PAYMENT;
                String provider = paymentGateway != null ? paymentGateway.providerName() : "MOCK_BANK";
                Payment bankPayment = new Payment(order, farmer, PaymentType.FINAL, bankRemaining, provider,
                        PaymentStatus.PENDING, "Thanh toán phần còn lại sau nghiệm thu", now);
                if (paymentGateway != null) {
                    var init = paymentGateway.createDepositCheckout(bankPayment, order);
                    checkoutUrl = init.checkoutUrl();
                    bankPayment.attachCheckout(init.gatewayRef(), init.checkoutUrl(), now);
                }
                payments.save(bankPayment);
            }
        } else {
            nextStatus = OrderStatus.COMPLETED;
        }

        order.markAccepted(farmer, false, req.comment(), nextStatus, now);
        orders.save(order);

        BigDecimal commissionRate = config.getDecimal("COMMISSION_RATE");
        BigDecimal commission = total.multiply(commissionRate).setScale(0, RoundingMode.HALF_UP);
        BigDecimal partnerEarning = total.subtract(commission).max(BigDecimal.ZERO);
        if (order.getPartner() != null) {
            PartnerEarningStatus earningStatus = nextStatus == OrderStatus.COMPLETED
                    ? PartnerEarningStatus.RELEASED
                    : PartnerEarningStatus.HELD;
            earnings.save(new PartnerEarning(
                    order, order.getPartner(), total, commission, partnerEarning,
                    earningStatus, "Thu nhập hoàn thành đơn " + order.getOrderCode(), now));
            if (earningStatus == PartnerEarningStatus.RELEASED && walletService != null) {
                walletService.creditPartnerWallet(order.getPartner().getUserId(), partnerEarning,
                        WalletTxCategory.EARNING_RELEASE, farmer, "SERVICE_ORDER", order.getId(),
                        "Giải ngân thu nhập đơn " + order.getOrderCode(), now);
                walletService.creditPlatformCommission(commission, farmer, "SERVICE_ORDER", order.getId(),
                        "Hoa hồng sàn đơn " + order.getOrderCode(), now);
            }
        }

        recordAudit(farmer, ActorType.FARMER, "ORDER_ACCEPTED", order.getId(),
                "{\"status\":\"PENDING_ACCEPTANCE\"}",
                "{\"status\":\"" + nextStatus.name() + "\",\"bankRemaining\":" + bankRemaining + "}",
                req.comment(), now);
        if (order.getPartner() != null) {
            notifier.notifyUser(order.getPartner().getUser(), "ORDER_ACCEPTED",
                    "Khách hàng đã nghiệm thu đơn " + order.getOrderCode(),
                    nextStatus == OrderStatus.COMPLETED
                            ? "Đơn hàng đã hoàn tất và giải ngân thu nhập cho bạn."
                            : "Khách đã nghiệm thu và đang thanh toán phần còn lại (" + bankRemaining + " VND).",
                    "SERVICE_ORDER", order.getId(), now);
        }

        return toStateResponse(order, walletDeducted, bankRemaining, BigDecimal.ZERO,
                commission, partnerEarning, checkoutUrl);
    }

    /** #3: Admin xử lý đơn đang khiếu nại (DISPUTED -> COMPLETED hoặc AWAITING_FINAL_PAYMENT). */
    @Transactional
    public OrderExecutionDtos.ExecutionStateResponse resolveDisputeByAdmin(Actor adminActor, UUID orderId,
                                                                           OrderExecutionDtos.AdminResolveDisputeRequest req,
                                                                           String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        ServiceOrder order = orders.lockById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderExecutionService::orderNotFound);
        if (order.getStatus() != OrderStatus.DISPUTED) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATE",
                    "Chỉ đơn ở trạng thái Khiếu nại (DISPUTED) mới được xử lý tranh chấp.");
        }

        Instant now = clock.instant();
        if (req.recordViolation() && order.getPartner() != null) {
            if (req.violationReason() == null || req.violationReason().isBlank()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "VIOLATION_REASON_REQUIRED",
                        "Bắt buộc nhập lý do khi ghi vi phạm cho phi công.");
            }
            PartnerProfile partner = partners.lockById(order.getPartner().getUserId()).orElse(order.getPartner());
            violations.save(new PartnerViolation(partner, order, admin, req.violationReason(), now));
            long recentViolations = violations.countByPartnerUserIdAndCreatedAtAfter(
                    partner.getUserId(), now.minusSeconds(90L * 24 * 3600));
            partner.recordViolation(recentViolations, now);
            partners.save(partner);
        }

        BigDecimal deposit = order.getDepositAmount() != null ? order.getDepositAmount() : BigDecimal.ZERO;
        BigDecimal finalTotal = req.finalTotalAmount().setScale(0, RoundingMode.HALF_UP);
        BigDecimal explicitRefund = req.refundToCustomerAmount() == null
                ? BigDecimal.ZERO
                : req.refundToCustomerAmount().setScale(0, RoundingMode.HALF_UP);
        BigDecimal finalDue = finalTotal.subtract(deposit);

        User farmer = users.lockById(order.getFarmer().getId()).orElse(order.getFarmer());
        BigDecimal walletDeducted = BigDecimal.ZERO;
        BigDecimal bankRemaining = BigDecimal.ZERO;
        BigDecimal refundedToWallet = BigDecimal.ZERO;
        String checkoutUrl = null;
        OrderStatus nextStatus;

        if (finalDue.compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal beforeDebit = farmer.getWalletBalance();
            walletDeducted = farmer.debitWalletUpTo(finalDue, now);
            users.save(farmer);
            if (walletService != null && walletDeducted.compareTo(BigDecimal.ZERO) > 0) {
                walletService.recordCustomerWalletDebitLedger(farmer, walletDeducted, beforeDebit,
                        WalletTxCategory.ORDER_FINAL, "SERVICE_ORDER", order.getId(),
                        "Trừ ví thanh toán sau nghiệm thu đơn " + order.getOrderCode(), now);
            }
            bankRemaining = finalDue.subtract(walletDeducted);
            if (bankRemaining.compareTo(BigDecimal.ZERO) == 0) {
                nextStatus = OrderStatus.COMPLETED;
                payments.save(new Payment(order, farmer, PaymentType.FINAL, walletDeducted, "WALLET",
                        PaymentStatus.PAID, "Thanh toán giải quyết khiếu nại từ ví", now));
            } else {
                nextStatus = OrderStatus.AWAITING_FINAL_PAYMENT;
                String provider = paymentGateway != null ? paymentGateway.providerName() : "MOCK_BANK";
                Payment bankPayment = new Payment(order, farmer, PaymentType.FINAL, bankRemaining, provider,
                        PaymentStatus.PENDING, "Thanh toán phần còn thiếu sau giải quyết khiếu nại", now);
                if (paymentGateway != null) {
                    var init = paymentGateway.createDepositCheckout(bankPayment, order);
                    checkoutUrl = init.checkoutUrl();
                    bankPayment.attachCheckout(init.gatewayRef(), init.checkoutUrl(), now);
                }
                payments.save(bankPayment);
            }
        } else {
            nextStatus = OrderStatus.COMPLETED;
            refundedToWallet = finalDue.abs().max(explicitRefund);
            if (refundedToWallet.compareTo(BigDecimal.ZERO) > 0) {
                BigDecimal beforeCredit = farmer.getWalletBalance();
                farmer.creditWallet(refundedToWallet, now);
                users.save(farmer);
                if (walletService != null) {
                    walletService.recordCustomerWalletCreditLedger(farmer, refundedToWallet, beforeCredit,
                            WalletTxCategory.ORDER_REFUND, "SERVICE_ORDER", order.getId(),
                            "Hoàn tiền giải quyết khiếu nại đơn " + order.getOrderCode(), now);
                }
                payments.save(Payment.completedRefund(order, farmer, refundedToWallet, "WALLET",
                        "REF-DISPUTE-" + order.getOrderCode(), "Hoàn tiền vào ví sau giải quyết khiếu nại", now));
            }
        }

        BigDecimal commissionRate = config.getDecimal("COMMISSION_RATE");
        BigDecimal netBase = finalTotal.subtract(explicitRefund).max(BigDecimal.ZERO);
        BigDecimal commission = netBase.multiply(commissionRate).setScale(0, RoundingMode.HALF_UP);
        BigDecimal partnerEarning = netBase.subtract(commission).max(BigDecimal.ZERO);

        order.applyEarlySettlement(order.getSprayedAreaHa(), finalTotal, finalDue, nextStatus, now);
        orders.save(order);

        if (order.getPartner() != null) {
            PartnerEarningStatus earningStatus = nextStatus == OrderStatus.COMPLETED
                    ? PartnerEarningStatus.RELEASED
                    : PartnerEarningStatus.HELD;
            earnings.save(new PartnerEarning(
                    order, order.getPartner(), finalTotal, commission, partnerEarning,
                    earningStatus, "Giải quyết khiếu nại: " + req.resolutionNote(), now));
            if (earningStatus == PartnerEarningStatus.RELEASED && walletService != null) {
                walletService.creditPartnerWallet(order.getPartner().getUserId(), partnerEarning,
                        WalletTxCategory.EARNING_RELEASE, admin, "SERVICE_ORDER", order.getId(),
                        "Giải ngân sau giải quyết khiếu nại đơn " + order.getOrderCode(), now);
                walletService.creditPlatformCommission(commission, admin, "SERVICE_ORDER", order.getId(),
                        "Hoa hồng sàn sau giải quyết khiếu nại đơn " + order.getOrderCode(), now);
            }
        }

        auditLogs.save(new AuditLog(
                admin, ActorType.ADMIN, "ORDER_DISPUTE_RESOLVED", "SERVICE_ORDER", order.getId(),
                "{\"status\":\"DISPUTED\"}",
                "{\"status\":\"" + nextStatus.name() + "\",\"finalTotal\":" + finalTotal + "}",
                req.resolutionNote(), ipAddress, now));
        notifier.notifyUser(farmer, "ORDER_DISPUTE_RESOLVED",
                "Khiếu nại đơn " + order.getOrderCode() + " đã được giải quyết",
                req.resolutionNote(), "SERVICE_ORDER", order.getId(), now);
        if (order.getPartner() != null) {
            notifier.notifyUser(order.getPartner().getUser(), "ORDER_DISPUTE_RESOLVED",
                    "Khiếu nại đơn " + order.getOrderCode() + " đã được giải quyết",
                    req.resolutionNote(), "SERVICE_ORDER", order.getId(), now);
        }

        return toStateResponse(order, walletDeducted, bankRemaining, refundedToWallet,
                commission, partnerEarning, checkoutUrl);
    }

    /** #7: Dời lịch bay cho đơn đang SCHEDULED (sau khi phun 0 ha hoặc hai bên đổi ngày). */
    @Transactional
    public OrderExecutionDtos.ExecutionStateResponse rescheduleScheduledOrder(Actor actor, UUID orderId,
                                                                              OrderExecutionDtos.RescheduleOrderRequest req) {
        ServiceOrder order = orders.lockById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderExecutionService::orderNotFound);
        assertOrderParticipantOrAdmin(actor, order);
        if (order.getStatus() != OrderStatus.SCHEDULED) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATE",
                    "Chỉ đơn ở trạng thái Đã lên lịch (SCHEDULED) mới có thể dời ngày bay.");
        }

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);
        LocalDate newDate = req.newFlightDate();
        if (!newDate.isAfter(today)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_FLIGHT_DATE",
                    "Ngày bay mới phải sau ngày hôm nay.");
        }
        Field field = order.getField();
        if (field != null && field.getCentroidLat() != null && field.getCentroidLng() != null
                && isPointInActiveNoFlyZone(newDate, field.getCentroidLat(), field.getCentroidLng())) {
            throw new ApiException(HttpStatus.CONFLICT, "NO_FLY_ON_DATE",
                    "Vườn nằm trong vùng cấm bay vào ngày " + newDate + ". Vui lòng chọn ngày khác.");
        }
        if (order.getPartner() != null && !matching.hasValidLicenseOnDate(order.getPartner().getUserId(), newDate)) {
            throw new ApiException(HttpStatus.CONFLICT, "LICENSE_EXPIRED",
                    "Giấy phép điều khiển của phi công hết hiệu lực vào ngày " + newDate + ".");
        }

        LocalDate oldDate = order.getFlightDate();
        order.rescheduleFlightDate(newDate, now);
        orders.save(order);

        recordAudit(null, actor.role() == Role.ADMIN ? ActorType.ADMIN : ActorType.SYSTEM,
                "ORDER_RESCHEDULED", order.getId(),
                "{\"flightDate\":\"" + oldDate + "\"}",
                "{\"flightDate\":\"" + newDate + "\"}",
                req.reason(), now);
        notifier.notifyUser(order.getFarmer(), "ORDER_RESCHEDULED",
                "Đơn " + order.getOrderCode() + " đã dời lịch bay",
                "Ngày bay mới: " + newDate + (req.reason() != null ? " • " + req.reason() : ""),
                "SERVICE_ORDER", order.getId(), now);
        if (order.getPartner() != null) {
            notifier.notifyUser(order.getPartner().getUser(), "ORDER_RESCHEDULED",
                    "Đơn " + order.getOrderCode() + " đã dời lịch bay",
                    "Ngày bay mới: " + newDate, "SERVICE_ORDER", order.getId(), now);
        }
        return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null, null, null);
    }

    /** #7: Báo phi công không đến (NO_SHOW) cho đơn SCHEDULED -> hoàn 100% cọc vào ví khách + ghi vi phạm phi công. */
    @Transactional
    public OrderExecutionDtos.ExecutionStateResponse reportPartnerNoShow(Actor actor, UUID orderId,
                                                                         OrderExecutionDtos.ReportNoShowRequest req) {
        ServiceOrder order = orders.lockById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderExecutionService::orderNotFound);
        boolean isFarmer = order.getFarmer().getId().equals(actor.userId());
        if (!isFarmer && actor.role() != Role.ADMIN) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Chỉ khách hàng hoặc quản trị viên mới có thể báo phi công không đến.");
        }
        if (order.getStatus() != OrderStatus.SCHEDULED) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATE",
                    "Chỉ đơn ở trạng thái Đã lên lịch (SCHEDULED) mới có thể báo phi công không đến.");
        }
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, PartnerService.VN_ZONE);
        if (order.getFlightDate() != null && today.isBefore(order.getFlightDate())) {
            throw new ApiException(HttpStatus.CONFLICT, "TOO_EARLY_FOR_NO_SHOW",
                    "Chưa đến ngày hẹn bay (" + order.getFlightDate() + "), chưa thể báo phi công không đến.");
        }

        User farmer = users.lockById(order.getFarmer().getId()).orElse(order.getFarmer());
        BigDecimal deposit = order.getDepositAmount() != null ? order.getDepositAmount() : BigDecimal.ZERO;
        if (deposit.compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal beforeCredit = farmer.getWalletBalance();
            farmer.creditWallet(deposit, now);
            users.save(farmer);
            if (walletService != null) {
                walletService.recordCustomerWalletCreditLedger(farmer, deposit, beforeCredit,
                        WalletTxCategory.ORDER_REFUND, "SERVICE_ORDER", order.getId(),
                        "Hoàn 100% cọc do phi công không đến đơn " + order.getOrderCode(), now);
            }
            payments.save(Payment.completedRefund(order, farmer, deposit, "WALLET",
                    "REF-NOSHOW-" + order.getOrderCode(),
                    "Hoàn 100% tiền cọc vào ví do phi công không đến: " + req.reason(), now));
        }

        if (order.getPartner() != null) {
            PartnerProfile partner = partners.lockById(order.getPartner().getUserId()).orElse(order.getPartner());
            violations.save(new PartnerViolation(partner, order, farmer, "Phi công không đến (No-show): " + req.reason(), now));
            long recentViolations = violations.countByPartnerUserIdAndCreatedAtAfter(
                    partner.getUserId(), now.minusSeconds(90L * 24 * 3600));
            partner.recordViolation(recentViolations, now);
            partners.save(partner);
        }

        order.cancel(CancellationSource.PARTNER, farmer, CancelReason.PARTNER_CANCEL,
                "Phi công không đến: " + req.reason(), now);
        orders.save(order);

        recordAudit(farmer, isFarmer ? ActorType.FARMER : ActorType.ADMIN,
                "ORDER_PARTNER_NO_SHOW", order.getId(),
                "{\"status\":\"SCHEDULED\"}", "{\"status\":\"CANCELLED\"}", req.reason(), now);
        notifier.notifyUser(farmer, "ORDER_PARTNER_NO_SHOW",
                "Đã hoàn cọc đơn " + order.getOrderCode(),
                "Đã hoàn 100% tiền cọc (" + deposit + " VND) vào ví của bạn do phi công không đến.",
                "SERVICE_ORDER", order.getId(), now);
        if (order.getPartner() != null) {
            notifier.notifyUser(order.getPartner().getUser(), "ORDER_PARTNER_NO_SHOW",
                    "Ghi nhận vi phạm không đến đơn " + order.getOrderCode(),
                    "Đơn hàng đã bị hủy do không đến thực hiện và hệ thống đã ghi nhận 1 lần vi phạm.",
                    "SERVICE_ORDER", order.getId(), now);
        }

        return toStateResponse(order, BigDecimal.ZERO, BigDecimal.ZERO, deposit, null, null, null);
    }

    /** Công thức tính tiền kết thúc sớm [CHỐT 30/12] — làm tròn đến đồng (HALF_UP), không áp MIN_ORDER_FEE. */
    public static OrderExecutionDtos.EarlySettlementCalculation calculateEarlySettlement(
            BigDecimal flyFee,
            BigDecimal surcharge,
            BigDecimal tripFee,
            int plannedDays,
            int daysFlown,
            BigDecimal extraTripFee,
            BigDecimal depositAmount,
            BigDecimal sprayedAreaHa,
            BigDecimal measuredAreaHa,
            BigDecimal refundedAmount,
            BigDecimal commissionRate
    ) {
        BigDecimal safeFly = flyFee == null ? BigDecimal.ZERO : flyFee;
        BigDecimal safeSurcharge = surcharge == null ? BigDecimal.ZERO : surcharge;
        BigDecimal safeTrip = tripFee == null ? BigDecimal.ZERO : tripFee;
        BigDecimal safeExtraTrip = extraTripFee == null ? BigDecimal.ZERO : extraTripFee;
        BigDecimal safeDeposit = depositAmount == null ? BigDecimal.ZERO : depositAmount;
        BigDecimal safeRefunded = refundedAmount == null ? BigDecimal.ZERO : refundedAmount;
        BigDecimal safeCommRate = commissionRate == null ? new BigDecimal("0.10") : commissionRate;

        BigDecimal doneRatio = sprayedAreaHa.divide(measuredAreaHa, 6, RoundingMode.HALF_UP);
        int billableDays = Math.min(Math.max(0, daysFlown), Math.max(1, plannedDays));
        BigDecimal earlyTravel = safeTrip.multiply(BigDecimal.valueOf(billableDays)).setScale(0, RoundingMode.HALF_UP);

        BigDecimal sprayPortion = safeFly.add(safeSurcharge)
                .multiply(doneRatio)
                .setScale(0, RoundingMode.HALF_UP);
        BigDecimal earlyTotal = sprayPortion.add(earlyTravel).add(safeExtraTrip).setScale(0, RoundingMode.HALF_UP);
        BigDecimal finalDue = earlyTotal.subtract(safeDeposit).setScale(0, RoundingMode.HALF_UP);

        BigDecimal netBase = earlyTotal.subtract(safeRefunded).max(BigDecimal.ZERO);
        BigDecimal commission = netBase.multiply(safeCommRate).setScale(0, RoundingMode.HALF_UP);
        BigDecimal partnerEarning = netBase.subtract(commission).setScale(0, RoundingMode.HALF_UP);

        return new OrderExecutionDtos.EarlySettlementCalculation(
                doneRatio, earlyTravel, earlyTotal, safeDeposit, finalDue, commission, partnerEarning
        );
    }

    private boolean isPointInActiveNoFlyZone(LocalDate date, double lat, double lng) {
        if (noFlyZones == null) {
            return false;
        }
        for (NoFlyZone zone : noFlyZones.findByActiveTrueAndDeletedAtIsNull()) {
            if (!zone.isEffectiveOn(date)) {
                continue;
            }
            String geo = zone.getGeometryGeojson();
            if (geo == null || geo.isBlank()) {
                continue;
            }
            try {
                var poly = GeoPolygonMath.parsePolygonVertices(json, geo);
                if (GeoPolygonMath.isPointInsideOrNearPolygon(lat, lng, poly)) {
                    return true;
                }
            } catch (RuntimeException ignored) {
                // ignore malformed zone geometry
            }
        }
        return false;
    }

    private ServiceOrder lockOrderForPartner(Actor actor, UUID orderId) {
        ServiceOrder order = orders.lockById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderExecutionService::orderNotFound);
        if (order.getPartner() == null || !order.getPartner().getUserId().equals(actor.userId())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Bạn không phải phi công được phân công cho đơn hàng này.");
        }
        return order;
    }

    private static void assertOrderParticipantOrAdmin(Actor actor, ServiceOrder order) {
        if (actor.role() == Role.ADMIN) return;
        boolean isFarmer = order.getFarmer() != null && order.getFarmer().getId().equals(actor.userId());
        boolean isPartner = order.getPartner() != null && order.getPartner().getUserId().equals(actor.userId());
        if (!isFarmer && !isPartner) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Bạn không có quyền xem đơn hàng này.");
        }
    }

    private static BigDecimal resolveMeasuredArea(ServiceOrder order) {
        if (order.getField() != null && order.getField().getMeasuredAreaHa() != null
                && order.getField().getMeasuredAreaHa().compareTo(BigDecimal.ZERO) > 0) {
            return order.getField().getMeasuredAreaHa();
        }
        return order.getTotalAreaHa() != null && order.getTotalAreaHa().compareTo(BigDecimal.ZERO) > 0
                ? order.getTotalAreaHa()
                : BigDecimal.ONE;
    }

    private OrderExecutionDtos.ExecutionStateResponse toStateResponse(
            ServiceOrder order,
            BigDecimal walletDeducted,
            BigDecimal bankRemaining,
            BigDecimal refundedToWallet,
            BigDecimal commission,
            BigDecimal earning,
            String checkoutUrl
    ) {
        BigDecimal measured = resolveMeasuredArea(order);
        BigDecimal sprayed = order.getSprayedAreaHa();
        BigDecimal remaining = measured.subtract(sprayed).max(BigDecimal.ZERO);
        List<OrderExecutionDtos.ExecutionLogResponse> logRows = logs.findByOrderIdOrderByCreatedAtAsc(order.getId())
                .stream()
                .map(l -> new OrderExecutionDtos.ExecutionLogResponse(
                        l.getId(),
                        l.getDrone() == null ? null : l.getDrone().getId(),
                        l.getFlightDate(),
                        l.getSprayedAreaHa(),
                        l.getUnfinishedReason(),
                        l.getFlightLogPhotoUrl(),
                        l.isPlannedContinuation(),
                        l.getCreatedAt()
                ))
                .toList();
        return new OrderExecutionDtos.ExecutionStateResponse(
                order.getId(),
                order.getOrderCode(),
                order.getStatus(),
                order.getPlannedDays(),
                order.getDaysFlown(),
                measured,
                sprayed,
                remaining,
                order.getResumeDate(),
                order.getProposedResumeDate(),
                order.getResumeDeadline(),
                order.getEarlySettlementTotal(),
                order.getEarlySettlementFinalDue(),
                walletDeducted,
                bankRemaining,
                refundedToWallet,
                commission,
                earning,
                checkoutUrl,
                logRows
        );
    }

    private void recordAudit(User actorUser, ActorType actorType, String action, UUID entityId,
                             String oldData, String newData, String note, Instant now) {
        auditLogs.save(new AuditLog(actorUser, actorType, action, "SERVICE_ORDER", entityId,
                oldData, newData, note, null, now));
    }

    public static ApiException orderNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");
    }
}
