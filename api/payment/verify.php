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
require_once __DIR__ . '/../_guard.php';

use DTBrand\Database;
use DTBrand\PaymentManager;

$rawInput = file_get_contents('php://input');
$input = json_decode($rawInput, true) ?: $_POST;

$gateway = trim((string)($input['gateway'] ?? ''));
$orderNumber = trim((string)($input['order_number'] ?? ''));

if (empty($gateway) || empty($orderNumber)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Missing gateway or order number']);
    exit;
}

$db = Database::getConnection();
if (!$db && !Database::isMockMode()) {
    http_response_code(503);
    echo json_encode(['success' => false, 'error' => 'Payment database unavailable']);
    exit;
}

$orderRow = null;
if ($db && !Database::isMockMode()) {
    $ordStmt = $db->prepare("SELECT id, order_number, total_amount, payment_status FROM orders WHERE order_number = ? LIMIT 1");
    $ordStmt->execute([$orderNumber]);
    $orderRow = $ordStmt->fetch(\PDO::FETCH_ASSOC);
    if (!$orderRow) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'Order not found']);
        exit;
    }
    if (strtolower((string)($orderRow['payment_status'] ?? '')) === 'paid' && $gateway !== 'direct_upi') {
        echo json_encode(['success' => true, 'already_paid' => true, 'message' => 'Order is already paid']);
        exit;
    }
}

$nowTs = date('Y-m-d H:i:s');

