<?php
/* DT admin access guard */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) { require_once $__dtg; } elseif (is_file(__DIR__ . '/../../includes/adminguard.php')) { require_once __DIR__ . '/../../includes/adminguard.php'; }

/**
 * order-activity.php — Real Audit Trail & Activity History Component
 * DT Brand's & Jai Hanuman Tex
 */
$activities = [];
if (!empty($order) && is_array($order)) {
    $ordStatusLabel = ucwords(str_replace('_', ' ', (string)($order['fulfillment_status'] ?? $order['order_status'] ?? $order['status'] ?? 'unfulfilled')));
    $payStatusLabel = ucwords(str_replace('_', ' ', (string)($order['payment_status'] ?? 'pending')));
    $ordChannelLabel = ucfirst((string)($order['channel'] ?? 'retail'));
    $ordCreated = !empty($order['created_at']) ? date('d M Y, h:i A', strtotime((string)$order['created_at'])) : 'Recorded';
    $ordUpdated = !empty($order['updated_at']) ? date('d M Y, h:i A', strtotime((string)$order['updated_at'])) : $ordCreated;

    if (!empty($order['awb_number'])) {
        $activities[] = [
            'title' => 'Dispatch AWB Assigned: ' . (string)$order['awb_number'],
            'meta' => $ordUpdated . ' • ' . (string)($order['courier_partner'] ?: 'Logistics Partner'),
            'dot' => '#15803D',
        ];
    }
    $activities[] = [
        'title' => 'Fulfillment Status: ' . $ordStatusLabel,
        'meta' => $ordUpdated . ' • Current Order State',
        'dot' => '#8A681F',
    ];
    $activities[] = [
        'title' => 'Payment Status: ' . $payStatusLabel,
        'meta' => (!empty($order['payment_method']) ? strtoupper((string)$order['payment_method']) . ' • ' : '') . $ordCreated,
        'dot' => strtolower((string)($order['payment_status'] ?? '')) === 'paid' ? '#15803D' : '#B45309',
    ];
    $activities[] = [
        'title' => 'Order Placed (' . $ordChannelLabel . ')',
        'meta' => $ordCreated . ' • Customer: ' . (string)($order['customer_name'] ?? 'Buyer'),
        'dot' => '#64748B',
    ];
}
?>
<div class="dt-detail-card">
    <div class="dt-detail-card-head">
        <h3 class="dt-detail-card-title">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#8A681F" stroke-width="2.2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
            <span>Activity History &amp; Audit Trail</span>
        </h3>
    </div>
    <div class="dt-detail-card-body">
        <div class="dt-activity-timeline" id="dtOrderActivityTimeline">
            <?php if (!empty($activities)): ?>
                <?php foreach ($activities as $a): ?>
                <div class="dt-activity-item">
                    <div class="dt-activity-dot" style="background:<?php echo $a['dot']; ?>;"></div>
                    <span class="dt-activity-title"><?php echo htmlspecialchars($a['title']); ?></span>
                    <span class="dt-activity-meta"><?php echo htmlspecialchars($a['meta']); ?></span>
                </div>
                <?php endforeach; ?>
            <?php else: ?>
                <div style="color:#64748B; font-size:12px; padding:8px 0;">Order timeline loads from live database records.</div>
            <?php endif; ?>
        </div>
    </div>
</div>
