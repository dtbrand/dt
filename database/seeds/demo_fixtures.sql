-- ============================================================================
-- Opt-In Local/Demo Fixture Seed Data (`database/seeds/demo_fixtures.sql`)
-- DO NOT run in production environments. Separated from migrations & D1 schema
-- per DT-023 so live admin views never ship invented reviews, orders, or returns.
-- ============================================================================

INSERT IGNORE INTO `reviews` (
    `id`, `product_id`, `customer_id`, `customer_name`, `customer_email`, `customer_phone`, `city`,
    `rating`, `review_title`, `review_text`, `images_json`, `verified_buyer`, `status`,
    `store_reply`, `store_replied_by`, `moderated_by`, `moderation_notes`
) VALUES
(1, 1, NULL, 'Sample Buyer 1', 'sample1@example.test', '', 'Mumbai, MH', 5,
 'Sample Handloom Zari Review',
 'Sample demo fixture review for local staging preview.',
 '[]', 0, 'approved', 'Sample store reply.', 'Admin', 'admin', 'Opt-in demo fixture'),
(2, 2, NULL, 'Sample Boutique Buyer 2', 'sample2@example.test', '', 'Delhi NCR', 5,
 'Sample Bulk Packaging Review',
 'Sample demo fixture review for local staging preview.',
 '[]', 0, 'pending', NULL, NULL, NULL, 'Opt-in demo fixture');

INSERT IGNORE INTO `order_returns`
(`id`, `return_number`, `order_id`, `order_number`, `customer_name`, `customer_phone`, `return_type`, `reason`, `reason_details`, `status`, `items_count`, `refund_amount`, `awb_number`, `courier_partner`, `admin_notes`)
VALUES
(1, 'DEMO-RET-001', 1, 'DEMO-ORD-001', 'Sample Demo Buyer', '', 'refund', 'fabric_defect', 'Demo fixture return record.', 'requested', 1, 2450.00, '', 'Delhivery Express', 'Opt-in demo fixture');
