<?php
/**
 * api/health.php — REST API Health & Subsystem Readiness Check
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();
header('Cache-Control: no-cache, no-store, must-revalidate');

$startTime = microtime(true);

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\Database;
use DTBrand\ProductCatalog;

$dbConnected = (Database::getConnection() !== null);
$isAdmin = function_exists('dt_api_is_admin') && dt_api_is_admin();

if (!$isAdmin) {
    if (!$dbConnected && !Database::isMockMode()) {
        http_response_code(503);
        echo json_encode([
            'ok' => false,
            'status' => 'degraded',
            'timestamp' => gmdate('Y-m-d\TH:i:s\Z'),
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        exit;
    }
    echo json_encode([
        'ok' => true,
        'status' => 'healthy',
        'timestamp' => gmdate('Y-m-d\TH:i:s\Z'),
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}

$totalProducts = count(ProductCatalog::getAll());

$response = [
    'ok' => true,
    'status' => 'healthy',
    'timestamp' => gmdate('Y-m-d\TH:i:s\Z'),
    'api_version' => '1.0.0',
    'environment' => getenv('APP_ENV') ?: 'production',
    'subsystems' => [
        'api_router' => 'ONLINE',
        'database_pdo' => $dbConnected ? 'CONNECTED' : 'OFFLINE',
        'catalog_engine' => 'ACTIVE',
        'total_skus' => $totalProducts,
        'cart_session' => 'READY',
        'order_processor' => 'READY'
    ],
    'latency_ms' => round((microtime(true) - $startTime) * 1000, 2)
];

echo json_encode($response, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
exit;
