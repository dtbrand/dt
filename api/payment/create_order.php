<?php
require_once __DIR__ . '/../cors.php';
cors_json();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'POST method required']);
    exit;
}

require_once __DIR__ . '/../../src/Database.php';
require_once __DIR__ . '/../../src/PaymentManager.php';
require_once __DIR__ . '/../../src/Auth.php';
require_once __DIR__ . '/../_guard.php';

use DTBrand\Auth;
use DTBrand\Database;
use DTBrand\PaymentManager;

Auth::initSession();

$rawInput = file_get_contents('php://input');
$input = json_decode($rawInput, true) ?: $_POST;

$gateway = trim((string)($input['gateway'] ?? 'direct_upi'));
$orderNumber = trim((string)($input['order_number'] ?? ''));
$customerName = trim((string)($input['customer_name'] ?? ''));
$customerPhone = trim((string)($input['customer_phone'] ?? ''));
$customerEmail = trim((string)($input['customer_email'] ?? ''));
$clientIp = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
$userAgent = $_SERVER['HTTP_USER_AGENT'] ?? 'Unknown';

if ($orderNumber === '') {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'order_number is required']);
    exit;
}

$db = Database::getConnection();
$amount = 0.0;
if ($db !== null && !Database::isMockMode()) {
    $ordStmt = $db->prepare("SELECT id, order_number, customer_id, customer_name, customer_phone, total_amount, payment_status FROM orders WHERE order_number = ? LIMIT 1");
    $ordStmt->execute([$orderNumber]);
    $ordRow = $ordStmt->fetch(\PDO::FETCH_ASSOC);
    if (!$ordRow) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'Order not found']);
        exit;
    }
    if (strtolower((string)($ordRow['payment_status'] ?? '')) === 'paid') {
        http_response_code(409);
        echo json_encode(['success' => false, 'error' => 'Order is already paid']);
        exit;
    }
    $ordCustId = (int)($ordRow['customer_id'] ?? 0);
    $sessUserId = (int)($_SESSION['user']['id'] ?? 0);
    if ($ordCustId > 0 && !dt_api_is_admin() && $sessUserId !== $ordCustId) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'Forbidden: You do not own this order']);
        exit;
    }
    // Never trust client-supplied amount when DB order exists
    $amount = (float)$ordRow['total_amount'];
    if ($customerName === '') { $customerName = (string)($ordRow['customer_name'] ?? ''); }
    if ($customerPhone === '') { $customerPhone = (string)($ordRow['customer_phone'] ?? ''); }
} elseif (Database::isMockMode()) {
    $amount = (float)($input['amount'] ?? 0);
} else {
    http_response_code(503);
    echo json_encode(['success' => false, 'error' => 'Payment database is unavailable']);
    exit;
}

if ($amount <= 0) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Invalid order amount']);
    exit;
}

