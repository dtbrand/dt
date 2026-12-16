<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * seo-panel.php — Category & Collection Search Engine Optimization Panel Component
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../../../src/Database.php';
require_once __DIR__ . '/../../../src/ProductCatalog.php';

$seoCatsList = \DTBrand\ProductCatalog::getCategories();
$seoCollsList = [];
try {
    $seoCollsList = \DTBrand\Database::query('SELECT id, title, slug FROM curated_collections ORDER BY display_order ASC, id ASC');
} catch (\Throwable $e) {}

$current_seo_tab = basename($_SERVER['SCRIPT_NAME'] ?? 'index.php');
$isEmbeddedView = isset($cat) && is_array($cat);
$defaultRoute = '/';
$seo_cat_name = 'DT Brand\'s Official Store';
$seo_cat_slug = '';
if ($isEmbeddedView) {
    $seo_cat_name = (string)($cat['name'] ?? ($cat_name ?? 'Catalogue Line'));
    $seo_cat_slug = (string)($cat['slug'] ?? 'silk-sarees');
    $defaultRoute = '/shop/' . ltrim($seo_cat_slug, '/');
} elseif ($current_seo_tab === 'category.php' && !empty($seoCatsList)) {
    $seo_cat_name = (string)($seoCatsList[0]['name'] ?? 'Categories');
    $seo_cat_slug = (string)($seoCatsList[0]['slug'] ?? 'silk-sarees');
    $defaultRoute = '/shop/category/' . ltrim($seo_cat_slug, '/');
} elseif ($current_seo_tab === 'collections.php' && !empty($seoCollsList)) {
    $seo_cat_name = (string)($seoCollsList[0]['title'] ?? 'Collections');
    $seo_cat_slug = (string)($seoCollsList[0]['slug'] ?? 'featured');
    $defaultRoute = '/collection/' . ltrim($seo_cat_slug, '/');
} else {
    $defaultRoute = '/';
}

$dbSeo = null;
try {
    $dbSeo = \DTBrand\Database::fetchOne('SELECT * FROM seo_metadata WHERE page_route = ? LIMIT 1', [$defaultRoute]);
} catch (\Throwable $e) {}

$seo_title = ($dbSeo && !empty($dbSeo['meta_title']))
    ? (string)$dbSeo['meta_title']
    : ($defaultRoute === '/' ? "DT Brand's & Jai Hanuman Tex | Surat Direct Wholesale Sarees & Lehengas" : "Pure {$seo_cat_name} Wholesale | DT Brand's Surat");
$seo_desc = ($dbSeo && !empty($dbSeo['meta_description']))
    ? (string)$dbSeo['meta_description']
    : "Buy authentic pure {$seo_cat_name} at direct Surat factory wholesale rates. Certified handloom and luxury weaves with fast depot dispatch.";
$seo_keywords = ($dbSeo && !empty($dbSeo['meta_keywords']))
    ? (string)$dbSeo['meta_keywords']
    : strtolower($seo_cat_name) . " wholesale, surat textile depot, bulk lot price, dt brands surat";
?>
<!-- ══ Smart SEO Suite Sub-Navigation Bar ══ -->
<div class="dt-page-subnav" style="margin-bottom:14px; gap:8px;">
    <a href="/admin/catalogue/seo/index.php" class="dt-subnav-pill <?php echo ($current_seo_tab === 'index.php' && !$isEmbeddedView) ? 'active' : ''; ?>" style="text-decoration:none;">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
        <span>Global &amp; Products SEO</span>
    </a>
    <a href="/admin/catalogue/seo/category.php" class="dt-subnav-pill <?php echo ($current_seo_tab === 'category.php') ? 'active' : ''; ?>" style="text-decoration:none;">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
        <span id="seoCatCountLabel">Categories SEO (<?= count($seoCatsList) ?>)</span>
    </a>
    <a href="/admin/catalogue/seo/collections.php" class="dt-subnav-pill <?php echo ($current_seo_tab === 'collections.php') ? 'active' : ''; ?>" style="text-decoration:none;">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
        <span id="seoCollCountLabel">Collections SEO (<?= count($seoCollsList) ?>)</span>
    </a>
</div>

