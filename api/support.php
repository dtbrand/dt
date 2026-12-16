<?php
declare(strict_types=1);

/**
 * api/support.php — Admin Customer Support Tickets API
 * DT Brand's & Jai Hanuman Tex (ENT-07 / Customer CRM & AI Handoff Support Desk)
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/_guard.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/AuditManager.php';
require_once __DIR__ . '/_b2b_helpers.php';

use DTBrand\AuditManager;
use DTBrand\Auth;
use DTBrand\Database;

Auth::initSession();
dt_api_require_admin('manage customer support tickets', false);

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$raw = file_get_contents('php://input');
$jsonBody = json_decode((string)$raw, true);
$data = is_array($jsonBody) ? $jsonBody : (!empty($_POST) ? $_POST : $_GET);
$action = strtolower(trim((string)($data['action'] ?? ($_GET['action'] ?? 'list'))));

$writeActions = ['reply', 'update_status', 'delete', 'create'];
if (in_array($action, $writeActions, true)) {
    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'POST required for support ticket mutations.']);
        exit;
    }
    dt_api_require_csrf(null, is_array($jsonBody) ? $jsonBody : null);
}

$pdo = Database::getConnection();
if ($pdo === null || Database::isMockMode()) {
    http_response_code(503);
    echo json_encode([
        'success' => false,
        'source_state' => 'UNAVAILABLE',
        'message' => 'Support ticket database is unavailable.',
    ]);
    exit;
}

dt_b2b_ensure_extra_tables($pdo);
$adminId = (int)($_SESSION['admin_user']['id'] ?? ($_SESSION['admin_id'] ?? 1));
$allowedStatuses = ['In Progress', 'Awaiting Customer', 'Resolved', 'Closed'];

switch ($action) {
    case 'list':
        $filterStatus = trim((string)($_GET['status'] ?? ($data['status'] ?? 'all')));
        $filterChannel = strtolower(trim((string)($_GET['channel'] ?? ($data['channel'] ?? 'all'))));
        $searchQ = strtolower(trim((string)($_GET['q'] ?? ($data['q'] ?? ''))));

        try {
            $stmt = $pdo->query("
                SELECT t.id, t.ticket_code, t.customer_id, t.channel, t.order_number,
                       t.category, t.message, t.status, t.admin_reply, t.created_at, t.updated_at,
                       COALESCE(c.name, 'Storefront Buyer') AS customer_name,
                       COALESCE(c.phone, '') AS customer_phone,
                       COALESCE(c.email, '') AS customer_email,
                       COALESCE(c.type, t.channel) AS customer_type
                FROM support_tickets t
                LEFT JOIN customers c ON c.id = t.customer_id
                ORDER BY t.id DESC
                LIMIT 250
            ");
            $allRows = $stmt ? ($stmt->fetchAll(\PDO::FETCH_ASSOC) ?: []) : [];
        } catch (\Throwable $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Could not load support tickets.']);
            exit;
        }

        $totalCount = count($allRows);
        $openCount = 0;
        $resolvedCount = 0;
        $aiHandoffCount = 0;
        $filtered = [];

        foreach ($allRows as $row) {
            $stLower = strtolower(trim((string)($row['status'] ?? 'In Progress')));
            $chLower = strtolower(trim((string)($row['channel'] ?? 'wholesale')));
            $catLower = strtolower(trim((string)($row['category'] ?? '')));
            if ($stLower === 'resolved' || $stLower === 'closed') {
                $resolvedCount++;
            } else {
                $openCount++;
            }
            if ($chLower === 'storefront' || strpos($catLower, 'ai') !== false || strpos($catLower, 'handoff') !== false) {
                $aiHandoffCount++;
            }

            if ($filterStatus !== '' && strtolower($filterStatus) !== 'all' && $stLower !== strtolower($filterStatus)) {
                continue;
            }
            if ($filterChannel !== '' && $filterChannel !== 'all' && $chLower !== $filterChannel) {
                continue;
            }
            if ($searchQ !== '') {
                $hay = strtolower(implode(' ', [
                    (string)($row['ticket_code'] ?? ''),
                    (string)($row['order_number'] ?? ''),
                    (string)($row['category'] ?? ''),
                    (string)($row['message'] ?? ''),
                    (string)($row['admin_reply'] ?? ''),
                    (string)($row['customer_name'] ?? ''),
                    (string)($row['customer_phone'] ?? ''),
                    (string)($row['customer_email'] ?? ''),
                ]));
                if (strpos($hay, $searchQ) === false) {
                    continue;
                }
            }

            $row['id'] = (int)$row['id'];
            $row['customer_id'] = (int)$row['customer_id'];
            $filtered[] = $row;
        }

        echo json_encode([
            'success' => true,
            'source_state' => $totalCount === 0 ? 'EMPTY' : 'REAL_DATA',
            'tickets' => $filtered,
            'kpis' => [
                'total' => $totalCount,
                'open_count' => $openCount,
                'resolved_count' => $resolvedCount,
                'ai_handoff_count' => $aiHandoffCount,
            ],
        ]);
        break;

    case 'reply':
    case 'update_status':
        $tid = (int)($data['id'] ?? ($data['ticket_id'] ?? 0));
        if ($tid <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid ticket id is required.']);
            exit;
        }

        $chk = $pdo->prepare('SELECT id, ticket_code, customer_id, status, admin_reply FROM support_tickets WHERE id = ? LIMIT 1');
        $chk->execute([$tid]);
        $existing = $chk->fetch(\PDO::FETCH_ASSOC);
        if (!$existing) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Support ticket not found.']);
            exit;
        }

        $replyText = trim((string)($data['admin_reply'] ?? ($data['reply'] ?? '')));
        if ($action === 'reply' && $replyText === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Reply message is required.']);
            exit;
        }

        $requestedStatus = trim((string)($data['status'] ?? ($action === 'reply' ? 'Resolved' : ($existing['status'] ?? 'In Progress'))));
        $nextStatus = in_array($requestedStatus, $allowedStatuses, true)
            ? $requestedStatus
            : ($action === 'reply' ? 'Resolved' : 'In Progress');
        $finalReply = $replyText !== '' ? $replyText : (string)($existing['admin_reply'] ?? '');

        $upd = $pdo->prepare('UPDATE support_tickets SET admin_reply = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
        $upd->execute([$finalReply, $nextStatus, $tid]);

        try {
            AuditManager::getInstance()->log([
                'category' => 'order',
                'action' => 'reply_support_ticket',
                'entity_type' => 'support_tickets',
                'entity_id' => (string)$existing['ticket_code'],
                'admin_id' => $adminId,
                'status' => 'success',
                'old_values' => ['status' => (string)($existing['status'] ?? '')],
                'new_values' => ['status' => $nextStatus],
                'details' => "Status updated to {$nextStatus}",
            ]);
        } catch (\Throwable $e) {
        }

        $refetch = $pdo->prepare("
            SELECT t.*, COALESCE(c.name, 'Storefront Buyer') AS customer_name, COALESCE(c.phone, '') AS customer_phone
            FROM support_tickets t
            LEFT JOIN customers c ON c.id = t.customer_id
            WHERE t.id = ? LIMIT 1
        ");
        $refetch->execute([$tid]);
        $updated = $refetch->fetch(\PDO::FETCH_ASSOC) ?: $existing;
        $updated['id'] = (int)$updated['id'];

        echo json_encode([
            'success' => true,
            'ticket' => $updated,
            'message' => "Ticket {$existing['ticket_code']} updated cleanly ({$nextStatus}).",
        ]);
        break;

    case 'delete':
        $tid = (int)($data['id'] ?? ($data['ticket_id'] ?? 0));
        if ($tid <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid ticket id is required.']);
            exit;
        }

        $chk = $pdo->prepare('SELECT id, ticket_code FROM support_tickets WHERE id = ? LIMIT 1');
        $chk->execute([$tid]);
        $existing = $chk->fetch(\PDO::FETCH_ASSOC);
        if (!$existing) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Support ticket not found.']);
            exit;
        }

        $pdo->prepare('DELETE FROM support_tickets WHERE id = ?')->execute([$tid]);

        try {
            AuditManager::getInstance()->log([
                'category' => 'order',
                'action' => 'delete_support_ticket',
                'entity_type' => 'support_tickets',
                'entity_id' => (string)$existing['ticket_code'],
                'admin_id' => $adminId,
                'status' => 'success',
            ]);
        } catch (\Throwable $e) {
        }

        echo json_encode([
            'success' => true,
            'deleted_id' => $tid,
            'message' => "Support ticket {$existing['ticket_code']} deleted.",
        ]);
        break;

    case 'create':
        $cid = (int)($data['customer_id'] ?? 0);
        $channel = strtolower(trim((string)($data['channel'] ?? 'wholesale'))) ?: 'wholesale';
        $orderNo = trim((string)($data['order_number'] ?? ''));
        $cat = trim((string)($data['category'] ?? 'General Query')) ?: 'General Query';
        $msg = trim((string)($data['message'] ?? ''));
        if ($cid <= 0 || $msg === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid customer_id and ticket message are required.']);
            exit;
        }
        $created = dt_b2b_create_ticket($pdo, $cid, $channel, $orderNo, $cat, $msg);
        if (empty($created['success'])) {
            http_response_code(400);
        } else {
            http_response_code(201);
        }
        echo json_encode($created);
        break;

    default:
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Unknown support action.']);
        break;
}
