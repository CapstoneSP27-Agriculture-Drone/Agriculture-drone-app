package com.droneapp.module.farm.repository;

import com.droneapp.module.farm.entity.GardenPhoto;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GardenPhotoRepository extends JpaRepository<GardenPhoto, UUID> {
    List<GardenPhoto> findByFieldIdAndDeletedAtIsNullOrderByCreatedAtAsc(UUID fieldId);

    Optional<GardenPhoto> findByIdAndFieldIdAndDeletedAtIsNull(UUID id, UUID fieldId);
}
