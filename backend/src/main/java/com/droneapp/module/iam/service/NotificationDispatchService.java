package com.droneapp.module.iam.service;

import com.droneapp.module.iam.entity.Notification;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.PushStatus;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.shared.config.ExpoPushProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Persists in-app notifications and sends best-effort Expo Push Notifications when enabled.
 * Never throws on push delivery failure so core order/payment transactions are never rolled back.
 */
@Service
public class NotificationDispatchService {
    private static final Logger log = LoggerFactory.getLogger(NotificationDispatchService.class);

    private final NotificationRepository notifications;
    private final ExpoPushProperties pushProperties;
    private final ObjectMapper json;
    private final HttpClient http;

    public NotificationDispatchService(NotificationRepository notifications,
                                       ExpoPushProperties pushProperties,
                                       ObjectMapper json) {
        this.notifications = notifications;
        this.pushProperties = pushProperties;
        this.json = json;
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    }

    public Notification notifyUser(User target, String type, String title, String body,
                                   String refType, UUID refId, Instant now) {
        PushStatus pushStatus = PushStatus.NONE;
        String token = target.getExpoPushToken();
        if (pushProperties.expoEnabled() && token != null && !token.isBlank()) {
            pushStatus = trySendExpoPush(token, title, body, refType, refId)
                    ? PushStatus.SENT
                    : PushStatus.FAILED;
        }
        return notifications.save(new Notification(target, type, title, body, refType, refId, pushStatus, now));
    }

    private boolean trySendExpoPush(String token, String title, String body, String refType, UUID refId) {
        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("to", token);
            payload.put("title", title);
            payload.put("body", body == null ? "" : body);
            payload.put("sound", "default");
            Map<String, Object> data = new LinkedHashMap<>();
            if (refType != null) data.put("refType", refType);
            if (refId != null) data.put("refId", refId.toString());
            payload.put("data", data);

            String raw = json.writeValueAsString(payload);
            var req = HttpRequest.newBuilder(URI.create(pushProperties.expoUrl()))
                    .timeout(Duration.ofSeconds(5))
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(raw))
                    .build();
            var res = http.send(req, HttpResponse.BodyHandlers.discarding());
            return res.statusCode() / 100 == 2;
        } catch (Exception ex) {
            log.warn("push.expo failed refType={} refId={}: {}", refType, refId, ex.toString());
            return false;
        }
    }
}
