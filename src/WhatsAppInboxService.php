<?php
declare(strict_types=1);

namespace DTBrand;

require_once __DIR__ . '/Database.php';
require_once __DIR__ . '/AiManager.php';
require_once __DIR__ . '/AuditManager.php';

use PDO;

/**
 * WhatsAppInboxService — Unified Team Inbox, Opt-In Consent, Webhook Dedup & Bot Lock
 * DT Brand's & Jai Hanuman Tex (U8 / WA-01..WA-12)
 */
class WhatsAppInboxService
{
    public static function normalizePhone(string $raw): string
    {
        $d = preg_replace('/\D/', '', $raw) ?? '';
        if (strlen($d) === 10) {
            return '91' . $d;
        }
        return $d;
    }

    public static function tableExists(?PDO $pdo, string $table): bool
    {
        if ($pdo === null) {
            return false;
        }
        try {
            $driver = strtolower((string)$pdo->getAttribute(PDO::ATTR_DRIVER_NAME));
            if ($driver === 'sqlite') {
                $st = $pdo->prepare("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?");
                $st->execute([$table]);
                return (int)$st->fetchColumn() > 0;
            }
            $st = $pdo->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?');
            $st->execute([$table]);
            return (int)$st->fetchColumn() > 0;
        } catch (\Throwable $e) {
            return false;
        }
    }

