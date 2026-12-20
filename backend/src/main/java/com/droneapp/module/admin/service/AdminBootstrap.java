package com.droneapp.module.admin.service;

import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.shared.config.BootstrapAdminProperties;
import com.droneapp.shared.util.PhoneNumbers;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Promotes already-provisioned Supabase users matching BOOTSTRAP_ADMIN_PHONE to ADMIN. */
@Component
public class AdminBootstrap implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(AdminBootstrap.class);
    private final BootstrapAdminProperties properties;
    private final UserRepository users;

    public AdminBootstrap(BootstrapAdminProperties properties, UserRepository users) {
        this.properties = properties;
        this.users = users;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (properties.phone() == null || properties.phone().isBlank()) return;
        for (String rawPhone : properties.phone().split(",")) {
            if (rawPhone == null || rawPhone.isBlank()) continue;
            String phone = PhoneNumbers.toE164(rawPhone.strip());
            users.findByPhoneAndDeletedAtIsNull(phone).ifPresent(user -> {
                if (user.getRole() != Role.ADMIN) {
                    user.changeRole(Role.ADMIN);
                    log.info("Bootstrap: promoted existing account {} to ADMIN", phone);
                }
            });
        }
    }
}
