package com.droneapp.module.order.repository;

import com.droneapp.module.order.entity.MatchingOffer;
import com.droneapp.module.order.enums.MatchingOfferStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

public interface MatchingOfferRepository extends JpaRepository<MatchingOffer, UUID> {
    List<MatchingOffer> findByOrderIdOrderByDistanceKmAsc(UUID orderId);

    List<MatchingOffer> findByOrderIdAndStatus(UUID orderId, MatchingOfferStatus status);

    Optional<MatchingOffer> findFirstByOrderIdAndPartnerUserIdOrderByRoundNoDescOfferedAtDesc(UUID orderId, UUID partnerId);

    @Query("""
            select m from MatchingOffer m
            join fetch m.order o
            join fetch o.farmer
            left join fetch o.field
            where m.partner.userId = :partnerId
              and m.status = com.droneapp.module.order.enums.MatchingOfferStatus.OFFERED
              and m.expiresAt > :now
              and o.status = com.droneapp.module.order.enums.OrderStatus.PENDING_PARTNER
            order by m.expiresAt asc
            """)
    List<MatchingOffer> findOpenOffersForPartner(@Param("partnerId") UUID partnerId, @Param("now") Instant now);

    @Query("""
            select distinct m.partner.userId from MatchingOffer m
            where m.order.id = :orderId
              and m.status = com.droneapp.module.order.enums.MatchingOfferStatus.CANCELLED
            """)
    Set<UUID> findCancelledPartnerIdsByOrderId(@Param("orderId") UUID orderId);
}
