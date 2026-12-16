<?php
/**
 * api/notifications.php — Multi-Channel Notification Engine REST API
 * Section 31 (Notification Admin)
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'OPTIONS') {
    if (!headers_sent()) {
        http_response_code(200);
    }
    exit;
}

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/NotificationManager.php';
require_once __DIR__ . '/_guard.php';

dt_api_require_admin('manage notifications');

use DTBrand\Database;
use DTBrand\NotificationManager;

try {
    $pdo = Database::getConnection();

    $rawInput = file_get_contents('php://input');
    $jsonData = json_decode($rawInput, true) ?: [];
    $data = !empty($jsonData) ? $jsonData : $_POST;
    $action = $data['action'] ?? ($_GET['action'] ?? '');

    $writeActions = ['save_template', 'delete_template', 'send_test', 'dispatch', 'retry', 'batch_retry', 'test_provider', 'mark_read', 'create', 'delete'];
    if (in_array($action, $writeActions, true)) {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'error' => 'method_not_allowed', 'message' => 'POST required for notification mutations.']);
            exit;
        }
        dt_api_require_csrf(null, $data);
    }

    if ($pdo === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode([
            'success' => false,
            'source_state' => 'UNAVAILABLE',
            'error' => 'service_unavailable',
            'message' => 'Notifications database is unavailable.'
        ]);
        exit;
    }

    $hasNotificationsTable = false;
    try {
        $drv = (string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME);
        if ($drv === 'sqlite') {
            $hasNotificationsTable = (int)$pdo->query("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='notifications'")->fetchColumn() > 0;
        } else {
            $hasNotificationsTable = (int)$pdo->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'notifications'")->fetchColumn() > 0;
        }
    } catch (\Throwable $e) {
        $hasNotificationsTable = false;
    }

    // ─────────────────────────────────────────────────────────────
    // 1. SECTION 31 NOTIFICATION MANAGER ADMIN ACTIONS
    // ─────────────────────────────────────────────────────────────

    // AGGREGATE STATS
    if ($action === 'stats') {
        $stats = NotificationManager::getNotificationStats();
        echo json_encode(['success' => true, 'stats' => $stats]);
        exit;
    }

    // LIST TEMPLATES
    if ($action === 'templates') {
        $filters = [
            'channel' => $data['channel'] ?? ($_GET['channel'] ?? 'all'),
            'category' => $data['category'] ?? ($_GET['category'] ?? 'all'),
            'search' => $data['search'] ?? ($_GET['search'] ?? ''),
        ];
        $templates = NotificationManager::getTemplates($filters);
        echo json_encode(['success' => true, 'templates' => $templates]);
        exit;
    }

    // SAVE / UPDATE TEMPLATE
    if ($action === 'save_template') {
        $saved = NotificationManager::saveTemplate($data);
        if ($saved) {
            echo json_encode(['success' => true, 'message' => 'Template saved successfully']);
        } else {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Template key, title, and content are required (or database unavailable)']);
        }
        exit;
    }

    // DELETE TEMPLATE
    if ($action === 'delete_template') {
        $id = (int)($data['id'] ?? ($_GET['id'] ?? 0));
        $deleted = NotificationManager::deleteTemplate($id);
        if (!$deleted) {
            http_response_code(404);
        }
        echo json_encode(['success' => $deleted, 'message' => $deleted ? 'Template deleted' : 'Template not found or could not be deleted']);
        exit;
    }

    // SEND NOTIFICATION / TEST DISPATCH
    if ($action === 'send_test' || $action === 'dispatch') {
        $channel = trim((string)($data['channel'] ?? 'whatsapp'));
        $recipient = trim((string)($data['recipient'] ?? ''));
        $templateKey = trim((string)($data['template_key'] ?? ($data['content'] ?? '')));
        $variables = is_array($data['variables'] ?? null) ? $data['variables'] : (json_decode($data['variables'] ?? '[]', true) ?: []);
        $options = [
            'subject' => $data['subject'] ?? null,
            'recipient_name' => $data['recipient_name'] ?? null,
            'order_id' => !empty($data['order_id']) ? (int)$data['order_id'] : null,
            'provider' => $data['provider'] ?? null,
            'simulate_fail' => !empty($data['simulate_fail'])
        ];

        if ($recipient === '' || $templateKey === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Recipient and template/content are required']);
            exit;
        }

        $result = NotificationManager::sendNotification($channel, $recipient, $templateKey, $variables, $options);
        if (empty($result['success'])) {
            $st = (string)($result['status'] ?? '');
            http_response_code($st === 'unavailable' ? 503 : 422);
        }
        echo json_encode($result);
        exit;
    }

    // SINGLE MESSAGE RETRY
    if ($action === 'retry') {
        $logId = (int)($data['log_id'] ?? ($_GET['log_id'] ?? 0));
        $result = NotificationManager::retryMessage($logId);
        if (empty($result['success'])) {
            $st = (string)($result['status'] ?? '');
            http_response_code($st === 'not_found' ? 404 : ($st === 'unavailable' ? 503 : 422));
        }
        echo json_encode($result);
        exit;
    }

    // BATCH MESSAGE RETRY
    if ($action === 'batch_retry') {
        $logIds = is_array($data['log_ids'] ?? null) ? $data['log_ids'] : (json_decode($data['log_ids'] ?? '[]', true) ?: []);
        $result = NotificationManager::batchRetry($logIds);
        if (empty($result['success'])) {
            $st = (string)($result['status'] ?? '');
            http_response_code($st === 'unavailable' ? 503 : 422);
        }
        echo json_encode($result);
        exit;
    }

    // DELIVERY LOGS
    if ($action === 'logs') {
        $filters = [
            'channel' => $data['channel'] ?? ($_GET['channel'] ?? 'all'),
            'status' => $data['status'] ?? ($_GET['status'] ?? 'all'),
            'recipient' => $data['recipient'] ?? ($_GET['recipient'] ?? ''),
            'search' => $data['search'] ?? ($_GET['search'] ?? ''),
            'limit' => (int)($data['limit'] ?? ($_GET['limit'] ?? 50)),
            'offset' => (int)($data['offset'] ?? ($_GET['offset'] ?? 0)),
        ];
        $logs = NotificationManager::getLogs($filters);
        echo json_encode(['success' => true, 'logs' => $logs]);
        exit;
    }

    // FAILED MESSAGES (DEAD-LETTER QUEUE)
    if ($action === 'failed') {
        $filters = [
            'channel' => $data['channel'] ?? ($_GET['channel'] ?? 'all'),
            'search' => $data['search'] ?? ($_GET['search'] ?? ''),
            'limit' => (int)($data['limit'] ?? ($_GET['limit'] ?? 50)),
        ];
        $failed = NotificationManager::getFailedMessages($filters);
        echo json_encode(['success' => true, 'failed_messages' => $failed]);
        exit;
    }

    // PROVIDERS (MANDATORY SECRET MASKING)
    if ($action === 'providers') {
        $providers = NotificationManager::getProviders();
        echo json_encode(['success' => true, 'providers' => $providers]);
        exit;
    }

    // TEST PROVIDER CONNECTIVITY
    if ($action === 'test_provider') {
        $providerKey = trim((string)($data['provider_key'] ?? ($_GET['provider_key'] ?? '')));
        if ($providerKey === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Provider key required']);
            exit;
        }
        $result = NotificationManager::testProvider($providerKey);
        if (empty($result['success'])) {
            $st = (string)($result['status'] ?? '');
            http_response_code($st === 'unavailable' ? 503 : 422);
        }
        echo json_encode($result);
        exit;
    }

    // ─────────────────────────────────────────────────────────────
    // 2. EXISTING USER NOTIFICATION ACTIONS (BELL & IN-APP)
    // ─────────────────────────────────────────────────────────────

    // MARK IN-APP NOTIFICATION AS READ
    if ($action === 'mark_read') {
        if (!$hasNotificationsTable) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'notifications_table_missing', 'message' => 'Notifications table is unavailable.']);
            exit;
        }
        $id = (int)($data['id'] ?? ($_GET['id'] ?? 0));
        if ($id > 0) {
            $stmt = $pdo->prepare('UPDATE notifications SET is_read = 1 WHERE id = ?');
            $stmt->execute([$id]);
        } else {
            $pdo->exec('UPDATE notifications SET is_read = 1 WHERE is_read = 0');
        }
        echo json_encode(['success' => true, 'message' => 'Notifications marked as read']);
        exit;
    }

    // CREATE IN-APP NOTIFICATION
    if ($action === 'create') {
        if (!$hasNotificationsTable) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'notifications_table_missing', 'message' => 'Notifications table is unavailable.']);
            exit;
        }
        $title = trim((string)($data['title'] ?? ''));
        $message = trim((string)($data['message'] ?? ''));
        $type = trim((string)($data['type'] ?? 'info'));
        $link = trim((string)($data['link'] ?? ''));
        $userId = !empty($data['user_id']) ? (int)$data['user_id'] : null;
        $customerId = !empty($data['customer_id']) ? (int)$data['customer_id'] : null;

        if ($title === '' || $message === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Title and message are required']);
            exit;
        }

        $now = date('Y-m-d H:i:s');
        $stmt = $pdo->prepare('
            INSERT INTO notifications (user_id, customer_id, type, title, message, link, is_read, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        ');
        $stmt->execute([$userId, $customerId, $type, $title, $message, $link, $now]);
        $notifId = (int)$pdo->lastInsertId();

        echo json_encode([
            'success' => true,
            'notification_id' => $notifId,
            'message' => 'Notification created successfully'
        ]);
        exit;
    }

    // DELETE IN-APP NOTIFICATION
    if ($action === 'delete') {
        if (!$hasNotificationsTable) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'notifications_table_missing', 'message' => 'Notifications table is unavailable.']);
            exit;
        }
        $id = (int)($data['id'] ?? ($_GET['id'] ?? 0));
        if ($id <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Valid notification ID required']);
            exit;
        }
        $stmt = $pdo->prepare('DELETE FROM notifications WHERE id = ?');
        $stmt->execute([$id]);
        if ($stmt->rowCount() <= 0) {
            http_response_code(404);
            echo json_encode(['success' => false, 'error' => 'Notification not found']);
            exit;
        }
        echo json_encode(['success' => true, 'message' => 'Notification deleted']);
        exit;
    }

    // ─────────────────────────────────────────────────────────────
    // 3. DEFAULT GET FEED (BELL / HEADER POLLING)
    // ─────────────────────────────────────────────────────────────
    $limit = isset($_GET['limit']) ? max(1, min(200, (int)$_GET['limit'])) : 20;
    $unreadOnly = !empty($_GET['unread_only']);

    $notifications = [];
    $unreadCount = 0;

    if ($hasNotificationsTable) {
        $whereSql = $unreadOnly ? 'WHERE is_read = 0' : '';
        $stmt = $pdo->query("SELECT * FROM notifications {$whereSql} ORDER BY id DESC LIMIT {$limit}");
        $notifications = $stmt ? ($stmt->fetchAll(\PDO::FETCH_ASSOC) ?: []) : [];

        $cntRow = $pdo->query('SELECT COUNT(*) AS unread FROM notifications WHERE is_read = 0')->fetch(\PDO::FETCH_ASSOC);
        $unreadCount = (int)($cntRow['unread'] ?? 0);
    }

    echo json_encode([
        'success' => true,
        'source_state' => count($notifications) > 0 ? 'REAL_DATA' : 'EMPTY',
        'unread_count' => $unreadCount,
        'notifications' => $notifications
    ], JSON_PRETTY_PRINT);
    exit;

} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'notifications_api');
}
