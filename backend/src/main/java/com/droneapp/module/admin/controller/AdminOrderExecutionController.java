package com.droneapp.module.admin.controller;

import com.droneapp.module.execution.dto.OrderExecutionDtos;
import com.droneapp.module.execution.service.OrderExecutionService;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.order.repository.ServiceOrderRepository;
import com.droneapp.shared.config.AuthProperties;
import com.droneapp.shared.util.Actor;
import com.droneapp.shared.util.ClientIp;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/orders")
@PreAuthorize("hasRole('ADMIN')")
public class AdminOrderExecutionController {
    private final OrderExecutionService execution;
    private final ServiceOrderRepository orders;
    private final UserRepository users;
    private final AuthProperties authProperties;
    private final Clock clock;

    public AdminOrderExecutionController(OrderExecutionService execution,
                                         ServiceOrderRepository orders,
                                         UserRepository users,
                                         AuthProperties authProperties,
                                         Clock clock) {
        this.execution = execution;
        this.orders = orders;
        this.users = users;
        this.authProperties = authProperties;
        this.clock = clock;
    }

    public record AdminOrderSummary(
            UUID id,
            String orderCode,
            String status,
            UUID gardenId,
            String gardenName,
            String customerName,
            String partnerName,
            LocalDate flightDate,
            BigDecimal totalAreaHa,
            BigDecimal sprayedAreaHa,
            BigDecimal quotedTotal,
            BigDecimal depositAmount,
            BigDecimal earlySettlementTotal,
            BigDecimal earlySettlementFinalDue,
            String disputeNote,
            Instant createdAt
    ) {
        static AdminOrderSummary from(ServiceOrder o) {
            return new AdminOrderSummary(
                    o.getId(),
                    o.getOrderCode(),
                    o.getStatus().name(),
                    o.getField() != null ? o.getField().getId() : null,
                    o.getField() != null ? o.getField().getName() : null,
                    o.getFarmer() != null ? o.getFarmer().getFullName() : null,
                    o.getPartner() != null ? o.getPartner().getDisplayName() : null,
                    o.getFlightDate(),
                    o.getTotalAreaHa(),
                    o.getSprayedAreaHa(),
                    o.getQuotedTotal(),
                    o.getDepositAmount(),
                    o.getEarlySettlementTotal(),
                    o.getEarlySettlementFinalDue(),
                    o.getEarlySettlementDisputeNote(),
                    o.getCreatedAt()
            );
        }
    }

    /** #23: Danh sách tất cả hợp đồng cho Web Admin. */
    @GetMapping
    @Transactional(readOnly = true)
    public List<AdminOrderSummary> listAllOrders() {
        return orders.findAll(Sort.by(Sort.Direction.DESC, "createdAt")).stream()
                .map(AdminOrderSummary::from)
                .toList();
    }

    @GetMapping("/{orderId}/execution")
    public OrderExecutionDtos.ExecutionStateResponse getExecution(Authentication auth, @PathVariable UUID orderId) {
        return execution.getExecutionState(Actor.of(auth), orderId);
    }

    @PostMapping("/{orderId}/early-settlement")
    public OrderExecutionDtos.ExecutionStateResponse settleEarly(
            Authentication auth,
            @PathVariable UUID orderId,
            @Valid @RequestBody OrderExecutionDtos.AdminEarlySettlementRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return execution.settleEarlyByAdmin(Actor.of(auth), orderId, request, ip);
    }

    @PostMapping("/{orderId}/resolve-dispute")
    public OrderExecutionDtos.ExecutionStateResponse resolveDispute(
            Authentication auth,
            @PathVariable UUID orderId,
            @Valid @RequestBody OrderExecutionDtos.AdminResolveDisputeRequest request,
            HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        return execution.resolveDisputeByAdmin(Actor.of(auth), orderId, request, ip);
    }

    /** #8: Admin mở khóa đặt đơn cho khách hàng bị khóa do nợ thanh toán. */
    @PostMapping("/customers/{userId}/unlock-booking")
    @Transactional
    public Map<String, Object> unlockCustomerBooking(@PathVariable UUID userId) {
        var user = users.lockById(Objects.requireNonNull(userId)).orElseThrow(UserService::notFound);
        user.unlockOrderBooking(clock.instant());
        users.save(user);
        return Map.of("userId", user.getId(), "bookingLocked", user.isOrderBookingLocked());
    }
}
