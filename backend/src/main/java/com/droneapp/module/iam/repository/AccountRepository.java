package com.droneapp.module.iam.repository;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.AccountStatus;
import com.droneapp.module.iam.enums.Role;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.UUID;

/** Read-only query for the admin account list. Patterns are LIKE patterns escaped with '!'. */
public interface AccountRepository extends Repository<User, UUID> {
    @Query("""
            select u from User u
             where u.deletedAt is null and u.role in :roles and u.status in :statuses
               and (lower(u.fullName) like :text escape '!'
                 or lower(u.email) like :text escape '!'
                 or u.phone like :text escape '!'
                 or u.phone like :digits escape '!'
                 or u.phone like :altPhone escape '!')
            """)
    Page<User> search(@Param("roles") Collection<Role> roles, @Param("statuses") Collection<AccountStatus> statuses,
                      @Param("text") String text, @Param("digits") String digits,
                      @Param("altPhone") String altPhone, Pageable pageable);
}
