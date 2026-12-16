<?php
declare(strict_types=1);

/**
 * api/inventory_ledger.php — Inventory Stock Movement Ledger & Summary API
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/../src/InventoryManager.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\Auth;
use DTBrand\Database;
use DTBrand\InventoryManager;
use DTBrand\ProductCatalog;

try {
    Auth::initSession();
    dt_api_require_admin('view inventory ledger');

    $pdo = Database::getConnection();
    if ($pdo === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode([
            'success' => false,
            'source_state' => 'UNAVAILABLE',
            'error' => 'service_unavailable',
            'message' => 'Inventory database is unavailable.'
        ]);
        exit;
    }

    $limit = max(1, min(200, (int)($_GET['limit'] ?? 60)));
    $page = max(1, (int)($_GET['page'] ?? 1));
    $offset = ($page - 1) * $limit;

    $filters = [
        'movement_type' => trim((string)($_GET['movement_type'] ?? 'all')),
        'product_id' => !empty($_GET['product_id']) ? (int)$_GET['product_id'] : 0,
        'search' => trim((string)($_GET['search'] ?? '')),
        'from_date' => trim((string)($_GET['from_date'] ?? '')),
        'to_date' => trim((string)($_GET['to_date'] ?? '')),
    ];

    $ledger = InventoryManager::getLedger($filters, $limit, $offset);
    foreach ($ledger as &$row) {
        $delta = (int)($row['adjustment_qty'] ?? ($row['delta'] ?? 0));
        $row['adjustment_qty'] = $delta;
        $row['delta'] = $delta;
        if (empty($row['movement_type'])) {
            $row['movement_type'] = $delta >= 0 ? 'inward' : 'outward';
        }
        if (empty($row['product_title'])) {
            $row['product_title'] = 'Handloom Product';
        }
    }
    unset($row);

    $totalRecords = InventoryManager::getLedgerCount($filters);
    $summary = InventoryManager::getSummaryMetrics();
    $allProds = ProductCatalog::getAll(true);
    $lowStock = array_values(array_filter(
        $allProds,
        static fn($p) => (int)($p['stock_qty'] ?? ($p['stock_quantity'] ?? 0)) <= 15
    ));

    echo json_encode([
        'success' => true,
        'source_state' => (!empty($ledger) || !empty($allProds)) ? 'REAL_DATA' : 'EMPTY',
        'ledger' => $ledger,
        'total_records' => $totalRecords,
        'page' => $page,
        'limit' => $limit,
        'total_skus' => (int)($summary['total_skus'] ?? count($allProds)),
        'low_stock' => $lowStock,
        'summary' => $summary,
    ]);
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/inventory_ledger.php');
}
