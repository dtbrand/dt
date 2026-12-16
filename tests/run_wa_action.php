<?php
$raw = file_get_contents('php://stdin');
$input = json_decode($raw, true) ?: [];
$_SERVER['DOCUMENT_ROOT'] = dirname(__DIR__);
$_SERVER['REQUEST_METHOD'] = $input['method'] ?? 'GET';
$_GET = $input['params'] ?? [];
$_POST = $input['params'] ?? [];
$_REQUEST = $input['params'] ?? [];
require_once __DIR__ . '/../config/session.php';
if (function_exists('dt_session_start')) {
    dt_session_start();
} elseif (session_status() === PHP_SESSION_NONE) {
    @session_start();
}
$_SESSION['admin_logged_in'] = true;
$_SESSION['admin_user'] = ['id' => 1, 'name' => 'Test Admin', 'role' => 'super_admin'];
$_SESSION['csrf_token'] = 'wa_test_csrf_token_2026';
$_SERVER['HTTP_X_CSRF_TOKEN'] = $_SESSION['csrf_token'];
require_once __DIR__ . '/../src/Database.php';
\DTBrand\Database::setPdo(null, true);
require __DIR__ . '/../api/whatsapp.php';
