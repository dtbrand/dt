<?php
/**
 * api/db_audit.php — Read-Only Live Database Schema & Table Row Auditor
 * DT Brand's & Jai Hanuman Tex
 *
 * Strictly read-only, Super-Admin gated. Does not execute DDL, data purges,
 * or demo seeding over HTTP. Schema changes belong exclusively in database/migrate.php.
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\Database;

dt_api_require_admin('run a database audit');
$sessionRole = strtolower((string)($_SESSION['admin_user']['role'] ?? ''));
if ($sessionRole !== 'super_admin') {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'Only a Super Admin may run database schema audits.']);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    http_response_code(405);
    header('Allow: GET, OPTIONS');
    echo json_encode(['success' => false, 'message' => 'Database audit endpoint is strictly read-only.']);
    exit;
}

if (
    isset($_GET['clean']) ||
    isset($_GET['clean_refresh']) ||
    isset($_GET['seed']) ||
    isset($_GET['normalize_images'])
) {
    http_response_code(403);
    echo json_encode([
        'success' => false,
        'error' => 'destructive_audit_flags_disabled',
        'message' => 'Destructive query-string flags (?clean, ?clean_refresh, ?seed, ?normalize_images) are disabled. Use database/migrate.php CLI for schema changes.'
    ]);
    exit;
}

try {
    $pdo = Database::getConnection();
    if ($pdo === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode([
            'success' => false,
            'error' => 'database_unavailable',
            'message' => 'Database connection unavailable or in mock mode.'
        ], JSON_PRETTY_PRINT);
        exit;
    }

    $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
    if ($driver === 'sqlite') {
        $stmt = $pdo->query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC");
    } else {
        $stmt = $pdo->query("SHOW TABLES");
    }
    $tables = $stmt ? $stmt->fetchAll(\PDO::FETCH_COLUMN) : [];

    $table_details = [];
    $verifiedTables = [];
    foreach ($tables as $tbl) {
        $tblName = (string)$tbl;
        if (!preg_match('/^[a-zA-Z0-9_]+$/', $tblName)) {
            continue;
        }
        $verifiedTables[] = $tblName;
        $cStmt = $pdo->query("SELECT COUNT(*) FROM `{$tblName}`");
        $rowCount = (int)$cStmt->fetchColumn();

        if ($driver === 'sqlite') {
            $dStmt = $pdo->query("PRAGMA table_info(`{$tblName}`)");
            $colsRaw = $dStmt ? $dStmt->fetchAll(\PDO::FETCH_ASSOC) : [];
            $columns = array_map(static fn($c) => (string)($c['name'] ?? ''), $colsRaw);
        } else {
            $dStmt = $pdo->query("DESCRIBE `{$tblName}`");
            $columns = $dStmt ? $dStmt->fetchAll(\PDO::FETCH_COLUMN) : [];
        }

        $table_details[$tblName] = [
            'rows' => $rowCount,
            'column_count' => count($columns),
            'columns' => $columns
        ];
    }

    echo json_encode([
        'success' => true,
        'driver' => $driver,
        'total_tables' => count($verifiedTables),
        'tables' => $verifiedTables,
        'table_details' => $table_details
    ], JSON_PRETTY_PRINT);

} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/db_audit.php');
}
