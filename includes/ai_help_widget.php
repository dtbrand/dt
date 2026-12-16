<?php
/**
 * includes/ai_help_widget.php — Role-Scoped Storefront Concierge Drawer
 * DT Brand's & Jai Hanuman Tex (U9 / AI-02..AI-04)
 */
if (defined('DT_AI_HELP_MOUNTED')) {
    return;
}
define('DT_AI_HELP_MOUNTED', true);

$dtAiShowWidget = true;
if (class_exists('\DTBrand\ThemeCustomizer')) {
    try {
        $activeTheme = \DTBrand\ThemeCustomizer::getInstance()->getActiveTheme();
        $dtAiShowWidget = !isset($activeTheme['shell_config']['show_ai_help']) || !empty($activeTheme['shell_config']['show_ai_help']);
    } catch (\Throwable $e) {
        $dtAiShowWidget = true;
    }
}
if (!$dtAiShowWidget) {
    return;
}
?>
<style>
.dt-ai-launcher {
    position: fixed; right: 18px; bottom: 82px; z-index: 9980;
    display: inline-flex; align-items: center; gap: 8px; height: 42px; padding: 0 16px;
    border-radius: 999px; border: 1.5px solid #8A681F;
    background: linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%);
    color: #111827; font-family: 'Inter', 'Plus Jakarta Sans', sans-serif;
    font-size: 12.5px; font-weight: 800; cursor: pointer;
    box-shadow: 0 8px 24px rgba(24,21,18,0.22);
}
.dt-ai-drawer {
    position: fixed; right: 18px; bottom: 132px; z-index: 9995;
    width: min(370px, calc(100vw - 24px)); max-height: min(520px, calc(100vh - 160px));
    background: #FFFFFF; border: 1.5px solid #D4AF37; border-radius: 16px;
    box-shadow: 0 20px 50px rgba(17,24,39,0.28); display: none; flex-direction: column; overflow: hidden;
    font-family: 'Inter', 'Plus Jakarta Sans', sans-serif;
}
.dt-ai-drawer.is-open { display: flex; }
.dt-ai-head { background: linear-gradient(135deg, #181512 0%, #2A241E 100%); color: #FAF5E8; padding: 12px 14px; display: flex; justify-content: space-between; align-items: center; }
.dt-ai-msgs { flex: 1; padding: 12px; overflow-y: auto; background: #FAF5E8; display: flex; flex-direction: column; gap: 8px; min-height: 220px; }
.dt-ai-msg { padding: 9px 11px; border-radius: 10px; font-size: 12.5px; line-height: 1.45; max-width: 88%; }
.dt-ai-msg.is-bot { align-self: flex-start; background: #FFFFFF; border: 1px solid #E5DEC9; color: #111827; }
.dt-ai-msg.is-user { align-self: flex-end; background: #181512; color: #FAF5E8; }
.dt-ai-prods { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
.dt-ai-prod-card { display: flex; flex-direction: column; gap: 2px; padding: 7px 9px; background: #FAF5E8; border: 1px solid #D4AF37; border-radius: 8px; text-decoration: none; color: #111827; font-size: 11.5px; }
.dt-ai-handoff-link, .dt-ai-handoff-btn { display: inline-flex; align-items: center; padding: 5px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; text-decoration: none; cursor: pointer; }
.dt-ai-handoff-link { background: #15803D; color: #fff; }
.dt-ai-handoff-btn { background: #FAF5E8; border: 1px solid #8A681F; color: #705114; }
.dt-ai-quick { display: flex; gap: 6px; padding: 6px 10px; overflow-x: auto; background: #fff; border-top: 1px solid #F1ECE0; }
.dt-ai-quick button { flex: 0 0 auto; border: 1px solid #D4AF37; background: #FAF5E8; color: #705114; border-radius: 999px; padding: 4px 9px; font-size: 11px; font-weight: 700; cursor: pointer; }
.dt-ai-form { display: flex; gap: 6px; padding: 10px; background: #fff; border-top: 1px solid #EAE5D9; }
.dt-ai-form input { flex: 1; height: 36px; border: 1px solid #CBD5E1; border-radius: 8px; padding: 0 10px; font-size: 12.5px; }
@media (max-width: 640px) { .dt-ai-launcher { bottom: 76px; right: 12px; } }
</style>

<button type="button" class="dt-ai-launcher" onclick="window.DT_AI_HELP && window.DT_AI_HELP.toggle()" aria-label="Open DT Brands AI Concierge">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
    <span>Help &amp; AI Guide</span>
</button>

<div id="dtAiHelpDrawer" class="dt-ai-drawer" role="dialog" aria-label="DT Brands Assistant">
    <div class="dt-ai-head">
        <div style="display:flex; align-items:center; gap:8px;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="2.2"><path d="M12 2L2 7l10 5 10-5-10-5z"></path><polyline points="2 17 12 22 22 17"></polyline></svg>
            <div>
                <strong style="font-size:13px; display:block;">DT Brand's Concierge Guide</strong>
                <small style="font-size:10.5px; color:#D4AF37;">Verified Catalogue &amp; Policy Assistant</small>
            </div>
        </div>
        <button type="button" onclick="window.DT_AI_HELP && window.DT_AI_HELP.toggle(false)" style="background:none; border:none; color:#FAF5E8; font-size:20px; cursor:pointer;" aria-label="Close Help">&times;</button>
    </div>
    <div id="dtAiHelpMessages" class="dt-ai-msgs">
        <div class="dt-ai-msg is-bot">Namaste! Ask me for sarees by fabric/budget (e.g. "silk saree under &#8377;5000"), shipping/B2B KYC policy, or your signed-in order status.</div>
    </div>
    <div class="dt-ai-quick">
        <button type="button" onclick="window.DT_AI_HELP.askQuick('Silk saree under ₹5000')">Silk &le; &#8377;5000</button>
        <button type="button" onclick="window.DT_AI_HELP.askQuick('Shipping policy')">Shipping</button>
        <button type="button" onclick="window.DT_AI_HELP.askQuick('B2B KYC approval rules')">B2B KYC</button>
        <button type="button" onclick="window.DT_AI_HELP.askQuick('Track my order')">Track Order</button>
    </div>
    <form class="dt-ai-form" onsubmit="return window.DT_AI_HELP && window.DT_AI_HELP.send(event)">
        <input type="text" id="dtAiHelpInput" placeholder="Ask in English or Hinglish..." autocomplete="off">
        <button type="submit" id="dtAiHelpSendBtn" class="dt-btn dt-btn-gold" style="height:36px; padding:0 12px; font-size:12px; font-weight:800;">Send</button>
    </form>
</div>
<script src="/assets/js/ai-help.js?v=<?= @filemtime(__DIR__ . '/../assets/js/ai-help.js') ?: '1.0.0' ?>"></script>
