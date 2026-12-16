<?php
/**
 * api/payments/upi_status.php — UPI Payment Status Polling Endpoint
 * DT Brand's & Jai Hanuman Tex
 *
 * GET ?order_number=xxx
 * Returns current payment status for UPI orders
 * Used by frontend to poll for payment completion
 */

require_once __DIR__ . '/../cors.php';
cors_json();

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Method not allowed']);
    exit;
}

require_once __DIR__ . '/../../src/Database.php';
require_once __DIR__ . '/../../src/PaymentManager.php';
require_once __DIR__ . '/../../src/Auth.php';
require_once __DIR__ . '/../_guard.php';

use DTBrand\Auth;
use DTBrand\Database;

Auth::initSession();
$orderNumber = trim((string)($_GET['order_number'] ?? ''));

if (empty($orderNumber)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Order number required']);
    exit;
}

$db = Database::getConnection();
if (!$db && !Database::isMockMode()) {
    http_response_code(503);
    echo json_encode(['success' => false, 'message' => 'Payment status service unavailable']);
    exit;
}
if (Database::isMockMode()) {
    echo json_encode([
        'success' => true,
        'order_number' => $orderNumber,
        'payment_status' => 'pending',
        'message' => 'Waiting for payment...'
    ]);
    exit;
}

try {
    // Read-only status query (GET never mutates orders state — DT-010)
    $stmt = $db->prepare("SELECT id, order_number, customer_id, customer_phone, total_amount, payment_status, payment_gateway, gateway_payment_id, utr_reference, fulfillment_status, updated_at FROM orders WHERE order_number = ? LIMIT 1");
    $stmt->execute([$orderNumber]);
    $order = $stmt->fetch(\PDO::FETCH_ASSOC);

    if (!$order) {
        http_response_code(404);
        echo json_encode(['success' => false, 'message' => 'Order not found']);
        exit;
    }

    // Authorize sensitive payment fields (admin, owning customer, or matching phone tail)
    $isAuthorizedDetail = dt_api_is_admin();
    $sessUid = (int)($_SESSION['user']['id'] ?? 0);
    if (!$isAuthorizedDetail && $sessUid > 0 && (int)($order['customer_id'] ?? 0) === $sessUid) {
        $isAuthorizedDetail = true;
    }
    $reqPhoneDigits = preg_replace('/\D+/', '', (string)($_GET['phone'] ?? ''));
    $ordPhoneDigits = preg_replace('/\D+/', '', (string)($order['customer_phone'] ?? ''));
    if (!$isAuthorizedDetail && strlen($reqPhoneDigits) >= 10 && strlen($ordPhoneDigits) >= 10 && substr($reqPhoneDigits, -10) === substr($ordPhoneDigits, -10)) {
        $isAuthorizedDetail = true;
    }

    $paymentStatus = strtolower((string)($order['payment_status'] ?? 'pending'));
    $fulfillmentStatus = (string)($order['fulfillment_status'] ?? 'unfulfilled');

    if ($paymentStatus === 'paid') {
        $resp = [
            'success' => true,
            'order_number' => $orderNumber,
            'payment_status' => 'paid',
            'fulfillment_status' => $fulfillmentStatus,
            'gateway' => $order['payment_gateway'] ?? 'direct_upi',
            'updated_at' => $order['updated_at'] ?? '',
            'message' => 'Payment confirmed'
        ];
        if ($isAuthorizedDetail) {
            $resp['amount'] = (float)$order['total_amount'];
            $resp['reference'] = $order['gateway_payment_id'] ?? $order['utr_reference'] ?? '';
        }
        echo json_encode($resp);
        exit;
    }

    // Read-only lookup on recent UPI transactions
    $stmt = $db->prepare("SELECT status, utr_reference, gateway_payment_id, created_at FROM payment_transactions WHERE order_number = ? AND gateway = 'direct_upi' ORDER BY id DESC LIMIT 1");
    $stmt->execute([$orderNumber]);
    $txn = $stmt->fetch(\PDO::FETCH_ASSOC);

    if ($txn && $txn['status'] === 'failed') {
        echo json_encode([
            'success' => true,
            'order_number' => $orderNumber,
            'payment_status' => 'failed',
            'message' => 'Payment failed. Please try again.'
        ]);
        exit;
    }

    $pendingResp = [
        'success' => true,
        'order_number' => $orderNumber,
        'payment_status' => 'pending',
        'fulfillment_status' => $fulfillmentStatus,
        'gateway' => 'direct_upi',
        'message' => 'Waiting for payment...'
    ];
    if ($isAuthorizedDetail) {
        $pendingResp['amount'] = (float)$order['total_amount'];
    }
    echo json_encode($pendingResp);

} catch (Throwable $e) {
    dt_api_error_response($e, 500, 'api/payments/upi_status.php');
}