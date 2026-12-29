package com.droneapp.module.iam.repository;

import com.droneapp.module.iam.entity.SystemSetting;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SystemSettingRepository extends JpaRepository<SystemSetting, String> {
}
