<?php
/**
 * health.php — Production Health Check Endpoint
 * DT Brand's & Jai Hanuman Tex
 *
 * Returns a minimal health response without exposing
 * version numbers or environment details to anonymous callers.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-cache, no-store, must-revalidate');

$startTime = microtime(true);

$health = [
    'status' => 'healthy',
    'timestamp' => gmdate('Y-m-d\TH:i:s\Z'),
    'latency_ms' => round((microtime(true) - $startTime) * 1000, 2)
];

http_response_code(200);
echo json_encode($health, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
exit;