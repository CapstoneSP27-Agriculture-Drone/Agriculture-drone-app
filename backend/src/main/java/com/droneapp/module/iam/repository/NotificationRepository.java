package com.droneapp.module.iam.repository;

import com.droneapp.module.iam.entity.Notification;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface NotificationRepository extends JpaRepository<Notification, UUID> {
    List<Notification> findByUserIdOrderByCreatedAtDesc(UUID userId);

    Optional<Notification> findFirstByUserIdAndRefIdAndTypeOrderByCreatedAtDesc(UUID userId, UUID refId, String type);
}