<div class="dt-cat-card">
    <div class="dt-cat-card-header">
        <h3 class="dt-cat-card-title">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#8A681F" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
            <span>Search Engine Optimization &amp; Google Rich Snippets</span>
        </h3>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            <?php if (!$isEmbeddedView): ?>
                <select id="seoTargetSelect" class="wp-select dt-toolbar-select" style="height:28px; font-size:11.5px; padding:0 8px; border:1px solid #c3c4c7; border-radius:4px;">
                    <?php if ($current_seo_tab === 'category.php'): ?>
                        <?php foreach ($seoCatsList as $sc): ?>
                            <?php $scSlug = (string)($sc['slug'] ?? ''); ?>
                            <option value="/shop/category/<?= htmlspecialchars($scSlug) ?>"><?= htmlspecialchars((string)($sc['name'] ?? 'Category')) ?></option>
                        <?php endforeach; ?>
                    <?php elseif ($current_seo_tab === 'collections.php'): ?>
                        <?php foreach ($seoCollsList as $cl): ?>
                            <?php $clSlug = (string)($cl['slug'] ?? ''); ?>
                            <option value="/collection/<?= htmlspecialchars($clSlug) ?>"><?= htmlspecialchars((string)($cl['title'] ?? 'Collection')) ?></option>
                        <?php endforeach; ?>
                    <?php else: ?>
                        <option value="/">Homepage (/)</option>
                        <option value="/shop">Main Shop Catalog (/shop)</option>
                        <option value="/wholesale">Wholesale Portal (/wholesale)</option>
                    <?php endif; ?>
                </select>
            <?php endif; ?>
            <button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_CATALOGUE.generateAiSeo(document.getElementById('seoTargetSelect')?.selectedOptions?.[0]?.text || '<?php echo addslashes($seo_cat_name); ?>', document.getElementById('seoRouteInput')?.value || '<?php echo addslashes($seo_cat_slug); ?>')" style="height:28px; padding:0 10px; font-size:11px;" title="AI Auto-Craft High Ranking Meta Tags">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#8A681F" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                <span>AI Generate SEO</span>
            </button>
            <button type="button" id="seoSaveBtn" class="dt-btn-action-sm gold" onclick="window.dtSaveSeoSettings(document.getElementById('seoRouteInput')?.value)" style="height:28px; padding:0 12px; font-size:11px;">Save SEO Settings</button>
        </div>
    </div>

    <div style="padding:16px;">
        <input type="hidden" id="seoRouteInput" value="<?php echo htmlspecialchars($defaultRoute); ?>">
        <div class="dt-seo-grid">
            <!-- Inputs -->
            <div>
                <div class="dt-form-group">
                    <label class="dt-form-label" for="seoTitleInput">SEO Title (Title Tag)</label>
                    <input type="text" id="seoTitleInput" class="dt-form-input" value="<?php echo htmlspecialchars($seo_title); ?>" oninput="document.getElementById('serpTitleDisplay').textContent = this.value; document.getElementById('seoTitleCount').textContent = this.value.length + ' / 60';">
                    <div class="dt-char-meter ok">
                        <span>Optimal length: 50–60 characters</span>
                        <span id="seoTitleCount"><?php echo mb_strlen($seo_title); ?> / 60</span>
                    </div>
                </div>

                <div class="dt-form-group">
                    <label class="dt-form-label" for="seoDescInput">Meta Description</label>
                    <textarea id="seoDescInput" class="dt-form-textarea" rows="3" oninput="document.getElementById('serpDescDisplay').textContent = this.value; document.getElementById('seoDescCount').textContent = this.value.length + ' / 160';"><?php echo htmlspecialchars($seo_desc); ?></textarea>
                    <div class="dt-char-meter ok">
                        <span>Optimal length: 140–160 characters</span>
                        <span id="seoDescCount"><?php echo mb_strlen($seo_desc); ?> / 160</span>
                    </div>
                </div>

                <div class="dt-form-group">
                    <label class="dt-form-label" for="seoKeywordsInput">Focus SEO Keywords</label>
                    <input type="text" id="seoKeywordsInput" class="dt-form-input" value="<?php echo htmlspecialchars($seo_keywords); ?>">
                </div>
<script>
window.dtSaveSeoSettings = function(routeSlug) {
    var route = (routeSlug || document.getElementById('seoRouteInput')?.value || '/').trim() || '/';
    var payload = {
        action: 'save_seo',
        page_route: route,
        meta_title: (document.getElementById('seoTitleInput')?.value || '').trim(),
        meta_description: (document.getElementById('seoDescInput')?.value || '').trim(),
        meta_keywords: (document.getElementById('seoKeywordsInput')?.value || '').trim()
    };
    var csrf = window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
    var headers = { 'Content-Type': 'application/json' };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    fetch('/api/content.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: headers,
        body: JSON.stringify(payload)
    })
    .then(async function(r) { return { ok: r.ok, status: r.status, res: await r.json().catch(function() { return {}; }) }; })
    .then(function(out) {
        if (!out.ok || !out.res || !out.res.success) {
            if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast((out.res && (out.res.message || out.res.error)) || 'Failed to save SEO settings.');
            return;
        }
        if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast(out.res.message || 'SEO settings saved!');
    })
    .catch(function() { if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast('Network error saving SEO settings.'); });
};
</script>
            </div>

            <!-- Google SERP Live Snippet Box -->
            <div>
                <label class="dt-form-label">Google Search Result Preview (SERP)</label>
                <div class="dt-serp-preview">
                    <div class="dt-serp-header">
                        <div class="dt-serp-favicon">DT</div>
                        <div class="dt-serp-meta">
                            <div class="dt-serp-sitename">DT Brand's &amp; Jai Hanuman Tex</div>
                            <div class="dt-serp-url" id="serpUrlBreadcrumb"><span id="serpHostOrigin">dtbrands.shop</span> <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle;"><polyline points="9 18 15 12 9 6"></polyline></svg> <span id="serpRoutePath"><?php echo htmlspecialchars(ltrim($defaultRoute, '/') ?: 'home'); ?></span></div>
                        </div>
                    </div>
                    <a href="javascript:void(0)" class="dt-serp-title" id="serpTitleDisplay"><?php echo htmlspecialchars($seo_title); ?></a>
                    <div class="dt-serp-snippet" id="serpDescDisplay">
                        <?php echo htmlspecialchars($seo_desc); ?>
                    </div>
                </div>
            </div>
        </div>
    </div>
</div>
