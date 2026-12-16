<?php
/**
 * coupons.php — Section 26 Coupon Code Management, Validation & Audit API
 * DT Brand's & Jai Hanuman Tex
 *
 * Actions:
 *   - validate (Public / Storefront): Checks code validity, subtotal, role/channel, limits
 *   - get_all (Admin): Lists coupons with full stats and status
 *   - create (Admin): Mints new coupon with Section 26 rules
 *   - update (Admin): Updates coupon properties or toggles status
 *   - delete (Admin): Permanently removes coupon
 *   - usages (Admin): Lists coupon redemptions / usage ledger
 *   - audit (Admin): Returns coupon security audit trail and policy check
 *   - extend (Admin): Extends expiration or resets limits
 */
require_once __DIR__ . '/cors.php';
cors_json();
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/DiscountEngine.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\Database;
use DTBrand\DiscountEngine;

$rawInput = file_get_contents('php://input');
$jsonData = $rawInput ? json_decode($rawInput, true) : null;
$reqData = is_array($jsonData) ? array_merge($_REQUEST, $jsonData) : $_REQUEST;
$postData = is_array($jsonData) ? array_merge($_POST, $jsonData) : $_POST;

$action = strtolower(trim((string)($reqData['action'] ?? 'get_all')));
$pdo = Database::getConnection();

// Storefront checkout validation is public. Everything else requires admin.
if ($action !== 'validate') {
    dt_api_require_admin('manage coupons');
}

// Fail closed when database is unavailable (never fabricate coupon fixtures)
if ($pdo === null || Database::isMockMode()) {
    http_response_code(503);
    echo json_encode([
        'success' => false,
        'discount' => 0,
        'source_state' => 'UNAVAILABLE',
        'message' => $action === 'validate'
            ? 'Coupon validation service is temporarily unavailable.'
            : 'Coupon database is unavailable.'
    ]);
    exit;
}

