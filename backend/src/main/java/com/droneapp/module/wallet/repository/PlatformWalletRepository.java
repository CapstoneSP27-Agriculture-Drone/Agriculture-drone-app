package com.droneapp.module.wallet.repository;

import com.droneapp.module.wallet.entity.PlatformWallet;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface PlatformWalletRepository extends JpaRepository<PlatformWallet, Short> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from PlatformWallet w where w.id = :id")
    Optional<PlatformWallet> lockById(@Param("id") Short id);
}