try {
    switch ($gateway) {
        case 'direct_upi':
            $payload = PaymentManager::generateUpiPayload($orderNumber, $amount, $customerName);
            // Log pending transaction with full audit metadata
            PaymentManager::recordTransaction([
                'order_number'    => $orderNumber,
                'customer_name'   => $customerName,
                'customer_phone'  => $customerPhone,
                'gateway'         => 'direct_upi',
                'payment_method'  => 'upi',
                'amount'          => $amount,
                'currency'        => 'INR',
                'status'          => 'pending',
                'webhook_payload' => [
                    'ip'         => $clientIp,
                    'user_agent' => $userAgent,
                    'timestamp'  => time(),
                    'intent'     => 'direct_upi_created'
                ],
                'notes'           => 'Direct UPI Intent Generated'
            ]);
            echo json_encode([
                'success' => true,
                'gateway' => 'direct_upi',
                'data'    => $payload
            ]);
            break;

        case 'razorpay':
            $res = PaymentManager::createRazorpayOrder($orderNumber, $amount, $customerEmail, $customerPhone);
            if ($res['success']) {
                PaymentManager::recordTransaction([
                    'order_number'     => $orderNumber,
                    'customer_name'    => $customerName,
                    'customer_phone'   => $customerPhone,
                    'gateway'          => 'razorpay',
                    'payment_method'   => 'online',
                    'amount'           => $amount,
                    'currency'         => 'INR',
                    'status'           => 'pending',
                    'gateway_order_id' => $res['gateway_order_id'] ?? null,
                    'webhook_payload'  => [
                        'ip'         => $clientIp,
                        'user_agent' => $userAgent,
                        'timestamp'  => time()
                    ],
                    'notes'            => 'Razorpay Order Created'
                ]);
                echo json_encode([
                    'success'          => true,
                    'gateway'          => 'razorpay',
                    'gateway_order_id' => $res['gateway_order_id'],
                    'key_id'           => $res['key_id'],
                    'amount_paise'     => $res['amount_paise'],
                    'currency'         => $res['currency']
                ]);
            } else {
                http_response_code(400);
                echo json_encode($res);
            }
            break;

        case 'cashfree':
            $res = PaymentManager::createCashfreeOrder($orderNumber, $amount, $customerPhone, $customerName, $customerEmail);
            if ($res['success']) {
                PaymentManager::recordTransaction([
                    'order_number'     => $orderNumber,
                    'customer_name'    => $customerName,
                    'customer_phone'   => $customerPhone,
                    'gateway'          => 'cashfree',
                    'payment_method'   => 'cashfree_pg',
                    'amount'           => $amount,
                    'currency'         => 'INR',
                    'status'           => 'pending',
                    'gateway_order_id' => $res['cf_order_id'] ?? null,
                    'webhook_payload'  => [
                        'ip'         => $clientIp,
                        'user_agent' => $userAgent,
                        'timestamp'  => time()
                    ],
                    'notes'            => 'Cashfree Session Created'
                ]);
                echo json_encode([
                    'success'            => true,
                    'gateway'            => 'cashfree',
                    'payment_session_id' => $res['payment_session_id'],
                    'cf_order_id'        => $res['cf_order_id'],
                    'environment'        => $res['environment']
                ]);
            } else {
                http_response_code(400);
                echo json_encode($res);
            }
            break;

        case 'cod':
            $codGate = PaymentManager::getGateway('cod');
            $cfg = $codGate['config'] ?? [];
            $fee = (float)($cfg['handling_fee'] ?? 0);
            $totalWithFee = $amount + $fee;

            PaymentManager::recordTransaction([
                'order_number'    => $orderNumber,
                'customer_name'   => $customerName,
                'customer_phone'  => $customerPhone,
                'gateway'         => 'cod',
                'payment_method'  => 'cash_on_delivery',
                'amount'          => $totalWithFee,
                'currency'        => 'INR',
                'status'          => 'pending',
                'webhook_payload' => [
                    'ip'           => $clientIp,
                    'user_agent'   => $userAgent,
                    'handling_fee' => $fee
                ],
                'notes'           => 'Cash on Delivery Booking'
            ]);

            echo json_encode([
                'success'      => true,
                'gateway'      => 'cod',
                'order_number' => $orderNumber,
                'handling_fee' => $fee,
                'total_amount' => $totalWithFee
            ]);
            break;

        case 'whatsapp':
        case 'whatsapp_pay':
            PaymentManager::recordTransaction([
                'order_number'    => $orderNumber,
                'customer_name'   => $customerName,
                'customer_phone'  => $customerPhone,
                'gateway'         => 'whatsapp_pay',
                'payment_method'  => 'whatsapp',
                'amount'          => $amount,
                'currency'        => 'INR',
                'status'          => 'pending',
                'notes'           => 'Direct WhatsApp Order Initiated'
            ]);

            echo json_encode([
                'success'      => true,
                'gateway'      => 'whatsapp_pay',
                'order_number' => $orderNumber,
                'amount'       => $amount
            ]);
            break;

        case 'bank_wire':
        case 'neft':
            PaymentManager::recordTransaction([
                'order_number'    => $orderNumber,
                'customer_name'   => $customerName,
                'customer_phone'  => $customerPhone,
                'gateway'         => 'direct_upi',
                'payment_method'  => 'bank_wire',
                'amount'          => $amount,
                'currency'        => 'INR',
                'status'          => 'pending',
                'notes'           => 'B2B Bank Wire / NEFT Booking'
            ]);

            echo json_encode([
                'success'      => true,
                'gateway'      => 'bank_wire',
                'order_number' => $orderNumber,
                'amount'       => $amount
            ]);
            break;

        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Unsupported payment gateway: ' . $gateway]);
    }
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/payment/create_order.php');
}
