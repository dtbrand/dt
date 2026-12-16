<?php
/* DT admin access guard */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) { require_once $__dtg; } elseif (is_file(__DIR__ . '/../includes/adminguard.php')) { require_once __DIR__ . '/../includes/adminguard.php'; }

/**
 * low-stock.php - DT Brand's Admin Low Stock & Critical Restock Alarms
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../../src/ProductCatalog.php';
require_once __DIR__ . '/../../src/Database.php';

use DTBrand\ProductCatalog;

$page_title = "Low Stock & Critical Restock Alarms";
$active_nav = "inventory";
$active_subnav = "low-stock";

$allProducts = ProductCatalog::getAll(true);
$lowStockItems = [];
foreach ($allProducts as $p) {
    if ((int)($p['stock_qty'] ?? 0) <= 25) {
        $lowStockItems[] = $p;
    }
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Low Stock &amp; Critical Restock Alarms - DT Brand's Admin</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?php echo time(); ?>">
</head>
<body>
<div class="adm-layout">
    <?php include_once __DIR__ . '/../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../includes/adminheader.php'; ?>
        <main class="adm-content">
            <div class="adm-page-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
                <div class="adm-page-title-group">
                    <h1 class="adm-page-title" style="display:flex; align-items:center; gap:8px; margin:0;">
                        <span>Low Stock &amp; Critical Restock Alarms</span>
                        <span class="adm-badge gold" id="lowStockCountBadge" style="font-size:0.68rem;"><?= count($lowStockItems) ?> SKUs Low</span>
                    </h1>
                    <p class="adm-page-subtitle" style="margin:4px 0 0 0; color:#64748B; font-size:0.82rem;">Items with depot inventory at or below safety threshold (25 units). Record inward depot restock adjustments directly in the inventory ledger.</p>
                </div>
                <div class="adm-page-actions" style="display:flex; gap:8px;">
                    <a href="/admin/inventory/" class="dt-btn dt-btn-pale" style="text-decoration:none; height:32px; font-size:12px; font-weight:700;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-right:4px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>Inventory Depot</a>
                    <button type="button" class="dt-btn dt-btn-gold" style="height:32px; font-size:12px; font-weight:800;" onclick="reorderAllCritical()">
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#111827" stroke-width="2.5"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                        <span style="display:inline-flex;align-items:center;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path></svg><span>Restock All Low (+50 Each)</span></span>
                    </button>
                </div>
            </div>

            <!-- Submodule Navigation -->
            <?php include_once __DIR__ . '/components/nav.php'; ?>

            <!-- Table Card -->
            <div class="adm-card">
                <div class="adm-card-head" style="display:flex; justify-content:space-between; align-items:center;">
                    <h3 class="adm-card-title"><span>Critical Low Stock SKUs</span></h3>
                    <span class="adm-badge" style="background:#FEF2F2; color:#DC2626; border:1px solid #FCA5A5; font-weight:800; font-size:11.5px;">Inward Restock Queue (Safety &le; 25 Units)</span>
                </div>
                <div class="adm-table-responsive">
                    <table class="adm-table">
                        <thead>
                            <tr>
                                <th>SKU &amp; Product Name</th>
                                <th>Category</th>
                                <th>Available Depot Stock</th>
                                <th>Safety Threshold</th>
                                <th>Unit MRP</th>
                                <th style="text-align:right;">Restock Action</th>
                            </tr>
                        </thead>
                        <tbody id="lowStockTableBody">
                            <?php foreach ($lowStockItems as $item): ?>
                                <?php
                                $stock = (int)($item['stock_qty'] ?? 10);
                                $isCritical = $stock <= 10;
                                ?>
                                <tr id="stockRow_<?= $item['id'] ?>">
                                    <td>
                                        <code style="font-size:11.5px; background:#FAF5E8; padding:2px 6px; border-radius:4px; color:#8A681F; font-weight:700; border:1px solid #D4AF37;"><?= htmlspecialchars($item['sku'] ?? 'SKU-' . $item['id']) ?></code>
                                        <div style="font-weight:700; font-size:12.5px; margin-top:3px; color:#181512;"><?= htmlspecialchars($item['title'] ?? 'Textile Saree') ?></div>
                                    </td>
                                    <td><span class="adm-badge gold"><?= htmlspecialchars($item['category'] ?? 'Sarees') ?></span></td>
                                    <td>
                                        <strong style="color:<?= $isCritical ? '#DC2626' : '#B45309' ?>; font-size:13px;" id="stockQtyVal_<?= $item['id'] ?>"><?= $stock ?> units</strong>
                                    </td>
                                    <td><span style="color:#64748B; font-weight:600;">25 units</span></td>
                                    <td>
                                        <span style="display:inline-flex; align-items:center; gap:2px; font-weight:800; color:#181512;">
                                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                                            <span><?= number_format((float)($item['price'] ?? 4490)) ?></span>
                                        </span>
                                    </td>
                                    <td style="text-align:right;">
                                        <button type="button" class="dt-btn dt-btn-gold" style="height:28px; padding:0 12px; font-size:11.5px; font-weight:800;" data-restock-id="<?= (int)$item['id'] ?>" data-restock-qty="50" data-restock-title="<?= htmlspecialchars((string)($item['title'] ?? 'Product'), ENT_QUOTES, 'UTF-8') ?>" onclick="reorderSingleSku(<?= (int)$item['id'] ?>, '<?= htmlspecialchars(addslashes((string)($item['title'] ?? 'Product')), ENT_QUOTES, 'UTF-8') ?>', 50)">
                                            Restock +50 pcs
                                        </button>
                                    </td>
                                </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            </div>
        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>

<script>
function updateLowStockBadge() {
    const badge = document.getElementById('lowStockCountBadge');
    if (!badge) return;
    const lowCount = Array.from(document.querySelectorAll('#lowStockTableBody [id^="stockQtyVal_"]')).filter(el => {
        return (parseInt(el.textContent, 10) || 0) <= 25;
    }).length;
    badge.textContent = `${lowCount} SKUs Low`;
}

async function reorderSingleSku(id, title, qty) {
    const csrfToken = (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') || (document.querySelector('meta[name="csrf-token"]')?.content || '');
    const headers = csrfToken ? { 'X-CSRF-Token': csrfToken } : {};
    const fetcher = window.dtAdminFetch || fetch;

    const params = new URLSearchParams();
    params.append('action', 'adjust_stock');
    params.append('id', String(id));
    params.append('adjustment', String(qty));
    params.append('reason', `Inward depot restock (+${qty} pcs) from low stock queue`);
    params.append('movement_type', 'inward');
    if (csrfToken) params.append('csrf_token', csrfToken);

    try {
        const res = await fetcher('/api/products.php', { method: 'POST', headers, credentials: 'same-origin', body: params });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data || !data.success) {
            if (typeof window.showToast === 'function') {
                window.showToast((data && (data.message || data.error)) || `Could not restock ${title} (HTTP ${res.status}).`, 'error');
            }
            return;
        }
        const el = document.getElementById('stockQtyVal_' + id);
        if (el) {
            const nextVal = data.new_stock !== undefined ? parseInt(data.new_stock, 10) : ((parseInt(el.textContent, 10) || 0) + qty);
            el.textContent = `${nextVal} units`;
            el.style.color = nextVal <= 10 ? '#DC2626' : (nextVal <= 25 ? '#B45309' : '#15803D');
        }
        updateLowStockBadge();
        if (typeof window.showToast === 'function') {
            window.showToast(`Restocked +${qty} pcs for ${title} in inventory ledger.`);
        }
    } catch (_err) {
        if (typeof window.showToast === 'function') {
            window.showToast(`Network error restocking ${title}. Please try again.`, 'error');
        }
    }
}

async function reorderAllCritical() {
    const rows = Array.from(document.querySelectorAll('#lowStockTableBody tr'));
    const restockTargets = rows.map(r => {
        const btn = r.querySelector('button[data-restock-id], button');
        if (!btn) return null;
        if (btn.dataset && btn.dataset.restockId) {
            return {
                id: btn.dataset.restockId,
                qty: parseInt(btn.dataset.restockQty || '50', 10) || 50,
                title: btn.dataset.restockTitle || 'Product'
            };
        }
        const m = (btn.getAttribute('onclick') || '').match(/(?:quickRestock|reorderSingleSku)\((\d+)/);
        if (!m) return null;
        return { id: m[1], qty: 50, title: 'Product' };
    }).filter(Boolean);

    if (restockTargets.length === 0) {
        if (typeof window.showToast === 'function') {
            window.showToast('No low stock items require restocking right now.');
        }
        return;
    }

    const csrfToken = (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') || (document.querySelector('meta[name="csrf-token"]')?.content || '');
    const headers = csrfToken ? { 'X-CSRF-Token': csrfToken } : {};
    const fetcher = window.dtAdminFetch || fetch;
    let succeeded = 0;
    let failed = 0;

    for (const item of restockTargets) {
        try {
            const params = new URLSearchParams();
            params.append('action', 'adjust_stock');
            params.append('id', String(item.id));
            params.append('adjustment', String(item.qty));
            params.append('reason', 'Bulk inward restock adjustment');
            params.append('movement_type', 'inward');
            if (csrfToken) params.append('csrf_token', csrfToken);

            const res = await fetcher('/api/products.php', { method: 'POST', headers, body: params, credentials: 'same-origin' });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data && data.success) {
                succeeded++;
                const el = document.getElementById('stockQtyVal_' + item.id);
                if (el) {
                    const nextVal = data.new_stock !== undefined ? parseInt(data.new_stock, 10) : ((parseInt(el.textContent, 10) || 0) + item.qty);
                    el.textContent = `${nextVal} units`;
                    el.style.color = nextVal <= 10 ? '#DC2626' : (nextVal <= 25 ? '#B45309' : '#15803D');
                }
            } else {
                failed++;
            }
        } catch (_e) {
            failed++;
        }
    }

    updateLowStockBadge();
    if (typeof window.showToast === 'function') {
        if (failed === 0 && succeeded > 0) {
            window.showToast(`Successfully restocked all ${succeeded} low stock item(s) in database.`);
        } else {
            window.showToast(`Restock completed: ${succeeded} succeeded, ${failed} failed.`, 'error');
        }
    }
}
</script>
<script src="/admin/assets/js/admin.js?v=<?php echo time(); ?>"></script>
</body>
</html>