try {
    switch ($gateway) {
        case 'razorpay':
            $rzpOrderId = trim((string)($input['razorpay_order_id'] ?? ''));
            $rzpPaymentId = trim((string)($input['razorpay_payment_id'] ?? ''));
            $rzpSignature = trim((string)($input['razorpay_signature'] ?? ''));

            if (empty($rzpOrderId) || empty($rzpPaymentId) || empty($rzpSignature)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Incomplete Razorpay signature payload']);
                exit;
            }

            // Bind gateway_order_id & order_amount to this specific order_number before accepting signature
            if ($db && !Database::isMockMode()) {
                $txBindStmt = $db->prepare("SELECT id, amount, status FROM `payment_transactions` WHERE `order_number` = ? AND `gateway` = 'razorpay' AND `gateway_order_id` = ? ORDER BY id DESC LIMIT 1");
                $txBindStmt->execute([$orderNumber, $rzpOrderId]);
                $txBind = $txBindStmt->fetch(\PDO::FETCH_ASSOC);
                if (!$txBind) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'error' => 'Razorpay order ID does not match an initiated transaction for this order']);
                    exit;
                }
                if (abs((float)($txBind['amount'] ?? 0) - (float)($orderRow['total_amount'] ?? 0)) > 1.0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'error' => 'Payment transaction amount does not match order total']);
                    exit;
                }
            }

            $isValid = PaymentManager::verifyRazorpaySignature($rzpOrderId, $rzpPaymentId, $rzpSignature);
            if ($isValid) {
                $paidOk = PaymentManager::markOrderPaidAndAdjustStock($orderNumber, 'razorpay', $rzpPaymentId, $input);
                if (!$paidOk) {
                    http_response_code(500);
                    echo json_encode(['success' => false, 'error' => 'Failed to mark order paid cleanly']);
                    exit;
                }

                if ($db && !Database::isMockMode()) {
                    $stmt = $db->prepare("
                        UPDATE `payment_transactions`
                        SET `status` = 'captured', `gateway_payment_id` = :pid, `gateway_signature` = :sig, `updated_at` = :ts
                        WHERE `order_number` = :ord AND `gateway` = 'razorpay' AND `gateway_order_id` = :oid
                    ");
                    $stmt->execute([':pid' => $rzpPaymentId, ':sig' => $rzpSignature, ':ts' => $nowTs, ':ord' => $orderNumber, ':oid' => $rzpOrderId]);
                }

                echo json_encode([
                    'success'            => true,
                    'message'            => 'Razorpay payment verified, captured, and stock adjusted successfully',
                    'gateway_payment_id' => $rzpPaymentId
                ]);
            } else {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Invalid Razorpay payment signature']);
            }
            break;

        case 'direct_upi':
            $utr = strtoupper(trim((string)($input['utr_reference'] ?? ($input['utr'] ?? ''))));
            if (empty($utr) || !preg_match('/^[A-Z0-9]{6,24}$/', $utr)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Please provide a valid UPI UTR / Transaction Reference Number (6-24 alphanumeric characters)']);
                exit;
            }

            if ($db && !Database::isMockMode()) {
                if (strtolower((string)($orderRow['payment_status'] ?? '')) === 'paid') {
                    http_response_code(409);
                    echo json_encode(['success' => false, 'error' => 'Order is already marked paid']);
                    exit;
                }
                $dupUtr = $db->prepare("SELECT order_number FROM `payment_transactions` WHERE UPPER(`utr_reference`) = ? AND `order_number` != ? AND `status` IN ('captured', 'paid', 'authorized') LIMIT 1");
                $dupUtr->execute([$utr, $orderNumber]);
                if ($dupUtr->fetch()) {
                    http_response_code(409);
                    echo json_encode(['success' => false, 'error' => 'This UTR reference has already been submitted for another order']);
                    exit;
                }

                $stmt = $db->prepare("
                    UPDATE `payment_transactions`
                    SET `utr_reference` = :utr, `status` = 'authorized', `notes` = 'Customer submitted UTR reference', `updated_at` = :ts
                    WHERE `order_number` = :ord AND `gateway` = 'direct_upi'
                ");
                $stmt->execute([':utr' => $utr, ':ts' => $nowTs, ':ord' => $orderNumber]);

                $stmtOrder = $db->prepare("
                    UPDATE `orders`
                    SET `payment_status` = 'pending', `payment_gateway` = 'direct_upi', `utr_reference` = :utr, `updated_at` = :ts
                    WHERE `order_number` = :ord AND LOWER(COALESCE(`payment_status`, 'pending')) != 'paid'
                ");
                $stmtOrder->execute([':utr' => $utr, ':ts' => $nowTs, ':ord' => $orderNumber]);
            }

            echo json_encode([
                'success' => true,
                'message' => 'UPI UTR reference recorded successfully. Order awaiting admin verification.',
                'utr'     => $utr
            ]);
            break;

        case 'cashfree':
            $cfPaymentId = trim((string)($input['cf_payment_id'] ?? ''));
            $cfOrderId = trim((string)($input['cf_order_id'] ?? ($input['gateway_order_id'] ?? '')));

            $cfCheck = PaymentManager::verifyCashfreeOrderPayment($orderNumber, $cfPaymentId, $cfOrderId);
            if (empty($cfCheck['verified'])) {
                http_response_code(400);
                echo json_encode([
                    'success' => false,
                    'error'   => $cfCheck['error'] ?? 'Cashfree payment could not be verified'
                ]);
                exit;
            }
            $verifiedPaymentId = (string)($cfCheck['cf_payment_id'] ?? $cfPaymentId);
            $paidAmt = (float)($cfCheck['payment_amount'] ?? 0);
            if ($orderRow && abs($paidAmt - (float)$orderRow['total_amount']) > 1.0) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Cashfree verified payment amount does not match order total']);
                exit;
            }

            $paidOk = PaymentManager::markOrderPaidAndAdjustStock($orderNumber, 'cashfree', $verifiedPaymentId, $input);
            if (!$paidOk) {
                http_response_code(500);
                echo json_encode(['success' => false, 'error' => 'Failed to mark order paid cleanly']);
                exit;
            }

            if ($db && !Database::isMockMode()) {
                $stmt = $db->prepare("
                    UPDATE `payment_transactions`
                    SET `status` = 'captured', `gateway_payment_id` = :pid, `updated_at` = :ts
                    WHERE `order_number` = :ord AND `gateway` = 'cashfree'
                ");
                $stmt->execute([':pid' => $verifiedPaymentId, ':ts' => $nowTs, ':ord' => $orderNumber]);
            }

            echo json_encode([
                'success'            => true,
                'gateway_payment_id' => $verifiedPaymentId,
                'message'            => 'Cashfree payment verified and stock adjusted successfully'
            ]);
            break;

        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Unsupported payment verification gateway: ' . $gateway]);
    }
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/payment/verify.php');
}
