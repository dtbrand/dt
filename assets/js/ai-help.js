/**
 * ai-help.js — Role-Scoped Storefront Concierge & Help Widget
 * DT Brand's & Jai Hanuman Tex (U9 / AI-02..AI-04)
 */
(function () {
    'use strict';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
        });
    }

    function getCsrf() {
        return window.DT_CSRF_TOKEN || document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
    }

    function appendBubble(html, isUser) {
        const box = document.getElementById('dtAiHelpMessages');
        if (!box) return;
        const div = document.createElement('div');
        div.className = 'dt-ai-msg ' + (isUser ? 'is-user' : 'is-bot');
        div.innerHTML = html;
        box.appendChild(div);
        box.scrollTop = box.scrollHeight;
    }

    window.DT_AI_HELP = {
        toggle: function (forceOpen) {
            const drawer = document.getElementById('dtAiHelpDrawer');
            if (!drawer) return;
            const willOpen = typeof forceOpen === 'boolean' ? forceOpen : !drawer.classList.contains('is-open');
            drawer.classList.toggle('is-open', willOpen);
            if (willOpen) {
                const inp = document.getElementById('dtAiHelpInput');
                if (inp) setTimeout(() => inp.focus(), 120);
            }
        },

        askQuick: function (prompt) {
            const inp = document.getElementById('dtAiHelpInput');
            if (inp) inp.value = prompt;
            this.send();
        },

        send: async function (e) {
            if (e) e.preventDefault();
            const inp = document.getElementById('dtAiHelpInput');
            const btn = document.getElementById('dtAiHelpSendBtn');
            const text = (inp && inp.value ? inp.value : '').trim();
            if (!text) return;

            appendBubble(esc(text), true);
            inp.value = '';
            if (btn) btn.disabled = true;

            try {
                const headers = { 'Content-Type': 'application/json' };
                const csrf = getCsrf();
                if (csrf) headers['X-CSRF-Token'] = csrf;
                const res = await fetch('/api/ai.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: headers,
                    body: JSON.stringify({ action: 'help_chat', message: text, channel: 'storefront' }),
                });
                const data = await res.json().catch(() => ({}));
                if (btn) btn.disabled = false;
                if (!res.ok || !data.success) {
                    appendBubble(esc(data.message || 'Unable to process request right now.'), false);
                    return;
                }
                let html = `<div style="white-space:pre-line;">${esc(data.reply || '')}</div>`;
                if (Array.isArray(data.products) && data.products.length > 0) {
                    html += '<div class="dt-ai-prods">';
                    data.products.forEach((p) => {
                        html += `<a class="dt-ai-prod-card" href="${esc(p.url || '/shop.php')}">
                            <strong>${esc(p.title)}</strong>
                            <span>${esc(p.sku)} &bull; &#8377;${Number(p.price || 0).toLocaleString('en-IN')}</span>
                        </a>`;
                    });
                    html += '</div>';
                }
                if (data.handoff_suggested && data.handoff_url) {
                    html += `<div style="margin-top:8px; display:flex; gap:6px; flex-wrap:wrap;">
                        <a href="${esc(data.handoff_url)}" target="_blank" rel="noopener" class="dt-ai-handoff-link">WhatsApp Concierge</a>
                        <button type="button" class="dt-ai-handoff-btn" onclick="window.DT_AI_HELP.escalate('${esc(text).replace(/'/g, '&#39;')}')">Log Support Ticket</button>
                    </div>`;
                }
                appendBubble(html, false);
            } catch {
                if (btn) btn.disabled = false;
                appendBubble('Network error connecting to assistant. Please try again.', false);
            }
        },

        escalate: async function (topic) {
            try {
                const headers = { 'Content-Type': 'application/json' };
                const csrf = getCsrf();
                if (csrf) headers['X-CSRF-Token'] = csrf;
                const res = await fetch('/api/ai.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: headers,
                    body: JSON.stringify({
                        action: 'handoff_ticket',
                        message: topic || 'Need human support assistance',
                    }),
                });
                const data = await res.json().catch(() => ({}));
                appendBubble(esc(data.message || 'Human handoff prepared.'), false);
            } catch {
                appendBubble('Could not log support ticket right now.', false);
            }
        },
    };
})();
