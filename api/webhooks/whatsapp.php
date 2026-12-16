<?php
/**
 * api/webhooks/whatsapp.php — WhatsApp Cloud API Inbound Webhook & Verification Challenge
 * DT Brand's & Jai Hanuman Tex
 */

$waCfg = is_file(__DIR__ . '/../../config/whatsapp.php') ? require __DIR__ . '/../../config/whatsapp.php' : [];

// 1. WhatsApp Verification Challenge (GET)
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
    $verifyToken = trim((string)($waCfg['verify_token'] ?? (getenv('WHATSAPP_VERIFY_TOKEN') ?: '')));
    if ($verifyToken === '') {
        http_response_code(503);
        echo 'WhatsApp verify token is not configured';
        exit;
    }
    $mode = $_GET['hub_mode'] ?? '';
    $token = $_GET['hub_verify_token'] ?? '';
    $challenge = $_GET['hub_challenge'] ?? '';

    if ($mode === 'subscribe' && hash_equals($verifyToken, (string)$token)) {
        http_response_code(200);
        echo $challenge;
        exit;
    } else {
        http_response_code(403);
        echo 'Verification token mismatch';
        exit;
    }
}

// 2. Inbound Message / Status Webhook (POST)
if (!headers_sent()) {
    header('Content-Type: application/json; charset=utf-8');
}

require_once __DIR__ . '/../../src/Database.php';

use DTBrand\Database;

$rawPayload = (string)file_get_contents('php://input');
$appSecret = trim((string)($waCfg['app_secret'] ?? (getenv('WHATSAPP_APP_SECRET') ?: (getenv('META_APP_SECRET') ?: ''))));
if ($appSecret === '') {
    http_response_code(503);
    echo json_encode(['success' => false, 'status' => 'WEBHOOK_SECRET_NOT_CONFIGURED']);
    exit;
}

$sigHeader = trim((string)($_SERVER['HTTP_X_HUB_SIGNATURE_256'] ?? ''));
$providedHex = preg_replace('/^sha256=/i', '', $sigHeader);
$expectedHex = hash_hmac('sha256', $rawPayload, $appSecret);
if ($providedHex === '' || !hash_equals($expectedHex, strtolower($providedHex))) {
    http_response_code(401);
    echo json_encode(['success' => false, 'status' => 'INVALID_WEBHOOK_SIGNATURE']);
    exit;
}

$eventData = json_decode($rawPayload, true) ?: [];

$pdo = Database::getConnection();

if ($pdo !== null && !Database::isMockMode() && $rawPayload !== '') {
    $eventId = 'wa_evt_' . md5($rawPayload);
    try {
        if ($pdo->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite') {
            $stmt = $pdo->prepare("
                INSERT OR IGNORE INTO webhook_events (provider, event_id, payload, signature_valid, status, received_at)
                VALUES ('whatsapp', ?, ?, 1, 'processed', datetime('now'))
            ");
            $stmt->execute([$eventId, $rawPayload]);
        } else {
            $stmt = $pdo->prepare("
                INSERT INTO webhook_events (provider, event_id, payload, signature_valid, status, received_at)
                VALUES ('whatsapp', ?, ?, 1, 'processed', NOW())
                ON DUPLICATE KEY UPDATE attempts = attempts + 1
            ");
            $stmt->execute([$eventId, $rawPayload]);
        }
    } catch (\Throwable $e) {
        error_log('WhatsApp webhook persistence error: ' . $e->getMessage());
    }
}

echo json_encode(['success' => true, 'status' => 'EVENT_RECEIVED']);
