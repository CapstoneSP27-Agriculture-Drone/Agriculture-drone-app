package com.droneapp.module.execution.repository;

import com.droneapp.module.execution.entity.ExecutionLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ExecutionLogRepository extends JpaRepository<ExecutionLog, UUID> {
    List<ExecutionLog> findByOrderIdOrderByCreatedAtAsc(UUID orderId);
}