    /**
     * Find existing conversation or create a new one, linking any active matching customer record.
     */
    public static function upsertConversation(PDO $pdo, string $rawPhone, array $hints = []): array
    {
        $phone = self::normalizePhone($rawPhone);
        if (strlen($phone) < 10) {
            throw new \InvalidArgumentException('Valid 10+ digit WhatsApp phone number is required.');
        }

        $st = $pdo->prepare('SELECT * FROM wa_conversations WHERE phone = ? LIMIT 1');
        $st->execute([$phone]);
        $conv = $st->fetch(PDO::FETCH_ASSOC);

        $last10 = substr($phone, -10);
        $custRow = null;
        if (self::tableExists($pdo, 'customers')) {
            $cs = $pdo->prepare('SELECT id, name, type, status FROM customers WHERE phone = ? OR phone LIKE ? ORDER BY id DESC LIMIT 1');
            $cs->execute([$phone, '%' . $last10]);
            $custRow = $cs->fetch(PDO::FETCH_ASSOC) ?: null;
        }

        $now = date('Y-m-d H:i:s');
        $nameHint = trim((string)($hints['contact_name'] ?? ''));
        $contactName = $nameHint !== '' ? $nameHint : (string)($custRow['name'] ?? 'WhatsApp Contact');
        $custId = !empty($custRow['id']) ? (int)$custRow['id'] : null;
        $role = strtolower(trim((string)($custRow['type'] ?? ($hints['channel_role'] ?? 'retail'))));
        if (!in_array($role, ['retail', 'customer', 'reseller', 'retailer', 'wholesale'], true)) {
            $role = 'retail';
        }
        if ($custRow && strtolower((string)($custRow['status'] ?? '')) !== 'active') {
            $role = 'retail';
        }

        if ($conv) {
            $updName = ($conv['contact_name'] === 'WhatsApp Contact' && $contactName !== 'WhatsApp Contact') ? $contactName : $conv['contact_name'];
            $updCid = $conv['customer_id'] ?: $custId;
            $pdo->prepare('UPDATE wa_conversations SET customer_id = ?, contact_name = ?, channel_role = ?, updated_at = ? WHERE id = ?')
                ->execute([$updCid, $updName, $role, $now, (int)$conv['id']]);
            $st->execute([$phone]);
            return $st->fetch(PDO::FETCH_ASSOC) ?: $conv;
        }

        $optIn = (string)($hints['opt_in_status'] ?? 'unknown');
        if (!in_array($optIn, ['opted_in', 'opted_out', 'unknown'], true)) {
            $optIn = 'unknown';
        }
        $pdo->prepare('INSERT INTO wa_conversations (phone, customer_id, contact_name, channel_role, status, bot_enabled, opt_in_status, opt_in_source, tags_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$phone, $custId, $contactName, $role, 'open', 1, $optIn, (string)($hints['opt_in_source'] ?? ''), '[]', $now, $now]);
        $st->execute([$phone]);
        return $st->fetch(PDO::FETCH_ASSOC) ?: ['id' => (int)$pdo->lastInsertId(), 'phone' => $phone];
    }

    public static function listConversations(PDO $pdo, array $filters = []): array
    {
        if (!self::tableExists($pdo, 'wa_conversations')) {
            return ['conversations' => [], 'counts' => ['total' => 0, 'open' => 0, 'unread' => 0, 'opted_out' => 0]];
        }
        $status = strtolower(trim((string)($filters['status'] ?? 'all')));
        $q = strtolower(trim((string)($filters['q'] ?? '')));

        $where = [];
        $params = [];
        if (in_array($status, ['open', 'assigned', 'closed'], true)) {
            $where[] = 'LOWER(status) = ?';
            $params[] = $status;
        } elseif ($status === 'unread') {
            $where[] = 'unread_count > 0';
        }
        if ($q !== '') {
            $where[] = "(LOWER(COALESCE(contact_name,'')) LIKE ? OR phone LIKE ? OR LOWER(COALESCE(last_message_preview,'')) LIKE ?)";
            $like = '%' . $q . '%';
            array_push($params, $like, $like, $like);
        }
        $sqlWhere = !empty($where) ? 'WHERE ' . implode(' AND ', $where) : '';
        $st = $pdo->prepare("SELECT * FROM wa_conversations {$sqlWhere} ORDER BY COALESCE(last_message_at, updated_at) DESC, id DESC LIMIT 100");
        $st->execute($params);
        $list = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $countsRow = $pdo->query("SELECT COUNT(*) AS total,
            SUM(CASE WHEN LOWER(status) = 'open' THEN 1 ELSE 0 END) AS open_cnt,
            SUM(CASE WHEN unread_count > 0 THEN 1 ELSE 0 END) AS unread_cnt,
            SUM(CASE WHEN LOWER(opt_in_status) = 'opted_out' THEN 1 ELSE 0 END) AS optout_cnt
            FROM wa_conversations")->fetch(PDO::FETCH_ASSOC) ?: [];

        return [
            'conversations' => $list,
            'counts' => [
                'total' => (int)($countsRow['total'] ?? 0),
                'open' => (int)($countsRow['open_cnt'] ?? 0),
                'unread' => (int)($countsRow['unread_cnt'] ?? 0),
                'opted_out' => (int)($countsRow['optout_cnt'] ?? 0),
            ],
        ];
    }

    public static function getThread(PDO $pdo, int $convId): ?array
    {
        if (!self::tableExists($pdo, 'wa_conversations') || !self::tableExists($pdo, 'wa_messages')) {
            return null;
        }
        $st = $pdo->prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1');
        $st->execute([$convId]);
        $conv = $st->fetch(PDO::FETCH_ASSOC);
        if (!$conv) {
            return null;
        }
        $mst = $pdo->prepare('SELECT * FROM wa_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 200');
        $mst->execute([$convId]);
        $messages = $mst->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $ordersCount = 0;
        if (!empty($conv['customer_id']) && self::tableExists($pdo, 'orders')) {
            $ost = $pdo->prepare('SELECT COUNT(*) FROM orders WHERE customer_id = ?');
            $ost->execute([(int)$conv['customer_id']]);
            $ordersCount = (int)$ost->fetchColumn();
        }
        return [
            'conversation' => $conv,
            'messages' => $messages,
            'customer_orders_count' => $ordersCount,
            'wa_me_link' => 'https://api.whatsapp.com/send?phone=' . $conv['phone'],
        ];
    }

    /**
     * Record verified inbound message with provider_msg_id deduplication and automatic STOP opt-out.
     */
    public static function recordInboundEvent(PDO $pdo, array $event, bool $allowAutoBotReply = true): array
    {
        if (!self::tableExists($pdo, 'wa_conversations') || !self::tableExists($pdo, 'wa_messages')) {
            return ['success' => false, 'reason' => 'inbox_tables_missing'];
        }
        $phone = self::normalizePhone((string)($event['from'] ?? ''));
        $body = trim((string)($event['body'] ?? ''));
        $providerMsgId = trim((string)($event['provider_msg_id'] ?? ''));
        if ($phone === '' || $body === '') {
            return ['success' => false, 'reason' => 'missing_phone_or_body'];
        }

        if ($providerMsgId !== '') {
            $dup = $pdo->prepare('SELECT id FROM wa_messages WHERE provider_msg_id = ? LIMIT 1');
            $dup->execute([$providerMsgId]);
            if ($dup->fetchColumn()) {
                return ['success' => true, 'deduplicated' => true];
            }
        }

        $conv = self::upsertConversation($pdo, $phone, [
            'contact_name' => (string)($event['contact_name'] ?? ''),
            'opt_in_status' => 'opted_in',
            'opt_in_source' => 'inbound_whatsapp',
        ]);
        $convId = (int)$conv['id'];
        $now = date('Y-m-d H:i:s');
        $isStop = (bool)preg_match('/^(stop|unsubscribe|opt[\s_-]?out|cancel messages)$/i', $body);

        $pdo->prepare('INSERT INTO wa_messages (conversation_id, direction, sender_type, body, media_url, media_mime, provider, provider_msg_id, delivery_status, is_ai_generated, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)')
            ->execute([
                $convId,
                'inbound',
                'customer',
                $body,
                (string)($event['media_url'] ?? ''),
                (string)($event['media_mime'] ?? ''),
                (string)($event['provider'] ?? 'whatsapp_cloud'),
                $providerMsgId,
                'received',
                $now,
            ]);

        $preview = mb_substr($body, 0, 220);
        if ($isStop) {
            $pdo->prepare("UPDATE wa_conversations SET opt_in_status = 'opted_out', opt_in_source = 'inbound_stop_keyword', bot_enabled = 0, unread_count = unread_count + 1, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?")
                ->execute([$preview, $now, $now, $convId]);
            return ['success' => true, 'conversation_id' => $convId, 'opted_out' => true, 'bot_replied' => false];
        }

        $pdo->prepare('UPDATE wa_conversations SET unread_count = unread_count + 1, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?')
            ->execute([$preview, $now, $now, $convId]);

        // Only reply via AI bot if bot_enabled=1 AND no human agent claimed/locked the thread
        $botReplied = false;
        $botAllowed = $allowAutoBotReply
            && (int)($conv['bot_enabled'] ?? 1) === 1
            && empty($conv['assigned_admin_id'])
            && strtolower((string)($conv['status'] ?? 'open')) !== 'closed';
        if ($botAllowed) {
            $ai = AiManager::getInstance($pdo);
            if (!$ai->isKillSwitchActive()) {
                $aiRes = $ai->handleStorefrontHelp($body, [
                    'role' => (string)($conv['channel_role'] ?? 'retail'),
                    'customer_id' => (int)($conv['customer_id'] ?? 0),
                    'channel' => 'whatsapp',
                ]);
                if (!empty($aiRes['success']) && !empty($aiRes['reply'])) {
                    self::sendReply($pdo, $convId, (string)$aiRes['reply'], [
                        'sender_type' => 'bot',
                        'is_ai_generated' => true,
                        'wa_config' => $event['wa_config'] ?? [],
                    ]);
                    $botReplied = true;
                }
            }
        }

        return ['success' => true, 'conversation_id' => $convId, 'opted_out' => false, 'bot_replied' => $botReplied];
    }

    /**
     * Update delivery_status monotonically (preventing read -> sent regression on out-of-order callbacks).
     */
    public static function applyStatusCallback(PDO $pdo, string $providerMsgId, string $status, string $errorMsg = ''): bool
    {
        if ($providerMsgId === '' || !self::tableExists($pdo, 'wa_messages')) {
            return false;
        }
        $next = strtolower(trim($status));
        if (!in_array($next, ['queued', 'sent', 'delivered', 'read', 'failed'], true)) {
            return false;
        }
        $st = $pdo->prepare('SELECT id, delivery_status FROM wa_messages WHERE provider_msg_id = ? LIMIT 1');
        $st->execute([$providerMsgId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return false;
        }

        $rank = ['queued' => 1, 'sent' => 2, 'delivered' => 3, 'read' => 4, 'failed' => 99];
        $cur = strtolower((string)($row['delivery_status'] ?? 'queued'));
        if ($cur === 'read' && in_array($next, ['queued', 'sent', 'delivered'], true)) {
            return false; // Prevent out-of-order status regression
        }
        if (($rank[$next] ?? 0) < ($rank[$cur] ?? 0) && $next !== 'failed') {
            return false;
        }

        $pdo->prepare('UPDATE wa_messages SET delivery_status = ?, error_message = ? WHERE id = ?')
            ->execute([$next, $errorMsg, (int)$row['id']]);
        return true;
    }

    public static function sendReply(PDO $pdo, int $convId, string $body, array $opts = []): array
    {
        if (!self::tableExists($pdo, 'wa_conversations') || !self::tableExists($pdo, 'wa_messages')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'Team inbox tables unavailable.'];
        }
        $cleanBody = trim($body);
        if ($cleanBody === '') {
            return ['success' => false, 'status_code' => 400, 'message' => 'Message body is required.'];
        }

        $st = $pdo->prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1');
        $st->execute([$convId]);
        $conv = $st->fetch(PDO::FETCH_ASSOC);
        if (!$conv) {
            return ['success' => false, 'status_code' => 404, 'message' => 'Conversation not found.'];
        }

        $senderType = (string)($opts['sender_type'] ?? 'agent');
        if ($senderType === 'bot' && ((int)($conv['bot_enabled'] ?? 0) === 0 || !empty($conv['assigned_admin_id']))) {
            return ['success' => false, 'status_code' => 409, 'message' => 'Conversation is locked to a human agent; bot reply prevented.'];
        }
        if (strtolower((string)($conv['opt_in_status'] ?? '')) === 'opted_out' && empty($opts['service_override'])) {
            return ['success' => false, 'status_code' => 409, 'error' => 'opted_out_suppressed', 'message' => 'Recipient opted out via STOP. Update opt-in status or confirm essential order service before messaging.'];
        }

        $waCfg = is_array($opts['wa_config'] ?? null) ? $opts['wa_config'] : [];
        $token = trim((string)($waCfg['access_token'] ?? (getenv('WHATSAPP_ACCESS_TOKEN') ?: '')));
        $phoneId = trim((string)($waCfg['phone_number_id'] ?? (getenv('WHATSAPP_PHONE_NUMBER_ID') ?: '')));
        $metaConfigured = ($token !== '' && $phoneId !== '' && stripos($token, 'replace') === false);

        $provider = $metaConfigured ? 'whatsapp_cloud' : 'manual_wa_me';
        $providerMsgId = '';
        $deliveryStatus = 'queued';
        $errMsg = '';

        if ($metaConfigured) {
            $graphUrl = "https://graph.facebook.com/v19.0/{$phoneId}/messages";
            $ch = curl_init($graphUrl);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => json_encode([
                    'messaging_product' => 'whatsapp',
                    'to' => $conv['phone'],
                    'type' => 'text',
                    'text' => ['body' => $cleanBody],
                ], JSON_UNESCAPED_UNICODE),
                CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $token],
                CURLOPT_TIMEOUT => 10,
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_SSL_VERIFYHOST => 2,
            ]);
            $raw = curl_exec($ch);
            $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $cerr = curl_error($ch);
            curl_close($ch);
            $res = json_decode((string)$raw, true);
            if ($raw !== false && $code >= 200 && $code < 300 && !empty($res['messages'][0]['id'])) {
                $providerMsgId = (string)$res['messages'][0]['id'];
                $deliveryStatus = 'sent';
            } else {
                $deliveryStatus = 'failed';
                $errMsg = $cerr !== '' ? $cerr : (string)($res['error']['message'] ?? "Meta Graph HTTP {$code}");
            }
        } else {
            $providerMsgId = 'wam_' . bin2hex(random_bytes(8));
        }

