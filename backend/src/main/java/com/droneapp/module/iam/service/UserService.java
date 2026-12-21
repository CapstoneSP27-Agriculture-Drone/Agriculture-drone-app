package com.droneapp.module.iam.service;

import com.droneapp.module.iam.dto.UserResponse;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.PartnerType;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.shared.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Objects;
import java.util.UUID;

@Service
public class UserService {
    private final UserRepository users;
    private final PartnerProfileRepository partners;

    public UserService(UserRepository users, PartnerProfileRepository partners) {
        this.users = users;
        this.partners = partners;
    }

    @Transactional(readOnly = true)
    public UserResponse get(UUID id) {
        return toResponse(users.findById(Objects.requireNonNull(id)).orElseThrow(UserService::notFound));
    }

    @Transactional
    public UserResponse rename(UUID id, String fullName) {
        var user = users.lockById(id).orElseThrow(UserService::notFound);
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "This account is locked.");
        }
        user.rename(fullName);
        return toResponse(user);
    }

    @Transactional
    public UserResponse updateProfile(UUID id, String fullName, String email,
            String avatarUrl, String province, String addressText) {
        var user = users.lockById(id).orElseThrow(UserService::notFound);
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "This account is locked.");
        }
        user.updateProfile(fullName, email, avatarUrl, province, addressText);
        return toResponse(user);
    }

    @Transactional(readOnly = true)
    public UserResponse toResponse(User user) {
        PartnerType type = null;
        if (user.getRole() == Role.PARTNER) {
            PartnerProfile profile = partners.findById(Objects.requireNonNull(user.getId())).orElse(null);
            if (profile != null) {
                type = profile.getPartnerType();
            }
        }
        return UserResponse.from(user, type);
    }

    public static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User does not exist.");
    }
}
