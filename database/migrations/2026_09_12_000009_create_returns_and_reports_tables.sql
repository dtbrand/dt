-- ============================================================================
-- Migration: 2026_09_12_000009_create_returns_and_reports_tables.sql
-- Description: Create order_returns table and seed sample data for Section 33 Reports Suite
-- DT Brand's & Jai Hanuman Tex — Master Wholesale Architecture
-- ============================================================================

SET FOREIGN_KEY_CHECKS = 0;

-- 1. ORDER RETURNS TABLE
CREATE TABLE IF NOT EXISTS `order_returns` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `return_number` VARCHAR(50) NOT NULL UNIQUE,
    `order_id` INT NOT NULL,
    `order_number` VARCHAR(50) NOT NULL,
    `customer_id` INT DEFAULT NULL,
    `customer_name` VARCHAR(150) NOT NULL,
    `customer_phone` VARCHAR(20) DEFAULT NULL,
    `return_type` ENUM('refund', 'replacement', 'store_credit') NOT NULL DEFAULT 'refund',
    `reason` ENUM('fabric_defect', 'size_misfit', 'color_variation', 'wrong_item', 'damaged_in_transit', 'customer_cancelled') NOT NULL DEFAULT 'fabric_defect',
    `reason_details` TEXT DEFAULT NULL,
    `status` ENUM('requested', 'approved', 'pickup_scheduled', 'received', 'inspected', 'refunded', 'replaced', 'rejected') NOT NULL DEFAULT 'requested',
    `items_count` INT NOT NULL DEFAULT 1,
    `refund_amount` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `awb_number` VARCHAR(50) DEFAULT NULL,
    `courier_partner` VARCHAR(50) DEFAULT 'Delhivery Express',
    `qc_status` VARCHAR(40) NOT NULL DEFAULT 'pending',
    `notes` TEXT DEFAULT NULL,
    `admin_notes` TEXT DEFAULT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_ret_order` (`order_id`),
    INDEX `idx_ret_customer` (`customer_id`),
    INDEX `idx_ret_status` (`status`),
    INDEX `idx_ret_reason` (`reason`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sample returns moved to database/seeds/demo_fixtures.sql (DT-023).

SET FOREIGN_KEY_CHECKS = 1;
