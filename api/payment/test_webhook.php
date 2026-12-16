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

use DTBrand\PaymentManager;

// Admin + CSRF required via centralized guard
dt_api_require_admin('run payment webhook simulation');

// Production isolation gate (DT-027): never pollute live production ledgers
$appEnv = strtolower(trim((string)(getenv('APP_ENV') ?: (getenv('ENVIRONMENT') ?: 'production'))));
$simAllowed = in_array($appEnv, ['local', 'development', 'dev', 'testing'], true)
    || in_array(strtolower((string)(getenv('ALLOW_WEBHOOK_SIMULATION') ?: '')), ['1', 'true', 'yes'], true);
if (!$simAllowed) {
    http_response_code(403);
    echo json_encode([
        'success' => false,
        'error'   => 'simulation_disabled_in_production',
        'message' => 'Webhook simulation is disabled in production environments.'
    ]);
    exit;
}

$rawInput = file_get_contents('php://input');
$input = json_decode($rawInput, true) ?: $_POST;

$gateway = trim((string)($input['gateway'] ?? 'direct_upi'));
$amount = (float)($input['amount'] ?? 2499.00);
$testOrderNum = 'TEST-' . date('Ymd') . '-' . random_int(1000, 9999);

try {
    $txId = PaymentManager::recordTransaction([
        'order_number'        => $testOrderNum,
        'customer_name'       => 'Test Webhook Auditor',
        'customer_phone'      => '917046363528',
        'gateway'             => $gateway,
        'payment_method'      => 'simulation',
        'amount'              => $amount,
        'currency'            => 'INR',
        'status'              => 'simulated',
        'gateway_payment_id'  => 'sim_' . time() . '_' . random_int(100, 999),
        'utr_reference'       => 'UTR' . date('Ymd') . random_int(100000, 999999),
        'webhook_payload'     => [
            'event'     => 'test.payment.simulated',
            'simulated' => true,
            'timestamp' => time(),
            'gateway'   => $gateway
        ],
        'notes'               => 'Non-Production Simulated Webhook Test'
    ]);

    echo json_encode([
        'success'        => true,
        'message'        => "Simulated {$gateway} webhook processed in sandbox/testing mode.",
        'transaction_id' => $txId,
        'order_number'   => $testOrderNum
    ]);
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/payment/test_webhook.php');
}
