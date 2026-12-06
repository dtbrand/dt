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
        if (!grid || !Array.isArray(addresses)) return;
        user = user || window.b2bUser || {};
        if (addresses.length === 0) {
            grid.innerHTML =
                '<div style="grid-column:1/-1;padding:24px;text-align:center;background:#FAF8F4;border:1.5px dashed #D4AF37;border-radius:12px;color:#64748B;">' +
                '<div style="font-weight:800;color:#111827;font-size:0.92rem;margin-bottom:4px;">No Saved Delivery Addresses Yet</div>' +
                '<div style="font-size:0.78rem;">Click <strong>+ Add Delivery Address</strong> above to save a warehouse or storefront destination.</div>' +
                '</div>';
            return;
        }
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
                : '<button type="button" class="dt-btn-pale" onclick="openEditUserAddressModal(' + esc(JSON.stringify(addr)) + ')" style="font-size:0.72rem;padding:4px 10px;font-weight:700;border-radius:6px;cursor:pointer;">Edit</button>' +
                  (!aDef ? '<button type="button" onclick="setUserDefaultShipping(' + aId + ')" class="dt-btn-pale" style="font-size:0.70rem;padding:4px 8px;font-weight:800;color:#15803D;border-color:#86EFAC;background:#F0FDF4;border-radius:6px;cursor:pointer;">Set Default Shipping</button>' : '') +
                  '<button type="button" onclick="deleteUserAddress(' + aId + ')" style="font-size:0.70rem;padding:4px 8px;font-weight:700;color:#DC2626;border:1px solid #FECACA;background:#FEF2F2;border-radius:6px;cursor:pointer;">Delete</button>';

            return '<div id="wsUserAddrCard-' + aId + '" style="background:#FFFFFF;border:1.5px solid ' + (isBill || aDef ? '#D4AF37' : '#EAE5D9') + ';border-radius:12px;padding:16px;box-shadow:0 2px 8px rgba(0,0,0,0.03);display:flex;flex-direction:column;justify-content:space-between;">' +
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
                totalUnits += Number(o.qty || o.items_count || 1);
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

    var portalSyncFn = null;

    function setPortalSync(fn) {
        portalSyncFn = typeof fn === 'function' ? fn : null;
    }

    function calcRealAnalytics(orders, channel) {
        orders = Array.isArray(orders) ? orders : (Array.isArray(window.b2bOrders) ? window.b2bOrders : []);
        var user = window.b2bUser || {};
        var kpis = window.b2bKpis || {};
        var totalSpend = 0;
        var totalUnits = 0;
        var totalGstRecorded = 0;
        var deliveredCount = 0;
        var inTransitCount = 0;
        var processingCount = 0;
        var cancelledCount = 0;

        var nowMs = Date.now();
        var d30 = 30 * 86400000;
        var spendLast30 = 0;
        var spendPrev30 = 0;
        var todaySpend = 0;
        var todayStr = new Date().toISOString().slice(0, 10);

        var monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        var monthTotals = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        var monthUnits = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        var curYear = new Date().getFullYear();

        var catTotals = {};

        for (var i = 0; i < orders.length; i++) {
            var o = orders[i] || {};
            var amt = Number(o.total_amount != null ? o.total_amount : (o.total || 0));
            var qty = Math.max(1, Number(o.qty != null ? o.qty : (o.items_count || 1)));
            var gst = Number(o.gst_amount != null ? o.gst_amount : (o.tax || 0));
            totalSpend += amt;
            totalUnits += qty;
            totalGstRecorded += gst;

            var st = String(o.status || o.fulfillment_status || '').toLowerCase();
            if (st === 'delivered' || st === 'completed' || st === 'fulfilled') deliveredCount++;
            else if (st === 'in transit' || st === 'in_transit' || st === 'shipped' || st === 'dispatched') inTransitCount++;
            else if (st === 'cancelled' || st === 'canceled' || st === 'refunded') cancelledCount++;
            else processingCount++;

            var rawDt = String(o.created_at || o.date || '');
            var dt = new Date(rawDt.replace(' ', 'T'));
            if (!isNaN(dt.getTime())) {
                var age = nowMs - dt.getTime();
                if (age >= 0 && age <= d30) spendLast30 += amt;
                else if (age > d30 && age <= d30 * 2) spendPrev30 += amt;
                if (dt.toISOString().slice(0, 10) === todayStr) todaySpend += amt;
                if (dt.getFullYear() === curYear) {
                    monthTotals[dt.getMonth()] += amt;
                    monthUnits[dt.getMonth()] += qty;
                }
            }

            var items = Array.isArray(o.items) ? o.items : [];
            if (items.length > 0) {
                var itemSum = items.reduce(function (s, it) {
                    return s + Number(it.total_price != null ? it.total_price : ((Number(it.unit_price || it.price || 0)) * Math.max(1, Number(it.quantity || it.qty || 1))));
                }, 0);
                for (var j = 0; j < items.length; j++) {
                    var it = items[j];
                    var cName = String(it.category || o.category || 'Ethnic Wear').trim() || 'Ethnic Wear';
                    var lineRaw = Number(it.total_price != null ? it.total_price : ((Number(it.unit_price || it.price || 0)) * Math.max(1, Number(it.quantity || it.qty || 1))));
                    var share = itemSum > 0 ? (amt * (lineRaw / itemSum)) : (amt / items.length);
                    catTotals[cName] = (catTotals[cName] || 0) + share;
                }
            } else {
                var fallbackCat = String(o.category || 'Ethnic Wear').trim() || 'Ethnic Wear';
                catTotals[fallbackCat] = (catTotals[fallbackCat] || 0) + amt;
            }
        }

        var avgOrderValue = orders.length > 0 ? Math.round(totalSpend / orders.length) : 0;
        var activeDispatched = deliveredCount + inTransitCount;
        var fulfillmentPct = orders.length > 0 ? Math.round((activeDispatched / orders.length) * 1000) / 10 : 0;

        var growthText = 'No Orders Recorded Yet';
        if (orders.length > 0) {
            if (spendPrev30 > 0) {
                var delta = Math.round(((spendLast30 - spendPrev30) / spendPrev30) * 1000) / 10;
                growthText = (delta >= 0 ? '+' : '') + delta + '% vs Prior 30d';
            } else {
                growthText = orders.length + (orders.length === 1 ? ' Verified Order' : ' Verified Orders');
            }
        }

        var dispatchText = orders.length > 0
            ? (activeDispatched + ' / ' + orders.length + ' Dispatched')
            : 'Awaiting First Order';

        var palette = ['#8A681F', '#D4AF37', '#B45309', '#1E293B', '#0F766E', '#64748B'];
        var catKeys = Object.keys(catTotals).sort(function (a, b) { return catTotals[b] - catTotals[a]; });
        var categories = [];
        if (catKeys.length === 0 || totalSpend <= 0) {
            categories.push({ name: 'No Category Orders Yet', val: 0, pct: 0, color: '#CBD5E1' });
        } else {
            var runningPct = 0;
            for (var cIdx = 0; cIdx < Math.min(catKeys.length, 5); cIdx++) {
                var key = catKeys[cIdx];
                var v = Math.round(catTotals[key]);
                var pct = cIdx === Math.min(catKeys.length, 5) - 1
                    ? Math.max(0, 100 - runningPct)
                    : Math.round((catTotals[key] / totalSpend) * 100);
                runningPct += pct;
                categories.push({
                    name: key,
                    val: v,
                    pct: pct,
                    color: palette[cIdx % palette.length]
                });
            }
        }

        var maxMonth = Math.max.apply(null, monthTotals.concat([0]));
        var monthly = monthLabels.map(function (lbl, idx) {
            var raw = Math.round(monthTotals[idx]);
            return {
                m: lbl,
                raw_val: raw,
                raw_qty: monthUnits[idx],
                val: '₹' + raw.toLocaleString('en-IN'),
                pct: maxMonth > 0 ? Math.round((raw / maxMonth) * 100) : 0
            };
        });

        var commRate = Number(user.commission_rate || kpis.commission_rate || 15) || 15;
        var estimatedEarnings = Math.round(totalSpend * (commRate / 100));

        return {
            totalOrders: orders.length,
            totalSpend: Math.round(totalSpend),
            totalUnits: totalUnits,
            avgOrderValue: avgOrderValue,
            gstInputCredit: Math.round(totalGstRecorded),
            deliveredCount: deliveredCount,
            inTransitCount: inTransitCount,
            processingCount: processingCount,
            cancelledCount: cancelledCount,
            fulfillmentRateText: orders.length > 0 ? (fulfillmentPct.toFixed(1) + '%') : '0.0%',
            growthText: growthText,
            dispatchText: dispatchText,
            todaySpend: Math.round(todaySpend),
            estimatedEarnings: estimatedEarnings,
            commissionRate: commRate,
            categories: categories,
            monthly: monthly,
            channel: channel || 'wholesale'
        };
    }

    function numberToIndianWords(num) {
        var n = Math.round(Number(num || 0));
        if (!n || n <= 0) return 'Zero Rupees Only';
        var ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
            'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
        var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
        function twoDigits(v) {
            if (v < 20) return ones[v];
            return tens[Math.floor(v / 10)] + (v % 10 ? ' ' + ones[v % 10] : '');
        }
        function threeDigits(v) {
            if (v >= 100) return ones[Math.floor(v / 100)] + ' Hundred' + (v % 100 ? ' ' + twoDigits(v % 100) : '');
            return twoDigits(v);
        }
        var crore = Math.floor(n / 10000000);
        n %= 10000000;
        var lakh = Math.floor(n / 100000);
        n %= 100000;
        var thousand = Math.floor(n / 1000);
        var rest = n % 1000;
        var out = [];
        if (crore) out.push(twoDigits(crore) + ' Crore');
        if (lakh) out.push(twoDigits(lakh) + ' Lakh');
        if (thousand) out.push(twoDigits(thousand) + ' Thousand');
        if (rest) out.push(threeDigits(rest));
        return out.join(' ').trim() + ' Rupees Only';
    }

    function openRealInvoiceModal(o, channel) {
        if (!o) return;
        var user = window.b2bUser || {};
        var norm = (window.DT_PDF && typeof window.DT_PDF.normalizeOrder === 'function')
            ? window.DT_PDF.normalizeOrder(o, user)
            : null;
        if (window.DT_PDF) {
            window.DT_PDF.currentOrder = o;
            window.DT_PDF.currentBuyer = user;
        }
        window._dtActiveInvoiceOrder = o;

        var setText = function (id, txt) {
            var el = document.getElementById(id);
            if (el) el.textContent = txt;
        };
        var fmt = function (n) {
            return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        };

        var buyerName = (o.customer_name || user.name || 'Buyer Partner');
        var buyerCompany = (norm ? norm.buyerName : (user.companyName || user.company_name || user.business_name || buyerName));
        var buyerAddr = norm ? norm.buyerAddress : ([user.address, user.city, user.state, user.pincode].filter(Boolean).join(', '));
        var buyerCity = String(o.shipping_city || user.city || 'Surat');
        var buyerState = norm ? norm.buyerState : (user.state || 'Gujarat');
        var buyerPin = String(o.shipping_pincode || user.pincode || '395002');
        var buyerPhone = norm ? norm.buyerPhone : (user.phone || '');
        var buyerGstin = norm ? norm.buyerGstin : (user.gstin || user.gst_number || '');
        var orderNum = norm ? norm.orderNum : String(o.order_number || o.id || '');
        var items = norm ? norm.items : (Array.isArray(o.items) ? o.items : []);
        var subtotal = norm ? norm.subtotal : Number(o.subtotal || o.total || 0);
        var tax = norm ? norm.tax : Number(o.tax || o.gst_amount || 0);
        var shipping = norm ? norm.shipping : Number(o.shipping_fee || 0);
        var discount = norm ? norm.discount : Number(o.discount || 0);
        var total = norm ? norm.total : Number(o.total_amount || o.total || 0);
        var paidAmount = norm ? norm.paidAmount : 0;
        var balanceAmount = norm ? norm.balanceAmount : total;

        setText('invBuyerName', buyerName);
        setText('invBuyerCompany', buyerCompany);
        setText('invBuyerAddress', buyerAddr);
        setText('invBuyerCity', buyerCity);
        setText('invBuyerState', buyerState);
        setText('invBuyerPin', buyerPin);
        setText('invBuyerAltPhone', buyerPhone || 'N/A');
        setText('invBuyerPhone', buyerPhone || 'N/A');
        setText('invBuyerGst', buyerGstin || 'Unregistered / Exempt');
        setText('invBuyerStateCode', buyerState);
        setText('invNum', orderNum);
        setText('invDate', o.date || new Date().toLocaleDateString('en-IN'));
        setText('invPlaceOfSupply', buyerState);
        setText('invShipCompany', buyerCompany);
        setText('invShipAddress', o.shipping_address || user.address || buyerAddr);
        setText('invShipCityPin', buyerCity + ' - ' + buyerPin);
        setText('invShipPhone', buyerPhone || 'N/A');

        var tbody = document.getElementById('invItemsTbody');
        var totalQty = 0;
        var totalGstSum = 0;
        var taxGroups = {};
        if (tbody) {
            tbody.innerHTML = '';
            items.forEach(function (it, i) {
                var iTitle = it.title || it.product_title || it.product_name || 'Garment Lot';
                var iSku = it.sku || '';
                var iHsn = it.hsn || '5407';
                var iQty = Math.max(1, Number(it.qty || it.quantity || 1));
                var iPrice = Number(it.unitPrice != null ? it.unitPrice : (it.unit_price != null ? it.unit_price : (it.price || 0)));
                var iLineTotal = Number(it.totalPrice != null ? it.totalPrice : (it.total_price != null ? it.total_price : (iQty * iPrice)));
                var iGst = (tax > 0 && subtotal > 0) ? Math.round((tax * (iLineTotal / subtotal)) * 100) / 100 : 0;
                totalQty += iQty;
                totalGstSum += iGst;
                if (!taxGroups[iHsn]) taxGroups[iHsn] = { taxable: 0, gst: 0 };
                taxGroups[iHsn].taxable += iLineTotal;
                taxGroups[iHsn].gst += iGst;

                var gstPctStr = tax > 0 && iLineTotal > 0 ? ((iGst / iLineTotal) * 100).toFixed(1) + '%' : 'Incl.';
                var tr = document.createElement('tr');
                tr.innerHTML =
                    '<td style="text-align:center;">' + (i + 1) + '</td>' +
                    '<td><strong>' + esc(iTitle) + '</strong>' + (iSku ? '<br><span style="font-size:0.68rem;color:#64748B;">SKU: ' + esc(iSku) + '</span>' : '') + '</td>' +
                    '<td style="text-align:center;">' + esc(iHsn) + '</td>' +
                    '<td style="text-align:right;">' + iQty + '</td>' +
                    '<td style="text-align:right;">' + fmt(iPrice) + '</td>' +
                    '<td style="text-align:right;">' + fmt(iGst) + ' <span style="font-size:0.68rem;color:#64748B;">(' + gstPctStr + ')</span></td>' +
                    '<td style="text-align:right;font-weight:700;">' + fmt(iLineTotal) + '</td>';
                tbody.appendChild(tr);
            });
        }

        setText('invTableTotalQty', String(totalQty));
        setText('invTableTotalGst', '₹ ' + fmt(tax));
        setText('invTableTotalAmount', '₹ ' + fmt(total));

        var isSameState = buyerState.toLowerCase().indexOf('gujarat') !== -1 || buyerState.toLowerCase().indexOf('24-') !== -1;
        var taxHdr = document.getElementById('invTaxTypeHeader');
        if (taxHdr) taxHdr.textContent = isSameState ? 'CGST + SGST' : 'IGST';

        var taxTbody = document.getElementById('invTaxSummaryTbody');
        if (taxTbody) {
            taxTbody.innerHTML = '';
            var hsns = Object.keys(taxGroups);
            if (hsns.length === 0) hsns = ['5407'];
            hsns.forEach(function (h) {
                var grp = taxGroups[h] || { taxable: subtotal, gst: tax };
                var rPct = grp.taxable > 0 && grp.gst > 0 ? ((grp.gst / grp.taxable) * 100).toFixed(1) + '%' : 'Incl.';
                var row = document.createElement('tr');
                row.innerHTML =
                    '<td style="text-align:left;">' + esc(h) + '</td>' +
                    '<td style="text-align:right;">' + fmt(grp.taxable) + '</td>' +
                    '<td style="text-align:center;">' + rPct + '</td>' +
                    '<td style="text-align:right;">' + fmt(grp.gst) + '</td>' +
                    '<td style="text-align:right;font-weight:700;">' + fmt(grp.gst) + '</td>';
                taxTbody.appendChild(row);
            });
        }

        setText('invTaxableTotalVal', fmt(subtotal));
        setText('invTaxIgstAmt', fmt(tax));
        setText('invTaxGrandTotal', fmt(tax));
        setText('invSubTotalRight', '₹ ' + fmt(subtotal) + (shipping > 0 ? (' (+Ship ₹' + fmt(shipping) + ')') : '') + (discount > 0 ? (' (-Disc ₹' + fmt(discount) + ')') : ''));
        setText('invTotalRight', '₹ ' + fmt(total));
        setText('invAmountInWords', numberToIndianWords(total));
        setText('invReceived', '₹ ' + fmt(paidAmount) + (norm && norm.isPaid ? ' (Paid via ' + norm.paymentMethod + ')' : ' (Unpaid / COD)'));
        setText('invBalance', '₹ ' + fmt(balanceAmount));

        if (typeof window.showModal === 'function') {
            window.showModal('wsBillInvoiceModal');
        } else {
            var ov = document.getElementById('wsBillInvoiceModal');
            if (ov) {
                ov.classList.add('active');
                ov.style.setProperty('display', 'flex', 'important');
                ov.style.setProperty('opacity', '1', 'important');
                ov.style.setProperty('visibility', 'visible', 'important');
                ov.style.setProperty('pointer-events', 'auto', 'important');
                ov.style.setProperty('z-index', '2500000', 'important');
            }
        }
        var invWrap = document.querySelector('#wsBillInvoiceModal .ws-tax-invoice-wrapper');
        if (invWrap) invWrap.scrollTop = 0;
    }

    function exportRealWalletCsv(channel) {
        var wallet = window.b2bWallet || {};
        var kpis = window.b2bKpis || {};
        var user = window.b2bUser || {};
        var txns = Array.isArray(wallet.transactions) ? wallet.transactions : [];
        var bal = Number(wallet.balance || 0);
        var pend = Number(wallet.pending_payout || 0);
        var cred = Number(kpis.credit_limit || user.credit_limit || 0);

        var lines = [
            ['Transaction Ref', 'Date', 'Type', 'Particulars', 'Status', 'Amount (INR)', 'Balance After (INR)'].join(',')
        ];
        if (txns.length === 0) {
            lines.push([
                '"WALLET-SUMMARY"',
                '"' + new Date().toISOString().slice(0, 10) + '"',
                '"SUMMARY"',
                '"Wallet Cash Balance: Rs ' + bal.toFixed(2) + ' | Credit Limit: Rs ' + cred.toFixed(2) + ' | Pending Payout: Rs ' + pend.toFixed(2) + '"',
                '"Active"',
                '"' + bal.toFixed(2) + '"',
                '"' + bal.toFixed(2) + '"'
            ].join(','));
        } else {
            txns.forEach(function (t) {
                var safeCell = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
                lines.push([
                    safeCell(t.reference || ('TXN-' + (t.id || ''))),
                    safeCell(t.created_at || ''),
                    safeCell(String(t.transaction_type || t.type || 'entry').toUpperCase()),
                    safeCell(t.reference_note || t.description || 'Wallet Ledger Entry'),
                    safeCell(t.status || 'completed'),
                    safeCell(Number(t.amount || 0).toFixed(2)),
                    safeCell(Number(t.balance_after || 0).toFixed(2))
                ].join(','));
            });
        }
        var blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'DT_Brands_' + String(channel || 'b2b') + '_Wallet_Statement_' + new Date().toISOString().slice(0, 10) + '.csv';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            if (a.parentNode) a.parentNode.removeChild(a);
            URL.revokeObjectURL(url);
        }, 800);
        if (typeof window.showWsToast === 'function') {
            window.showWsToast('Real database wallet statement exported (' + txns.length + ' ledger entries).', 'success');
        }
    }

    function refreshDashboardLive(channel) {
        channel = channel || (window.location.pathname.indexOf('retailer') !== -1 ? 'retailer'
            : (window.location.pathname.indexOf('reseller') !== -1 ? 'reseller' : 'wholesale'));
        return fetch(getEndpoint(channel) + '?action=get_dashboard&_t=' + Date.now(), {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store'
        })
        .then(function (r) { return r.json(); })
        .then(function (res) {
            if (!res || !res.success) return res;
            if (Array.isArray(res.orders)) window.b2bOrders = res.orders;
            if (res.user) {
                window.b2bUser = Object.assign({}, window.b2bUser || {}, res.user, {
                    companyName: res.user.business_name || res.user.companyName || res.user.name || (window.b2bUser && window.b2bUser.companyName) || '',
                    company_name: res.user.business_name || res.user.company_name || res.user.name || '',
                    gst_number: res.user.gstin || res.user.gst_number || ''
                });
                window.DT_CURRENT_USER = res.user;
                window.DT_LOGGED_USER = res.user;
                window.DT_CUSTOMER_PROFILE = res.user;
                try { localStorage.setItem('dtbrands_user', JSON.stringify(res.user)); } catch (e) {}
            }
            if (res.kpis) window.b2bKpis = Object.assign({}, window.b2bKpis || {}, res.kpis);
            if (res.monthly) window.b2bMonthlyData = res.monthly;
            if (res.wallet) window.b2bWallet = res.wallet;
            if (Array.isArray(res.addresses)) {
                window.b2bAddresses = res.addresses;
                window.DT_SAVED_ADDRESSES = res.addresses;
                var defBill = res.addresses.find(function (a) { return String(a.address_type || '').toLowerCase() === 'billing'; }) || res.addresses[0];
                if (defBill && window.b2bUser) {
                    if (defBill.address_line1) { window.b2bUser.address = defBill.address_line1; window.b2bUser.address_line1 = defBill.address_line1; }
                    if (defBill.city) window.b2bUser.city = defBill.city;
                    if (defBill.state) window.b2bUser.state = defBill.state;
                    if (defBill.pincode) window.b2bUser.pincode = defBill.pincode;
                    if (defBill.recipient_name) { window.b2bUser.companyName = defBill.recipient_name; window.b2bUser.company_name = defBill.recipient_name; }
                }
            }
            if (Array.isArray(res.tickets)) window.b2bTickets = res.tickets;
            if (res.personal_link) {
                window.dtPersonalLink = res.personal_link;
                window.DT_PERSONAL_LINK = res.personal_link;
            }
            if (channel === 'reseller' && Array.isArray(res.crm_customers)) {
                window.resellerCrmContacts = res.crm_customers;
            }

            hydrateDashboard(channel, window.b2bOrders, window.resellerCrmContacts);
            renderTickets(window.b2bTickets, channel);
            if (portalSyncFn) {
                try { portalSyncFn(res); } catch (e) {}
            }
            try {
                window.dispatchEvent(new CustomEvent('dt:dashboard:refreshed', { detail: { channel: channel, data: res } }));
            } catch (e) {}
            return res;
        })
        .catch(function () { return null; });
    }

    function filterOrdersByDate(orders, rangeKey, customStart, customEnd) {
        orders = Array.isArray(orders) ? orders : [];
        if (!rangeKey || rangeKey === 'all' || rangeKey === 'year') {
            if (rangeKey === 'year') {
                var yr = new Date().getFullYear();
                return orders.filter(function (o) {
                    var dt = new Date(String(o.created_at || o.date || '').replace(' ', 'T'));
                    return isNaN(dt.getTime()) || dt.getFullYear() === yr || dt.getFullYear() === yr - 1;
                });
            }
            return orders;
        }
        var now = new Date();
        var startMs = 0;
        var endMs = now.getTime() + 86400000;
        if (rangeKey === 'today') {
            var td = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            startMs = td.getTime();
        } else if (rangeKey === 'week') {
            startMs = now.getTime() - (7 * 86400000);
        } else if (rangeKey === 'month') {
            startMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        } else if (rangeKey === 'last_month') {
            startMs = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
            endMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        } else if (rangeKey === 'custom' && customStart && customEnd) {
            startMs = new Date(customStart + 'T00:00:00').getTime();
            endMs = new Date(customEnd + 'T23:59:59').getTime();
        } else {
            return orders;
        }
        return orders.filter(function (o) {
            var dt = new Date(String(o.created_at || o.date || '').replace(' ', 'T'));
            if (isNaN(dt.getTime())) return true;
            var t = dt.getTime();
            return t >= startMs && t <= endMs;
        });
    }

    function syncCatalogDomIfStale() {
        var prods = Array.isArray(window.allProducts) ? window.allProducts : [];
        if (prods.length === 0) return;
        var validIds = new Set(prods.map(function (p) { return Number(p.id); }));
        var containers = ['wsTrendingSliderTrack', 'wsForYouSliderTrack'];
        var needsRebuild = false;
        containers.forEach(function (cid) {
            var el = document.getElementById(cid);
            if (!el) return;
            var cards = el.querySelectorAll('.product-card[data-product-id], .product-card[data-id]');
            if (cards.length === 0) {
                needsRebuild = true;
                return;
            }
            if (cards.length !== prods.length) {
                needsRebuild = true;
                return;
            }
            for (var i = 0; i < cards.length; i++) {
                var idAttr = Number(cards[i].getAttribute('data-product-id') || cards[i].getAttribute('data-id') || 0);
                if (!validIds.has(idAttr)) {
                    needsRebuild = true;
                    break;
                }
            }
        });
        if (!needsRebuild) return;

        var renderCardHtml = function (p) {
            var pid = Number(p.id || 0);
            var price = Number(p.wholesale_price || p.trade_price || p.price || 0);
            var oldP = Number(p.retail_price || p.old_price || p.mrp || 0);
            var img = p.image || p.primary_image || '/assets/images/placeholder-product.svg';
            var hasPhoto = typeof p.has_photo === 'boolean' ? p.has_photo : Boolean(img && img.indexOf('no-image') === -1 && img.indexOf('placeholder') === -1);
            var title = esc(p.name || p.title || 'Luxury Handloom Lot');
            var cat = esc(p.category || p.category_name || '');
            var color = esc(p.color || '');
            var moqVal = Number(p.moq || p.moq_single || 1);
            var moqTxt = moqVal > 0 ? ('MOQ: ' + moqVal + ' Pcs') : '';
            var badgeRaw = String(p.badge || '').trim();
            var badgeSlug = badgeRaw.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '');
            var badgeHtml = badgeRaw ? ('<span class="card-badge badge-' + esc(badgeSlug) + '">' + esc(badgeRaw) + '</span>') : '';
            var priceHtml = price > 0
                ? ('<span class="card-price">₹' + Math.round(price).toLocaleString('en-IN') + '</span>')
                : '<span class="card-price card-price-ask">Price on request</span>';
            var oldHtml = (price > 0 && oldP > price)
                ? ('<span class="card-old-price">₹' + Math.round(oldP).toLocaleString('en-IN') + '</span>')
                : '';

            return '<article class="product-card" data-product-id="' + pid + '" data-price="' + price + '" role="listitem">' +
                '<div class="card-image-wrap">' +
                    '<a href="/product.php?id=' + pid + '" style="display:block;width:100%;height:100%;">' +
                        '<img src="' + esc(img) + '" alt="' + title + '" class="card-img' + (hasPhoto ? '' : ' card-img-empty') + '" loading="lazy" onerror="this.src=\'/assets/images/placeholder-product.svg\'">' +
                    '</a>' +
                    badgeHtml +
                    '<button type="button" class="card-wishlist-btn" data-id="' + pid + '" onclick="event.stopPropagation();event.preventDefault();toggleWholesaleWishlist(' + pid + ', this)" aria-label="Wishlist ' + title + '" aria-pressed="false">' +
                        '<svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>' +
                    '</button>' +
                    '<button type="button" class="card-mobile-qv-btn quick-view-btn" data-id="' + pid + '" onclick="event.stopPropagation();event.preventDefault();if(typeof window.openQV===\'function\'){window.openQV(' + pid + ');}else{openQuickOrderModal(' + pid + ');}" aria-label="Quick View ' + title + '">' +
                        '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>' +
                    '</button>' +
                    '<div class="card-quick-view" aria-hidden="true">' +
                        '<button type="button" class="quick-view-btn" data-id="' + pid + '" onclick="event.stopPropagation();event.preventDefault();if(typeof window.openQV===\'function\'){window.openQV(' + pid + ');}else{openQuickOrderModal(' + pid + ');}">Quick View</button>' +
                    '</div>' +
                    '<button type="button" class="card-share-btn" data-id="' + pid + '" aria-label="Share ' + title + '" title="Share ' + title + '" onclick="event.stopPropagation();event.preventDefault();if(typeof window.shareProductCard===\'function\'){window.shareProductCard(' + pid + ');}else{shareWholesaleProduct(' + pid + ');}">' +
                        '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>' +
                    '</button>' +
                    (cat ? ('<span class="card-cat-photo-tag">' + cat + '</span>') : '') +
                '</div>' +
                '<div class="card-body">' +
                    '<h2 class="card-name"><a href="/product.php?id=' + pid + '" style="color:inherit;text-decoration:none;">' + title + '</a></h2>' +
                    '<div class="card-info-text-row">' +
                        (color ? ('<span class="card-colors-text">' + color + '</span>') : '') +
                        (moqTxt ? ('<span class="card-sizes-text">' + esc(moqTxt) + '</span>') : '') +
                    '</div>' +
                    '<div class="card-price-row">' +
                        '<div class="card-price-stack">' + priceHtml + oldHtml + '</div>' +
                        '<button type="button" class="card-smart-add-cart-btn" data-id="' + pid + '" onclick="event.stopPropagation();event.preventDefault();directAddWholesaleToCart(' + pid + ', this)" aria-label="Add ' + title + ' to Cart" title="Direct Add to Cart">' +
                            '<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>' +
                        '</button>' +
                    '</div>' +
                '</div>' +
            '</article>';
        };

        var html = prods.map(renderCardHtml).join('');
        containers.forEach(function (cid) {
            var el = document.getElementById(cid);
            if (el) el.innerHTML = html;
        });
    }

    window.DT_B2B = {
        renderFullWalletPassbook: renderFullWalletPassbook,
        renderSavedAddressesGrid: renderSavedAddressesGrid,
        hydrateDashboard: hydrateDashboard,
        renderTickets: renderTickets,
        submitTicket: submitTicket,
        submitCreditBoost: submitCreditBoost,
        calcRealAnalytics: calcRealAnalytics,
        openRealInvoiceModal: openRealInvoiceModal,
        exportRealWalletCsv: exportRealWalletCsv,
        refreshDashboardLive: refreshDashboardLive,
        setPortalSync: setPortalSync,
        filterOrdersByDate: filterOrdersByDate,
        syncCatalogDomIfStale: syncCatalogDomIfStale
    };
})();
