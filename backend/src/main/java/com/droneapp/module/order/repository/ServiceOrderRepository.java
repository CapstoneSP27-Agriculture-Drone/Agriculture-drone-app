package com.droneapp.module.order.repository;

import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.order.enums.OrderStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ServiceOrderRepository extends JpaRepository<ServiceOrder, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select o from ServiceOrder o
            join fetch o.farmer
            left join fetch o.field
            left join fetch o.partner p
            left join fetch p.user
            left join fetch o.drone
            where o.id = :id
            """)
    Optional<ServiceOrder> lockById(@Param("id") UUID id);

    @Query("""
            select o from ServiceOrder o
            join fetch o.farmer
            left join fetch o.field
            left join fetch o.partner p
            left join fetch p.user
            left join fetch o.drone
            where o.id = :id
            """)
    Optional<ServiceOrder> findDetailById(@Param("id") UUID id);

    /**
     * Atomic conditional claim to prevent race conditions (E3) when two partners accept simultaneously.
     * Returns 1 if claimed successfully, 0 if another partner already took the order or status changed.
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update ServiceOrder o
               set o.status = com.droneapp.module.order.enums.OrderStatus.AWAITING_DEPOSIT,
                   o.partner.userId = :partnerId,
                   o.drone.id = :droneId,
                   o.distanceKm = :distanceKm,
                   o.flyFee = :flyFee,
                   o.travelFee = :travelFee,
                   o.surcharge = :surcharge,
                   o.quotedTotal = :quotedTotal,
                   o.depositAmount = :depositAmount,
                   o.estimatedFlightKm = :estimatedFlightKm,
                   o.plannedDays = :plannedDays,
                   o.matchedAt = :matchedAt,
                   o.holdExpiresAt = :holdExpiresAt,
                   o.updatedAt = :now,
                   o.version = o.version + 1
             where o.id = :orderId
               and o.status = com.droneapp.module.order.enums.OrderStatus.PENDING_PARTNER
            """)
    int claimPendingOrder(@Param("orderId") UUID orderId,
                          @Param("partnerId") UUID partnerId,
                          @Param("droneId") UUID droneId,
                          @Param("distanceKm") BigDecimal distanceKm,
                          @Param("flyFee") BigDecimal flyFee,
                          @Param("travelFee") BigDecimal travelFee,
                          @Param("surcharge") BigDecimal surcharge,
                          @Param("quotedTotal") BigDecimal quotedTotal,
                          @Param("depositAmount") BigDecimal depositAmount,
                          @Param("estimatedFlightKm") BigDecimal estimatedFlightKm,
                          @Param("plannedDays") int plannedDays,
                          @Param("matchedAt") Instant matchedAt,
                          @Param("holdExpiresAt") Instant holdExpiresAt,
                          @Param("now") Instant now);

    /** #11: Chặn đặt 2 đơn đang hoạt động cùng thửa ruộng, cùng ngày bay. */
    @Query("""
            select count(o) > 0 from ServiceOrder o
            where o.field.id = :fieldId
              and o.flightDate = :flightDate
              and o.status in (
                  com.droneapp.module.order.enums.OrderStatus.PENDING_PARTNER,
                  com.droneapp.module.order.enums.OrderStatus.AWAITING_DEPOSIT,
                  com.droneapp.module.order.enums.OrderStatus.SCHEDULED,
                  com.droneapp.module.order.enums.OrderStatus.IN_PROGRESS,
                  com.droneapp.module.order.enums.OrderStatus.PARTIALLY_DONE,
                  com.droneapp.module.order.enums.OrderStatus.PENDING_ACCEPTANCE,
                  com.droneapp.module.order.enums.OrderStatus.AWAITING_ACCEPTANCE,
                  com.droneapp.module.order.enums.OrderStatus.AWAITING_FINAL_PAYMENT
              )
            """)
    boolean existsActiveOrderForFieldOnDate(@Param("fieldId") UUID fieldId,
                                            @Param("flightDate") LocalDate flightDate);

    /** #13: Lấy các đơn đang giữ lịch của phi công để kiểm tra chồng lịch nhiều ngày. */
    @Query("""
            select o from ServiceOrder o
            where o.partner.userId = :partnerId
              and o.status in (
                  com.droneapp.module.order.enums.OrderStatus.AWAITING_DEPOSIT,
                  com.droneapp.module.order.enums.OrderStatus.SCHEDULED,
                  com.droneapp.module.order.enums.OrderStatus.IN_PROGRESS,
                  com.droneapp.module.order.enums.OrderStatus.PARTIALLY_DONE
              )
            """)
    List<ServiceOrder> findActiveScheduledOrdersForPartner(@Param("partnerId") UUID partnerId);

    @Query("""
            select coalesce(sum(o.totalAreaHa), 0) from ServiceOrder o
            where o.partner.userId = :partnerId
              and o.flightDate = :flightDate
              and o.status in (
                  com.droneapp.module.order.enums.OrderStatus.AWAITING_DEPOSIT,
                  com.droneapp.module.order.enums.OrderStatus.SCHEDULED,
                  com.droneapp.module.order.enums.OrderStatus.IN_PROGRESS
              )
            """)
    BigDecimal sumBookedAreaHaForPartnerOnDate(@Param("partnerId") UUID partnerId,
                                               @Param("flightDate") LocalDate flightDate);

    @Query("""
            select count(o) > 0 from ServiceOrder o
            where o.drone.id = :droneId
              and o.status in (
                  com.droneapp.module.order.enums.OrderStatus.AWAITING_DEPOSIT,
                  com.droneapp.module.order.enums.OrderStatus.SCHEDULED,
                  com.droneapp.module.order.enums.OrderStatus.IN_PROGRESS,
                  com.droneapp.module.order.enums.OrderStatus.PARTIALLY_DONE
              )
            """)
    boolean existsActiveOrderForDrone(@Param("droneId") UUID droneId);

    List<ServiceOrder> findByStatus(OrderStatus status);

    @Query("""
            select o from ServiceOrder o
            join fetch o.farmer
            left join fetch o.field
            left join fetch o.partner p
            left join fetch p.user
            left join fetch o.drone
            where o.farmer.id = :farmerId
            order by o.createdAt desc
            """)
    List<ServiceOrder> findByFarmerIdOrderByCreatedAtDesc(@Param("farmerId") UUID farmerId);

    @Query("""
            select o from ServiceOrder o
            join fetch o.farmer
            left join fetch o.field
            left join fetch o.partner p
            left join fetch p.user
            left join fetch o.drone
            where o.partner.userId = :partnerId
            order by o.createdAt desc
            """)
    List<ServiceOrder> findByPartnerUserIdOrderByCreatedAtDesc(@Param("partnerId") UUID partnerId);

    @Query("""
            select o from ServiceOrder o
            join fetch o.farmer
            where o.status = :status
              and o.offerExpiresAt is not null
              and o.offerExpiresAt <= :now
            """)
    List<ServiceOrder> findExpiredByOfferExpiresAt(@Param("status") OrderStatus status, @Param("now") Instant now);

    @Query("""
            select o from ServiceOrder o
            join fetch o.farmer
            left join fetch o.partner p
            left join fetch p.user
            where o.status = :status
              and o.holdExpiresAt is not null
              and o.holdExpiresAt <= :now
            """)
    List<ServiceOrder> findExpiredByHoldExpiresAt(@Param("status") OrderStatus status, @Param("now") Instant now);

    default List<ServiceOrder> findExpiredPendingPartnerOrders(Instant now) {
        return findExpiredByOfferExpiresAt(OrderStatus.PENDING_PARTNER, now);
    }

    default List<ServiceOrder> findExpiredAwaitingDepositOrders(Instant now) {
        return findExpiredByHoldExpiresAt(OrderStatus.AWAITING_DEPOSIT, now);
    }
}
