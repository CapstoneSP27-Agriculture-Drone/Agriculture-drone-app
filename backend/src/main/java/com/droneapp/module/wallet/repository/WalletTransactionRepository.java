package com.droneapp.module.wallet.repository;

import com.droneapp.module.wallet.entity.WalletTransaction;
import com.droneapp.module.wallet.enums.WalletType;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface WalletTransactionRepository extends JpaRepository<WalletTransaction, UUID> {
    List<WalletTransaction> findTop50ByUserIdAndWalletTypeOrderByCreatedAtDesc(UUID userId, WalletType walletType);

    List<WalletTransaction> findTop100ByWalletTypeOrderByCreatedAtDesc(WalletType walletType);
}