try {
    // Enforce POST + CSRF on all state-changing coupon mutations
    if (in_array($action, ['create', 'create_coupon', 'update', 'toggle', 'delete', 'delete_coupon', 'extend'], true)) {
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST required for coupon mutations.']);
            exit;
        }
        dt_api_require_csrf(null, $postData);
    }

    // ── 1. VALIDATE COUPON (Storefront / Checkout API) ──
    if ($action === 'validate') {
        $code = strtoupper(trim((string)($reqData['code'] ?? '')));
        $subtotal = (float)($reqData['subtotal'] ?? 0);
        $channel = trim((string)($reqData['channel'] ?? ($reqData['role'] ?? 'all')));
        $phone = trim((string)($reqData['phone'] ?? ($reqData['customer_phone'] ?? '')));
        $customerId = isset($reqData['customer_id']) ? (int)$reqData['customer_id'] : null;

        if ($code === '') {
            echo json_encode(['success' => false, 'discount' => 0, 'message' => 'Please enter a coupon code.']);
            exit;
        }

        $result = DiscountEngine::applyCoupon($code, $subtotal, null, $channel, $phone, $customerId);

        echo json_encode([
            'success' => $result['valid'],
            'code' => $code,
            'discount' => $result['discount'],
            'discount_type' => $result['discount_type'] ?? 'percentage',
            'discount_value' => $result['discount_value'] ?? 0,
            'title' => $result['title'] ?? '',
            'message' => $result['message']
        ]);
        exit;
    }

    // ── 2. GET ALL COUPONS (Admin) ──
    if ($action === 'get_all') {
        $filterStatus = trim($_GET['status'] ?? '');
        $filterChannel = trim($_GET['channel'] ?? '');

        $sql = "SELECT * FROM `coupons` WHERE 1=1";
        $params = [];

        if (!empty($filterStatus) && $filterStatus !== 'all') {
            $sql .= " AND `status` = ?";
            $params[] = $filterStatus;
        }

        if (!empty($filterChannel) && $filterChannel !== 'all') {
            $sql .= " AND (`channel` = ? OR `channel` = 'all')";
            $params[] = $filterChannel;
        }

        $sql .= " ORDER BY `id` DESC";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $coupons = $stmt->fetchAll(\PDO::FETCH_ASSOC);

        echo json_encode(['success' => true, 'count' => count($coupons), 'coupons' => $coupons]);
        exit;
    }

    // ── 3. CREATE COUPON (Admin) ──
    if ($action === 'create' || $action === 'create_coupon') {
        $code = strtoupper(trim((string)($postData['code'] ?? '')));
        $title = trim((string)($postData['title'] ?? ('Coupon ' . $code)));
        $rawType = strtolower(trim((string)($postData['discount_type'] ?? 'percentage')));
        $type = ($rawType === 'flat' || $rawType === 'fixed') ? 'flat' : 'percentage';
        $val = (float)($postData['discount_value'] ?? 10);
        $min = (float)($postData['min_order_value'] ?? ($postData['min_order_amount'] ?? 0));
        $maxDiscount = (float)($postData['max_discount'] ?? ($postData['max_discount_amount'] ?? 0));
        $usageLimit = isset($postData['usage_limit']) ? (int)$postData['usage_limit'] : 1000;
        $perUserLimit = isset($postData['per_user_limit']) ? (int)$postData['per_user_limit'] : 1;
        $channel = trim((string)($postData['channel'] ?? 'all'));
        $startsAt = !empty($postData['starts_at']) ? trim((string)$postData['starts_at']) : date('Y-m-d H:i:s');
        $expiresAt = !empty($postData['expires_at']) ? trim((string)$postData['expires_at']) : null;
        $status = strtolower(trim((string)($postData['status'] ?? 'active')));

        if (empty($code)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Coupon code is required.']);
            exit;
        }

        if ($val <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Discount value must be greater than zero.']);
            exit;
        }

        $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
        $couponCols = [];
        if ($driver === 'sqlite') {
            foreach ($pdo->query('PRAGMA table_info("coupons")')->fetchAll(\PDO::FETCH_ASSOC) ?: [] as $ci) {
                $couponCols[] = strtolower((string)($ci['name'] ?? ''));
            }
        } else {
            foreach ($pdo->query('SHOW COLUMNS FROM `coupons`')->fetchAll(\PDO::FETCH_ASSOC) ?: [] as $ci) {
                $couponCols[] = strtolower((string)($ci['Field'] ?? ''));
            }
        }

        $fields = ['code', 'title', 'discount_type', 'discount_value', 'max_discount', 'usage_limit', 'channel', 'starts_at', 'expires_at', 'status'];
        $values = [$code, $title, $type, $val, $maxDiscount, $usageLimit, $channel, $startsAt, $expiresAt, $status];
        if (in_array('min_order_value', $couponCols, true)) {
            $fields[] = 'min_order_value';
            $values[] = $min;
        }
        if (in_array('min_order_amount', $couponCols, true)) {
            $fields[] = 'min_order_amount';
            $values[] = $min;
        }
        if (in_array('per_user_limit', $couponCols, true)) {
            $fields[] = 'per_user_limit';
            $values[] = $perUserLimit;
        }

        $placeholders = implode(', ', array_fill(0, count($fields), '?'));
        $colsList = implode(', ', array_map(static fn($c) => $driver === 'sqlite' ? "\"{$c}\"" : "`{$c}`", $fields));

        $existStmt = $pdo->prepare('SELECT id FROM coupons WHERE UPPER(code) = UPPER(?) LIMIT 1');
        $existStmt->execute([$code]);
        $existingId = (int)($existStmt->fetchColumn() ?: 0);

        if ($existingId > 0) {
            $updPairs = [];
            $updVals = [];
            foreach ($fields as $idx => $col) {
                if ($col === 'code') continue;
                $updPairs[] = ($driver === 'sqlite' ? "\"{$col}\"" : "`{$col}`") . ' = ?';
                $updVals[] = $values[$idx];
            }
            $updVals[] = $existingId;
            $pdo->prepare('UPDATE coupons SET ' . implode(', ', $updPairs) . ' WHERE id = ?')->execute($updVals);
        } else {
            $pdo->prepare("INSERT INTO coupons ({$colsList}) VALUES ({$placeholders})")->execute($values);
        }

        DiscountEngine::logAudit($code, 'created', 'Admin', "Saved promo code {$code} with value {$val} ({$type})");

        echo json_encode(['success' => true, 'code' => $code, 'message' => "Coupon {$code} successfully saved in live database!"]);
        exit;
    }

    // ── 4. UPDATE COUPON / TOGGLE STATUS (Admin) ──
    if ($action === 'update' || $action === 'toggle') {
        $id = (int)($postData['id'] ?? 0);
        if ($id <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'A valid coupon ID is required.']);
            exit;
        }

        $stmtFetch = $pdo->prepare("SELECT * FROM coupons WHERE id = ? LIMIT 1");
        $stmtFetch->execute([$id]);
        $existing = $stmtFetch->fetch(\PDO::FETCH_ASSOC);

        if (!$existing) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Coupon not found in database.']);
            exit;
        }

        $status = isset($postData['status']) ? strtolower(trim((string)$postData['status'])) : $existing['status'];
        $title = isset($postData['title']) ? trim((string)$postData['title']) : ($existing['title'] ?? '');
        $usageLimit = isset($postData['usage_limit']) ? (int)$postData['usage_limit'] : (int)($existing['usage_limit'] ?? 1000);
        $expiresAt = isset($postData['expires_at']) ? trim((string)$postData['expires_at']) : ($existing['expires_at'] ?? null);

        $updateStmt = $pdo->prepare("UPDATE coupons SET status = ?, title = ?, usage_limit = ?, expires_at = ? WHERE id = ?");
        $updateStmt->execute([$status, $title, $usageLimit, $expiresAt, $id]);

        DiscountEngine::logAudit($existing['code'], 'updated', 'Admin', "Updated status to {$status}, usage limit to {$usageLimit}", $id);

        echo json_encode(['success' => true, 'id' => $id, 'status' => $status, 'message' => "Coupon {$existing['code']} updated successfully!"]);
        exit;
    }

    // ── 5. DELETE COUPON (Admin) ──
    if ($action === 'delete' || $action === 'delete_coupon') {
        $id = (int)($postData['id'] ?? 0);
        if ($id <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'A valid coupon ID is required.']);
            exit;
        }

        $stmtCode = $pdo->prepare("SELECT code FROM coupons WHERE id = ?");
        $stmtCode->execute([$id]);
        $code = (string)$stmtCode->fetchColumn();

        $stmt = $pdo->prepare("DELETE FROM coupons WHERE id = ?");
        $stmt->execute([$id]);

        if ($stmt->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['success' => false, 'id' => $id, 'message' => 'Coupon no longer exists.']);
            exit;
        }

        DiscountEngine::logAudit($code ?: "ID-{$id}", 'deleted', 'Admin', "Permanently deleted coupon #{$id}", $id);

        echo json_encode(['success' => true, 'id' => $id, 'message' => "Coupon #{$id} ({$code}) removed successfully."]);
        exit;
    }

    // ── 6. USAGES / REDEMPTIONS LEDGER (Admin) ──
    if ($action === 'usages' || $action === 'usage') {
        $search = trim((string)($_GET['search'] ?? ''));
        $code = trim((string)($_GET['code'] ?? ''));
        $limit = max(1, min(200, (int)($_GET['limit'] ?? 50)));

        $usages = [];
        try {
            $sql = "SELECT * FROM coupon_usages WHERE 1=1";
            $params = [];

            if (!empty($code)) {
                $sql .= " AND coupon_code = ?";
                $params[] = strtoupper($code);
            }

            if (!empty($search)) {
                $sql .= " AND (coupon_code LIKE ? OR order_number LIKE ? OR customer_phone LIKE ? OR customer_name LIKE ?)";
                $params[] = "%{$search}%";
                $params[] = "%{$search}%";
                $params[] = "%{$search}%";
                $params[] = "%{$search}%";
            }

            $sql .= " ORDER BY id DESC LIMIT {$limit}";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $usages = $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        } catch (\Throwable $e) {
            $usages = [];
        }

        $totalDiscount = 0.0;
        foreach ($usages as $u) {
            $totalDiscount += (float)($u['discount_amount'] ?? 0);
        }

        echo json_encode([
            'success' => true,
            'count' => count($usages),
            'total_redemptions' => count($usages),
            'total_savings' => round($totalDiscount, 2),
            'usages' => $usages,
            'usage' => $usages
        ]);
        exit;
    }

    // ── 7. COUPON AUDIT TRAIL (Admin) ──
    if ($action === 'audit') {
        $limit = max(1, min(200, (int)($_GET['limit'] ?? 50)));
        $logs = [];
        try {
            $stmt = $pdo->prepare("SELECT * FROM coupon_audit_logs ORDER BY id DESC LIMIT {$limit}");
            $stmt->execute();
            $logs = $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        } catch (\Throwable $e) {
            try {
                $stmt2 = $pdo->prepare("SELECT * FROM audit_logs WHERE entity_type = 'coupon' OR LOWER(action) LIKE '%coupon%' ORDER BY id DESC LIMIT {$limit}");
                $stmt2->execute();
                $logs = $stmt2->fetchAll(\PDO::FETCH_ASSOC) ?: [];
            } catch (\Throwable $e2) {
                $logs = [];
            }
        }

        echo json_encode(['success' => true, 'count' => count($logs), 'audit' => $logs, 'logs' => $logs]);
        exit;
    }

    // ── 8. EXTEND EXPIRY / RESET LIMITS (Admin) ──
    if ($action === 'extend') {
        $id = (int)($postData['id'] ?? 0);
        $days = max(1, (int)($postData['days'] ?? 30));
        $addLimit = max(0, (int)($postData['add_limit'] ?? 500));

        if ($id <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Coupon ID required.']);
            exit;
        }

        $curStmt = $pdo->prepare('SELECT id, code, expires_at FROM coupons WHERE id = ? LIMIT 1');
        $curStmt->execute([$id]);
        $curRow = $curStmt->fetch(\PDO::FETCH_ASSOC);
        if (!$curRow) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Coupon not found in database.']);
            exit;
        }

        $baseTs = time();
        if (!empty($curRow['expires_at'])) {
            $parsedTs = strtotime((string)$curRow['expires_at']);
            if ($parsedTs !== false && $parsedTs > $baseTs) {
                $baseTs = $parsedTs;
            }
        }
        $nextExpiry = date('Y-m-d H:i:s', $baseTs + ($days * 86400));

        $stmt = $pdo->prepare("
            UPDATE coupons
            SET status = 'active',
                expires_at = ?,
                usage_limit = COALESCE(usage_limit, 0) + ?
            WHERE id = ?
        ");
        $stmt->execute([$nextExpiry, $addLimit, $id]);

        echo json_encode([
            'success' => true,
            'id' => $id,
            'expires_at' => $nextExpiry,
            'message' => "Coupon extended by {$days} days and +{$addLimit} usage quota."
        ]);
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Invalid action parameter.']);
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/coupons.php');
}
