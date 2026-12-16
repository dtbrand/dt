-- ============================================================================
-- Migration: 2026_09_18_000002_phase2_wa_customizer_ai_audit.sql
-- Purpose:   Phase 2 Enterprise Tables for:
--            1. Official WhatsApp Smart CRM + Team Inbox + Consent (U8 / WA-01..WA-12)
--            2. Admin & Storefront Theme Customizer + Per-User Layouts (U7 / CUSTOM-01)
--            3. Multi-Provider AI Command Center, Knowledge & Audit (U9 / AI-01..AI-12)
--            4. Continuous AI Health Audit, Repair Proposals & Automation (U10 / U11)
-- ============================================================================

-- 1. WhatsApp Team Inbox & Opt-In Consent
CREATE TABLE IF NOT EXISTS `wa_conversations` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `phone` VARCHAR(32) NOT NULL UNIQUE,
    `customer_id` INT NULL,
    `contact_name` VARCHAR(120) DEFAULT 'WhatsApp Contact',
    `channel_role` VARCHAR(32) DEFAULT 'retail',
    `status` VARCHAR(24) NOT NULL DEFAULT 'open',
    `assigned_admin_id` INT NULL,
    `assigned_admin_name` VARCHAR(120) DEFAULT '',
    `bot_enabled` TINYINT(1) NOT NULL DEFAULT 1,
    `unread_count` INT NOT NULL DEFAULT 0,
    `last_message_preview` VARCHAR(500) DEFAULT '',
    `last_message_at` DATETIME NULL,
    `opt_in_status` VARCHAR(24) NOT NULL DEFAULT 'unknown',
    `opt_in_source` VARCHAR(64) DEFAULT '',
    `tags_json` TEXT NULL,
    `notes` TEXT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_wa_conv_status` (`status`),
    INDEX `idx_wa_conv_customer` (`customer_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wa_messages` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `conversation_id` INT NOT NULL,
    `direction` VARCHAR(16) NOT NULL DEFAULT 'outbound',
    `sender_type` VARCHAR(24) NOT NULL DEFAULT 'agent',
    `sender_id` INT NULL,
    `body` TEXT NOT NULL,
    `media_url` VARCHAR(500) DEFAULT '',
    `media_mime` VARCHAR(100) DEFAULT '',
    `template_key` VARCHAR(80) DEFAULT '',
    `provider` VARCHAR(48) DEFAULT 'manual_wa_me',
    `provider_msg_id` VARCHAR(128) DEFAULT '',
    `delivery_status` VARCHAR(24) NOT NULL DEFAULT 'queued',
    `is_ai_generated` TINYINT(1) NOT NULL DEFAULT 0,
    `error_message` TEXT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_wa_msg_conv` (`conversation_id`),
    INDEX `idx_wa_msg_pid` (`provider_msg_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Theme & Storefront Customizer Versions + Admin Dashboard Layouts
CREATE TABLE IF NOT EXISTS `theme_versions` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `version_code` VARCHAR(48) NOT NULL UNIQUE,
    `name` VARCHAR(120) NOT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'draft',
    `tokens_json` LONGTEXT NULL,
    `sections_json` LONGTEXT NULL,
    `shell_config_json` LONGTEXT NULL,
    `custom_css` TEXT NULL,
    `preview_token_hash` VARCHAR(128) DEFAULT '',
    `created_by` INT NULL,
    `published_by` INT NULL,
    `published_at` DATETIME NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_tv_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_dashboard_config` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `admin_id` INT NOT NULL DEFAULT 0,
    `role_name` VARCHAR(48) NOT NULL DEFAULT 'super_admin',
    `layout_json` LONGTEXT NULL,
    `saved_views_json` LONGTEXT NULL,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_dash_admin_role` (`admin_id`, `role_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Multi-Provider AI Command Center, Approved Knowledge & Action Governance
CREATE TABLE IF NOT EXISTS `ai_providers` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `provider_key` VARCHAR(48) NOT NULL UNIQUE,
    `display_name` VARCHAR(100) NOT NULL,
    `base_url` VARCHAR(255) DEFAULT '',
    `model_id` VARCHAR(100) DEFAULT '',
    `is_enabled` TINYINT(1) NOT NULL DEFAULT 0,
    `is_default` TINYINT(1) NOT NULL DEFAULT 0,
    `config_json` TEXT NULL,
    `api_key_env_var` VARCHAR(64) DEFAULT '',
    `daily_budget_usd` DECIMAL(10,2) DEFAULT 5.00,
    `max_tokens_per_call` INT DEFAULT 1024,
    `last_status` VARCHAR(32) DEFAULT 'unconfigured',
    `last_error` TEXT NULL,
    `last_checked_at` DATETIME NULL,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_knowledge_docs` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `doc_key` VARCHAR(64) NOT NULL UNIQUE,
    `title` VARCHAR(160) NOT NULL,
    `category` VARCHAR(48) DEFAULT 'faq',
    `role_scope` VARCHAR(32) DEFAULT 'all',
    `content` TEXT NOT NULL,
    `is_active` TINYINT(1) NOT NULL DEFAULT 1,
    `updated_by` INT NULL,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_ai_kb_scope` (`role_scope`, `is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_conversations` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `session_key` VARCHAR(96) NOT NULL,
    `user_role` VARCHAR(32) DEFAULT 'guest',
    `customer_id` INT NULL,
    `admin_id` INT NULL,
    `channel` VARCHAR(32) DEFAULT 'storefront',
    `title` VARCHAR(160) DEFAULT 'Assistant Thread',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_ai_conv_sess` (`session_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_action_logs` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `conversation_id` INT NULL,
    `channel` VARCHAR(32) DEFAULT 'storefront',
    `actor_role` VARCHAR(32) DEFAULT 'guest',
    `actor_id` INT NULL,
    `provider_key` VARCHAR(48) DEFAULT 'deterministic',
    `model_id` VARCHAR(100) DEFAULT '',
    `prompt_preview` VARCHAR(500) DEFAULT '',
    `tool_called` VARCHAR(80) DEFAULT '',
    `action_risk` VARCHAR(24) DEFAULT 'read',
    `approval_token` VARCHAR(96) DEFAULT '',
    `approved_by` INT NULL,
    `status` VARCHAR(32) DEFAULT 'completed',
    `tokens_used` INT DEFAULT 0,
    `latency_ms` INT DEFAULT 0,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_ai_log_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Continuous AI Health Audit, Repair Proposals & Automation Rules
CREATE TABLE IF NOT EXISTS `audit_runs` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `run_uid` VARCHAR(64) NOT NULL UNIQUE,
    `trigger_source` VARCHAR(32) DEFAULT 'manual',
    `status` VARCHAR(24) DEFAULT 'completed',
    `overall_health` VARCHAR(24) DEFAULT 'unknown',
    `checked_count` INT DEFAULT 0,
    `passed_count` INT DEFAULT 0,
    `failed_count` INT DEFAULT 0,
    `skipped_count` INT DEFAULT 0,
    `summary_json` LONGTEXT NULL,
    `started_at` DATETIME NULL,
    `completed_at` DATETIME NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audit_findings` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `run_id` INT NULL,
    `code` VARCHAR(32) NOT NULL,
    `category` VARCHAR(48) DEFAULT 'integrity',
    `severity` VARCHAR(24) DEFAULT 'medium',
    `title` VARCHAR(200) NOT NULL,
    `component` VARCHAR(160) DEFAULT '',
    `details` TEXT NULL,
    `expected_state` VARCHAR(255) DEFAULT '',
    `observed_state` VARCHAR(255) DEFAULT '',
    `remediation_type` VARCHAR(24) DEFAULT 'proposal_only',
    `remediation_action` VARCHAR(80) DEFAULT '',
    `status` VARCHAR(24) DEFAULT 'open',
    `first_seen_at` DATETIME NULL,
    `last_seen_at` DATETIME NULL,
    `resolved_at` DATETIME NULL,
    INDEX `idx_af_code_status` (`code`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audit_repair_proposals` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `finding_id` INT NULL,
    `action_key` VARCHAR(80) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `risk_level` VARCHAR(24) DEFAULT 'medium',
    `payload_json` TEXT NULL,
    `before_state_json` TEXT NULL,
    `after_state_json` TEXT NULL,
    `status` VARCHAR(24) DEFAULT 'pending',
    `proposed_by` VARCHAR(64) DEFAULT 'auto_audit',
    `approved_by` INT NULL,
    `executed_at` DATETIME NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `automation_rules` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `rule_key` VARCHAR(64) NOT NULL UNIQUE,
    `name` VARCHAR(160) NOT NULL,
    `trigger_event` VARCHAR(64) NOT NULL,
    `condition_json` TEXT NULL,
    `action_type` VARCHAR(64) NOT NULL,
    `action_config_json` TEXT NULL,
    `is_enabled` TINYINT(1) NOT NULL DEFAULT 0,
    `last_triggered_at` DATETIME NULL,
    `run_count` INT NOT NULL DEFAULT 0,
    `created_by` INT NULL,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Clean Unconfigured Baselines & Official Store Policies (no fake keys or demo customers)
INSERT IGNORE INTO `theme_versions` (`version_code`, `name`, `status`, `tokens_json`, `sections_json`, `shell_config_json`, `custom_css`, `published_at`) VALUES
('v1.0-heritage-gold', 'Heritage Gold Sovereign (Default)', 'published',
 '{"primary":"#8A681F","accent":"#D4AF37","obsidian":"#181512","cream":"#FAF5E8","ink":"#111827","muted":"#64748B","radius_px":10,"font_body":"Inter","font_heading":"Cinzel"}',
 '["hero","categories","bestsellers","full_sets","collections","trust_pillars"]',
 '{"announcement_bar":"Free Pan-India Shipping on Retail Orders Above ₹1,999 — Direct Surat Loom Rates","show_ai_help":true,"compact_mobile_nav":true}',
 '', NOW());

INSERT IGNORE INTO `ai_providers` (`provider_key`, `display_name`, `base_url`, `model_id`, `is_enabled`, `is_default`, `api_key_env_var`, `last_status`) VALUES
('gemini', 'Google Gemini API', 'https://generativelanguage.googleapis.com/v1beta', 'gemini-2.5-flash', 0, 1, 'GEMINI_API_KEY', 'unconfigured'),
('openai', 'OpenAI API', 'https://api.openai.com/v1', 'gpt-4o-mini', 0, 0, 'OPENAI_API_KEY', 'unconfigured'),
('anthropic', 'Anthropic Claude API', 'https://api.anthropic.com/v1', 'claude-3-5-sonnet-latest', 0, 0, 'ANTHROPIC_API_KEY', 'unconfigured'),
('deepseek', 'DeepSeek API', 'https://api.deepseek.com/v1', 'deepseek-chat', 0, 0, 'DEEPSEEK_API_KEY', 'unconfigured');

INSERT IGNORE INTO `ai_knowledge_docs` (`doc_key`, `title`, `category`, `role_scope`, `content`, `is_active`) VALUES
('b2b-kyc-policy', 'B2B Account Approval & MCQ Rules', 'b2b', 'all', 'Retail customer accounts activate immediately upon registration. Wholesale, Retailer, and Reseller B2B trade registrations enter pending status for admin KYC review before accessing wholesale rates or Full Set assortment bundles. Full Set orders require all active color/size assortment variants to be in stock.', 1),
('shipping-dispatch-policy', 'Surat Depot Dispatch & Free Shipping', 'shipping', 'all', 'Orders ship from our Surat Textile Market depot. Standard zones apply Gujarat Local, West & North Express, and Pan-India delivery slabs with free retail shipping threshold configured in live checkout settings.', 1),
('payments-concierge-policy', 'Verified Payment Methods & WhatsApp Support', 'policy', 'all', 'We accept server-verified Razorpay, Cashfree, Direct UPI QR (917046363528@okaxis, MCC 5691), and eligible COD orders. Official WhatsApp concierge support is +91 70463 63528.', 1);

INSERT IGNORE INTO `automation_rules` (`rule_key`, `name`, `trigger_event`, `condition_json`, `action_type`, `action_config_json`, `is_enabled`) VALUES
('daily_health_watchdog', 'Daily System & Data Integrity Audit', 'daily.schedule', '{"cron":"0 3 * * *"}', 'run_auto_audit', '{"apply_safe_repairs":false,"record_proposals":true}', 1),
('low_stock_alert_digest', 'Low Stock Threshold Watchdog', 'stock.threshold_crossed', '{"threshold":25}', 'create_audit_finding', '{"severity":"medium","notify_admin":true}', 1),
('b2b_pending_review_alert', 'Pending B2B KYC Queue Reminder', 'customer.registered', '{"types":["wholesale","retailer","reseller"]}', 'queue_admin_notice', '{"target":"admin_inbox"}', 1);
