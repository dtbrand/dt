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
dt_api_require_admin('manage payment gateways');

$rawInput = file_get_contents('php://input');
$input = json_decode($rawInput, true) ?: $_POST;

$gatewayKey = trim((string)($input['gateway_key'] ?? ''));
if (empty($gatewayKey)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Missing gateway_key parameter']);
    exit;
}

try {
    $ok = PaymentManager::saveGatewayConfig($gatewayKey, $input);
    if ($ok) {
        echo json_encode([
            'success' => true,
            'message' => 'Payment gateway settings saved successfully',
            'gateway' => PaymentManager::maskGatewayConfig(PaymentManager::getGateway($gatewayKey))
        ]);
    } else {
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'Failed to save gateway configuration']);
    }
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/payment/admin_save.php');
}
