package com.droneapp.module.admin.controller;

import com.droneapp.module.iam.entity.SystemSetting;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.SettingValueType;
import com.droneapp.module.iam.repository.SystemSettingRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.shared.util.Actor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

/** #23: API đọc & lưu cấu hình bảng giá / quy định cho Web Admin. */
@RestController
@RequestMapping("/api/v1/admin/settings")
@PreAuthorize("hasRole('ADMIN')")
public class AdminSettingsController {
    private final SystemSettingRepository settings;
    private final UserRepository users;
    private final Clock clock;

    public AdminSettingsController(SystemSettingRepository settings, UserRepository users, Clock clock) {
        this.settings = settings;
        this.users = users;
        this.clock = clock;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public Map<String, String> getAll() {
        Map<String, String> map = new LinkedHashMap<>();
        for (SystemSetting s : settings.findAll()) {
            map.put(s.getKey(), s.getValueText());
        }
        return map;
    }

    @PatchMapping
    @Transactional
    public Map<String, String> updateAll(Authentication auth, @RequestBody Map<String, String> updates) {
        User admin = users.findById(Objects.requireNonNull(Actor.of(auth).userId())).orElseThrow(UserService::notFound);
        Instant now = clock.instant();
        if (updates != null) {
            for (var entry : updates.entrySet()) {
                String key = entry.getKey() == null ? "" : entry.getKey().strip();
                String val = entry.getValue() == null ? "" : entry.getValue().strip();
                if (key.isEmpty() || val.isEmpty()) continue;
                var existing = settings.findById(key);
                if (existing.isPresent()) {
                    existing.get().updateValue(val, admin, now);
                    settings.save(existing.get());
                } else {
                    settings.save(new SystemSetting(key, val, SettingValueType.STRING, null, admin, now));
                }
            }
        }
        return getAll();
    }
}
