-- ==============================================================================
-- DT Brand's & Jai Hanuman Tex — Section 35 Enterprise Audit Logs Migration
-- Migration: 2026_09_12_000011_enhance_audit_logs_and_activity_tracking.sql
-- Description: Enhances audit_logs table with correlation_id, actor_role, status,
--              details, performance indexes, and seeds realistic multi-category
--              administrative audit logs across all 15 operational categories.
-- ==============================================================================

-- 1. Ensure Table Structure with All Required Enterprise Audit Columns
CREATE TABLE IF NOT EXISTS `audit_logs` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `correlation_id` VARCHAR(64) NULL,
    `user_id` INT DEFAULT NULL,
    `user_name` VARCHAR(100) DEFAULT 'system',
    `actor_role` VARCHAR(50) DEFAULT 'admin',
    `action` VARCHAR(100) NOT NULL,
    `entity_type` VARCHAR(50) NOT NULL,
    `entity_id` VARCHAR(50) NOT NULL,
    `old_values` JSON DEFAULT NULL,
    `new_values` JSON DEFAULT NULL,
    `status` ENUM('success', 'warning', 'failure') NOT NULL DEFAULT 'success',
    `details` TEXT NULL,
    `ip_address` VARCHAR(45) DEFAULT NULL,
    `user_agent` VARCHAR(255) DEFAULT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_audit_corr` (`correlation_id`),
    INDEX `idx_audit_action` (`action`),
    INDEX `idx_audit_entity` (`entity_type`, `entity_id`),
    INDEX `idx_audit_created` (`created_at`),
    INDEX `idx_audit_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Add columns if table already existed without them (PDO-safe idempotent PREPARE/EXECUTE)
SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'correlation_id');
SET @_s = IF(@_x = 0, 'ALTER TABLE `audit_logs` ADD COLUMN `correlation_id` VARCHAR(64) NULL AFTER `id`', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND INDEX_NAME = 'idx_audit_corr');
SET @_s = IF(@_x = 0, 'ALTER TABLE `audit_logs` ADD INDEX `idx_audit_corr` (`correlation_id`)', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'actor_role');
SET @_s = IF(@_x = 0, "ALTER TABLE `audit_logs` ADD COLUMN `actor_role` VARCHAR(50) DEFAULT 'admin' AFTER `user_name`", 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'status');
SET @_s = IF(@_x = 0, "ALTER TABLE `audit_logs` ADD COLUMN `status` ENUM('success', 'warning', 'failure') NOT NULL DEFAULT 'success' AFTER `new_values`", 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND INDEX_NAME = 'idx_audit_status');
SET @_s = IF(@_x = 0, 'ALTER TABLE `audit_logs` ADD INDEX `idx_audit_status` (`status`)', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'details');
SET @_s = IF(@_x = 0, 'ALTER TABLE `audit_logs` ADD COLUMN `details` TEXT NULL AFTER `status`', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

-- Synthetic audit log entries omitted from production migrations (DT-023).
