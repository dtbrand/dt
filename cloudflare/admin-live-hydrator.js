/**
 * DT Brand's & Jai Hanuman Tex — Cloudflare Edge Live D1 Hydrator
 *
 * Keeps every static-exported admin module (settings, products, categories,
 * brands, attributes, orders, order view/invoice/packing-slip/shipping-label,
 * customers pending/dossier/edit, coupons, inventory, users, and cloud media)
 * synchronized with live Cloudflare D1 SQL & KV storage on page load/reload.
 */
(function () {
    'use strict';

    var path = window.location.pathname || '';
    if (!path.startsWith('/admin') || path.indexOf('/admin/login') === 0) return;

    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function escJs(v) {
        return String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    }

    function inr(n) {
        return Math.round(Number(n || 0)).toLocaleString('en-IN');
    }

    var RUPEE_SVG =
        '<svg class="dt-rupee-svg" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1.5px; display:inline-block;"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>';

    function qParam(name) {
        try {
            return (new URLSearchParams(window.location.search).get(name) || '').trim();
        } catch (e) {
            return '';
        }
    }

    function apiJson(url) {
        return fetch(url, { credentials: 'same-origin' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        });
    }

    /* ── 1. Settings Pages (#dtSet-*) & Payment Gateways ── */
    function hydrateSettings() {
        if (path.indexOf('/admin/settings/payment') !== -1) {
            apiJson('/api/payment/config.php?admin=1')
                .then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.gateways)) return;
                    data.gateways.forEach(function (gw) {
                        var keys = [gw.gateway_key];
                        if (gw.raw_gateway_key && keys.indexOf(gw.raw_gateway_key) === -1) keys.push(gw.raw_gateway_key);
                        if (gw.gateway_key === 'upi_direct') keys.push('direct_upi');
                        if (gw.gateway_key === 'direct_upi') keys.push('upi_direct');

                        var form = null;
                        for (var i = 0; i < keys.length; i++) {
                            form = document.getElementById('form-' + keys[i]);
                            if (form) break;
                        }
                        if (!form) return;

                        var activeEl = form.querySelector('input[name="is_active"]');
                        if (activeEl) activeEl.checked = Number(gw.is_active || 0) === 1;

                        var modeEl = form.querySelector('select[name="is_test_mode"]');
                        if (modeEl) modeEl.value = String(Number(gw.is_test_mode || 0));

                        var recEl = form.querySelector('input[name="is_recommended"]');
                        if (recEl) recEl.checked = Number(gw.is_recommended || 0) === 1;

                        var cfg = gw.config && typeof gw.config === 'object' ? gw.config : {};
                        Object.keys(cfg).forEach(function (k) {
                            var inp = form.querySelector('[name="config[' + k + ']"]');
                            if (!inp) return;
                            if (inp.type === 'checkbox') {
                                inp.checked = Number(cfg[k] || 0) === 1 || cfg[k] === true;
                            } else if (cfg[k] !== undefined && cfg[k] !== null) {
                                inp.value = String(cfg[k]);
                            }
                        });
                    });
                })
                .catch(function () {});
            return;
        }

        if (path.indexOf('/admin/settings') === 0) {
            apiJson('/api/settings.php')
                .then(function (data) {
                    if (!data || !data.success || !data.values) return;
                    var vals = Object.assign({}, data.values);
                    var aliases = {
                        site_name: 'store_title',
                        whatsapp_number: 'support_phone',
                        address: 'warehouse_address',
                        gstin: 'company_gstin',
                    };
                    Object.keys(aliases).forEach(function (src) {
                        var dst = aliases[src];
                        if (vals[src] !== undefined && vals[dst] === undefined) vals[dst] = vals[src];
                    });
                    Object.keys(vals).forEach(function (k) {
                        var el = document.getElementById('dtSet-' + k);
                        if (!el) return;
                        if (el.type === 'checkbox') {
                            el.checked = String(vals[k]) === '1' || String(vals[k]) === 'true';
                        } else {
                            el.value = String(vals[k] == null ? '' : vals[k]);
                        }
                    });
                })
                .catch(function () {});
        }
    }

    /* ── 2. Products Catalog List & KPIs (/admin/products/) ── */
    function hydrateProductsList() {
        var tbody = document.getElementById('wpProductsTableBody');
        if (!tbody) return;

        apiJson('/api/products.php?include_drafts=1')
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.products)) return;
                var list = data.products;
                window.DT_GLOBAL_PRODS = list;

                var totalCount = list.length;
                var pubCount = 0;
                var draftCount = 0;
                var featCount = 0;
                var lowCount = 0;
                var outCount = 0;
                var catsSet = new Set();

                var rowsHtml = list
                    .map(function (p) {
                        var qty = Number(p.stock_qty || 0);
                        var isOut = qty <= 0 || String(p.status) === 'out_of_stock';
                        var isLow = !isOut && qty <= 15;
                        var isDraft = String(p.status) === 'draft';
                        var isFeat = Boolean(p.is_featured || Number(p.rating || 0) >= 4.9);

                        if (!isDraft) pubCount++;
                        else draftCount++;
                        if (isFeat) featCount++;
                        if (isOut) outCount++;
                        else if (isLow) lowCount++;

                        var catName = p.category_name || p.category || 'Silk Sarees';
                        var brandName = p.brand || "DT Brand's";
                        catsSet.add(catName);

                        var rp = Number(p.retail_price || p.price || 0);
                        var wp = Number(p.wholesale_price || Math.round(rp * 0.45));
                        var resPrice = Number(p.reseller_price || Math.round(rp * 0.65));
                        var mrp = Number(p.mrp || rp);
                        var stockAttr = isOut ? 'Out of stock' : isLow ? 'Low stock' : 'In stock';
                        var statusLabel = isDraft ? 'Draft' : isFeat ? 'Featured' : 'Published';
                        var rowId = 'row-prod-' + p.id;
                        var img = p.primary_image || p.image || '/assets/images/product1.png';

                        var stockBadge = isOut
                            ? '<span style="color:#DC2626; font-weight:700;">Out of stock</span> <span style="color:#64748B;">(0)</span>'
                            : isLow
                                ? '<span style="color:#B45309; font-weight:700;">Low stock</span> <span style="color:#64748B;">(' + qty + ')</span>'
                                : '<span style="color:#15803D; font-weight:700;">In stock</span> <span style="color:#64748B;">(' + qty + ')</span>';

                        return (
                            '<tr id="' + esc(rowId) + '" data-cat="' + esc(catName) + '" data-brand="' + esc(brandName) +
                            '" data-stock="' + esc(stockAttr) + '" data-status="' + esc(statusLabel) +
                            '" data-featured="' + (isFeat ? '1' : '0') + '" style="border-bottom:1px solid #f0f0f1; transition:background 0.15s;"' +
                            ' onmouseover="this.style.background=\'#FDFBF7\'" onmouseout="this.style.background=\'transparent\'">' +
                            '<td style="text-align:center; padding:10px 8px;"><input type="checkbox" class="wp-row-check" value="' + Number(p.id) + '" style="cursor:pointer; width:14px; height:14px;"></td>' +
                            '<td style="padding:10px 6px;"><img src="' + esc(img) + '" onerror="this.src=\'/assets/images/product1.png\'" alt="" style="width:42px; height:42px; object-fit:cover; border-radius:4px; border:1px solid #E2DFD7;"></td>' +
                            '<td style="padding:10px 10px;">' +
                            '  <strong style="font-size:12.5px; color:#111827; display:block;"><a href="/admin/products/edit.php?id=' + Number(p.id) + '" style="color:#111827; text-decoration:none;">' + esc(p.title) + '</a>' +
                            (isDraft ? ' <span class="adm-badge warning" style="font-size:9.5px; margin-left:4px;">Draft</span>' : '') + '</strong>' +
                            '  <div class="row-actions" style="font-size:11px; margin-top:4px; display:flex; gap:6px; flex-wrap:wrap;">' +
                            '    <span style="color:#64748B;">ID: ' + Number(p.id) + '</span> | ' +
                            '    <a href="/admin/products/edit.php?id=' + Number(p.id) + '" style="color:#1D4ED8; font-weight:600;">Edit</a> | ' +
                            '    <a href="javascript:void(0)" onclick="openProductQuickEdit(' + Number(p.id) + ', \'' + escJs(p.title) + '\', \'' + escJs(p.sku) + '\', ' + rp + ', ' + resPrice + ', ' + mrp + ', ' + wp + ', ' + qty + ', \'' + escJs(catName) + '\', \'' + escJs(p.status || 'in_stock') + '\')" style="color:#8A681F; font-weight:700;">Quick Edit</a> | ' +
                            '    <a href="javascript:void(0)" onclick="duplicateProductRow(\'' + esc(rowId) + '\')" style="color:#1D4ED8; font-weight:600;">Duplicate</a> | ' +
                            '    <a href="javascript:void(0)" onclick="trashProductRow(\'' + esc(rowId) + '\', \'' + escJs(p.title) + '\')" style="color:#DC2626; font-weight:600;">Trash</a>' +
                            '  </div>' +
                            '</td>' +
                            '<td style="padding:10px 8px; font-family:monospace; font-size:11.5px; font-weight:700; color:#8A681F;">' + esc(p.sku) + '</td>' +
                            '<td style="padding:10px 8px; font-size:12px;">' + stockBadge + '</td>' +
                            '<td style="padding:10px 8px; font-size:12px;">' +
                            '  <div style="font-weight:800; color:#111827;">' + RUPEE_SVG + inr(rp) + '</div>' +
                            '  <div style="font-size:10.5px; color:#8A681F; font-weight:700;">Whl: ' + RUPEE_SVG + inr(wp) + '</div>' +
                            '</td>' +
                            '<td style="padding:10px 8px;"><span class="adm-badge gold" style="font-size:10.5px;">' + esc(catName) + '</span></td>' +
                            '<td style="padding:10px 8px; font-size:11.5px; font-weight:600; color:#334155;">' + esc(brandName) + '</td>' +
                            '<td style="padding:10px 8px; font-size:11.5px; font-weight:700; color:#8A681F;">' + Number(p.rating || 4.9).toFixed(1) + ' (' + Number(p.reviews_count || 0) + ')</td>' +
                            '<td style="text-align:center; padding:10px 6px;">' +
                            '  <button type="button" class="wp-star-btn ' + (isFeat ? 'active' : '') + '" title="Toggle Featured" onclick="toggleFeaturedProduct(this, \'' + esc(rowId) + '\', \'' + escJs(p.title) + '\')" style="display:inline-flex; align-items:center; justify-content:center; padding:0; background:none; border:none; cursor:pointer; color:' + (isFeat ? '#D4AF37' : '#CBD5E1') + ';">' +
                            '    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="' + (isFeat ? '#8A681F' : '#94A3B8') + '" stroke-width="1.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
                            '  </button>' +
                            '</td>' +
                            '<td style="padding:10px 8px; font-size:11px; color:#64748B;"><div>Published</div><div>' + esc((p.created_at || '2026').slice(0, 10)) + '</div></td>' +
                            '</tr>'
                        );
                    })
                    .join('');

                tbody.innerHTML =
                    rowsHtml ||
                    '<tr><td colspan="11" style="text-align:center; padding:28px; color:#64748B;">No products in catalog.</td></tr>';

                // Update subsubsub status counts & KPI cards
                document.querySelectorAll('.subsubsub a').forEach(function (a) {
                    var txt = a.textContent || '';
                    var cntEl = a.querySelector('.count');
                    if (!cntEl) return;
                    if (txt.indexOf('All') === 0) cntEl.textContent = '(' + totalCount + ')';
                    else if (txt.indexOf('Published') === 0) cntEl.textContent = '(' + pubCount + ')';
                    else if (txt.indexOf('Draft') === 0) cntEl.textContent = '(' + draftCount + ')';
                    else if (txt.indexOf('Featured') === 0) cntEl.textContent = '(' + featCount + ')';
                });

                var kpiVals = document.querySelectorAll('.dt-kpi-ribbon .dt-kpi-card, .adm-kpi-grid .adm-kpi-card');
                kpiVals.forEach(function (card) {
                    var label = (card.textContent || '').toUpperCase();
                    var numEl = card.querySelector('.adm-kpi-val, div[style*="font-size:17px"], div[style*="font-size:18px"]');
                    if (!numEl) return;
                    if (label.indexOf('TOTAL') !== -1) numEl.textContent = totalCount + ' Products';
                    else if (label.indexOf('LOW STOCK') !== -1) numEl.textContent = lowCount + ' Items';
                    else if (label.indexOf('OUT OF STOCK') !== -1) numEl.textContent = outCount + ' Items';
                    else if (label.indexOf('CATEGORIES') !== -1) numEl.textContent = catsSet.size + ' Categories';
                });

                var pg = document.getElementById('paginationSummary');
                if (pg) pg.textContent = totalCount + ' items';
            })
            .catch(function () {});
    }

    /* ── 3. Categories, Brands & Attributes ── */
    function hydrateCategories() {
        var tbody = document.getElementById('categoriesTableBody');
        if (!tbody) return;
        apiJson('/api/categories.php?all=1')
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.categories)) return;
                tbody.innerHTML = data.categories
                    .map(function (c) {
                        var id = Number(c.id);
                        var name = c.name || '';
                        var slug = c.slug || '';
                        var desc = c.description || '—';
                        var st = c.status || 'active';
                        var cnt = Number(c.products_count || 0);
                        var img = c.image || '/assets/images/product1.png';
                        return (
                            '<tr id="cat-row-' + id + '" data-cat-status="' + esc(st) + '" data-cat-count="' + cnt +
                            '" data-cat-name="' + esc(name) + '" data-cat-slug="' + esc(slug) + '" style="border-bottom:1px solid #f0f0f1;">' +
                            '<td style="text-align:center; padding:10px 8px;"><input type="checkbox" class="cat-row-check" value="' + id + '" style="cursor:pointer;"></td>' +
                            '<td style="padding:8px;"><img src="' + esc(img) + '" onerror="this.src=\'/assets/images/product1.png\'" style="width:36px; height:36px; border-radius:4px; object-fit:cover; border:1px solid #E2DFD7;"></td>' +
                            '<td style="padding:10px 12px;"><strong style="color:#111827;">' + esc(name) + '</strong>' +
                            '  <div class="row-actions" style="font-size:11px; margin-top:3px; display:flex; gap:6px;">' +
                            '    <a href="javascript:void(0)" onclick="if(typeof openQuickEditCat===\'function\')openQuickEditCat(' + id + '); return false;" style="color:#1D4ED8; font-weight:600; text-decoration:none;">Quick Edit</a> | ' +
                            '    <a href="javascript:void(0)" onclick="if(typeof dtCatDelete===\'function\')dtCatDelete(' + id + '); return false;" style="color:#DC2626; font-weight:600; text-decoration:none;">Delete</a>' +
                            '  </div></td>' +
                            '<td style="padding:10px 12px; font-size:12px; color:#64748B;">' + esc(desc) + '</td>' +
                            '<td style="padding:10px 12px;"><code>' + esc(slug) + '</code></td>' +
                            '<td style="padding:10px 12px;"><span class="adm-badge ' + (st === 'active' ? 'success' : 'warning') + '">' + esc(st === 'active' ? 'Active' : 'Hidden') + '</span></td>' +
                            '<td style="padding:10px 12px; text-align:right;"><strong>' + cnt + '</strong></td>' +
                            '</tr>'
                        );
                    })
                    .join('');
            })
            .catch(function () {});
    }

    function hydrateBrands() {
        var tbody = document.getElementById('brandsTableBody');
        if (!tbody) return;
        apiJson('/api/brands.php')
            .then(function (data) {
                var list = (data && (data.brands || data.data)) || [];
                if (!data || !data.success || !Array.isArray(list)) return;
                tbody.innerHTML = list
                    .map(function (b) {
                        var id = Number(b.id);
                        var name = b.name || '';
                        var desc = b.description || b.tagline || 'No description yet';
                        var tier = b.tier || 'Primary Flagship';
                        var st = String(b.status || 'active');
                        var logo = b.logo_url || '';
                        var initials = name
                            .split(/\s+/)
                            .slice(0, 2)
                            .map(function (w) { return w.charAt(0).toUpperCase(); })
                            .join('') || 'DT';
                        var avatarHtml = logo && logo.indexOf('logo.png') === -1
                            ? '<img src="' + esc(logo) + '" alt="" style="width:40px;height:40px;object-fit:cover;border-radius:8px;border:1px solid #D4AF37;">'
                            : '<div style="width:40px;height:40px;border-radius:8px;background:linear-gradient(135deg,#181512,#3D342A);color:#D4AF37;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;">' + esc(initials) + '</div>';
                        return (
                            '<tr id="brand-row-' + id + '" style="border-bottom:1px solid #f0f0f1;">' +
                            '<td style="padding:10px 8px;"><input type="checkbox" class="brand-row-check" value="' + id + '" style="cursor:pointer;"></td>' +
                            '<td style="padding:10px 8px;"><div class="dt-brand-avatar" id="brand-avatar-' + id + '">' + avatarHtml + '</div></td>' +
                            '<td style="padding:10px 12px;"><strong style="font-size:14px; color:#181512; display:block;" id="brand-title-' + id + '">' + esc(name) + '</strong>' +
                            '<span style="font-size:12px; color:#646970;" id="brand-tagline-' + id + '">' + esc(desc) + '</span></td>' +
                            '<td style="padding:10px 10px;"><span class="adm-badge gold" id="brand-tier-' + id + '">' + esc(tier) + '</span></td>' +
                            '<td style="padding:10px 10px;"><span class="adm-badge ' + (st === 'active' ? 'success' : 'warning') + '">' + esc(st === 'active' ? 'Active' : st) + '</span></td>' +
                            '<td style="padding:10px 12px; text-align:right; white-space:nowrap;">' +
                            '  <div style="display:inline-flex; gap:6px;">' +
                            '    <button type="button" class="dt-btn-action-pill" onclick="if(typeof openEditBrandModal===\'function\')openEditBrandModal(' + id + ',\'' + escJs(name) + '\',\'' + escJs(tier) + '\',\'' + escJs(desc) + '\',\'' + escJs(initials) + '\',\'' + escJs(logo) + '\')" style="background:#FAF5E8; border:1px solid #D4AF37; color:#8A681F;">Edit</button>' +
                            '    <button type="button" class="dt-btn-action-pill" onclick="if(typeof deleteBrandRow===\'function\')deleteBrandRow(' + id + ')" style="background:#FEF2F2; border:1px solid #FECACA; color:#B91C1C;">Delete</button>' +
                            '  </div>' +
                            '</td></tr>'
                        );
                    })
                    .join('');
            })
            .catch(function () {});
    }

    function hydrateAttributes() {
        var tbody = document.getElementById('attributesTableBody');
        if (!tbody) return;
        apiJson('/api/attributes.php')
            .then(function (data) {
                var list = (data && data.attributes) || [];
                if (!data || !data.success || !Array.isArray(list) || list.length === 0) return;
                tbody.innerHTML = list
                    .map(function (a) {
                        var id = Number(a.id);
                        var vals = [];
                        try {
                            vals = Array.isArray(a.values) ? a.values : JSON.parse(a.values_json || '[]');
                        } catch (e) { vals = []; }
                        var chips = vals
                            .slice(0, 6)
                            .map(function (v) {
                                var n = typeof v === 'string' ? v : (v && v.name) || '';
                                var h = typeof v === 'object' && v ? (v.hex || '') : '';
                                return (
                                    '<span class="dt-attr-chip">' +
                                    (h ? '<span class="dt-color-dot" style="background:' + esc(h) + ';"></span>' : '') +
                                    '<span>' + esc(n) + '</span></span>'
                                );
                            })
                            .join('');
                        return (
                            '<tr id="attr-row-' + id + '" style="border-bottom:1px solid #f0f0f1;">' +
                            '<td style="text-align:center; padding:12px 8px;"><input type="checkbox" class="attr-row-check" value="' + id + '" style="cursor:pointer;"></td>' +
                            '<td style="padding:12px 12px;"><strong style="font-size:13.5px; color:#181512; display:block; margin-bottom:2px;">' + esc(a.name) + '</strong>' +
                            '<code style="font-size:11px; color:#646970; background:#f0f0f1; padding:1px 5px; border-radius:3px;">' + esc(a.slug) + '</code></td>' +
                            '<td style="padding:12px 10px;"><span class="adm-badge" style="background:#FAF5E8; border:1px solid #D4AF37; color:#8A681F; font-size:11px; font-weight:700;">' + esc(a.type || 'Text Badge / Pill') + '</span></td>' +
                            '<td style="padding:12px 12px;"><div style="display:flex; flex-wrap:wrap; gap:4px;">' + chips + '</div></td>' +
                            '<td style="padding:12px 10px;"><strong style="color:#8A681F;">' + vals.length + ' terms</strong></td>' +
                            '<td style="padding:12px 12px; text-align:right; white-space:nowrap;">' +
                            '  <button type="button" class="dt-action-pill" onclick="if(typeof openEditAttrModal===\'function\')openEditAttrModal(' + id + ',\'' + escJs(a.name) + '\',\'' + escJs(a.slug) + '\',\'' + escJs(a.type || '') + '\')" style="background:#EFF6FF; border-color:#93C5FD; color:#1D4ED8;">Edit</button>' +
                            '  <button type="button" class="dt-action-pill" onclick="if(typeof deleteAttrRow===\'function\')deleteAttrRow(' + id + ')" style="background:#FEF2F2; border-color:#FECACA; color:#DC2626;">Delete</button>' +
                            '</td></tr>'
                        );
                    })
                    .join('');
            })
            .catch(function () {});
    }

    /* ── 4. Orders List + Subpages + View + Invoice + Packing Slip + Shipping Label ── */
    function resolveOrderFilterKey() {
        var m = path.match(/\/admin\/orders\/([a-z-]+)(?:\.php)?$/i);
        if (!m) return 'all';
        var slug = m[1].toLowerCase();
        if (slug === 'index' || slug === 'view' || slug === 'invoice' || slug === 'packing-slip' || slug === 'shipping-label' || slug === 'create' || slug === 'export' || slug === 'ledger') {
            return 'all';
        }
        if (slug === 'out-for-delivery') return 'out_for_delivery';
        return slug;
    }

    function mapOrderForUi(o) {
        var items = Array.isArray(o.items) ? o.items : [];
        var qtyCount = Number(o.items_count || items.reduce(function (s, x) { return s + Number(x.quantity || 1); }, 0) || 1);
        var idStr = String(o.order_number || 'DTB-' + o.id);
        var st = String(o.fulfillment_status || o.status || 'processing').toLowerCase();
        if (st === 'unfulfilled') st = 'pending';
        if (st === 'dispatched') st = 'shipped';
        return {
            id: idStr,
            db_id: Number(o.id),
            date: String(o.created_at || ''),
            customer: String(o.customer_name || 'Direct Customer'),
            customer_type: String(o.channel || 'retail').toUpperCase(),
            phone: String(o.customer_phone || '+91 70463 63528'),
            email: String(o.customer_email || ''),
            items_count: qtyCount,
            item_count: qtyCount,
            items_summary: String(o.items_summary || (items[0] ? items[0].product_title + ' (' + qtyCount + ' pcs)' : 'Handloom Saree Consignment')),
            amount: Number(o.total_amount || 0),
            payment_method: String(o.payment_method || 'UPI').toUpperCase(),
            payment: String(o.payment_method || 'UPI').toUpperCase(),
            payment_status: String(o.payment_status || 'pending').toLowerCase(),
            payment_ref: String(o.utr_reference || '—'),
            shipping: String(o.courier_name || 'Delhivery Express'),
            carrier: String(o.courier_name || 'Delhivery Express'),
            tracking: String(o.tracking_number || '-'),
            tracking_id: String(o.tracking_number || '-'),
            status: st,
            source: String(o.channel || 'Web Storefront'),
            address: {
                shipping: String(o.shipping_address || [o.city, o.state, o.pincode].filter(Boolean).join(', ') || 'Surat Depot'),
                billing: String(o.shipping_address || [o.city, o.state, o.pincode].filter(Boolean).join(', ') || 'Surat Depot'),
            },
            items: items.map(function (it) {
                return {
                    name: it.product_title || 'Handloom Saree',
                    sku: it.sku || 'DT-SR',
                    variant: 'Standard Handloom',
                    qty: Number(it.quantity || 1),
                    price: Number(it.unit_price || 0),
                    img: it.primary_image || it.image || '/assets/images/product1.png',
                };
            }),
        };
    }

    function hydrateOrdersList() {
        var tbody = document.getElementById('ordersTableBody');
        if (!tbody) return;
        var filterKey = resolveOrderFilterKey();

        apiJson('/api/orders.php')
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.orders)) return;
                var allMapped = data.orders.map(mapOrderForUi);
                if (window.DT_ORDERS) window.DT_ORDERS.orders = allMapped;
                window.SERVER_ORDERS = allMapped;

                var counts = {
                    all: allMapped.length, pending: 0, confirmed: 0, processing: 0,
                    packed: 0, shipped: 0, out_for_delivery: 0, delivered: 0,
                    cancelled: 0, failed: 0, returned: 0, refunded: 0,
                };
                allMapped.forEach(function (o) {
                    if (Object.prototype.hasOwnProperty.call(counts, o.status)) counts[o.status]++;
                });

                // Update flow pills & KPIs
                document.querySelectorAll('.dt-flow-pill').forEach(function (pill) {
                    var st = pill.getAttribute('data-status');
                    var cEl = pill.querySelector('.dt-flow-count');
                    if (st && cEl && counts[st] !== undefined) cEl.textContent = String(counts[st]);
                });
                var pendingTotal = counts.pending + counts.processing + counts.confirmed + counts.packed;
                var transitTotal = counts.shipped + counts.out_for_delivery;
                document.querySelectorAll('.dt-master-kpi-card').forEach(function (card) {
                    var tag = (card.querySelector('.dt-kpi-tag') || {}).textContent || '';
                    var numEl = card.querySelector('.dt-kpi-main-number');
                    if (!numEl) return;
                    if (tag.indexOf('TOTAL') !== -1) numEl.textContent = counts.all.toLocaleString('en-IN');
                    else if (tag.indexOf('PENDING') !== -1) numEl.textContent = pendingTotal.toLocaleString('en-IN');
                    else if (tag.indexOf('TRANSIT') !== -1) numEl.textContent = transitTotal.toLocaleString('en-IN');
                    else if (tag.indexOf('DELIVERED') !== -1) numEl.textContent = counts.delivered.toLocaleString('en-IN');
                });

                var shown = filterKey === 'all'
                    ? allMapped
                    : allMapped.filter(function (o) { return o.status === filterKey; });

                var hdrCnt = document.querySelector('.dt-title-counter-badge strong');
                if (hdrCnt) hdrCnt.textContent = shown.length.toLocaleString('en-IN');

                var countDisp = document.getElementById('ordersCountDisplay');
                if (countDisp) {
                    countDisp.textContent = shown.length > 0 ? 'Showing 1–' + shown.length + ' of ' + shown.length + ' Orders' : 'Showing 0 Orders';
                }

                if (shown.length === 0) {
                    tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; padding:32px; color:#64748B;">No orders found in this queue.</td></tr>';
                    return;
                }

                tbody.innerHTML = shown
                    .map(function (o) {
                        var idAttr = esc(o.id);
                        var idJs = escJs(o.id);
                        return (
                            '<tr class="dt-order-row" data-id="' + idAttr + '" data-customer="' + esc(o.customer) + '" data-phone="' + esc(o.phone) + '" data-status="' + esc(o.status) + '" data-payment="' + esc(o.payment_status) + '">' +
                            '  <td class="col-check" style="text-align:center;"><input type="checkbox" class="dt-checkbox dt-order-check" onchange="window.DT_BULK_ACTIONS && window.DT_BULK_ACTIONS.onRowCheckChange(this)"></td>' +
                            '  <td class="col-id"><div style="display:flex; align-items:center; gap:4px;"><button type="button" class="dt-expand-btn" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.toggleRowDetails(\'' + idJs + '\', this)" style="background:none; border:none; padding:0; cursor:pointer; color:#64748B; display:flex; align-items:center;"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></button><a href="/admin/orders/view.php?id=' + encodeURIComponent(o.id) + '" class="dt-order-id-link">' + idAttr + '</a></div></td>' +
                            '  <td class="col-date" style="white-space:nowrap; font-size:11px; color:#64748B;">' + esc((o.date || '').slice(0, 16)) + '</td>' +
                            '  <td class="col-customer"><div class="dt-customer-cell"><span class="dt-customer-name">' + esc(o.customer) + '</span><span class="dt-customer-phone">' + esc(o.phone) + '</span></div></td>' +
                            '  <td class="col-items"><span class="dt-items-pill">' + o.items_count + '</span></td>' +
                            '  <td class="col-amount"><div class="dt-amount-cell">' + RUPEE_SVG + '<span>' + inr(o.amount) + '</span></div></td>' +
                            '  <td class="col-payment"><div style="display:flex; flex-direction:column; gap:1px;"><span class="dt-pay-badge ' + esc(o.payment_status) + '">' + esc(o.payment_status.toUpperCase()) + '</span><span style="font-size:9.5px; color:#64748B;">' + esc(o.payment) + '</span></div></td>' +
                            '  <td class="col-shipping"><div style="display:flex; flex-direction:column; gap:1px;"><span style="font-weight:700; font-size:10.5px; color:#334155;">' + esc(o.shipping) + '</span><span style="font-size:9.5px; color:#64748B; font-family:monospace;">' + esc(o.tracking) + '</span></div></td>' +
                            '  <td class="col-status"><span id="statusBadge_' + idAttr + '" class="dt-status-badge ' + esc(o.status) + '"><span class="dt-status-dot"></span><span>' + esc(o.status.replace(/_/g, ' ')) + '</span></span></td>' +
                            '  <td class="col-source"><span class="dt-kpi-badge up" style="font-size:9.5px; padding:1px 5px; background:#F8FAFC; border:1px solid #E2E8F0; color:#475569;">' + esc(o.source) + '</span></td>' +
                            '  <td class="col-actions" style="text-align:right;"><div class="dt-row-actions" style="justify-content:flex-end; gap:3px;">' +
                            '    <button type="button" class="dt-action-btn view" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.openDrawer(\'' + idJs + '\')" title="Quick View"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg></button>' +
                            '    <button type="button" class="dt-action-btn edit" onclick="window.DT_ORDER_STATUS && window.DT_ORDER_STATUS.openStatusModal(\'' + idJs + '\', \'' + escJs(o.status) + '\')" title="Update Status"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>' +
                            '    <button type="button" class="dt-action-btn invoice" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.openInvoiceModal(\'' + idJs + '\')" title="Invoice"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg></button>' +
                            '    <button type="button" class="dt-action-btn danger" onclick="window.DT_ORDER_STATUS && window.DT_ORDER_STATUS.openDeleteModal(\'' + idJs + '\')" title="Delete Order"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>' +
                            '  </div></td>' +
                            '</tr>' +
                            '<tr id="detailsRow_' + idAttr + '" class="dt-details-row" style="display:none; background:#FAF8F4;"><td colspan="11" style="padding:10px 14px;">' +
                            '  <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; background:#fff; border:1px solid #E2DFD7; border-radius:6px; padding:10px 12px;">' +
                            '    <div><strong>' + esc(o.items_summary) + '</strong> • ' + RUPEE_SVG + inr(o.amount) + '</div>' +
                            '    <div style="display:flex; gap:8px;"><a href="/admin/orders/view.php?id=' + encodeURIComponent(o.id) + '" class="dt-btn dt-btn-pale" style="height:26px; font-size:10px; padding:0 8px;">Full Details</a><a href="/admin/orders/invoice.php?id=' + encodeURIComponent(o.id) + '" class="dt-btn dt-btn-emerald" style="height:26px; font-size:10px; padding:0 8px;">Tax Invoice</a></div>' +
                            '  </div></td></tr>'
                        );
                    })
                    .join('');
            })
            .catch(function () {});
    }

    function hydrateOrderDetailAndDocs() {
        var isView = path.indexOf('/admin/orders/view') === 0;
        var isInvoice = path.indexOf('/admin/orders/invoice') === 0;
        var isPack = path.indexOf('/admin/orders/packing-slip') === 0;
        var isLabel = path.indexOf('/admin/orders/shipping-label') === 0;
        if (!isView && !isInvoice && !isPack && !isLabel) return;

        var idKey = qParam('id') || qParam('order_id') || '';
        if (!idKey && window.DT_DASH && Array.isArray(window.DT_DASH.orders) && window.DT_DASH.orders[0]) {
            idKey = window.DT_DASH.orders[0].id;
        }
        if (!idKey) return;

        apiJson('/api/orders.php?action=details&id=' + encodeURIComponent(idKey))
            .then(function (data) {
                if (!data || !data.success || !data.order) return;
                var o = data.order;
                var ordNum = o.order_number || ('DT-ORD-' + o.id);
                var st = String(o.fulfillment_status || 'processing').toLowerCase();
                var paySt = String(o.payment_status || 'pending').toLowerCase();
                var custName = o.customer_name || 'Direct Customer';
                var phone = o.customer_phone || '+91 70463 63528';
                var cleanPhone = phone.replace(/[^0-9]/g, '');
                var addrLine = o.shipping_address || [o.city, o.state, o.pincode].filter(Boolean).join(', ') || 'Surat Central Depot';
                var items = Array.isArray(o.items) ? o.items : [];
                var qtySum = items.reduce(function (s, it) { return s + Number(it.quantity || 1); }, 0) || 1;

                if (isView) {
                    var h1 = document.querySelector('.dt-orders-title span');
                    if (h1) h1.textContent = 'Order #' + ordNum;
                    var badge = document.querySelector('.dt-orders-title .dt-status-badge');
                    if (badge) {
                        badge.className = 'dt-status-badge ' + esc(st);
                        badge.innerHTML = '<span class="dt-status-dot"></span><span>' + esc(st.replace(/_/g, ' ').toUpperCase()) + '</span>';
                    }
                    var sub = document.querySelector('.dt-orders-subtitle');
                    if (sub) sub.textContent = 'Placed ' + (o.created_at || '') + ' • ' + qtySum + ' pcs • ' + String(o.channel || 'retail').toUpperCase();

                    // Links in header & cards
                    document.querySelectorAll('a[href*="/admin/orders/invoice.php"]').forEach(function (a) { a.href = '/admin/orders/invoice.php?id=' + encodeURIComponent(ordNum); });
                    document.querySelectorAll('a[href*="/admin/orders/packing-slip.php"]').forEach(function (a) { a.href = '/admin/orders/packing-slip.php?id=' + encodeURIComponent(ordNum); });
                    document.querySelectorAll('a[href*="/admin/orders/shipping-label.php"]').forEach(function (a) { a.href = '/admin/orders/shipping-label.php?id=' + encodeURIComponent(ordNum); });
                    document.querySelectorAll('[onclick*="openStatusModal"]').forEach(function (btn) {
                        btn.setAttribute('onclick', "window.DT_ORDER_STATUS.openStatusModal('" + escJs(ordNum) + "', '" + escJs(st) + "')");
                    });
                    document.querySelectorAll('[onclick*="openAddressEditModal"]').forEach(function (btn) {
                        btn.setAttribute('onclick', "window.DT_ORDER_VIEW.openAddressEditModal('" + escJs(ordNum) + "')");
                    });

                    // Items table
                    var itemTbody = document.querySelector('.dt-item-table tbody');
                    if (itemTbody) {
                        itemTbody.innerHTML = items.map(function (it) {
                            return (
                                '<tr>' +
                                '<td><div class="dt-item-prod-cell">' +
                                '<img src="' + esc(it.primary_image || it.image || '/assets/images/product1.png') + '" onerror="this.src=\'/assets/images/product1.png\'" class="dt-item-img">' +
                                '<div class="dt-item-meta">' +
                                '<a href="/admin/products/view.php?id=' + Number(it.product_id || 1) + '" class="dt-item-name">' + esc(it.product_title) + '</a>' +
                                '<span class="dt-item-sku">SKU: ' + esc(it.sku || 'DT-SR') + '</span>' +
                                '</div></div></td>' +
                                '<td><span class="dt-item-variant-pill">Handloom Saree</span></td>' +
                                '<td>' + RUPEE_SVG + inr(it.unit_price) + '</td>' +
                                '<td><strong>' + Number(it.quantity || 1) + '</strong></td>' +
                                '<td style="text-align:right; font-weight:800;">' + RUPEE_SVG + inr(it.total_price) + '</td>' +
                                '</tr>'
                            );
                        }).join('');
                    }

                    // Financial summary
                    var sumTable = document.querySelector('.dt-summary-table');
                    if (sumTable) {
                        var rows = sumTable.querySelectorAll('tr');
                        if (rows[0]) rows[0].querySelector('.dt-sum-val').innerHTML = RUPEE_SVG + inr(o.subtotal);
                        if (rows[1]) rows[1].querySelector('.dt-sum-val').innerHTML = '-' + RUPEE_SVG + inr(o.discount || 0);
                        if (rows[2]) rows[2].querySelector('.dt-sum-val').innerHTML = RUPEE_SVG + inr(o.gst_amount || 0);
                        if (rows[3]) rows[3].querySelector('.dt-sum-val').innerHTML = Number(o.shipping_fee || 0) > 0 ? (RUPEE_SVG + inr(o.shipping_fee)) : 'FREE (Surat Factory)';
                        if (rows[4]) rows[4].querySelector('.dt-sum-val').innerHTML = RUPEE_SVG + inr(o.total_amount);
                        var sumCard = sumTable.closest('.dt-detail-card');
                        var payPill = sumCard ? sumCard.querySelector('.dt-pay-badge') : null;
                        if (payPill) {
                            payPill.className = 'dt-pay-badge ' + esc(paySt);
                            payPill.textContent = paySt.toUpperCase();
                        }
                    }

                    // Addresses
                    var sRec = document.getElementById('shippingRecipientText');
                    if (sRec) sRec.textContent = custName;
                    var sPh = document.getElementById('shippingPhoneText');
                    if (sPh) sPh.textContent = 'TEL: ' + phone;
                    var sAddr = document.getElementById('shippingAddressDisplay');
                    if (sAddr) sAddr.textContent = addrLine;
                    var bFirm = document.getElementById('billingFirmText');
                    if (bFirm) bFirm.textContent = custName;
                    var bGst = document.getElementById('billingGstinText');
                    if (bGst) bGst.innerHTML = 'GSTIN: <span style="color:#8A681F; font-weight:800; font-family:monospace;">' + esc(o.customer_gstin || 'Unregistered') + '</span>';
                    var bAddr = document.getElementById('billingAddressDisplay');
                    if (bAddr) bAddr.textContent = addrLine;

                    // Sidebar customer/shipping/payment cards
                    document.querySelectorAll('.dt-detail-card').forEach(function (card) {
                        var title = (card.querySelector('.dt-detail-card-title') || {}).textContent || '';
                        if (title.indexOf('Customer') !== -1) {
                            var badgeUp = card.querySelector('.dt-kpi-badge');
                            if (badgeUp) badgeUp.textContent = String(o.customer_type || 'Retail').toUpperCase();
                            var body = card.querySelector('.dt-detail-card-body');
                            if (body) {
                                var waHref = 'https://wa.me/' + (cleanPhone.length === 10 ? '91' + cleanPhone : cleanPhone);
                                body.innerHTML =
                                    '<div style="font-weight:800; color:#181512; font-size:13.5px;">' + esc(custName) + '</div>' +
                                    '<div style="font-size:12px; color:#475569; font-weight:600;">' + esc(phone) + '</div>' +
                                    (o.customer_email ? '<div style="font-size:11.5px; color:#64748B;">' + esc(o.customer_email) + '</div>' : '') +
                                    '<div style="font-size:11px; color:#8A681F; font-weight:700;">' + Number(o.customer_orders_count || 1) + ' Order(s) in History</div>' +
                                    '<div style="display:flex; gap:8px; margin-top:4px;">' +
                                    '  <a href="' + esc(waHref) + '" target="_blank" class="dt-btn dt-btn-emerald" style="flex:1; height:30px; font-size:11px; justify-content:center;">WhatsApp</a>' +
                                    '  <a href="/admin/orders/ledger.php?id=' + encodeURIComponent(ordNum) + '" class="dt-btn dt-btn-pale" style="flex:1; height:30px; font-size:11px; justify-content:center;">Ledger</a>' +
                                    '</div>';
                            }
                        } else if (title.indexOf('Shipping') !== -1 || title.indexOf('Logistics') !== -1) {
                            var cBadge = card.querySelector('.dt-kpi-badge');
                            if (cBadge) cBadge.textContent = o.courier_name || 'Delhivery Express';
                            var bodyS = card.querySelector('.dt-detail-card-body');
                            if (bodyS) {
                                var awb = o.tracking_number || 'Pending Dispatch';
                                bodyS.innerHTML =
                                    '<div><strong>Courier:</strong> ' + esc(o.courier_name || 'Delhivery Express') + '</div>' +
                                    '<div style="display:flex; align-items:center; justify-content:space-between;"><span><strong>AWB:</strong> <code style="font-weight:800; color:#1D4ED8;">' + esc(awb) + '</code></span>' +
                                    '<button type="button" class="dt-copy-btn" style="position:static;" onclick="window.DT_ORDERS && window.DT_ORDERS.copyText(\'' + escJs(awb) + '\',\'Tracking ID\')">Copy</button></div>' +
                                    '<div style="display:flex; gap:8px; margin-top:4px;">' +
                                    '<a href="/admin/orders/shipping-label.php?id=' + encodeURIComponent(ordNum) + '" class="dt-btn dt-btn-pale" style="flex:1; height:28px; font-size:11px; justify-content:center;">Label</a>' +
                                    '<a href="/admin/orders/packing-slip.php?id=' + encodeURIComponent(ordNum) + '" class="dt-btn dt-btn-pale" style="flex:1; height:28px; font-size:11px; justify-content:center;">Packing Slip</a>' +
                                    '</div>';
                            }
                        } else if (title.indexOf('Payment') !== -1) {
                            var pBadge = card.querySelector('.dt-pay-badge');
                            if (pBadge) {
                                pBadge.className = 'dt-pay-badge ' + esc(paySt);
                                pBadge.textContent = paySt.toUpperCase();
                            }
                            var bodyP = card.querySelector('.dt-detail-card-body');
                            if (bodyP) {
                                bodyP.innerHTML =
                                    '<div><strong>Method:</strong> ' + esc(String(o.payment_method || 'UPI').toUpperCase()) + '</div>' +
                                    '<div><strong>UTR / Ref:</strong> <code style="color:#8A681F;">' + esc(o.utr_reference || '—') + '</code></div>' +
                                    '<div><strong>Total:</strong> <strong>' + RUPEE_SVG + inr(o.total_amount) + '</strong></div>';
                            }
                        }
                    });

                    // Internal Admin Notes
                    var noteList = document.getElementById('adminNotesList');
                    var noteCnt = document.getElementById('adminNotesCountBadge');
                    if (noteList && Array.isArray(o.notes_arr)) {
                        if (o.notes_arr.length === 0) {
                            noteList.innerHTML = '<div style="padding:14px; text-align:center; color:#64748B; font-size:12px;">No dispatch notes saved on this order yet.</div>';
                            if (noteCnt) noteCnt.textContent = '0 Notes';
                        } else {
                            noteList.innerHTML = o.notes_arr.map(function (n, idx) {
                                var text = typeof n === 'string' ? n : (n && (n.text || n.note)) || '';
                                var tag = typeof n === 'object' && n && n.tag ? n.tag : 'Admin Note';
                                var author = typeof n === 'object' && n && n.author ? n.author : 'DT Admin';
                                return (
                                    '<div class="dt-smart-note-card" id="note_d1_' + idx + '" style="background:#FAF8F4; border:1px solid #E2DFD7; border-left:3.5px solid #8A681F; border-radius:8px; padding:10px 12px;">' +
                                    '  <div style="display:flex; justify-content:space-between; margin-bottom:4px;"><strong style="font-size:12px;">' + esc(author) + '</strong><span style="font-size:10px; font-weight:800; color:#8A681F;">' + esc(tag) + '</span></div>' +
                                    '  <div class="dt-note-body-text" style="color:#334155; font-size:12px;">' + esc(text) + '</div>' +
                                    '</div>'
                                );
                            }).join('');
                            if (noteCnt) noteCnt.textContent = o.notes_arr.length + ' Note' + (o.notes_arr.length === 1 ? '' : 's');
                        }
                    }
                    return;
                }

                // Invoice / Packing Slip / Shipping Label shared hydrators
                document.querySelectorAll('a[href*="/admin/orders/view.php"]').forEach(function (a) {
                    a.href = '/admin/orders/view.php?id=' + encodeURIComponent(ordNum);
                });

                if (isInvoice || isPack) {
                    var meta = document.querySelector('.dt-doc-meta-box');
                    if (meta) {
                        var strongs = meta.querySelectorAll('strong');
                        if (strongs[0]) strongs[0].textContent = ordNum;
                        if (strongs[1]) strongs[1].textContent = isInvoice ? 'INV-' + ordNum : 'CTN-' + ordNum.slice(-5);
                        if (strongs[2]) strongs[2].textContent = String(o.created_at || '').slice(0, 10) || 'Today';
                    }
                    var addrs = document.querySelectorAll('.dt-doc-address-card');
                    if (addrs[0]) {
                        addrs[0].innerHTML =
                            '<div class="dt-doc-address-title" style="font-size:10px; font-weight:800; text-transform:uppercase; color:#8A681F; margin-bottom:4px;">Billed To (Customer):</div>' +
                            '<strong style="font-size:14px; color:#181512; display:block;">' + esc(custName) + '</strong>' +
                            '<div style="font-size:12px; color:#475569; margin-top:2px;">' + esc(addrLine) + '</div>' +
                            '<div style="font-size:11.5px; color:#181512; margin-top:4px;">Tel: ' + esc(phone) + (o.customer_gstin ? ' • GSTIN: ' + esc(o.customer_gstin) : '') + '</div>';
                    }
                    if (addrs[1]) {
                        addrs[1].innerHTML =
                            '<div class="dt-doc-address-title" style="font-size:10px; font-weight:800; text-transform:uppercase; color:#8A681F; margin-bottom:4px;">Shipped Destination (Godown):</div>' +
                            '<strong style="font-size:14px; color:#181512; display:block;">' + esc(custName) + '</strong>' +
                            '<span style="color:#475569; font-size:12px; display:block; margin-top:2px;">' + esc(addrLine) + '</span>' +
                            '<div style="font-size:11.5px; color:#181512; margin-top:4px; font-weight:700;">Contact: ' + esc(phone) + '</div>';
                    }
                    var docTbody = document.querySelector('.dt-doc-table tbody');
                    if (docTbody) {
                        docTbody.innerHTML = items.map(function (it, idx) {
                            if (isPack) {
                                return '<tr style="border-bottom:1px solid #E2E8F0;"><td style="padding:10px;">' + (idx + 1) + '</td><td style="padding:10px;"><strong>' + esc(it.product_title) + '</strong><br><small style="color:#8A681F;">SKU: ' + esc(it.sku || 'DT-SR') + '</small></td><td style="padding:10px;">Standard Handloom</td><td style="padding:10px; text-align:center;"><strong>' + Number(it.quantity || 1) + '</strong> pcs</td><td style="padding:10px; text-align:center;">PASS</td></tr>';
                            }
                            return '<tr style="border-bottom:1px solid #E2E8F0;"><td style="padding:9px 10px;">' + (idx + 1) + '</td><td style="padding:9px 10px;"><strong>' + esc(it.product_title) + '</strong><br><small style="color:#8A681F;">SKU: ' + esc(it.sku || 'DT-SR') + '</small></td><td style="padding:9px 10px; text-align:center;">5007</td><td style="padding:9px 10px; text-align:center;">' + Number(it.quantity || 1) + '</td><td style="padding:9px 10px; text-align:right;">' + RUPEE_SVG + inr(it.unit_price) + '</td><td style="padding:9px 10px; text-align:right; font-weight:800;">' + RUPEE_SVG + inr(it.total_price) + '</td></tr>';
                        }).join('');
                    }
                    if (isInvoice) {
                        var totalsTable = document.querySelector('.dt-doc-totals');
                        if (totalsTable) {
                            totalsTable.innerHTML =
                                '<tr><td style="padding:5px 8px; color:#64748B;">Taxable Subtotal</td><td style="padding:5px 8px; text-align:right; font-weight:700;">' + RUPEE_SVG + inr(o.subtotal) + '</td></tr>' +
                                '<tr><td style="padding:5px 8px; color:#15803D;">Discount Applied</td><td style="padding:5px 8px; text-align:right; color:#15803D;">-' + RUPEE_SVG + inr(o.discount || 0) + '</td></tr>' +
                                '<tr><td style="padding:5px 8px; color:#64748B;">GST (5%)</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(o.gst_amount || 0) + '</td></tr>' +
                                '<tr class="total-row" style="background:#FAF5E8; border-top:2px solid #8A681F; border-bottom:2px solid #8A681F;"><td style="padding:8px; font-weight:800;">Grand Total</td><td style="padding:8px; text-align:right; font-weight:900; color:#8A681F;">' + RUPEE_SVG + inr(o.total_amount) + '</td></tr>';
                        }
                    }
                } else if (isLabel) {
                    var labelCard = document.querySelector('.dt-shipping-label-card');
                    if (labelCard) {
                        var hdrCarrier = labelCard.querySelector('div[style*="font-size:16px"]');
                        if (hdrCarrier) hdrCarrier.textContent = String(o.courier_name || 'SURAT CENTRAL DEPOT EXPRESS').toUpperCase();
                        var awbLine = labelCard.querySelector('div[style*="letter-spacing:5px"]');
                        if (awbLine) awbLine.textContent = 'AWB: ' + (o.tracking_number || ordNum);
                        var consigneeName = labelCard.querySelector('div[style*="font-size:14px"][style*="font-weight:800"]');
                        if (consigneeName) consigneeName.textContent = custName;
                        var consigneeAddr = consigneeName ? consigneeName.nextElementSibling : null;
                        if (consigneeAddr) consigneeAddr.textContent = addrLine;
                    }
                }
            })
            .catch(function () {});
    }

    /* ── 5. Customers Pending, View 360 & Edit ── */
    function hydrateCustomersPages() {
        if (path.indexOf('/admin/customers/pending') === 0) {
            apiJson('/api/customers.php')
                .then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.customers)) return;
                    var pending = data.customers.filter(function (c) { return String(c.status || '').toLowerCase() === 'pending'; });
                    var badge = document.querySelector('.dt-cust-badge');
                    if (badge) {
                        badge.className = 'dt-cust-badge ' + (pending.length > 0 ? 'gold' : 'green');
                        badge.textContent = pending.length + ' Awaiting Review';
                    }
                    var tbody = document.querySelector('.dt-cust-table tbody');
                    if (!tbody) return;
                    if (pending.length === 0) {
                        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:40px; color:#8C8478; font-weight:700;">No trade applications are waiting for review.</td></tr>';
                        return;
                    }
                    tbody.innerHTML = pending.map(function (c) {
                        var tierLabel = c.type === 'wholesale' ? 'Wholesale' : c.type === 'reseller' ? 'Reseller' : 'Retail';
                        return (
                            '<tr id="pendingRow_' + Number(c.id) + '">' +
                            '<td><strong style="font-size:13px;">' + esc(c.name) + '</strong><div style="font-size:11px; color:#8C8478;">Customer #' + Number(c.id) + '</div></td>' +
                            '<td style="font-size:12px;"><div>' + esc(c.phone) + '</div>' + (c.email ? '<div style="color:#8C8478;">' + esc(c.email) + '</div>' : '') + '</td>' +
                            '<td><span class="adm-badge gold" style="font-size:0.68rem;">' + esc(tierLabel) + '</span></td>' +
                            '<td style="font-size:12px;">' + (c.gstin ? 'GSTIN: ' + esc(c.gstin) : '<span style="color:#B45309; font-weight:700;">Manual verify</span>') + '</td>' +
                            '<td style="font-size:12px;">' + esc([c.city, c.state].filter(Boolean).join(', ') || '—') + '</td>' +
                            '<td style="font-size:12px; color:#8C8478;">' + esc((c.created_at || '').slice(0, 10)) + '</td>' +
                            '<td style="text-align:right; white-space:nowrap;">' +
                            '  <button type="button" class="dt-btn dt-btn-gold" style="height:28px; font-size:11.5px;" onclick="if(typeof dtDecideTradeAccount===\'function\')dtDecideTradeAccount(' + Number(c.id) + ',\'active\',\'' + escJs(c.name) + '\',\'' + escJs(tierLabel) + '\')">Approve</button> ' +
                            '  <button type="button" class="dt-btn dt-btn-pale" style="height:28px; font-size:11.5px; color:#b32d2e;" onclick="if(typeof dtDecideTradeAccount===\'function\')dtDecideTradeAccount(' + Number(c.id) + ',\'suspended\',\'' + escJs(c.name) + '\',\'' + escJs(tierLabel) + '\')">Reject</button>' +
                            '</td></tr>'
                        );
                    }).join('');
                })
                .catch(function () {});
            return;
        }

        var cidRaw = qParam('id');
        var cid = Number(cidRaw.replace(/[^0-9]/g, ''));

        if (path.indexOf('/admin/customers/edit') === 0 && cid > 0) {
            var editForm = document.getElementById('dtCustEditForm');
            if (editForm) {
                editForm.querySelectorAll('input, select, textarea').forEach(function (f) {
                    f.addEventListener('input', function () { f.dataset.dtDirty = '1'; }, { passive: true });
                    f.addEventListener('change', function () { f.dataset.dtDirty = '1'; }, { passive: true });
                });
            }
            apiJson('/api/customers.php?id=' + cid)
                .then(function (data) {
                    if (!data || !data.success || !data.customer) return;
                    var c = data.customer;
                    var parts = String(c.name || '').trim().split(/\s+/);
                    var f = parts[0] || '';
                    var l = parts.slice(1).join(' ');
                    var setVal = function (id, val) {
                        var el = document.getElementById(id);
                        if (!el || el.dataset.dtDirty === '1' || document.activeElement === el) return;
                        el.value = val == null ? '' : String(val);
                    };
                    setVal('custEditFirstName', f);
                    setVal('custEditLastName', l);
                    setVal('custEditPhone', c.phone || '');
                    setVal('custEditGstin', c.gstin || '');
                    setVal('dtCustEmailField', c.email || '');
                    setVal('custEditCity', c.city || '');
                    setVal('custEditState', c.state || '');
                    setVal('custEditStatus', String(c.status || 'active').toLowerCase());
                    setVal('custEditType', String(c.type || 'retail').toLowerCase());
                    setVal('custEditTier', c.tier || 'Standard');
                    window.__dtEditHydrated = true;

                    var hBadge = document.querySelector('.dt-cust-badge');
                    if (hBadge) hBadge.textContent = '#' + cid;
                    document.querySelectorAll('a[href*="/admin/customers/view.php"]').forEach(function (a) {
                        a.href = '/admin/customers/view.php?id=' + cid;
                    });
                    var av = document.querySelector('.dt-cust-avatar');
                    if (av) av.textContent = ((f.charAt(0) + (l.charAt(0) || '')).toUpperCase()) || 'C';
                })
                .catch(function () {});
            return;
        }

        if (path.indexOf('/admin/customers/view') === 0 && cid > 0) {
            Promise.all([
                apiJson('/api/customers.php?id=' + cid),
                apiJson('/api/orders.php').catch(function () { return { orders: [] }; }),
            ])
                .then(function (pair) {
                    var cData = pair[0];
                    var oData = pair[1];
                    if (!cData || !cData.success || !cData.customer) return;
                    var c = cData.customer;
                    var custOrders = (oData.orders || []).filter(function (o) {
                        return Number(o.customer_id) === cid || (c.phone && String(o.customer_phone || '').slice(-10) === String(c.phone).slice(-10));
                    });
                    var hBadge = document.querySelector('.dt-cust-badge');
                    if (hBadge) hBadge.textContent = '#' + cid;
                    var nameEl = document.querySelector('.dt-cust-dossier-name');
                    if (nameEl) nameEl.textContent = c.name || 'Customer';
                    var subEl = document.querySelector('.dt-cust-subtitle');
                    if (subEl) subEl.textContent = 'Lifetime orders, address book and account standing for ' + (c.name || '') + '.';
                    document.querySelectorAll('a[href*="/admin/customers/edit.php"]').forEach(function (a) {
                        a.href = '/admin/customers/edit.php?id=' + cid;
                    });
                    var spend = custOrders.reduce(function (s, o) { return s + Number(o.total_amount || 0); }, 0) || Number(c.lifetime_spend || 0);
                    var cnt = custOrders.length || Number(c.total_orders || 0);
                    var finVals = document.querySelectorAll('.dt-cust-fin-val');
                    if (finVals[0]) finVals[0].innerHTML = RUPEE_SVG + inr(spend);
                    if (finVals[1]) finVals[1].textContent = cnt + (cnt === 1 ? ' Order' : ' Orders');
                    if (finVals[2]) finVals[2].innerHTML = RUPEE_SVG + inr(cnt > 0 ? spend / cnt : 0);
                    if (finVals[3]) finVals[3].innerHTML = RUPEE_SVG + inr(c.outstanding_balance || 0);
                })
                .catch(function () {});
        }
    }

    /* ── 6. Coupons Active & Expired (/admin/marketing/*.php) ── */
    function hydrateCoupons() {
        var tbody = document.getElementById('couponsTableBody');
        var isExpired = path.indexOf('/admin/marketing/expired') === 0;
        if (!tbody && !isExpired) return;

        apiJson('/api/coupons.php')
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.coupons)) return;
                var all = data.coupons;

                if (isExpired) {
                    var expBody = document.querySelector('.adm-table tbody');
                    var exp = all.filter(function (c) { return String(c.status || 'active') !== 'active'; });
                    if (expBody) {
                        expBody.innerHTML = exp.length === 0
                            ? '<tr><td colspan="6" style="text-align:center; padding:32px; color:#64748B;">No expired or inactive coupons.</td></tr>'
                            : exp.map(function (c) {
                                var isFlat = c.discount_type === 'flat' || c.discount_type === 'fixed';
                                return (
                                    '<tr id="expiredRow_' + Number(c.id) + '">' +
                                    '<td><code style="font-size:13px; background:#FEF2F2; padding:3px 8px; border-radius:6px; color:#DC2626; font-weight:900; border:1px dashed #F87171;">' + esc(c.code) + '</code></td>' +
                                    '<td><strong>' + esc(c.title || 'Promo Voucher') + '</strong></td>' +
                                    '<td><strong>' + (isFlat ? RUPEE_SVG + inr(c.discount_value) + ' Flat' : Number(c.discount_value) + '%') + '</strong></td>' +
                                    '<td>' + Number(c.used_count || 0) + ' / ' + (Number(c.usage_limit || 0) > 0 ? Number(c.usage_limit) : 'Unlimited') + '</td>' +
                                    '<td><span class="adm-badge danger">Inactive</span></td>' +
                                    '<td style="text-align:right;"><button type="button" class="dt-btn dt-btn-gold" style="height:28px; padding:0 10px; font-size:11.5px;" onclick="if(typeof reactivateCoupon===\'function\')reactivateCoupon(' + Number(c.id) + ',\'' + escJs(c.code) + '\')">+ Extend (+30 Days)</button></td>' +
                                    '</tr>'
                                );
                            }).join('');
                    }
                    return;
                }

                tbody.innerHTML = all
                    .map(function (c) {
                        var id = Number(c.id);
                        var chan = String(c.channel || 'all').toLowerCase();
                        var st = String(c.status || 'active').toLowerCase();
                        var isFlat = c.discount_type === 'flat' || c.discount_type === 'fixed';
                        var nextSt = st === 'active' ? 'inactive' : 'active';
                        var nextLabel = st === 'active' ? 'Pause' : 'Activate';
                        return (
                            '<tr id="couponRow_' + id + '" data-channel="' + esc(chan) + '" data-code="' + esc(String(c.code || '').toLowerCase()) + '" data-title="' + esc(String(c.title || '').toLowerCase()) + '">' +
                            '<td><div style="display:flex; flex-direction:column; gap:3px;"><div style="display:flex; align-items:center; gap:6px;">' +
                            '  <code style="font-size:13px; background:#FAF5E8; padding:3px 8px; border-radius:6px; color:#8A681F; font-weight:900; border:1.5px dashed #D4AF37;">' + esc(c.code) + '</code>' +
                            '  <button type="button" class="dt-btn dt-btn-pale" style="height:22px; padding:0 6px; font-size:10px;" onclick="navigator.clipboard.writeText(\'' + escJs(c.code) + '\')">Copy</button>' +
                            '</div><span style="font-size:11.5px; color:#64748B;">' + esc(c.title || 'Promo Voucher') + '</span></div></td>' +
                            '<td><span class="dt-channel-pill dt-channel-' + esc(chan) + '">' + esc(chan.toUpperCase()) + '</span></td>' +
                            '<td><strong style="color:#181512;">' + (isFlat ? RUPEE_SVG + ' ' + inr(c.discount_value) + ' Flat OFF' : Number(c.discount_value) + '% OFF') + '</strong></td>' +
                            '<td>' + (Number(c.min_order_value || 0) > 0 ? RUPEE_SVG + ' ' + inr(c.min_order_value) : 'No Minimum') + '</td>' +
                            '<td>' + (Number(c.max_discount || 0) > 0 ? RUPEE_SVG + ' ' + inr(c.max_discount) : 'No Cap') + '</td>' +
                            '<td><strong>' + Number(c.used_count || 0) + '</strong> / ' + (Number(c.usage_limit || 0) > 0 ? Number(c.usage_limit) : '∞') + '</td>' +
                            '<td><span class="adm-badge ' + (st === 'active' ? 'success' : 'danger') + '">' + esc(st === 'active' ? 'Active' : 'Paused') + '</span></td>' +
                            '<td style="text-align:right; white-space:nowrap;">' +
                            '  <button type="button" class="dt-btn dt-btn-pale" style="height:28px; padding:0 9px; font-size:11px;" onclick="if(typeof toggleCouponStatus===\'function\')toggleCouponStatus(' + id + ',\'' + nextSt + '\')">' + nextLabel + '</button> ' +
                            '  <button type="button" class="dt-btn dt-btn-pale" style="height:28px; padding:0 9px; font-size:11px; color:#DC2626; border-color:#FCA5A5;" onclick="if(typeof deleteCoupon===\'function\')deleteCoupon(' + id + ',\'' + escJs(c.code) + '\')">Delete</button>' +
                            '</td></tr>'
                        );
                    })
                    .join('');
            })
            .catch(function () {});
    }

    /* ── 7. Inventory Depot, Low-Stock, Ledger & Stock Selects ── */
    function hydrateInventory() {
        if (path.indexOf('/admin/inventory') !== 0) return;

        if (path.indexOf('/admin/inventory/ledger') === 0) {
            apiJson('/api/inventory_ledger.php')
                .then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.ledger)) return;
                    var badge = document.querySelector('.adm-page-title .adm-badge');
                    if (badge) badge.textContent = data.ledger.length + ' Audit Entries';
                    var tbody = document.querySelector('.adm-table tbody');
                    if (!tbody) return;
                    if (data.ledger.length === 0) {
                        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:32px; color:#64748B;">No inventory movements recorded yet.</td></tr>';
                        return;
                    }
                    tbody.innerHTML = data.ledger.map(function (rec) {
                        var adj = Number(rec.adjustment_qty || rec.delta || 0);
                        var mtype = String(rec.movement_type || (adj >= 0 ? 'inward' : 'outward'));
                        var col = adj > 0 ? '#15803D' : adj < 0 ? '#DC2626' : '#64748B';
                        return (
                            '<tr>' +
                            '<td><strong>' + esc((rec.created_at || '').slice(0, 19)) + '</strong></td>' +
                            '<td><code style="background:#FAF5E8; padding:2px 6px; border-radius:4px; color:#8A681F; font-weight:700; border:1px solid #D4AF37; font-size:11px;">' + esc(rec.sku || 'DT-SKU') + '</code><div style="font-weight:700; font-size:12px; margin-top:2px;">' + esc(rec.product_title) + '</div></td>' +
                            '<td><span class="adm-badge gold" style="font-size:10.5px;">' + esc(mtype.toUpperCase()) + '</span></td>' +
                            '<td>' + Number(rec.previous_qty || 0) + '</td>' +
                            '<td><strong style="color:' + col + ';">' + (adj > 0 ? '+' : '') + adj + ' pcs</strong></td>' +
                            '<td><strong>' + Number(rec.new_qty || 0) + '</strong></td>' +
                            '<td>' + esc(rec.reason || '—') + (rec.reference_id ? '<br><small style="color:#8A681F;">Ref: #' + esc(rec.reference_id) + '</small>' : '') + '</td>' +
                            '<td style="text-align:right;">' + esc(rec.operator || 'Admin') + '</td>' +
                            '</tr>'
                        );
                    }).join('');
                })
                .catch(function () {});
            return;
        }

        apiJson('/api/products.php?include_drafts=1')
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.products)) return;
                var list = data.products;

                // Refresh select dropdowns on stock-in / stock-out / adjustment pages
                ['inwardProductSelect', 'outwardProductSelect', 'adjustProductSelect'].forEach(function (selId) {
                    var sel = document.getElementById(selId);
                    if (!sel) return;
                    sel.innerHTML = list.map(function (p) {
                        return '<option value="' + Number(p.id) + '" data-sku="' + esc(p.sku) + '" data-title="' + esc(p.title) + '">' + esc(p.sku) + ' — ' + esc(p.title) + ' (Cur: ' + Number(p.stock_qty || 0) + ')</option>';
                    }).join('');
                });

                // Low Stock table
                var lowBody = document.getElementById('lowStockTableBody');
                if (lowBody) {
                    var low = list.filter(function (p) { return Number(p.stock_qty || 0) <= 25; });
                    if (low.length === 0) low = list.slice().sort(function (a, b) { return Number(a.stock_qty) - Number(b.stock_qty); }).slice(0, 3);
                    var bEl = document.querySelector('.adm-page-title .adm-badge');
                    if (bEl) bEl.textContent = low.length + ' SKUs Low';
                    lowBody.innerHTML = low.map(function (p) {
                        var qty = Number(p.stock_qty || 0);
                        return (
                            '<tr id="stockRow_' + Number(p.id) + '">' +
                            '<td><code style="background:#FAF5E8; padding:2px 6px; border-radius:4px; color:#8A681F; font-weight:700; border:1px solid #D4AF37;">' + esc(p.sku) + '</code><div style="font-weight:700; margin-top:3px;">' + esc(p.title) + '</div></td>' +
                            '<td><span class="adm-badge gold">' + esc(p.category_name || 'Sarees') + '</span></td>' +
                            '<td><strong id="stockQtyVal_' + Number(p.id) + '" style="color:' + (qty <= 10 ? '#DC2626' : '#B45309') + ';">' + qty + ' units</strong></td>' +
                            '<td>25 units</td>' +
                            '<td><strong>' + RUPEE_SVG + ' ' + inr(p.retail_price || p.mrp) + '</strong></td>' +
                            '<td style="text-align:right;"><button type="button" class="dt-btn dt-btn-gold" style="height:28px; padding:0 12px; font-size:11.5px;" onclick="if(typeof reorderSingleSku===\'function\')reorderSingleSku(' + Number(p.id) + ',\'' + escJs(p.title) + '\',50)">Re-Order +50 pcs</button></td>' +
                            '</tr>'
                        );
                    }).join('');
                    return;
                }

                // Main Inventory Index
                var invBody = document.querySelector('.adm-table tbody');
                if (invBody && (path === '/admin/inventory/' || path === '/admin/inventory/index.php')) {
                    var totalUnits = 0;
                    var totalVal = 0;
                    var lowCnt = 0;
                    list.forEach(function (p) {
                        var qty = Number(p.stock_qty || 0);
                        totalUnits += qty;
                        totalVal += qty * Number(p.wholesale_price || p.retail_price || 0);
                        if (qty <= 15) lowCnt++;
                    });
                    var skuBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (skuBadge) skuBadge.textContent = list.length + ' SKUs';
                    var kpiCards = document.querySelectorAll('.adm-kpi-card');
                    if (kpiCards[0]) {
                        var v0 = kpiCards[0].querySelector('.adm-kpi-val');
                        if (v0) v0.textContent = String(list.length);
                        var d0 = kpiCards[0].querySelector('.adm-kpi-delta');
                        if (d0) d0.textContent = inr(totalUnits) + ' Total Depot Units';
                    }
                    if (kpiCards[1]) {
                        var v1 = kpiCards[1].querySelector('.adm-kpi-val');
                        if (v1) v1.innerHTML = totalVal >= 100000 ? RUPEE_SVG + (totalVal / 100000).toFixed(2) + ' Lakhs' : RUPEE_SVG + inr(totalVal);
                    }
                    if (kpiCards[2]) {
                        var v2 = kpiCards[2].querySelector('.adm-kpi-val');
                        if (v2) v2.textContent = String(lowCnt);
                    }
                    invBody.innerHTML = list.map(function (p) {
                        var qty = Number(p.stock_qty || 0);
                        var statusCls = qty <= 0 ? 'danger' : qty <= 15 ? 'warning' : 'success';
                        var statusTxt = qty <= 0 ? 'Out of Stock' : qty <= 15 ? 'Low Stock' : 'Healthy';
                        return (
                            '<tr>' +
                            '<td><code style="background:#FAF5E8; padding:2px 6px; border-radius:4px; color:#8A681F; font-weight:700; border:1px solid #D4AF37;">' + esc(p.sku) + '</code></td>' +
                            '<td><strong>' + esc(p.title) + '</strong><br><small style="color:#64748B;">' + esc(p.category_name) + '</small></td>' +
                            '<td><strong id="stock-val-' + Number(p.id) + '" style="color:' + (qty <= 15 ? '#DC2626' : '#15803D') + ';">' + qty + ' units</strong></td>' +
                            '<td><span id="stock-badge-' + Number(p.id) + '" class="adm-badge ' + statusCls + '">' + statusTxt + '</span></td>' +
                            '<td style="text-align:right; white-space:nowrap;">' +
                            '  <button type="button" class="dt-btn dt-btn-pale" style="height:26px; padding:0 9px; font-size:11px;" onclick="if(typeof quickAdjustStock===\'function\')quickAdjustStock(' + Number(p.id) + ',-10,\'' + escJs(p.sku) + '\')">-10</button> ' +
                            '  <button type="button" class="dt-btn dt-btn-gold" style="height:26px; padding:0 9px; font-size:11px;" onclick="if(typeof quickAdjustStock===\'function\')quickAdjustStock(' + Number(p.id) + ',10,\'' + escJs(p.sku) + '\')">+10</button>' +
                            '</td></tr>'
                        );
                    }).join('');
                }
            })
            .catch(function () {});
    }

    /* ── 8. Users & Cloud Media Library ── */
    function hydrateUsersAndMedia() {
        if (path.indexOf('/admin/users') === 0) {
            apiJson('/api/users.php')
                .then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.users)) return;
                    var badge = document.querySelector('.adm-card-title .dt-badge, .adm-page-title .dt-badge');
                    if (badge) badge.textContent = data.users.length + ' Accounts';
                    var tbody = document.querySelector('.adm-table tbody');
                    if (!tbody) return;
                    var isAdminsSub = path.indexOf('/admin/users/admins') === 0;
                    tbody.innerHTML = data.users.map(function (u) {
                        var id = Number(u.id);
                        var isSuper = String(u.role) === 'super_admin';
                        var st = String(u.status || 'active');
                        if (isAdminsSub) {
                            return (
                                '<tr>' +
                                '<td><strong style="color:#111827;">' + esc(u.name) + '</strong><div style="font-size:0.72rem; color:#94A3B8;">ID #' + id + '</div></td>' +
                                '<td>' + esc(u.email) + '</td>' +
                                '<td>' + esc(u.phone || '—') + '</td>' +
                                '<td><span class="dt-badge ' + (isSuper ? 'gold' : 'info') + '">' + esc(String(u.role || 'admin').replace(/_/g, ' ')) + '</span></td>' +
                                '<td><span class="dt-badge ' + (st === 'active' ? 'success' : 'danger') + '">' + esc(st) + '</span></td>' +
                                '<td><span class="dt-badge info">Live</span></td>' +
                                '<td>' + esc(u.last_login || 'Recently') + '</td>' +
                                '<td style="text-align:right;">' +
                                (!isSuper ? '<button type="button" onclick="if(typeof dtDeleteUser===\'function\')dtDeleteUser(' + id + ',\'' + escJs(u.name) + '\')" class="dt-btn-danger">Delete</button>' : '<span class="dt-badge gold">Owner</span>') +
                                '</td></tr>'
                            );
                        }
                        return (
                            '<tr>' +
                            '<td><div style="font-weight:800; color:#111827;">' + esc(u.name) + '</div><div style="font-size:0.74rem; color:#64748B;">ID #' + id + '</div></td>' +
                            '<td><div style="font-weight:600; color:#1F2937;">' + esc(u.email) + '</div><div style="font-size:0.74rem; color:#64748B;">' + esc(u.phone || 'No phone linked') + '</div></td>' +
                            '<td><span class="dt-badge ' + (isSuper ? 'gold' : 'info') + '">' + esc(String(u.role || 'admin').replace(/_/g, ' ')) + '</span></td>' +
                            '<td><span class="dt-badge ' + (st === 'active' ? 'success' : 'danger') + '">' + esc(st) + '</span></td>' +
                            '<td><span class="dt-badge info">Active</span></td>' +
                            '<td>' + esc(u.last_login || 'Verified') + '</td>' +
                            '<td style="text-align:right;"><div style="display:inline-flex; gap:6px;">' +
                            '  <button type="button" onclick="if(typeof dtOpenEditUser===\'function\')dtOpenEditUser(' + id + ',\'' + escJs(u.name) + '\',\'' + escJs(u.email) + '\',\'' + escJs(u.phone || '') + '\',\'' + escJs(u.role) + '\')" class="dt-btn-pale">Edit</button>' +
                            '  <button type="button" onclick="if(typeof dtToggleUserStatus===\'function\')dtToggleUserStatus(' + id + ')" class="dt-btn-pale">' + (st === 'active' ? 'Deactivate' : 'Activate') + '</button>' +
                            (!isSuper ? '  <button type="button" onclick="if(typeof dtDeleteUser===\'function\')dtDeleteUser(' + id + ',\'' + escJs(u.name) + '\')" class="dt-btn-danger">Delete</button>' : '') +
                            '</div></td></tr>'
                        );
                    }).join('');
                })
                .catch(function () {});
        }

        if (path.indexOf('/admin/media') === 0) {
            apiJson('/api/media/index.php')
                .then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.files) || data.files.length === 0) return;
                    var grid = document.querySelector('div[style*="minmax(160px, 1fr)"]');
                    if (!grid) return;
                    data.files.forEach(function (f) {
                        var key = String(f.file_key || '');
                        if (!key || grid.querySelector('[data-dt-media-key="' + CSS.escape(key) + '"]')) return;
                        var card = document.createElement('div');
                        card.setAttribute('data-dt-media-key', key);
                        card.style.cssText = 'border:1.5px solid #D4AF37; border-radius:8px; overflow:hidden; background:#FAF5E8; text-align:center;';
                        var url = f.public_url || ('/media/' + key);
                        card.innerHTML =
                            '<img src="' + esc(url) + '" onerror="this.src=\'/assets/images/product1.png\';" style="width:100%; height:130px; object-fit:cover; border-bottom:1px solid #E5E1D7;">' +
                            '<div style="padding:8px 6px;">' +
                            '<div style="font-size:0.72rem; font-weight:700; color:#181512; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + esc(f.filename || key) + '</div>' +
                            '<div style="font-size:0.65rem; color:#8A681F; font-weight:700; margin-top:2px;">' + (Number(f.size_bytes || 0) / 1024).toFixed(1) + ' KB • KV/D1</div>' +
                            '<div style="margin-top:6px; display:flex; gap:4px; justify-content:center;">' +
                            '<a href="' + esc(url) + '" target="_blank" class="dt-btn dt-btn-gold" style="padding:2px 6px; font-size:0.65rem; text-decoration:none;">View</a>' +
                            '<button type="button" class="dt-btn dt-btn-pale" style="padding:2px 6px; font-size:0.65rem; color:#DC2626;" data-del-key="' + esc(key) + '">Delete</button>' +
                            '</div></div>';
                        var delBtn = card.querySelector('[data-del-key]');
                        if (delBtn) {
                            delBtn.addEventListener('click', function () {
                                fetch('/api/media/delete.php', {
                                    method: 'POST',
                                    credentials: 'same-origin',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ file_key: key }),
                                })
                                    .then(function (r) { return r.json(); })
                                    .then(function (res) {
                                        if (res && res.success) card.remove();
                                    });
                            });
                        }
                        grid.prepend(card);
                    });
                })
                .catch(function () {});
        }
    }

    function boot() {
        hydrateSettings();
        hydrateProductsList();
        hydrateCategories();
        hydrateBrands();
        hydrateAttributes();
        hydrateOrdersList();
        hydrateOrderDetailAndDocs();
        hydrateCustomersPages();
        hydrateCoupons();
        hydrateInventory();
        hydrateUsersAndMedia();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
