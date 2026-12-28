package com.droneapp.module.farm.repository;

import com.droneapp.module.farm.entity.NoFlyZone;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface NoFlyZoneRepository extends JpaRepository<NoFlyZone, UUID> {
    List<NoFlyZone> findByDeletedAtIsNullOrderByCreatedAtDesc();

    List<NoFlyZone> findByActiveTrueAndDeletedAtIsNull();

    Optional<NoFlyZone> findByIdAndDeletedAtIsNull(UUID id);
}
