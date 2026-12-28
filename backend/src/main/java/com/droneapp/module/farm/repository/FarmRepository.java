package com.droneapp.module.farm.repository;

import com.droneapp.module.farm.entity.Farm;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface FarmRepository extends JpaRepository<Farm, UUID> {
    Optional<Farm> findFirstByFarmerIdAndDeletedAtIsNullOrderByCreatedAtAsc(UUID farmerId);
}
