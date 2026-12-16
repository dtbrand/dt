-- ============================================================================
-- Migration: 2026_09_18_000001_schema_parity_and_audit_cleanup.sql
-- Purpose:   Enforce schema parity across MySQL and D1/SQLite (orders billing
--            columns, returns qc_status/notes, cart_items variant/lot columns,
--            personal_links, support_tickets, review_audit_logs, developer
--            observability tables) so application code needs zero runtime DDL.
-- ============================================================================

-- 1. Orders billing & AWB columns
SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='billing_address');
SET @_s = IF(@_x=0, 'ALTER TABLE `orders` ADD COLUMN `billing_address` TEXT NULL AFTER `shipping_address`', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='billing_firm');
SET @_s = IF(@_x=0, 'ALTER TABLE `orders` ADD COLUMN `billing_firm` VARCHAR(255) NULL AFTER `billing_address`', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='billing_gstin');
SET @_s = IF(@_x=0, 'ALTER TABLE `orders` ADD COLUMN `billing_gstin` VARCHAR(32) NULL AFTER `billing_firm`', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

-- 2. Returns / order_returns QC parity columns
CREATE TABLE IF NOT EXISTS `returns` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `return_number` VARCHAR(50) NULL,
    `order_id` INT NULL,
    `order_number` VARCHAR(50) NOT NULL,
    `customer_phone` VARCHAR(32) DEFAULT '',
    `reason` VARCHAR(120) NOT NULL,
    `refund_amount` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `status` VARCHAR(40) NOT NULL DEFAULT 'requested',
    `qc_status` VARCHAR(40) NOT NULL DEFAULT 'pending',
    `notes` TEXT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='returns' AND COLUMN_NAME='qc_status');
SET @_s = IF(@_x=0, "ALTER TABLE `returns` ADD COLUMN `qc_status` VARCHAR(40) NOT NULL DEFAULT 'pending'", 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='returns' AND COLUMN_NAME='notes');
SET @_s = IF(@_x=0, 'ALTER TABLE `returns` ADD COLUMN `notes` TEXT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_returns' AND COLUMN_NAME='qc_status');
SET @_s = IF(@_x=0, "ALTER TABLE `order_returns` ADD COLUMN `qc_status` VARCHAR(40) NOT NULL DEFAULT 'pending'", 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_returns' AND COLUMN_NAME='notes');
SET @_s = IF(@_x=0, 'ALTER TABLE `order_returns` ADD COLUMN `notes` TEXT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

-- 3. Cart items columns (removes need for runtime ALTER in CartManager::ensureCartSchema)
SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='cart_items' AND COLUMN_NAME='variant_id');
SET @_s = IF(@_x=0, 'ALTER TABLE `cart_items` ADD COLUMN `variant_id` INT(11) NULL AFTER `product_id`', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='cart_items' AND COLUMN_NAME='lot_type');
SET @_s = IF(@_x=0, "ALTER TABLE `cart_items` ADD COLUMN `lot_type` VARCHAR(24) NOT NULL DEFAULT 'single' AFTER `size`", 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

-- 4. B2B personal_links & support_tickets tables (removes runtime DDL from api/_b2b_helpers.php)
CREATE TABLE IF NOT EXISTS `personal_links` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `customer_id` INT NOT NULL UNIQUE,
    `code` VARCHAR(64) NOT NULL UNIQUE,
    `title` VARCHAR(120) DEFAULT 'Private Collection & Invite Link',
    `channel` VARCHAR(32) DEFAULT 'customer',
    `is_private` TINYINT(1) DEFAULT 1,
    `access_pin_hash` VARCHAR(255) DEFAULT '',
    `status` VARCHAR(24) DEFAULT 'active',
    `clicks_count` INT DEFAULT 0,
    `signups_count` INT DEFAULT 0,
    `orders_count` INT DEFAULT 0,
    `revenue_generated` DECIMAL(12,2) DEFAULT 0.00,
    `last_visited_at` DATETIME NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_tickets` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `ticket_code` VARCHAR(48) NOT NULL UNIQUE,
    `customer_id` INT NOT NULL,
    `channel` VARCHAR(32) DEFAULT 'wholesale',
    `order_number` VARCHAR(64) DEFAULT '',
    `category` VARCHAR(80) DEFAULT 'General Query',
    `message` TEXT NOT NULL,
    `status` VARCHAR(32) DEFAULT 'In Progress',
    `admin_reply` TEXT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Review moderation audit trail (removes runtime CREATE TABLE in ReviewManager::logAudit)
CREATE TABLE IF NOT EXISTS `review_audit_logs` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `review_id` INT UNSIGNED NOT NULL,
    `action` VARCHAR(50) NOT NULL,
    `performed_by` VARCHAR(100) NOT NULL DEFAULT 'admin',
    `ip_address` VARCHAR(45) NULL,
    `user_agent` TEXT NULL,
    `details` TEXT NULL,
    `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_rev_audit_review` (`review_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