        $now = date('Y-m-d H:i:s');
        $pdo->prepare('INSERT INTO wa_messages (conversation_id, direction, sender_type, sender_id, body, provider, provider_msg_id, delivery_status, is_ai_generated, error_message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([
                $convId,
                'outbound',
                $senderType,
                $opts['sender_id'] ?? null,
                $cleanBody,
                $provider,
                $providerMsgId,
                $deliveryStatus,
                !empty($opts['is_ai_generated']) ? 1 : 0,
                $errMsg,
                $now,
            ]);

        $pdo->prepare('UPDATE wa_conversations SET unread_count = 0, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?')
            ->execute([mb_substr($cleanBody, 0, 220), $now, $now, $convId]);

        return [
            'success' => $deliveryStatus !== 'failed',
            'status_code' => $deliveryStatus === 'failed' ? 502 : 200,
            'conversation_id' => $convId,
            'provider' => $provider,
            'meta_configured' => $metaConfigured,
            'provider_msg_id' => $providerMsgId,
            'delivery_status' => $deliveryStatus,
            'error_message' => $errMsg,
            'wa_me_link' => 'https://api.whatsapp.com/send?phone=' . $conv['phone'] . '&text=' . rawurlencode($cleanBody),
            'message' => $deliveryStatus === 'sent'
                ? 'Sent via Meta WhatsApp Cloud API.'
                : ($deliveryStatus === 'failed'
                    ? "Meta delivery failed ({$errMsg}); logged in thread."
                    : 'Saved to thread & outbox (Meta Cloud API unconfigured — click wa.me link for manual send).'),
        ];
    }

    public static function updateConversation(PDO $pdo, int $convId, array $input, ?int $adminId = null, string $adminName = ''): array
    {
        if (!self::tableExists($pdo, 'wa_conversations')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'Inbox unavailable.'];
        }
        $st = $pdo->prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1');
        $st->execute([$convId]);
        $conv = $st->fetch(PDO::FETCH_ASSOC);
        if (!$conv) {
            return ['success' => false, 'status_code' => 404, 'message' => 'Conversation not found.'];
        }

        $sets = ['updated_at = ?'];
        $vals = [date('Y-m-d H:i:s')];

        if (isset($input['status']) && in_array($input['status'], ['open', 'assigned', 'closed'], true)) {
            $sets[] = 'status = ?';
            $vals[] = $input['status'];
        }
        if (array_key_exists('bot_enabled', $input)) {
            $sets[] = 'bot_enabled = ?';
            $vals[] = !empty($input['bot_enabled']) ? 1 : 0;
        }
        if (!empty($input['claim_human'])) {
            $sets[] = 'assigned_admin_id = ?';
            $vals[] = $adminId;
            $sets[] = 'assigned_admin_name = ?';
            $vals[] = $adminName !== '' ? $adminName : 'Admin Agent';
            $sets[] = "status = 'assigned'";
            $sets[] = 'bot_enabled = 0';
        } elseif (!empty($input['release_to_bot'])) {
            $sets[] = 'assigned_admin_id = NULL';
            $sets[] = "assigned_admin_name = ''";
            $sets[] = "status = 'open'";
            $sets[] = 'bot_enabled = 1';
        }
        if (isset($input['opt_in_status']) && in_array($input['opt_in_status'], ['opted_in', 'opted_out', 'unknown'], true)) {
            $sets[] = 'opt_in_status = ?';
            $vals[] = $input['opt_in_status'];
        }
        if (isset($input['notes'])) {
            $sets[] = 'notes = ?';
            $vals[] = (string)$input['notes'];
        }
        if (!empty($input['mark_read'])) {
            $sets[] = 'unread_count = 0';
        }

        $vals[] = $convId;
        $pdo->prepare('UPDATE wa_conversations SET ' . implode(', ', $sets) . ' WHERE id = ?')->execute($vals);
        $st->execute([$convId]);
        return ['success' => true, 'conversation' => $st->fetch(PDO::FETCH_ASSOC)];
    }

    public static function getOptedOutPhones(PDO $pdo): array
    {
        if (!self::tableExists($pdo, 'wa_conversations')) {
            return [];
        }
        return $pdo->query("SELECT phone FROM wa_conversations WHERE LOWER(opt_in_status) = 'opted_out'")->fetchAll(PDO::FETCH_COLUMN) ?: [];
    }
}
