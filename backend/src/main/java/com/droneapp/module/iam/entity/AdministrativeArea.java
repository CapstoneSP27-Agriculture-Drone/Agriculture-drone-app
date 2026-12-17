package com.droneapp.module.iam.entity;

import com.droneapp.module.iam.enums.AdminAreaLevel;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "administrative_areas")
public class AdministrativeArea {
    @Id
    @Column(length = 10)
    private String code;
    @Column(nullable = false, length = 100)
    private String name;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private AdminAreaLevel level;
    @Column(name = "parent_code", length = 10)
    private String parentCode;

    protected AdministrativeArea() { }

    public AdministrativeArea(String code, String name, AdminAreaLevel level, String parentCode) {
        this.code = code;
        this.name = name;
        this.level = level;
        this.parentCode = parentCode;
    }

    public String getCode() { return code; }
    public String getName() { return name; }
    public AdminAreaLevel getLevel() { return level; }
    public String getParentCode() { return parentCode; }
}
