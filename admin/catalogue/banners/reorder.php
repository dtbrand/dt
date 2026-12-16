<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * banners/reorder.php — Reorder Banners
 * DT Brand's & Jai Hanuman Tex
 */
$page_title = "Reorder Banners";
$active_nav = "catalogue";
$active_subnav = "banners";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Reorder Banners — DT Brand's Catalogue</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/products/assets/css/wordpress-style.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/catalogue/assets/css/catalogue.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/catalogue/assets/css/banners.css?v=<?php echo time(); ?>">
</head>
<body>
<div class="adm-layout">
    <?php include_once __DIR__ . '/../../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../../includes/adminheader.php'; ?>
        <main class="adm-content" style="padding: 14px 18px; width: 100%; max-width: 100%; box-sizing: border-box;">

            <div class="wp-heading-wrap" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                <div>
                    <h1 class="wp-heading-inline" style="font-size:20px; font-weight:800; color:#181512; margin:0;">Reorder Banners</h1>
                    <p style="font-size:12px; color:#64748b; margin:2px 0 0 0;">Control carousel sequence and priority order.</p>
                </div>
                <button type="button" class="dt-btn-action-sm gold" onclick="window.dtSaveBannerOrder()" style="height:30px; padding:0 14px; font-size:11.5px;">Save Order</button>
            </div>
            <script>
            window.dtSaveBannerOrder = function() {
                var ids = Array.from(document.querySelectorAll('#dtBannerGridList .dt-banner-card')).map(function(c) { return Number(c.dataset.bannerId); }).filter(Boolean);
                var csrf = window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
                var headers = { 'Content-Type': 'application/json' };
                if (csrf) headers['X-CSRF-Token'] = csrf;
                fetch('/api/content.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: headers,
                    body: JSON.stringify({ action: 'reorder_banners', order: ids })
                })
                .then(async function(r) { return { ok: r.ok, status: r.status, res: await r.json().catch(function() { return {}; }) }; })
                .then(function(out) {
                    if (!out.ok || !out.res || !out.res.success) {
                        if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast((out.res && (out.res.message || out.res.error)) || 'Failed to save banner sequence.');
                        return;
                    }
                    if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast(out.res.message || 'Banner sequence saved!');
                })
                .catch(function() { if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast('Network error saving banner order.'); });
            };
            </script>

            <?php include_once __DIR__ . '/../components/banner-manager.php'; ?>

        </main>
        <?php include_once __DIR__ . '/../../includes/adminfooter.php'; ?>
    </div>
</div>

<script src="/admin/catalogue/assets/js/catalogue.js?v=<?php echo time(); ?>"></script>
</body>
</html>
