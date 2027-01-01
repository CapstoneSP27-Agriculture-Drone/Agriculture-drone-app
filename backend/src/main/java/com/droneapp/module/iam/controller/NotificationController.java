package com.droneapp.module.iam.controller;

import com.droneapp.module.iam.entity.Notification;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.Actor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/** #16: REST API đọc và đánh dấu đã đọc thông báo cho người dùng. */
@RestController
@RequestMapping("/api/v1/notifications")
public class NotificationController {
    private final NotificationRepository notifications;
    private final Clock clock;

    public NotificationController(NotificationRepository notifications, Clock clock) {
        this.notifications = notifications;
        this.clock = clock;
    }

    public record NotificationItem(
            UUID id,
            String type,
            String title,
            String body,
            String refType,
            UUID refId,
            Instant readAt,
            Instant createdAt
    ) {
        static NotificationItem from(Notification n) {
            return new NotificationItem(
                    n.getId(), n.getType(), n.getTitle(), n.getBody(),
                    n.getRefType(), n.getRefId(), n.getReadAt(), n.getCreatedAt());
        }
    }

    public record NotificationListResponse(
            long unreadCount,
            List<NotificationItem> items
    ) { }

    @GetMapping
    @Transactional(readOnly = true)
    public NotificationListResponse listMine(Authentication auth) {
        UUID uid = Objects.requireNonNull(Actor.of(auth).userId());
        List<Notification> all = notifications.findByUserIdOrderByCreatedAtDesc(uid);
        long unread = all.stream().filter(n -> n.getReadAt() == null).count();
        return new NotificationListResponse(unread, all.stream().map(NotificationItem::from).toList());
    }

    @PostMapping("/{notificationId}/read")
    @Transactional
    public NotificationItem markRead(Authentication auth, @PathVariable UUID notificationId) {
        UUID uid = Objects.requireNonNull(Actor.of(auth).userId());
        Notification n = notifications.findById(Objects.requireNonNull(notificationId))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOTIFICATION_NOT_FOUND",
                        "Không tìm thấy thông báo."));
        if (!n.getUser().getId().equals(uid)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Bạn không có quyền đọc thông báo này.");
        }
        if (n.getReadAt() == null) {
            n.markRead(clock.instant());
            notifications.save(n);
        }
        return NotificationItem.from(n);
    }

    @PostMapping("/read-all")
    @Transactional
    public Map<String, Object> markAllRead(Authentication auth) {
        UUID uid = Objects.requireNonNull(Actor.of(auth).userId());
        Instant now = clock.instant();
        List<Notification> all = notifications.findByUserIdOrderByCreatedAtDesc(uid);
        int updated = 0;
        for (Notification n : all) {
            if (n.getReadAt() == null) {
                n.markRead(now);
                updated++;
            }
        }
        if (updated > 0) {
            notifications.saveAll(all);
        }
        return Map.of("markedRead", updated);
    }
}
