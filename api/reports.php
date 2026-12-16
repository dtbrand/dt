<?php
/**
 * api/reports.php — DT Brand's & Jai Hanuman Tex Reports & Analytics REST API
 * Section 33: Reports / Analytics & Export Suite
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/_guard.php';
dt_api_require_admin('access financial and sales reports');

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ReportManager.php';
use DTBrand\Database;
use DTBrand\ReportManager;

$action = isset($_GET['action']) ? strtolower(trim($_GET['action'])) : (isset($_POST['action']) ? strtolower(trim($_POST['action'])) : 'stats');
$range = isset($_GET['range']) ? trim($_GET['range']) : (isset($_POST['range']) ? trim($_POST['range']) : 'all');
$format = isset($_GET['format']) ? strtolower(trim($_GET['format'])) : 'json';

function dt_reports_build_dataset(\PDO $pdo, string $repType, string $channel = 'all'): array
{
    if ($repType === 'products') {
        $rows = $pdo->query(
            'SELECT id, sku, title, category_name, fabric, mrp, retail_price, wholesale_price, reseller_price, stock_qty, reviews_count, status FROM products ORDER BY id ASC'
        )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        return ['headers' => ['id', 'sku', 'title', 'category', 'fabric', 'mrp', 'retail_price', 'wholesale_price', 'reseller_price', 'stock_qty', 'reviews', 'status'], 'objects' => $rows];
    }
    if ($repType === 'categories') {
        $rows = $pdo->query(
            'SELECT id, name, slug, products_count, display_order, status FROM categories ORDER BY display_order ASC'
        )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        return ['headers' => ['id', 'name', 'slug', 'products_count', 'display_order', 'status'], 'objects' => $rows];
    }
    if ($repType === 'inventory') {
        $rows = $pdo->query(
            'SELECT id, sku, title, stock_qty, wholesale_price FROM products ORDER BY stock_qty ASC'
        )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        return ['headers' => ['id', 'sku', 'title', 'stock_qty', 'wholesale_price'], 'objects' => $rows];
    }
    if ($repType === 'customers' || $repType === 'roles' || $repType === 'role_detail') {
        $rows = $pdo->query(
            'SELECT id, name, phone, email, type, status, city, state, lifetime_spend, total_orders FROM customers ORDER BY id DESC'
        )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        return ['headers' => ['id', 'name', 'phone', 'email', 'type', 'status', 'city', 'state', 'lifetime_spend', 'total_orders'], 'objects' => $rows];
    }
    if ($repType === 'payments') {
        $rows = $pdo->query(
            'SELECT id, order_number, customer_name, gateway, payment_method, amount, status, utr_reference, created_at FROM payment_transactions ORDER BY id DESC'
        )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        return ['headers' => ['id', 'order_number', 'customer_name', 'gateway', 'payment_method', 'amount', 'status', 'utr_reference', 'created_at'], 'objects' => $rows];
    }
    if ($repType === 'shipping') {
        $rows = $pdo->query(
            'SELECT id, order_number, carrier, awb_number, status, created_at FROM shipments ORDER BY id DESC'
        )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        return ['headers' => ['id', 'order_number', 'carrier', 'awb_number', 'status', 'created_at'], 'objects' => $rows];
    }
    if ($repType === 'returns') {
        $rows = [];
        try {
            $rows = $pdo->query(
                "SELECT r.id, r.order_number, COALESCE(o.customer_name, r.customer_phone, 'Buyer') AS customer_name, r.reason, r.status, r.refund_amount, r.created_at FROM returns r LEFT JOIN orders o ON UPPER(r.order_number) = UPPER(o.order_number) ORDER BY r.id DESC"
            )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        } catch (\Throwable $e) {
            try {
                $rows = $pdo->query(
                    'SELECT id, order_number, customer_name, reason, status, refund_amount, created_at FROM order_returns ORDER BY id DESC'
                )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
            } catch (\Throwable $e2) {
                $rows = [];
            }
        }
        return ['headers' => ['id', 'order_number', 'customer_name', 'reason', 'status', 'refund_amount', 'created_at'], 'objects' => $rows];
    }
    if ($repType === 'coupons') {
        $rows = $pdo->query(
            'SELECT id, code, title, discount_type, discount_value, min_order_value, max_discount, channel, status FROM coupons ORDER BY id DESC'
        )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        return ['headers' => ['id', 'code', 'title', 'discount_type', 'discount_value', 'min_order_value', 'max_discount', 'channel', 'status'], 'objects' => $rows];
    }
    if (in_array($repType, ['gst', 'hsn', 'tax'], true)) {
        $list = [];
        try {
            $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
            $oiCols = [];
            $colRows = $driver === 'sqlite'
                ? $pdo->query('PRAGMA table_info("order_items")')->fetchAll(\PDO::FETCH_ASSOC)
                : $pdo->query('SHOW COLUMNS FROM `order_items`')->fetchAll(\PDO::FETCH_ASSOC);
            foreach ($colRows ?: [] as $ci) {
                $oiCols[] = strtolower((string)($ci['name'] ?? ($ci['Field'] ?? '')));
            }
            $lineTotalCol = in_array('total_price', $oiCols, true) ? 'oi.total_price' : 'oi.subtotal';
            $rows = $pdo->query(
                "SELECT COALESCE(NULLIF(TRIM(p.category_name), ''), 'Silk Sarees') AS category_name,
                        CASE
                            WHEN LOWER(COALESCE(p.category_name, '')) LIKE '%kurti%' OR LOWER(COALESCE(p.category_name, '')) LIKE '%lehenga%' THEN '6204'
                            ELSE '5007'
                        END AS hsn_code,
                        COUNT(oi.id) AS line_count,
                        COALESCE(SUM(oi.quantity), 0) AS qty,
                        COALESCE(SUM({$lineTotalCol}), 0) AS taxable_value
                 FROM order_items oi
                 LEFT JOIN products p ON oi.product_id = p.id
                 INNER JOIN orders o ON oi.order_id = o.id
                 WHERE COALESCE(o.fulfillment_status, 'unfulfilled') <> 'cancelled'
                 GROUP BY category_name, hsn_code
                 ORDER BY taxable_value DESC"
            )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
            foreach ($rows as $x) {
                $taxable = (float)($x['taxable_value'] ?? 0);
                $gstAmt = round($taxable * 0.05, 2);
                $list[] = array_merge($x, [
                    'hsn' => $x['hsn_code'],
                    'category' => $x['category_name'],
                    'items' => (int)($x['line_count'] ?? 0),
                    'gst_rate' => '5%',
                    'gst_amount' => $gstAmt,
                    'gross_value' => round($taxable + $gstAmt, 2),
                ]);
            }
        } catch (\Throwable $e) {
            $list = [];
        }
        return ['headers' => ['hsn_code', 'category', 'line_count', 'qty', 'taxable_value', 'gst_rate', 'gst_amount', 'gross_value'], 'objects' => $list];
    }

    // sales, orders, revenue, pnl
    $rows = $pdo->query(
        'SELECT order_number, customer_name, customer_phone, channel, subtotal, discount, gst_amount, shipping_fee, total_amount, payment_method, payment_status, created_at FROM orders ORDER BY id DESC'
    )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
    if ($channel !== 'all' && $channel !== '') {
        $rows = array_values(array_filter(
            $rows,
            static fn($o) => strtolower((string)($o['channel'] ?? '')) === strtolower($channel)
        ));
    }
    return ['headers' => ['order_number', 'customer_name', 'customer_phone', 'channel', 'subtotal', 'discount', 'gst_amount', 'shipping_fee', 'total_amount', 'payment_method', 'payment_status', 'created_at'], 'objects' => $rows];
}

// Handle Export Action
if ($action === 'export') {
    $type = isset($_GET['type']) ? strtolower(trim($_GET['type'])) : 'sales';
    $channel = isset($_GET['channel']) ? trim($_GET['channel']) : 'all';
    $status = isset($_GET['status']) ? trim($_GET['status']) : 'all';
    $role = isset($_GET['role']) ? trim($_GET['role']) : 'all';

    $filters = ['channel' => $channel, 'status' => $status, 'role' => $role];

    if ($format === 'excel') {
        ReportManager::exportToExcel($type, $range, $filters);
    } else {
        ReportManager::exportToCsv($type, $range, $filters);
    }
    exit;
}

// JSON API Response
header('Content-Type: application/json; charset=utf-8');

try {
    if ($action === 'data') {
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'message' => 'Reports database unavailable.']);
            exit;
        }
        $repType = strtolower(trim((string)($_GET['type'] ?? ($_POST['type'] ?? 'sales'))));
        $channel = strtolower(trim((string)($_GET['channel'] ?? 'all')));
        $summary = $pdo->query(
            "SELECT
                (SELECT COALESCE(SUM(total_amount), 0) FROM orders WHERE COALESCE(fulfillment_status, 'unfulfilled') <> 'cancelled') AS revenue,
                (SELECT COUNT(*) FROM orders) AS total_orders,
                (SELECT COUNT(*) FROM products) AS total_products,
                (SELECT COALESCE(SUM(stock_qty), 0) FROM products) AS total_stock,
                (SELECT COUNT(*) FROM customers) AS total_customers"
        )->fetch(\PDO::FETCH_ASSOC) ?: [];
        $ds = dt_reports_build_dataset($pdo, $repType, $channel);
        $gstDs = in_array($repType, ['gst', 'hsn', 'tax'], true) ? $ds : dt_reports_build_dataset($pdo, 'gst', $channel);
        $hsnList = $gstDs['objects'];
        $totalOrdersNum = (int)($summary['total_orders'] ?? 0);
        $totalRevNum = (float)($summary['revenue'] ?? 0);
        $totalTaxNum = round(array_reduce($hsnList, static fn($s, $r) => $s + (float)($r['gst_amount'] ?? 0), 0.0), 2);
        $summaryObj = array_merge($summary, [
            'gross_sales' => $totalRevNum,
            'avg_order_value' => $totalOrdersNum > 0 ? round($totalRevNum / $totalOrdersNum, 2) : 0,
            'total_tax' => $totalTaxNum,
        ]);
        echo json_encode([
            'success' => true,
            'action' => 'data',
            'type' => $repType,
            'headers' => $ds['headers'],
            'items' => $ds['objects'],
            'rows' => $ds['objects'],
            'summary' => $summaryObj,
            'hsn_breakdown' => $hsnList,
            'data' => array_merge($summaryObj, [
                'items' => $ds['objects'],
                'headers' => $ds['headers'],
                'hsn_breakdown' => $hsnList,
            ]),
        ]);
        exit;
    }

    switch ($action) {
        case 'stats':
        case 'summary':
        case 'dashboard':
            $data = ReportManager::getSummaryKpis($range);
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'sales':
            $channel = isset($_GET['channel']) ? trim($_GET['channel']) : 'all';
            $data = ReportManager::getSalesReport($range, $channel);
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'orders':
            $status = isset($_GET['status']) ? trim($_GET['status']) : 'all';
            $data = ReportManager::getOrdersReport($range, $status);
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'revenue':
        case 'pnl':
            $data = ReportManager::getRevenueReport($range);
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'products':
            $limit = isset($_GET['limit']) ? max(1, (int)$_GET['limit']) : 50;
            $data = ReportManager::getProductsPerformanceReport($limit);
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'categories':
            $data = ReportManager::getCategoriesReport();
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'inventory':
            $data = ReportManager::getInventoryReport();
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'customers':
            $role = isset($_GET['role']) ? trim($_GET['role']) : 'all';
            $data = ReportManager::getCustomersReport($role);
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'roles':
            $data = ReportManager::getRoleDistributionReport();
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'role_detail':
            $role = isset($_GET['role']) ? trim($_GET['role']) : 'retailer';
            $data = ReportManager::getRoleSpecificReport($role);
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'payments':
            $data = ReportManager::getPaymentsReport($range);
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'shipping':
            $data = ReportManager::getShippingReport($range);
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'coupons':
            $data = ReportManager::getCouponsReport();
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        case 'returns':
            $data = ReportManager::getReturnsReport();
            echo json_encode(['success' => true, 'action' => $action, 'data' => $data]);
            break;

        default:
            http_response_code(400);
            echo json_encode([
                'success' => false,
                'error' => 'Invalid action requested: ' . htmlspecialchars($action),
                'available_actions' => [
                    'stats', 'sales', 'orders', 'revenue', 'products', 'categories',
                    'inventory', 'customers', 'roles', 'role_detail', 'payments',
                    'shipping', 'coupons', 'returns', 'export'
                ]
            ]);
            break;
    }
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/reports.php');
}
