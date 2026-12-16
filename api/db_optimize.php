<?php
/**
 * api/db_optimize.php — Optimize every table in the current database
 * DT Brand's & Jai Hanuman Tex
 *
 * Backs the "Optimize Tables" button on admin/system/database.php, which used
 * to toast "All N tables optimized & defragmented" without touching MySQL.
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\Database;

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    header('Allow: POST, OPTIONS');
    echo json_encode(['success' => false, 'message' => 'Table optimization requires a POST request with a valid admin CSRF token.']);
    exit;
}

dt_api_require_admin('optimize database tables');

$sessionRole = strtolower((string)($_SESSION['admin_user']['role'] ?? ''));
if ($sessionRole !== 'super_admin') {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'Only a Super Admin may run table optimization.']);
    exit;
}

$pdo = Database::getConnection();
if ($pdo === null || Database::isMockMode()) {
    http_response_code(503);
    echo json_encode(['success' => false, 'message' => 'Database unreachable — nothing was optimized.']);
    exit;
}

try {
    $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
    if ($driver === 'sqlite') {
        $tables = $pdo->query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC")->fetchAll(\PDO::FETCH_COLUMN);
        $pdo->exec('PRAGMA optimize');
        echo json_encode([
            'success' => true,
            'optimized' => count($tables),
            'total' => count($tables),
            'details' => ['SQLite PRAGMA optimize executed'],
            'message' => 'Optimized ' . count($tables) . ' tables.',
        ]);
        exit;
    }

    $tables = $pdo->query('SHOW TABLES')->fetchAll(\PDO::FETCH_COLUMN);
    $details = [];
    $optimized = 0;
    foreach ($tables as $table) {
        $safe = (string)$table;
        if (!preg_match('/^[a-zA-Z0-9_]+$/', $safe)) {
            $details[] = 'skipped_invalid_identifier';
            continue;
        }
        try {
            $res = $pdo->query("OPTIMIZE TABLE `{$safe}`")->fetchAll(\PDO::FETCH_ASSOC);
            $msgTable = $res[0]['Table'] ?? $safe;
            $msgText  = $res[0]['Msg_text'] ?? 'OK';
            $details[] = $msgTable . ': ' . $msgText;
            $optimized++;
        } catch (\Throwable $e) {
            $details[] = $safe . ': skipped';
        }
    }
    echo json_encode([
        'success' => true,
        'optimized' => $optimized,
        'total' => count($tables),
        'details' => $details,
        'message' => "Optimized {$optimized} of " . count($tables) . " tables.",
    ]);
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/db_optimize.php');
}