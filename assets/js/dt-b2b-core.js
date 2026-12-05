(function () {
    'use strict';

    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getCsrfToken() {
        var meta = document.querySelector('meta[name="csrf-token"]');
        if (meta && meta.getAttribute('content')) return meta.getAttribute('content');
        var inp = document.querySelector('input[name="csrf_token"]');
        if (inp && inp.value) return inp.value;
        return window.DT_CSRF_TOKEN || '';
    }

    function getHeaders() {
        var h = { 'Content-Type': 'application/json' };
        var tk = getCsrfToken();
        if (tk) h['X-CSRF-Token'] = tk;
        return h;
    }

    function getEndpoint(channel) {
        if (channel === 'retailer') return '/api/retailer.php';
        if (channel === 'reseller') return '/api/reseller.php';
        return '/api/wholesale.php';
    }

    function renderFullWalletPassbook() {
        var container = document.getElementById('wsFullWalletTxnList');
        if (!container) return;
        var wallet = window.b2bWallet || {};
        var txns = Array.isArray(wallet.transactions) ? wallet.transactions : [];
        if (txns.length === 0) {
            container.innerHTML =
                '<div style="padding:22px 16px;text-align:center;color:#64748B;font-size:0.82rem;">' +
                '<div style="font-weight:700;color:#111827;margin-bottom:4px;">No Passbook Transactions Yet</div>' +
                '<div>Wallet top-ups, approved credits, and payout requests will appear here cleanly.</div>' +
                '</div>';
            return;
        }
        var rows = txns.map(function (t) {
            var type = String(t.transaction_type || t.type || '').toLowerCase();
            var isCredit = type === 'credit' || type === 'topup_credit' || type === 'refund';
            var amt = Number(t.amount || 0);
            var dt = t.created_at ? new Date(t.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Recent';
            var stText = String(t.status || 'completed').toLowerCase();
            var badgeBg = isCredit ? '#DCFCE7' : (stText === 'pending' ? '#FEF3C7' : '#F1F5F9');
            var badgeColor = isCredit ? '#15803D' : (stText === 'pending' ? '#B45309' : '#334155');
            var sign = isCredit ? '+' : '';
            var particulars = t.reference_note || t.description || t.reference || 'Wallet Ledger Entry';
            return '<tr style="border-bottom:1px solid #F1ECE1;">' +
                '<td style="padding:10px 12px;font-size:0.78rem;color:#111827;font-weight:700;">' + esc(particulars) + '<div style="font-size:0.68rem;color:#64748B;font-weight:500;">' + esc(dt) + (t.reference ? ' • Ref: ' + esc(t.reference) : '') + (t.status ? ' • ' + esc(t.status) : '') + '</div></td>' +
                '<td style="padding:10px 12px;text-align:center;"><span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:0.68rem;font-weight:800;text-transform:uppercase;background:' + badgeBg + ';color:' + badgeColor + ';">' + esc(type.replace(/_/g, ' ') || 'entry') + '</span></td>' +
                '<td style="padding:10px 12px;text-align:right;font-size:0.82rem;font-weight:800;color:' + (isCredit ? '#15803D' : '#111827') + ';">' + sign + '₹' + amt.toLocaleString('en-IN') + '</td>' +
            '</tr>';
        }).join('');
        container.innerHTML =
            '<table style="width:100%;border-collapse:collapse;">' +
            '<thead><tr style="background:#FAF8F4;border-bottom:1px solid #EAE5D9;"><th style="padding:8px 12px;text-align:left;font-size:0.68rem;color:#64748B;text-transform:uppercase;">Particulars</th><th style="padding:8px 12px;text-align:center;font-size:0.68rem;color:#64748B;text-transform:uppercase;">Type</th><th style="padding:8px 12px;text-align:right;font-size:0.68rem;color:#64748B;text-transform:uppercase;">Amount</th></tr></thead>' +
            '<tbody>' + rows + '</tbody></table>';
    }

    function renderSavedAddressesGrid(addresses, user) {
        var grid = document.getElementById('wsUserAddressListContainer');
        if (!grid || !Array.isArray(addresses) || addresses.length === 0) return;
        user = user || window.b2bUser || {};
        var gstin = user.gstin || user.gst_number || '';
        var hasBilling = false;
        grid.innerHTML = addresses.map(function (addr) {
            var aId = Number(addr.id || 0);
            var aType = String(addr.address_type || 'shipping').toLowerCase();
            var aDef = Number(addr.is_default || 0) === 1;
            var isBill = !hasBilling && (aType === 'billing' || (aDef && (aType === 'work' || !aType)));
            if (isBill) hasBilling = true;
            var recip = addr.recipient_name || user.companyName || user.name || 'Authorized Buyer';
            var l1 = addr.address_line1 || '';
            var city = addr.city || 'Surat';
            var state = addr.state || 'Gujarat';
            var pin = addr.pincode || '395002';
            var phone = addr.phone || user.phone || '';
            var labelText = isBill ? 'Official Invoicing & GST Billing' : (addr.label || 'Delivery Warehouse');
            var badgeBg = isBill ? '#FAF5E8' : (aDef ? '#DCFCE7' : '#F8FAFC');
            var badgeClr = isBill ? '#8A681F' : (aDef ? '#15803D' : '#475569');
            var badgeBorder = isBill ? '#D4AF37' : (aDef ? '#86EFAC' : '#CBD5E1');
            var gstSuffix = (isBill && gstin) ? ' (GSTIN: <strong>' + esc(gstin) + '</strong>)' : '';

            var buttons = isBill
                ? '<button type="button" class="dt-btn-pale" onclick="openEditMainAddressModal(' + aId + ')" style="font-size:0.72rem;padding:4px 10px;font-weight:700;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg><span>Edit</span></button>'
                : '<button type="button" class="dt-btn-pale" onclick="editUserAddress(' + esc(JSON.stringify(addr)) + ')" style="font-size:0.72rem;padding:4px 10px;font-weight:700;border-radius:6px;cursor:pointer;">Edit</button>' +
                  (!aDef ? '<button type="button" onclick="setUserDefaultShipping(' + aId + ')" class="dt-btn-pale" style="font-size:0.70rem;padding:4px 8px;font-weight:800;color:#15803D;border-color:#86EFAC;background:#F0FDF4;border-radius:6px;cursor:pointer;">Set Default Shipping</button>' : '') +
                  '<button type="button" onclick="deleteUserAddress(' + aId + ')" style="font-size:0.70rem;padding:4px 8px;font-weight:700;color:#DC2626;border:1px solid #FECACA;background:#FEF2F2;border-radius:6px;cursor:pointer;">Delete</button>';

            return '<div style="background:#FFFFFF;border:1.5px solid ' + (isBill || aDef ? '#D4AF37' : '#EAE5D9') + ';border-radius:12px;padding:16px;box-shadow:0 2px 8px rgba(0,0,0,0.03);display:flex;flex-direction:column;justify-content:space-between;">' +
                '<div>' +
                    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">' +
                        '<span style="font-size:0.65rem;font-weight:800;background:' + badgeBg + ';color:' + badgeClr + ';border:1px solid ' + badgeBorder + ';padding:2px 8px;border-radius:6px;text-transform:uppercase;">' + esc(labelText) + (aDef && !isBill ? ' • DEFAULT' : '') + '</span>' +
                        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' + buttons + '</div>' +
                    '</div>' +
                    '<div style="font-weight:800;font-size:0.95rem;color:#111827;margin-bottom:4px;"' + (isBill ? ' id="addrPreviewBillingComp"' : '') + '>' + esc(recip) + '</div>' +
                    '<div style="font-size:0.78rem;color:#475569;line-height:1.45;"' + (isBill ? ' id="addrPreviewBillingFull"' : '') + '>' + esc(l1) + '<br>' + esc(city) + ', ' + esc(state) + ' - ' + esc(pin) + gstSuffix + '</div>' +
                '</div>' +
                '<div style="font-size:0.72rem;color:#64748B;margin-top:10px;padding-top:8px;border-top:1px dashed #EAE5D9;"' + (isBill ? ' id="addrPreviewBillingAttn"' : '') + '>Attn: ' + esc(recip) + (phone ? ' (' + esc(phone) + ')' : '') + '</div>' +
            '</div>';
        }).join('');
    }

    function hydrateDashboard(channel, orders, crmContacts) {
        orders = Array.isArray(orders) ? orders : (Array.isArray(window.b2bOrders) ? window.b2bOrders : []);
        var kpis = window.b2bKpis || {};
        var wallet = window.b2bWallet || {};
        var user = window.b2bUser || {};

        var totalOrders = orders.length || Number(kpis.total_orders || 0);
        var pendingOrders = 0;
        var totalUnits = 0;
        var lifetimeSpend = 0;
        if (orders.length > 0) {
            orders.forEach(function (o) {
                var amt = Number(o.total_amount || o.total || 0);
                lifetimeSpend += amt;
                totalUnits += Number(o.items_count || o.qty || 1);
                var st = String(o.fulfillment_status || o.status || '').toLowerCase();
                if (st === 'pending' || st === 'processing' || st === 'unfulfilled' || st === 'in_transit' || st === 'in transit' || st === 'dispatched' || st === 'shipped') {
                    pendingOrders++;
                }
            });
        } else {
            pendingOrders = Number(kpis.pending_orders || 0);
            totalUnits = Number(kpis.total_units || 0);
            lifetimeSpend = Number(kpis.lifetime_spend || 0);
        }

        var walletBal = Number(wallet.balance || 0);
        var credLim = Number(kpis.credit_limit != null ? kpis.credit_limit : (user.credit_limit || 0));
        var outBal = Number(kpis.outstanding_balance != null ? kpis.outstanding_balance : (user.outstanding_balance || 0));
        var availBal = Math.max(0, credLim - outBal) + walletBal;
        var totalCoins = Math.floor(lifetimeSpend / 100);
        var isSilver = totalOrders >= 50;
        var remaining = Math.max(0, 50 - totalOrders);
        var pct = Math.min(100, Math.round((totalOrders / 50) * 100));

        var el = function (id) { return document.getElementById(id); };
        if (el('wsTierRibbonText')) el('wsTierRibbonText').textContent = isSilver ? 'SILVER VIP' : 'NON VIP';
        if (el('statVal1')) {
            el('statVal1').textContent = channel === 'retailer'
                ? (isSilver ? 'Tier 2 (Silver)' : 'Tier 1 (1–50 Orders)')
                : (isSilver ? 'Tier 2' : 'Tier 1');
        }
        if (el('statPill1')) el('statPill1').textContent = totalOrders + ' / 50 Orders';
        if (el('statVal2')) el('statVal2').textContent = totalOrders.toLocaleString('en-IN');
        if (el('statPill2')) el('statPill2').textContent = pendingOrders + ' In Progress';
        if (el('statVal3')) el('statVal3').innerHTML = totalUnits.toLocaleString('en-IN') + ' <span style="font-size:0.85rem;font-weight:700;color:var(--ws-text-muted);">Pcs</span>';
        if (el('statPill3')) el('statPill3').textContent = channel === 'wholesale' ? 'Consignments' : (totalOrders + ' Consignments');
        if (el('statVal4')) el('statVal4').textContent = '₹' + Math.round(lifetimeSpend).toLocaleString('en-IN');
        if (el('navOrdersCount')) el('navOrdersCount').textContent = String(totalOrders);
        if (channel === 'reseller' && el('navCustomersCount')) {
            var crmList = Array.isArray(crmContacts) ? crmContacts : (Array.isArray(window.resellerCrmContacts) ? window.resellerCrmContacts : []);
            el('navCustomersCount').textContent = String(crmList.length);
        }
        if (el('walletAvailableBalance')) el('walletAvailableBalance').textContent = '₹' + Math.round(availBal).toLocaleString('en-IN');
        if (el('walletTotalCoins')) el('walletTotalCoins').textContent = totalCoins.toLocaleString('en-IN');

        if (el('vipTierOrdersBadge')) el('vipTierOrdersBadge').textContent = totalOrders + ' / 50 Orders Completed';
        if (el('vipTierActiveTitle')) el('vipTierActiveTitle').textContent = isSilver ? 'Tier 2: Silver' : 'Tier 1: Non-VIP';
        if (el('vipTierProgressMsg')) {
            el('vipTierProgressMsg').innerHTML = remaining > 0
                ? 'Complete <strong>' + remaining + ' more ' + (remaining === 1 ? 'order' : 'orders') + '</strong> to automatically unlock <strong>Tier 2: Silver</strong> with an extra margin rebate!'
                : 'Unlocked <strong>Tier 2: Silver</strong> benefits with extra margin rebate!';
        }
        if (el('vipTierProgressBar')) el('vipTierProgressBar').style.width = pct + '%';

        renderFullWalletPassbook();
        renderSavedAddressesGrid(window.b2bAddresses, user);
        if (typeof window.dtInitPersonalLinkWidget === 'function') {
            window.dtInitPersonalLinkWidget(false);
        }
    }

    function renderTickets(tickets, channel) {
        var list = document.getElementById('wsTicketList');
        if (!list) return;
        tickets = Array.isArray(tickets) ? tickets : [];
        if (tickets.length === 0) {
            list.innerHTML =
                '<div style="padding:24px 16px;text-align:center;background:#FAF8F4;border:1.5px dashed #D4AF37;border-radius:12px;color:#64748B;">' +
                '<div style="font-weight:800;color:#111827;font-size:0.9rem;margin-bottom:4px;">No Support Tickets Yet</div>' +
                '<div style="font-size:0.78rem;">Raise a query on the left to connect directly with DT Brand\'s Concierge Desk.</div>' +
                '</div>';
            return;
        }
        list.innerHTML = tickets.map(function (t) {
            var isResolved = String(t.status || '').toLowerCase() === 'resolved';
            var statusColor = isResolved ? '#15803D' : '#D97706';
            var statusBg = isResolved ? 'rgba(21,128,61,0.08)' : 'rgba(217,119,6,0.08)';
            var statusBorder = isResolved ? 'rgba(21,128,61,0.25)' : 'rgba(217,119,6,0.25)';
            var labelCh = channel === 'retailer' ? 'Retailer' : (channel === 'reseller' ? 'Reseller' : 'Wholesale');
            return '<div class="ws-ticket-card">' +
                '<div class="ws-ticket-head">' +
                    '<div style="display:flex;align-items:center;gap:6px;">' +
                        '<strong class="ws-order-id-cell" style="font-size:0.86rem;">Ticket #' + esc(t.id) + '</strong>' +
                        '<span style="font-size:0.70rem;color:var(--ws-text-muted);">• Ref: <strong>' + esc(t.orderId || 'General') + '</strong></span>' +
                    '</div>' +
                    '<span style="font-size:0.70rem;font-weight:800;color:' + statusColor + ';background:' + statusBg + ';border:1px solid ' + statusBorder + ';padding:2px 8px;border-radius:12px;display:inline-flex;align-items:center;">' +
                        (isResolved ? esc(t.status) : '<span class="ws-pulse-dot"></span> ' + esc(t.status || 'In Progress')) +
                    '</span>' +
                '</div>' +
                '<div style="font-size:0.82rem;font-weight:700;color:var(--ws-text-main);margin:4px 0 2px;">' + esc(t.category) + '</div>' +
                '<p style="font-size:0.78rem;color:var(--ws-text-sub);margin:0;line-height:1.4;background:#FAF8F4;padding:8px 10px;border-radius:6px;border:1px solid var(--ws-border);">"' + esc(t.message) + '"</p>' +
                '<div style="font-size:0.72rem;color:var(--ws-text-muted);margin-top:8px;display:flex;justify-content:space-between;align-items:center;">' +
                    '<span>' + esc(t.date || t.created_at || 'Recent') + '</span>' +
                    '<a href="https://api.whatsapp.com/send?phone=917046363528&text=' + encodeURIComponent('Hi, following up on ' + labelCh + ' Ticket #' + (t.id || '')) + '" target="_blank" rel="noopener noreferrer" style="color:#15803D;font-weight:700;text-decoration:none;display:inline-flex;align-items:center;gap:4px;">' +
                        '<span>WhatsApp Followup</span>' +
                    '</a>' +
                '</div>' +
            '</div>';
        }).join('');
    }

    function submitTicket(channel, formData, callbacks) {
        var payload = {
            action: 'create_ticket',
            csrf_token: getCsrfToken(),
            order_id: formData.order_id || 'General',
            category: formData.category || 'General Query',
            message: formData.message || ''
        };
        return fetch(getEndpoint(channel), {
            method: 'POST',
            credentials: 'same-origin',
            headers: getHeaders(),
            body: JSON.stringify(payload)
        })
        .then(function (r) { return r.json(); })
        .then(function (res) {
            if (res && res.success) {
                var list = Array.isArray(res.tickets) ? res.tickets : null;
                if (list) window.b2bTickets = list;
                if (callbacks && typeof callbacks.onSuccess === 'function') callbacks.onSuccess(res);
            } else {
                if (callbacks && typeof callbacks.onError === 'function') {
                    callbacks.onError((res && (res.message || res.error)) || 'Could not create support ticket.');
                }
            }
            return res;
        })
        .catch(function () {
            if (callbacks && typeof callbacks.onError === 'function') {
                callbacks.onError('Network error creating support ticket.');
            }
            return null;
        });
    }

    function submitCreditBoost(channel) {
        return fetch(getEndpoint(channel), {
            method: 'POST',
            credentials: 'same-origin',
            headers: getHeaders(),
            body: JSON.stringify({
                action: 'credit_limit_boost',
                csrf_token: getCsrfToken(),
                order_id: 'CREDIT-BOOST',
                category: 'Credit Limit Boost',
                message: 'Partner requested B2B credit limit review/boost on ' + channel + ' portal.'
            })
        })
        .then(function (r) { return r.json(); })
        .then(function (res) {
            if (res && res.success) {
                if (Array.isArray(res.tickets)) {
                    window.b2bTickets = res.tickets;
                    renderTickets(res.tickets, channel);
                }
                if (typeof window.showWsToast === 'function') {
                    window.showWsToast(res.message || 'Credit Limit Boost Request logged cleanly!', 'success');
                }
            } else if (typeof window.showWsToast === 'function') {
                window.showWsToast((res && (res.message || res.error)) || 'Unable to log credit boost request.', 'error');
            }
            return res;
        })
        .catch(function () {
            if (typeof window.showWsToast === 'function') {
                window.showWsToast('Unable to reach server for credit limit request.', 'error');
            }
            return null;
        });
    }

    window.DT_B2B = {
        renderFullWalletPassbook: renderFullWalletPassbook,
        renderSavedAddressesGrid: renderSavedAddressesGrid,
        hydrateDashboard: hydrateDashboard,
        renderTickets: renderTickets,
        submitTicket: submitTicket,
        submitCreditBoost: submitCreditBoost
    };
})();
