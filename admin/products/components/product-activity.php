<?php
/* DT admin access guard */ $__dtg = ($_SERVER['DOCUMENT_ROOT'] ?? '') . '/admin/includes/adminguard.php'; if (is_file($__dtg)) { require_once $__dtg; } elseif (is_file(__DIR__ . '/../../includes/adminguard.php')) { require_once __DIR__ . '/../../includes/adminguard.php'; } else { http_response_code(403); exit; }
?>
<?php
/**
 * product-activity.php — Real Product Audit Trail Timeline
 */
$pCreated = !empty($prod['created_at']) ? date('d M Y, h:i A', strtotime((string)$prod['created_at'])) : 'Database Record';
$pUpdated = !empty($prod['updated_at']) ? date('d M Y, h:i A', strtotime((string)$prod['updated_at'])) : $pCreated;
$pStock = isset($prod['stock_qty']) ? (int)$prod['stock_qty'] : 0;
$pSku = htmlspecialchars((string)($prod['sku'] ?? 'SKU'), ENT_QUOTES, 'UTF-8');
?>
<div class="dt-form-section">
    <div class="dt-form-sec-head">
        <h3 class="dt-form-sec-title" style="display:flex; align-items:center; gap:8px;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
            <span>Product Activity &amp; Audit Trail</span>
        </h3>
    </div>
    <div class="dt-form-sec-body">
        <div class="dt-timeline" id="dtProductActivityTimeline">
            <div class="dt-timeline-item">
                <div class="dt-timeline-dot"></div>
                <strong>Current Stock Level: <?php echo number_format($pStock); ?> pcs</strong> (<?php echo $pSku; ?>)
                <div class="dt-timeline-meta">Last synced • <?php echo htmlspecialchars($pUpdated, ENT_QUOTES, 'UTF-8'); ?></div>
            </div>
            <div class="dt-timeline-item">
                <div class="dt-timeline-dot"></div>
                <strong>Product Record Created</strong> in Live Catalog
                <div class="dt-timeline-meta">Recorded • <?php echo htmlspecialchars($pCreated, ENT_QUOTES, 'UTF-8'); ?></div>
            </div>
        </div>
    </div>
</div>
