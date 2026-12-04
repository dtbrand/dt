<?php
/* DT admin access guard (hardened fallback) */
$__dtg1 = __DIR__ . '/../includes/adminguard.php';
$__dtg2 = __DIR__ . '/../../admin/includes/adminguard.php';
$__dtg3 = (isset($_SERVER['DOCUMENT_ROOT']) && $_SERVER['DOCUMENT_ROOT']) ? $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php' : '';
if (is_file($__dtg1)) { require_once $__dtg1; }
elseif (is_file($__dtg2)) { require_once $__dtg2; }
elseif ($__dtg3 && is_file($__dtg3)) { require_once $__dtg3; }

/**
 * campaigns.php - DT Brand's Admin Campaign Management Hub
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../../src/Database.php';
use DTBrand\Database;

$page_title = "Campaign Management Hub";
$active_nav = "marketing";

$campaignsList = [];
$custStats = ['total' => 0, 'wholesale' => 0, 'resellers' => 0];
$campAttributedRevenue = 0.0;
$campAttributedOrders = 0;

$pdoCamp = Database::getConnection();
if ($pdoCamp !== null && !Database::isMockMode()) {
    try {
        $campaignsList = $pdoCamp->query("SELECT * FROM whatsapp_campaigns ORDER BY id DESC LIMIT 50")->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        $custStats['total'] = (int)$pdoCamp->query("SELECT COUNT(*) FROM customers")->fetchColumn();
        $custStats['wholesale'] = (int)$pdoCamp->query("SELECT COUNT(*) FROM customers WHERE type IN ('wholesale','wholesaler')")->fetchColumn();
        $custStats['resellers'] = (int)$pdoCamp->query("SELECT COUNT(*) FROM customers WHERE type = 'reseller'")->fetchColumn();
        $campAttributedOrders = (int)$pdoCamp->query("SELECT COUNT(*) FROM orders WHERE channel IN ('whatsapp','reseller') AND COALESCE(fulfillment_status,'unfulfilled') <> 'cancelled'")->fetchColumn();
        $campAttributedRevenue = (float)$pdoCamp->query("SELECT COALESCE(SUM(total_amount),0) FROM orders WHERE channel IN ('whatsapp','reseller') AND COALESCE(fulfillment_status,'unfulfilled') <> 'cancelled'")->fetchColumn();
    } catch (\Throwable $e) {}
}
$activeCampaignCount = count(array_filter($campaignsList, fn($c) => in_array(strtolower((string)($c['status'] ?? '')), ['active', 'queued', 'sending', 'sent', 'completed'], true)));
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Campaign Management Hub - DT Brand's Admin</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?php echo time(); ?>">
    <style>
        .dt-camp-kpi-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
            gap: 12px;
            margin-bottom: 16px;
        }
        @media (max-width: 768px) {
            .dt-camp-kpi-grid {
                grid-template-columns: 1fr;
            }
        }
        .dt-camp-kpi-card {
            background: #FFFFFF;
            border: 1.5px solid #EAE5D9;
            border-radius: 10px;
            padding: 14px 16px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.03);
        }
        .dt-camp-kpi-label {
            font-size: 0.7rem;
            font-weight: 800;
            color: #78716C;
            text-transform: uppercase;
            letter-spacing: 0.04em;
        }
        .dt-camp-kpi-val {
            font-size: 1.25rem;
            font-weight: 900;
            color: #181512;
            margin-top: 4px;
        }
    </style>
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
                        <span>Campaign Management Hub</span>
                        <span class="adm-badge gold" id="campTotalBadge" style="font-size:0.68rem;"><?= count($campaignsList) ?> Recorded</span>
                    </h1>
                    <p class="adm-page-subtitle" style="margin:4px 0 0 0; color:#64748B; font-size:0.82rem;">Coordinate multi-channel campaigns across WhatsApp Business API, SMS broadcast, and Reseller catalogs.</p>
                </div>
                <div class="adm-page-actions" style="display:flex; gap:8px;">
                    <a href="/admin/marketing/" class="dt-btn dt-btn-pale" style="text-decoration:none; height:32px; font-size:12px; font-weight:700;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-right:4px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>Marketing Hub</a>
                    <button type="button" class="dt-btn dt-btn-gold" style="height:32px; font-size:12px; font-weight:800; display:inline-flex; align-items:center; gap:6px;" onclick="openNewCampaignModal()">
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#111827" stroke-width="2.8"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                        <span>+ Launch Campaign</span>
                    </button>
                </div>
            </div>

            <!-- 4-Card Campaign KPI Ribbon -->
            <div class="dt-camp-kpi-grid">
                <div class="dt-camp-kpi-card">
                    <div class="dt-camp-kpi-label">Registered Audience</div>
                    <div class="dt-camp-kpi-val" id="campReachKpi" style="color:#181512;"><?= number_format($custStats['total']) ?> Contacts</div>
                    <div style="font-size:0.72rem; color:#64748B; margin-top:2px; font-weight:600;"><?= number_format($custStats['wholesale']) ?> Wholesale • <?= number_format($custStats['resellers']) ?> Resellers</div>
                </div>
                <div class="dt-camp-kpi-card">
                    <div class="dt-camp-kpi-label">Broadcast Campaigns</div>
                    <div class="dt-camp-kpi-val" id="campCountKpi" style="color:#15803D;"><?= count($campaignsList) ?> Total</div>
                    <div style="font-size:0.72rem; color:#15803D; margin-top:2px; font-weight:700;"><?= $activeCampaignCount ?> Active / Queued</div>
                </div>
                <div class="dt-camp-kpi-card">
                    <div class="dt-camp-kpi-label">Social &amp; Reseller Orders</div>
                    <div class="dt-camp-kpi-val" id="campRevKpi" style="color:#8A681F;">₹<?= number_format($campAttributedRevenue) ?></div>
                    <div style="font-size:0.72rem; color:#64748B; margin-top:2px;">Across <?= number_format($campAttributedOrders) ?> Order<?= $campAttributedOrders === 1 ? '' : 's' ?></div>
                </div>
                <div class="dt-camp-kpi-card">
                    <div class="dt-camp-kpi-label">Active Queue</div>
                    <div class="dt-camp-kpi-val" id="campActiveKpi" style="color:#181512;"><?= $activeCampaignCount ?> Live</div>
                    <div style="font-size:0.72rem; color:#64748B; margin-top:2px;">WhatsApp CRM Pipeline</div>
                </div>
            </div>

            <!-- Campaigns Table Card -->
            <div class="adm-card">
                <div class="adm-card-head" style="display:flex; justify-content:space-between; align-items:center;">
                    <h3 class="adm-card-title" style="display:flex; align-items:center; gap:8px;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#B8860B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg><span>Marketing Broadcast Campaigns</span></h3>
                    <a href="/admin/whatsapp/broadcast.php" class="dt-btn dt-btn-pale dt-btn-sm" style="text-decoration:none;">Open Broadcast Studio</a>
                </div>
                <div class="adm-table-responsive">
                    <table class="adm-table">
                        <thead>
                            <tr>
                                <th>Campaign Title</th>
                                <th>Channel</th>
                                <th>Audience Segment</th>
                                <th>Recipients</th>
                                <th>Created</th>
                                <th>Status</th>
                                <th style="text-align:right;">Action</th>
                            </tr>
                        </thead>
                        <tbody id="campaignTableBody">
                            <?php if (!empty($campaignsList)): ?>
                                <?php foreach ($campaignsList as $cmp): ?>
                                <?php
                                    $cTitle = htmlspecialchars((string)($cmp['title'] ?? $cmp['name'] ?? ('Campaign #' . ($cmp['id'] ?? ''))), ENT_QUOTES, 'UTF-8');
                                    $cMsg = htmlspecialchars(mb_strimwidth((string)($cmp['message'] ?? ''), 0, 80, '...'), ENT_QUOTES, 'UTF-8');
                                    $cAud = htmlspecialchars(ucwords(str_replace('_', ' ', (string)($cmp['audience'] ?? $cmp['target_audience'] ?? 'all'))), ENT_QUOTES, 'UTF-8');
                                    $cCnt = (int)($cmp['recipients_count'] ?? $cmp['sent_count'] ?? 0);
                                    $cSt = strtolower((string)($cmp['status'] ?? 'queued'));
                                    $cDate = !empty($cmp['created_at']) ? date('d M Y, h:i A', strtotime((string)$cmp['created_at'])) : 'Recorded';
                                ?>
                                <tr>
                                    <td>
                                        <strong><?= $cTitle ?></strong>
                                        <?php if ($cMsg !== ''): ?><div style="font-size:11px; color:#64748B;"><?= $cMsg ?></div><?php endif; ?>
                                    </td>
                                    <td><span class="adm-badge" style="background:#DCFCE7; color:#15803D; font-weight:700;">WhatsApp API</span></td>
                                    <td><?= $cAud ?></td>
                                    <td><strong><?= number_format($cCnt) ?></strong></td>
                                    <td style="font-size:12px; color:#64748B;"><?= $cDate ?></td>
                                    <td><span class="adm-badge <?= $cSt === 'sent' || $cSt === 'completed' ? 'success' : ($cSt === 'failed' ? 'danger' : 'gold') ?>"><?= ucfirst($cSt) ?></span></td>
                                    <td style="text-align:right;">
                                        <a href="/admin/whatsapp/broadcast.php" class="dt-btn dt-btn-pale dt-btn-sm" style="text-decoration:none;">Studio</a>
                                    </td>
                                </tr>
                                <?php endforeach; ?>
                            <?php else: ?>
                                <tr>
                                    <td colspan="7" style="text-align:center; padding:34px 16px; color:#64748B;">No broadcast campaigns launched yet. Click <strong>+ Launch Campaign</strong> above to start a real campaign.</td>
                                </tr>
                            <?php endif; ?>
                        </tbody>
                    </table>
                </div>
            </div>
        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>

<!-- Launch Campaign Modal -->
<div id="newCampaignModal" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:9999; align-items:center; justify-content:center; backdrop-filter:blur(4px);">
    <div style="background:#FFFFFF; border-radius:12px; width:95%; max-width:460px; padding:22px; box-shadow:0 10px 30px rgba(0,0,0,0.25); border:1.5px solid #D4AF37;">
        <h3 style="margin:0 0 14px 0; font-size:1.1rem; font-weight:800; color:#181512; display:flex; align-items:center; gap:8px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#B8860B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg><span>Launch New Marketing Broadcast</span>
        </h3>
        <form onsubmit="handleLaunchCampaign(event)">
            <div style="display:flex; flex-direction:column; gap:12px;">
                <div>
                    <label style="font-size:0.75rem; font-weight:700; color:#181512; display:block; margin-bottom:4px;">Campaign Title *</label>
                    <input type="text" id="campaignTitle" placeholder="e.g. Wedding Season Silk Edit" required style="width:100%; height:36px; border:1.5px solid #EAE5D9; border-radius:6px; padding:0 10px; font-weight:600; box-sizing:border-box;">
                </div>
                <div>
                    <label style="font-size:0.75rem; font-weight:700; color:#181512; display:block; margin-bottom:4px;">Target Audience</label>
                    <select id="campaignAudience" style="width:100%; height:36px; border:1.5px solid #EAE5D9; border-radius:6px; padding:0 8px; font-weight:600;">
                        <option value="all">All Registered Contacts (<?= number_format($custStats['total']) ?>)</option>
                        <option value="wholesale">B2B Wholesale Partners (<?= number_format($custStats['wholesale']) ?>)</option>
                        <option value="resellers">Active Resellers (<?= number_format($custStats['resellers']) ?>)</option>
                    </select>
                </div>
                <div>
                    <label style="font-size:0.75rem; font-weight:700; color:#181512; display:block; margin-bottom:4px;">WhatsApp Message Template</label>
                    <textarea id="campaignMsg" rows="3" style="width:100%; border:1.5px solid #EAE5D9; border-radius:6px; padding:8px 10px; font-weight:600; font-size:12px; box-sizing:border-box; resize:none;">Exclusive Handloom Pure Silk Collection is now LIVE at DT Brand's! Reply 'CATALOG' to receive instant wholesale PDF.</textarea>
                </div>
            </div>
            <div style="margin-top:18px; display:flex; justify-content:flex-end; gap:8px;">
                <button type="button" class="dt-btn dt-btn-pale" onclick="closeNewCampaignModal()">Cancel</button>
                <button type="submit" class="dt-btn dt-btn-emerald" style="display:inline-flex; align-items:center; gap:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg><span>Broadcast Now</span></button>
            </div>
        </form>
    </div>
</div>

<script>
function openNewCampaignModal() {
    const m = document.getElementById('newCampaignModal');
    if (m) m.style.display = 'flex';
}

function closeNewCampaignModal() {
    const m = document.getElementById('newCampaignModal');
    if (m) m.style.display = 'none';
}

function handleLaunchCampaign(e) {
    e.preventDefault();
    const title = document.getElementById('campaignTitle').value.trim();
    const aud = document.getElementById('campaignAudience').value;
    const message = (document.getElementById('campaignMsg').value || '').trim();

    const params = new URLSearchParams();
    params.append('action', 'broadcast');
    params.append('title', title);
    params.append('audience', aud);
    params.append('message', message);

    fetch('/api/whatsapp.php', { method: 'POST', credentials: 'same-origin', body: params })
        .then(res => res.json().catch(() => ({})))
        .then(data => {
            if (data && data.success) {
                closeNewCampaignModal();
                showToastSafe(`Campaign "${title}" queued in database!`, 'success');
                setTimeout(() => window.location.reload(), 650);
            } else {
                showToastSafe((data && (data.error || data.message)) || 'Failed to launch campaign.', 'error');
            }
        })
        .catch(() => {
            showToastSafe('Network error launching campaign.', 'error');
        });
}
</script>
<script>
function showToastSafe(m, type) { if (typeof window.showToast === "function") window.showToast(m, type); else console.warn(m); }
</script>
<script src="/admin/assets/js/admin.js?v=<?php echo time(); ?>"></script>
</body>
</html>
