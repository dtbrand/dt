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
        return String(v == null ? '' : v)
            .replace(/\\/g, '\\\\')
            .replace(/'/g, "\\'");
    }

    function inr(n) {
        return Math.round(Number(n || 0)).toLocaleString('en-IN');
    }

    var RUPEE_SVG =
        '<svg class="dt-rupee-svg" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1.5px; display:inline-block;"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>';

    function qParam(name) {
        try {
            return (new URLSearchParams(window.location.search).get(name) || '').trim();
        } catch {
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
                        if (gw.raw_gateway_key && keys.indexOf(gw.raw_gateway_key) === -1)
                            keys.push(gw.raw_gateway_key);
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
                              ? '<span style="color:#B45309; font-weight:700;">Low stock</span> <span style="color:#64748B;">(' +
                                qty +
                                ')</span>'
                              : '<span style="color:#15803D; font-weight:700;">In stock</span> <span style="color:#64748B;">(' +
                                qty +
                                ')</span>';

                        return (
                            '<tr id="' +
                            esc(rowId) +
                            '" data-cat="' +
                            esc(catName) +
                            '" data-brand="' +
                            esc(brandName) +
                            '" data-stock="' +
                            esc(stockAttr) +
                            '" data-status="' +
                            esc(statusLabel) +
                            '" data-featured="' +
                            (isFeat ? '1' : '0') +
                            '" style="border-bottom:1px solid #f0f0f1; transition:background 0.15s;"' +
                            ' onmouseover="this.style.background=\'#FDFBF7\'" onmouseout="this.style.background=\'transparent\'">' +
                            '<td style="text-align:center; padding:10px 8px;"><input type="checkbox" class="wp-row-check" value="' +
                            Number(p.id) +
                            '" style="cursor:pointer; width:14px; height:14px;"></td>' +
                            '<td style="padding:10px 6px;"><img src="' +
                            esc(img) +
                            '" onerror="this.src=\'/assets/images/product1.png\'" alt="" style="width:42px; height:42px; object-fit:cover; border-radius:4px; border:1px solid #E2DFD7;"></td>' +
                            '<td style="padding:10px 10px;">' +
                            '  <strong style="font-size:12.5px; color:#111827; display:block;"><a href="/admin/products/edit.php?id=' +
                            Number(p.id) +
                            '" style="color:#111827; text-decoration:none;">' +
                            esc(p.title) +
                            '</a>' +
                            (isDraft
                                ? ' <span class="adm-badge warning" style="font-size:9.5px; margin-left:4px;">Draft</span>'
                                : '') +
                            '</strong>' +
                            '  <div class="row-actions" style="font-size:11px; margin-top:4px; display:flex; gap:6px; flex-wrap:wrap;">' +
                            '    <span style="color:#64748B;">ID: ' +
                            Number(p.id) +
                            '</span> | ' +
                            '    <a href="/admin/products/edit.php?id=' +
                            Number(p.id) +
                            '" style="color:#1D4ED8; font-weight:600;">Edit</a> | ' +
                            '    <a href="javascript:void(0)" onclick="openProductQuickEdit(' +
                            Number(p.id) +
                            ", '" +
                            escJs(p.title) +
                            "', '" +
                            escJs(p.sku) +
                            "', " +
                            rp +
                            ', ' +
                            resPrice +
                            ', ' +
                            mrp +
                            ', ' +
                            wp +
                            ', ' +
                            qty +
                            ", '" +
                            escJs(catName) +
                            "', '" +
                            escJs(p.status || 'in_stock') +
                            '\')" style="color:#8A681F; font-weight:700;">Quick Edit</a> | ' +
                            '    <a href="javascript:void(0)" onclick="duplicateProductRow(\'' +
                            esc(rowId) +
                            '\')" style="color:#1D4ED8; font-weight:600;">Duplicate</a> | ' +
                            '    <a href="javascript:void(0)" onclick="trashProductRow(\'' +
                            esc(rowId) +
                            "', '" +
                            escJs(p.title) +
                            '\')" style="color:#DC2626; font-weight:600;">Trash</a>' +
                            '  </div>' +
                            '</td>' +
                            '<td style="padding:10px 8px; font-family:monospace; font-size:11.5px; font-weight:700; color:#8A681F;">' +
                            esc(p.sku) +
                            '</td>' +
                            '<td style="padding:10px 8px; font-size:12px;">' +
                            stockBadge +
                            '</td>' +
                            '<td style="padding:10px 8px; font-size:12px;">' +
                            '  <div style="font-weight:800; color:#111827;">' +
                            RUPEE_SVG +
                            inr(rp) +
                            '</div>' +
                            '  <div style="font-size:10.5px; color:#8A681F; font-weight:700;">Whl: ' +
                            RUPEE_SVG +
                            inr(wp) +
                            '</div>' +
                            '</td>' +
                            '<td style="padding:10px 8px;"><span class="adm-badge gold" style="font-size:10.5px;">' +
                            esc(catName) +
                            '</span></td>' +
                            '<td style="padding:10px 8px; font-size:11.5px; font-weight:600; color:#334155;">' +
                            esc(brandName) +
                            '</td>' +
                            '<td style="padding:10px 8px; font-size:11.5px; font-weight:700; color:#8A681F;">' +
                            Number(p.rating || 4.9).toFixed(1) +
                            ' (' +
                            Number(p.reviews_count || 0) +
                            ')</td>' +
                            '<td style="text-align:center; padding:10px 6px;">' +
                            '  <button type="button" class="wp-star-btn ' +
                            (isFeat ? 'active' : '') +
                            '" title="Toggle Featured" onclick="toggleFeaturedProduct(this, \'' +
                            esc(rowId) +
                            "', '" +
                            escJs(p.title) +
                            '\')" style="display:inline-flex; align-items:center; justify-content:center; padding:0; background:none; border:none; cursor:pointer; color:' +
                            (isFeat ? '#D4AF37' : '#CBD5E1') +
                            ';">' +
                            '    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="' +
                            (isFeat ? '#8A681F' : '#94A3B8') +
                            '" stroke-width="1.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
                            '  </button>' +
                            '</td>' +
                            '<td style="padding:10px 8px; font-size:11px; color:#64748B;"><div>Published</div><div>' +
                            esc((p.created_at || '2026').slice(0, 10)) +
                            '</div></td>' +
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
                    var numEl = card.querySelector(
                        '.adm-kpi-val, div[style*="font-size:17px"], div[style*="font-size:18px"]'
                    );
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
                            '<tr id="cat-row-' +
                            id +
                            '" data-cat-status="' +
                            esc(st) +
                            '" data-cat-count="' +
                            cnt +
                            '" data-cat-name="' +
                            esc(name) +
                            '" data-cat-slug="' +
                            esc(slug) +
                            '" style="border-bottom:1px solid #f0f0f1;">' +
                            '<td style="text-align:center; padding:10px 8px;"><input type="checkbox" class="cat-row-check" value="' +
                            id +
                            '" style="cursor:pointer;"></td>' +
                            '<td style="padding:8px;"><img src="' +
                            esc(img) +
                            '" onerror="this.src=\'/assets/images/product1.png\'" style="width:36px; height:36px; border-radius:4px; object-fit:cover; border:1px solid #E2DFD7;"></td>' +
                            '<td style="padding:10px 12px;"><strong style="color:#111827;">' +
                            esc(name) +
                            '</strong>' +
                            '  <div class="row-actions" style="font-size:11px; margin-top:3px; display:flex; gap:6px;">' +
                            '    <a href="javascript:void(0)" onclick="if(typeof openQuickEditCat===\'function\')openQuickEditCat(' +
                            id +
                            '); return false;" style="color:#1D4ED8; font-weight:600; text-decoration:none;">Quick Edit</a> | ' +
                            '    <a href="javascript:void(0)" onclick="if(typeof dtCatDelete===\'function\')dtCatDelete(' +
                            id +
                            '); return false;" style="color:#DC2626; font-weight:600; text-decoration:none;">Delete</a>' +
                            '  </div></td>' +
                            '<td style="padding:10px 12px; font-size:12px; color:#64748B;">' +
                            esc(desc) +
                            '</td>' +
                            '<td style="padding:10px 12px;"><code>' +
                            esc(slug) +
                            '</code></td>' +
                            '<td style="padding:10px 12px;"><span class="adm-badge ' +
                            (st === 'active' ? 'success' : 'warning') +
                            '">' +
                            esc(st === 'active' ? 'Active' : 'Hidden') +
                            '</span></td>' +
                            '<td style="padding:10px 12px; text-align:right;"><strong>' +
                            cnt +
                            '</strong></td>' +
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
                        var initials =
                            name
                                .split(/\s+/)
                                .slice(0, 2)
                                .map(function (w) {
                                    return w.charAt(0).toUpperCase();
                                })
                                .join('') || 'DT';
                        var avatarHtml =
                            logo && logo.indexOf('logo.png') === -1
                                ? '<img src="' +
                                  esc(logo) +
                                  '" alt="" style="width:40px;height:40px;object-fit:cover;border-radius:8px;border:1px solid #D4AF37;">'
                                : '<div style="width:40px;height:40px;border-radius:8px;background:linear-gradient(135deg,#181512,#3D342A);color:#D4AF37;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;">' +
                                  esc(initials) +
                                  '</div>';
                        return (
                            '<tr id="brand-row-' +
                            id +
                            '" style="border-bottom:1px solid #f0f0f1;">' +
                            '<td style="padding:10px 8px;"><input type="checkbox" class="brand-row-check" value="' +
                            id +
                            '" style="cursor:pointer;"></td>' +
                            '<td style="padding:10px 8px;"><div class="dt-brand-avatar" id="brand-avatar-' +
                            id +
                            '">' +
                            avatarHtml +
                            '</div></td>' +
                            '<td style="padding:10px 12px;"><strong style="font-size:14px; color:#181512; display:block;" id="brand-title-' +
                            id +
                            '">' +
                            esc(name) +
                            '</strong>' +
                            '<span style="font-size:12px; color:#646970;" id="brand-tagline-' +
                            id +
                            '">' +
                            esc(desc) +
                            '</span></td>' +
                            '<td style="padding:10px 10px;"><span class="adm-badge gold" id="brand-tier-' +
                            id +
                            '">' +
                            esc(tier) +
                            '</span></td>' +
                            '<td style="padding:10px 10px;"><span class="adm-badge ' +
                            (st === 'active' ? 'success' : 'warning') +
                            '">' +
                            esc(st === 'active' ? 'Active' : st) +
                            '</span></td>' +
                            '<td style="padding:10px 12px; text-align:right; white-space:nowrap;">' +
                            '  <div style="display:inline-flex; gap:6px;">' +
                            '    <button type="button" class="dt-btn-action-pill" onclick="if(typeof openEditBrandModal===\'function\')openEditBrandModal(' +
                            id +
                            ",'" +
                            escJs(name) +
                            "','" +
                            escJs(tier) +
                            "','" +
                            escJs(desc) +
                            "','" +
                            escJs(initials) +
                            "','" +
                            escJs(logo) +
                            '\')" style="background:#FAF5E8; border:1px solid #D4AF37; color:#8A681F;">Edit</button>' +
                            '    <button type="button" class="dt-btn-action-pill" onclick="if(typeof deleteBrandRow===\'function\')deleteBrandRow(' +
                            id +
                            ')" style="background:#FEF2F2; border:1px solid #FECACA; color:#B91C1C;">Delete</button>' +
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
                        } catch {
                            vals = [];
                        }
                        var chips = vals
                            .slice(0, 6)
                            .map(function (v) {
                                var n = typeof v === 'string' ? v : (v && v.name) || '';
                                var h = typeof v === 'object' && v ? v.hex || '' : '';
                                return (
                                    '<span class="dt-attr-chip">' +
                                    (h ? '<span class="dt-color-dot" style="background:' + esc(h) + ';"></span>' : '') +
                                    '<span>' +
                                    esc(n) +
                                    '</span></span>'
                                );
                            })
                            .join('');
                        return (
                            '<tr id="attr-row-' +
                            id +
                            '" style="border-bottom:1px solid #f0f0f1;">' +
                            '<td style="text-align:center; padding:12px 8px;"><input type="checkbox" class="attr-row-check" value="' +
                            id +
                            '" style="cursor:pointer;"></td>' +
                            '<td style="padding:12px 12px;"><strong style="font-size:13.5px; color:#181512; display:block; margin-bottom:2px;">' +
                            esc(a.name) +
                            '</strong>' +
                            '<code style="font-size:11px; color:#646970; background:#f0f0f1; padding:1px 5px; border-radius:3px;">' +
                            esc(a.slug) +
                            '</code></td>' +
                            '<td style="padding:12px 10px;"><span class="adm-badge" style="background:#FAF5E8; border:1px solid #D4AF37; color:#8A681F; font-size:11px; font-weight:700;">' +
                            esc(a.type || 'Text Badge / Pill') +
                            '</span></td>' +
                            '<td style="padding:12px 12px;"><div style="display:flex; flex-wrap:wrap; gap:4px;">' +
                            chips +
                            '</div></td>' +
                            '<td style="padding:12px 10px;"><strong style="color:#8A681F;">' +
                            vals.length +
                            ' terms</strong></td>' +
                            '<td style="padding:12px 12px; text-align:right; white-space:nowrap;">' +
                            '  <button type="button" class="dt-action-pill" onclick="if(typeof openEditAttrModal===\'function\')openEditAttrModal(' +
                            id +
                            ",'" +
                            escJs(a.name) +
                            "','" +
                            escJs(a.slug) +
                            "','" +
                            escJs(a.type || '') +
                            '\')" style="background:#EFF6FF; border-color:#93C5FD; color:#1D4ED8;">Edit</button>' +
                            '  <button type="button" class="dt-action-pill" onclick="if(typeof deleteAttrRow===\'function\')deleteAttrRow(' +
                            id +
                            ')" style="background:#FEF2F2; border-color:#FECACA; color:#DC2626;">Delete</button>' +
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
        if (
            slug === 'index' ||
            slug === 'view' ||
            slug === 'invoice' ||
            slug === 'packing-slip' ||
            slug === 'shipping-label' ||
            slug === 'create' ||
            slug === 'export' ||
            slug === 'ledger'
        ) {
            return 'all';
        }
        if (slug === 'out-for-delivery') return 'out_for_delivery';
        return slug;
    }

    function mapOrderForUi(o) {
        var items = Array.isArray(o.items) ? o.items : [];
        var qtyCount = Number(
            o.items_count ||
                items.reduce(function (s, x) {
                    return s + Number(x.quantity || 1);
                }, 0) ||
                1
        );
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
            items_summary: String(
                o.items_summary ||
                    (items[0] ? items[0].product_title + ' (' + qtyCount + ' pcs)' : 'Handloom Saree Consignment')
            ),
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
                shipping: String(
                    o.shipping_address || [o.city, o.state, o.pincode].filter(Boolean).join(', ') || 'Surat Depot'
                ),
                billing: String(
                    o.shipping_address || [o.city, o.state, o.pincode].filter(Boolean).join(', ') || 'Surat Depot'
                ),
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
                    all: allMapped.length,
                    pending: 0,
                    confirmed: 0,
                    processing: 0,
                    packed: 0,
                    shipped: 0,
                    out_for_delivery: 0,
                    delivered: 0,
                    cancelled: 0,
                    failed: 0,
                    returned: 0,
                    refunded: 0,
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
                    else if (tag.indexOf('DELIVERED') !== -1)
                        numEl.textContent = counts.delivered.toLocaleString('en-IN');
                });

                var shown =
                    filterKey === 'all'
                        ? allMapped
                        : allMapped.filter(function (o) {
                              return o.status === filterKey;
                          });

                var hdrCnt = document.querySelector('.dt-title-counter-badge strong');
                if (hdrCnt) hdrCnt.textContent = shown.length.toLocaleString('en-IN');

                var countDisp = document.getElementById('ordersCountDisplay');
                if (countDisp) {
                    countDisp.textContent =
                        shown.length > 0
                            ? 'Showing 1–' + shown.length + ' of ' + shown.length + ' Orders'
                            : 'Showing 0 Orders';
                }

                if (shown.length === 0) {
                    tbody.innerHTML =
                        '<tr><td colspan="11" style="text-align:center; padding:32px; color:#64748B;">No orders found in this queue.</td></tr>';
                    return;
                }

                tbody.innerHTML = shown
                    .map(function (o) {
                        var idAttr = esc(o.id);
                        var idJs = escJs(o.id);
                        return (
                            '<tr class="dt-order-row" data-id="' +
                            idAttr +
                            '" data-customer="' +
                            esc(o.customer) +
                            '" data-phone="' +
                            esc(o.phone) +
                            '" data-status="' +
                            esc(o.status) +
                            '" data-payment="' +
                            esc(o.payment_status) +
                            '">' +
                            '  <td class="col-check" style="text-align:center;"><input type="checkbox" class="dt-checkbox dt-order-check" onchange="window.DT_BULK_ACTIONS && window.DT_BULK_ACTIONS.onRowCheckChange(this)"></td>' +
                            '  <td class="col-id"><div style="display:flex; align-items:center; gap:4px;"><button type="button" class="dt-expand-btn" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.toggleRowDetails(\'' +
                            idJs +
                            '\', this)" style="background:none; border:none; padding:0; cursor:pointer; color:#64748B; display:flex; align-items:center;"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></button><a href="/admin/orders/view.php?id=' +
                            encodeURIComponent(o.id) +
                            '" class="dt-order-id-link">' +
                            idAttr +
                            '</a></div></td>' +
                            '  <td class="col-date" style="white-space:nowrap; font-size:11px; color:#64748B;">' +
                            esc((o.date || '').slice(0, 16)) +
                            '</td>' +
                            '  <td class="col-customer"><div class="dt-customer-cell"><span class="dt-customer-name">' +
                            esc(o.customer) +
                            '</span><span class="dt-customer-phone">' +
                            esc(o.phone) +
                            '</span></div></td>' +
                            '  <td class="col-items"><span class="dt-items-pill">' +
                            o.items_count +
                            '</span></td>' +
                            '  <td class="col-amount"><div class="dt-amount-cell">' +
                            RUPEE_SVG +
                            '<span>' +
                            inr(o.amount) +
                            '</span></div></td>' +
                            '  <td class="col-payment"><div style="display:flex; flex-direction:column; gap:1px;"><span class="dt-pay-badge ' +
                            esc(o.payment_status) +
                            '">' +
                            esc(o.payment_status.toUpperCase()) +
                            '</span><span style="font-size:9.5px; color:#64748B;">' +
                            esc(o.payment) +
                            '</span></div></td>' +
                            '  <td class="col-shipping"><div style="display:flex; flex-direction:column; gap:1px;"><span style="font-weight:700; font-size:10.5px; color:#334155;">' +
                            esc(o.shipping) +
                            '</span><span style="font-size:9.5px; color:#64748B; font-family:monospace;">' +
                            esc(o.tracking) +
                            '</span></div></td>' +
                            '  <td class="col-status"><span id="statusBadge_' +
                            idAttr +
                            '" class="dt-status-badge ' +
                            esc(o.status) +
                            '"><span class="dt-status-dot"></span><span>' +
                            esc(o.status.replace(/_/g, ' ')) +
                            '</span></span></td>' +
                            '  <td class="col-source"><span class="dt-kpi-badge up" style="font-size:9.5px; padding:1px 5px; background:#F8FAFC; border:1px solid #E2E8F0; color:#475569;">' +
                            esc(o.source) +
                            '</span></td>' +
                            '  <td class="col-actions" style="text-align:right;"><div class="dt-row-actions" style="justify-content:flex-end; gap:3px;">' +
                            '    <button type="button" class="dt-action-btn view" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.openDrawer(\'' +
                            idJs +
                            '\')" title="Quick View"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg></button>' +
                            '    <button type="button" class="dt-action-btn edit" onclick="window.DT_ORDER_STATUS && window.DT_ORDER_STATUS.openStatusModal(\'' +
                            idJs +
                            "', '" +
                            escJs(o.status) +
                            '\')" title="Update Status"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>' +
                            '    <button type="button" class="dt-action-btn invoice" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.openInvoiceModal(\'' +
                            idJs +
                            '\')" title="Invoice"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg></button>' +
                            '    <button type="button" class="dt-action-btn danger" onclick="window.DT_ORDER_STATUS && window.DT_ORDER_STATUS.openDeleteModal(\'' +
                            idJs +
                            '\')" title="Delete Order"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>' +
                            '  </div></td>' +
                            '</tr>' +
                            '<tr id="detailsRow_' +
                            idAttr +
                            '" class="dt-details-row" style="display:none; background:#FAF8F4;"><td colspan="11" style="padding:10px 14px;">' +
                            '  <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; background:#fff; border:1px solid #E2DFD7; border-radius:6px; padding:10px 12px;">' +
                            '    <div><strong>' +
                            esc(o.items_summary) +
                            '</strong> • ' +
                            RUPEE_SVG +
                            inr(o.amount) +
                            '</div>' +
                            '    <div style="display:flex; gap:8px;"><a href="/admin/orders/view.php?id=' +
                            encodeURIComponent(o.id) +
                            '" class="dt-btn dt-btn-pale" style="height:26px; font-size:10px; padding:0 8px;">Full Details</a><a href="/admin/orders/invoice.php?id=' +
                            encodeURIComponent(o.id) +
                            '" class="dt-btn dt-btn-emerald" style="height:26px; font-size:10px; padding:0 8px;">Tax Invoice</a></div>' +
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
                var ordNum = o.order_number || 'DT-ORD-' + o.id;
                var st = String(o.fulfillment_status || 'processing').toLowerCase();
                var paySt = String(o.payment_status || 'pending').toLowerCase();
                var custName = o.customer_name || 'Direct Customer';
                var phone = o.customer_phone || '+91 70463 63528';
                var cleanPhone = phone.replace(/[^0-9]/g, '');
                var addrLine =
                    o.shipping_address ||
                    [o.city, o.state, o.pincode].filter(Boolean).join(', ') ||
                    'Surat Central Depot';
                var items = Array.isArray(o.items) ? o.items : [];
                var qtySum =
                    items.reduce(function (s, it) {
                        return s + Number(it.quantity || 1);
                    }, 0) || 1;

                if (isView) {
                    var h1 = document.querySelector('.dt-orders-title span');
                    if (h1) h1.textContent = 'Order #' + ordNum;
                    var badge = document.querySelector('.dt-orders-title .dt-status-badge');
                    if (badge) {
                        badge.className = 'dt-status-badge ' + esc(st);
                        badge.innerHTML =
                            '<span class="dt-status-dot"></span><span>' +
                            esc(st.replace(/_/g, ' ').toUpperCase()) +
                            '</span>';
                    }
                    var sub = document.querySelector('.dt-orders-subtitle');
                    if (sub)
                        sub.textContent =
                            'Placed ' +
                            (o.created_at || '') +
                            ' • ' +
                            qtySum +
                            ' pcs • ' +
                            String(o.channel || 'retail').toUpperCase();

                    // Links in header & cards
                    document.querySelectorAll('a[href*="/admin/orders/invoice.php"]').forEach(function (a) {
                        a.href = '/admin/orders/invoice.php?id=' + encodeURIComponent(ordNum);
                    });
                    document.querySelectorAll('a[href*="/admin/orders/packing-slip.php"]').forEach(function (a) {
                        a.href = '/admin/orders/packing-slip.php?id=' + encodeURIComponent(ordNum);
                    });
                    document.querySelectorAll('a[href*="/admin/orders/shipping-label.php"]').forEach(function (a) {
                        a.href = '/admin/orders/shipping-label.php?id=' + encodeURIComponent(ordNum);
                    });
                    document.querySelectorAll('[onclick*="openStatusModal"]').forEach(function (btn) {
                        btn.setAttribute(
                            'onclick',
                            "window.DT_ORDER_STATUS.openStatusModal('" + escJs(ordNum) + "', '" + escJs(st) + "')"
                        );
                    });
                    document.querySelectorAll('[onclick*="openAddressEditModal"]').forEach(function (btn) {
                        btn.setAttribute(
                            'onclick',
                            "window.DT_ORDER_VIEW.openAddressEditModal('" + escJs(ordNum) + "')"
                        );
                    });

                    // Items table
                    var itemTbody = document.querySelector('.dt-item-table tbody');
                    if (itemTbody) {
                        itemTbody.innerHTML = items
                            .map(function (it) {
                                return (
                                    '<tr>' +
                                    '<td><div class="dt-item-prod-cell">' +
                                    '<img src="' +
                                    esc(it.primary_image || it.image || '/assets/images/product1.png') +
                                    '" onerror="this.src=\'/assets/images/product1.png\'" class="dt-item-img">' +
                                    '<div class="dt-item-meta">' +
                                    '<a href="/admin/products/view.php?id=' +
                                    Number(it.product_id || 1) +
                                    '" class="dt-item-name">' +
                                    esc(it.product_title) +
                                    '</a>' +
                                    '<span class="dt-item-sku">SKU: ' +
                                    esc(it.sku || 'DT-SR') +
                                    '</span>' +
                                    '</div></div></td>' +
                                    '<td><span class="dt-item-variant-pill">Handloom Saree</span></td>' +
                                    '<td>' +
                                    RUPEE_SVG +
                                    inr(it.unit_price) +
                                    '</td>' +
                                    '<td><strong>' +
                                    Number(it.quantity || 1) +
                                    '</strong></td>' +
                                    '<td style="text-align:right; font-weight:800;">' +
                                    RUPEE_SVG +
                                    inr(it.total_price) +
                                    '</td>' +
                                    '</tr>'
                                );
                            })
                            .join('');
                    }

                    // Financial summary
                    var sumTable = document.querySelector('.dt-summary-table');
                    if (sumTable) {
                        var rows = sumTable.querySelectorAll('tr');
                        if (rows[0]) rows[0].querySelector('.dt-sum-val').innerHTML = RUPEE_SVG + inr(o.subtotal);
                        if (rows[1])
                            rows[1].querySelector('.dt-sum-val').innerHTML = '-' + RUPEE_SVG + inr(o.discount || 0);
                        if (rows[2])
                            rows[2].querySelector('.dt-sum-val').innerHTML = RUPEE_SVG + inr(o.gst_amount || 0);
                        if (rows[3])
                            rows[3].querySelector('.dt-sum-val').innerHTML =
                                Number(o.shipping_fee || 0) > 0
                                    ? RUPEE_SVG + inr(o.shipping_fee)
                                    : 'FREE (Surat Factory)';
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
                    if (bGst)
                        bGst.innerHTML =
                            'GSTIN: <span style="color:#8A681F; font-weight:800; font-family:monospace;">' +
                            esc(o.customer_gstin || 'Unregistered') +
                            '</span>';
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
                                var waHref =
                                    'https://wa.me/' + (cleanPhone.length === 10 ? '91' + cleanPhone : cleanPhone);
                                body.innerHTML =
                                    '<div style="font-weight:800; color:#181512; font-size:13.5px;">' +
                                    esc(custName) +
                                    '</div>' +
                                    '<div style="font-size:12px; color:#475569; font-weight:600;">' +
                                    esc(phone) +
                                    '</div>' +
                                    (o.customer_email
                                        ? '<div style="font-size:11.5px; color:#64748B;">' +
                                          esc(o.customer_email) +
                                          '</div>'
                                        : '') +
                                    '<div style="font-size:11px; color:#8A681F; font-weight:700;">' +
                                    Number(o.customer_orders_count || 1) +
                                    ' Order(s) in History</div>' +
                                    '<div style="display:flex; gap:8px; margin-top:4px;">' +
                                    '  <a href="' +
                                    esc(waHref) +
                                    '" target="_blank" class="dt-btn dt-btn-emerald" style="flex:1; height:30px; font-size:11px; justify-content:center;">WhatsApp</a>' +
                                    '  <a href="/admin/orders/ledger.php?id=' +
                                    encodeURIComponent(ordNum) +
                                    '" class="dt-btn dt-btn-pale" style="flex:1; height:30px; font-size:11px; justify-content:center;">Ledger</a>' +
                                    '</div>';
                            }
                        } else if (title.indexOf('Shipping') !== -1 || title.indexOf('Logistics') !== -1) {
                            var cBadge = card.querySelector('.dt-kpi-badge');
                            if (cBadge) cBadge.textContent = o.courier_name || 'Delhivery Express';
                            var bodyS = card.querySelector('.dt-detail-card-body');
                            if (bodyS) {
                                var awb = o.tracking_number || 'Pending Dispatch';
                                bodyS.innerHTML =
                                    '<div><strong>Courier:</strong> ' +
                                    esc(o.courier_name || 'Delhivery Express') +
                                    '</div>' +
                                    '<div style="display:flex; align-items:center; justify-content:space-between;"><span><strong>AWB:</strong> <code style="font-weight:800; color:#1D4ED8;">' +
                                    esc(awb) +
                                    '</code></span>' +
                                    '<button type="button" class="dt-copy-btn" style="position:static;" onclick="window.DT_ORDERS && window.DT_ORDERS.copyText(\'' +
                                    escJs(awb) +
                                    "','Tracking ID')\">Copy</button></div>" +
                                    '<div style="display:flex; gap:8px; margin-top:4px;">' +
                                    '<a href="/admin/orders/shipping-label.php?id=' +
                                    encodeURIComponent(ordNum) +
                                    '" class="dt-btn dt-btn-pale" style="flex:1; height:28px; font-size:11px; justify-content:center;">Label</a>' +
                                    '<a href="/admin/orders/packing-slip.php?id=' +
                                    encodeURIComponent(ordNum) +
                                    '" class="dt-btn dt-btn-pale" style="flex:1; height:28px; font-size:11px; justify-content:center;">Packing Slip</a>' +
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
                                    '<div><strong>Method:</strong> ' +
                                    esc(String(o.payment_method || 'UPI').toUpperCase()) +
                                    '</div>' +
                                    '<div><strong>UTR / Ref:</strong> <code style="color:#8A681F;">' +
                                    esc(o.utr_reference || '—') +
                                    '</code></div>' +
                                    '<div><strong>Total:</strong> <strong>' +
                                    RUPEE_SVG +
                                    inr(o.total_amount) +
                                    '</strong></div>';
                            }
                        }
                    });

                    // Internal Admin Notes
                    var noteList = document.getElementById('adminNotesList');
                    var noteCnt = document.getElementById('adminNotesCountBadge');
                    if (noteList && Array.isArray(o.notes_arr)) {
                        if (o.notes_arr.length === 0) {
                            noteList.innerHTML =
                                '<div style="padding:14px; text-align:center; color:#64748B; font-size:12px;">No dispatch notes saved on this order yet.</div>';
                            if (noteCnt) noteCnt.textContent = '0 Notes';
                        } else {
                            noteList.innerHTML = o.notes_arr
                                .map(function (n, idx) {
                                    var text = typeof n === 'string' ? n : (n && (n.text || n.note)) || '';
                                    var tag = typeof n === 'object' && n && n.tag ? n.tag : 'Admin Note';
                                    var author = typeof n === 'object' && n && n.author ? n.author : 'DT Admin';
                                    return (
                                        '<div class="dt-smart-note-card" id="note_d1_' +
                                        idx +
                                        '" style="background:#FAF8F4; border:1px solid #E2DFD7; border-left:3.5px solid #8A681F; border-radius:8px; padding:10px 12px;">' +
                                        '  <div style="display:flex; justify-content:space-between; margin-bottom:4px;"><strong style="font-size:12px;">' +
                                        esc(author) +
                                        '</strong><span style="font-size:10px; font-weight:800; color:#8A681F;">' +
                                        esc(tag) +
                                        '</span></div>' +
                                        '  <div class="dt-note-body-text" style="color:#334155; font-size:12px;">' +
                                        esc(text) +
                                        '</div>' +
                                        '</div>'
                                    );
                                })
                                .join('');
                            if (noteCnt)
                                noteCnt.textContent =
                                    o.notes_arr.length + ' Note' + (o.notes_arr.length === 1 ? '' : 's');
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
                        if (strongs[1])
                            strongs[1].textContent = isInvoice ? 'INV-' + ordNum : 'CTN-' + ordNum.slice(-5);
                        if (strongs[2]) strongs[2].textContent = String(o.created_at || '').slice(0, 10) || 'Today';
                    }
                    var addrs = document.querySelectorAll('.dt-doc-address-card');
                    if (addrs[0]) {
                        addrs[0].innerHTML =
                            '<div class="dt-doc-address-title" style="font-size:10px; font-weight:800; text-transform:uppercase; color:#8A681F; margin-bottom:4px;">Billed To (Customer):</div>' +
                            '<strong style="font-size:14px; color:#181512; display:block;">' +
                            esc(custName) +
                            '</strong>' +
                            '<div style="font-size:12px; color:#475569; margin-top:2px;">' +
                            esc(addrLine) +
                            '</div>' +
                            '<div style="font-size:11.5px; color:#181512; margin-top:4px;">Tel: ' +
                            esc(phone) +
                            (o.customer_gstin ? ' • GSTIN: ' + esc(o.customer_gstin) : '') +
                            '</div>';
                    }
                    if (addrs[1]) {
                        addrs[1].innerHTML =
                            '<div class="dt-doc-address-title" style="font-size:10px; font-weight:800; text-transform:uppercase; color:#8A681F; margin-bottom:4px;">Shipped Destination (Godown):</div>' +
                            '<strong style="font-size:14px; color:#181512; display:block;">' +
                            esc(custName) +
                            '</strong>' +
                            '<span style="color:#475569; font-size:12px; display:block; margin-top:2px;">' +
                            esc(addrLine) +
                            '</span>' +
                            '<div style="font-size:11.5px; color:#181512; margin-top:4px; font-weight:700;">Contact: ' +
                            esc(phone) +
                            '</div>';
                    }
                    var docTbody = document.querySelector('.dt-doc-table tbody');
                    if (docTbody) {
                        docTbody.innerHTML = items
                            .map(function (it, idx) {
                                if (isPack) {
                                    return (
                                        '<tr style="border-bottom:1px solid #E2E8F0;"><td style="padding:10px;">' +
                                        (idx + 1) +
                                        '</td><td style="padding:10px;"><strong>' +
                                        esc(it.product_title) +
                                        '</strong><br><small style="color:#8A681F;">SKU: ' +
                                        esc(it.sku || 'DT-SR') +
                                        '</small></td><td style="padding:10px;">Standard Handloom</td><td style="padding:10px; text-align:center;"><strong>' +
                                        Number(it.quantity || 1) +
                                        '</strong> pcs</td><td style="padding:10px; text-align:center;">PASS</td></tr>'
                                    );
                                }
                                return (
                                    '<tr style="border-bottom:1px solid #E2E8F0;"><td style="padding:9px 10px;">' +
                                    (idx + 1) +
                                    '</td><td style="padding:9px 10px;"><strong>' +
                                    esc(it.product_title) +
                                    '</strong><br><small style="color:#8A681F;">SKU: ' +
                                    esc(it.sku || 'DT-SR') +
                                    '</small></td><td style="padding:9px 10px; text-align:center;">5007</td><td style="padding:9px 10px; text-align:center;">' +
                                    Number(it.quantity || 1) +
                                    '</td><td style="padding:9px 10px; text-align:right;">' +
                                    RUPEE_SVG +
                                    inr(it.unit_price) +
                                    '</td><td style="padding:9px 10px; text-align:right; font-weight:800;">' +
                                    RUPEE_SVG +
                                    inr(it.total_price) +
                                    '</td></tr>'
                                );
                            })
                            .join('');
                    }
                    if (isInvoice) {
                        var totalsTable = document.querySelector('.dt-doc-totals');
                        if (totalsTable) {
                            totalsTable.innerHTML =
                                '<tr><td style="padding:5px 8px; color:#64748B;">Taxable Subtotal</td><td style="padding:5px 8px; text-align:right; font-weight:700;">' +
                                RUPEE_SVG +
                                inr(o.subtotal) +
                                '</td></tr>' +
                                '<tr><td style="padding:5px 8px; color:#15803D;">Discount Applied</td><td style="padding:5px 8px; text-align:right; color:#15803D;">-' +
                                RUPEE_SVG +
                                inr(o.discount || 0) +
                                '</td></tr>' +
                                '<tr><td style="padding:5px 8px; color:#64748B;">GST (5%)</td><td style="padding:5px 8px; text-align:right;">' +
                                RUPEE_SVG +
                                inr(o.gst_amount || 0) +
                                '</td></tr>' +
                                '<tr class="total-row" style="background:#FAF5E8; border-top:2px solid #8A681F; border-bottom:2px solid #8A681F;"><td style="padding:8px; font-weight:800;">Grand Total</td><td style="padding:8px; text-align:right; font-weight:900; color:#8A681F;">' +
                                RUPEE_SVG +
                                inr(o.total_amount) +
                                '</td></tr>';
                        }
                    }
                } else if (isLabel) {
                    var labelCard = document.querySelector('.dt-shipping-label-card');
                    if (labelCard) {
                        var hdrCarrier = labelCard.querySelector('div[style*="font-size:16px"]');
                        if (hdrCarrier)
                            hdrCarrier.textContent = String(
                                o.courier_name || 'SURAT CENTRAL DEPOT EXPRESS'
                            ).toUpperCase();
                        var awbLine = labelCard.querySelector('div[style*="letter-spacing:5px"]');
                        if (awbLine) awbLine.textContent = 'AWB: ' + (o.tracking_number || ordNum);
                        var consigneeName = labelCard.querySelector(
                            'div[style*="font-size:14px"][style*="font-weight:800"]'
                        );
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
                    var pending = data.customers.filter(function (c) {
                        return String(c.status || '').toLowerCase() === 'pending';
                    });
                    var badge = document.querySelector('.dt-cust-badge');
                    if (badge) {
                        badge.className = 'dt-cust-badge ' + (pending.length > 0 ? 'gold' : 'green');
                        badge.textContent = pending.length + ' Awaiting Review';
                    }
                    var tbody = document.querySelector('.dt-cust-table tbody');
                    if (!tbody) return;
                    if (pending.length === 0) {
                        tbody.innerHTML =
                            '<tr><td colspan="7" style="text-align:center; padding:40px; color:#8C8478; font-weight:700;">No trade applications are waiting for review.</td></tr>';
                        return;
                    }
                    tbody.innerHTML = pending
                        .map(function (c) {
                            var tierLabel =
                                c.type === 'wholesale' ? 'Wholesale' : c.type === 'reseller' ? 'Reseller' : 'Retail';
                            return (
                                '<tr id="pendingRow_' +
                                Number(c.id) +
                                '">' +
                                '<td><strong style="font-size:13px;">' +
                                esc(c.name) +
                                '</strong><div style="font-size:11px; color:#8C8478;">Customer #' +
                                Number(c.id) +
                                '</div></td>' +
                                '<td style="font-size:12px;"><div>' +
                                esc(c.phone) +
                                '</div>' +
                                (c.email ? '<div style="color:#8C8478;">' + esc(c.email) + '</div>' : '') +
                                '</td>' +
                                '<td><span class="adm-badge gold" style="font-size:0.68rem;">' +
                                esc(tierLabel) +
                                '</span></td>' +
                                '<td style="font-size:12px;">' +
                                (c.gstin
                                    ? 'GSTIN: ' + esc(c.gstin)
                                    : '<span style="color:#B45309; font-weight:700;">Manual verify</span>') +
                                '</td>' +
                                '<td style="font-size:12px;">' +
                                esc([c.city, c.state].filter(Boolean).join(', ') || '—') +
                                '</td>' +
                                '<td style="font-size:12px; color:#8C8478;">' +
                                esc((c.created_at || '').slice(0, 10)) +
                                '</td>' +
                                '<td style="text-align:right; white-space:nowrap;">' +
                                '  <button type="button" class="dt-btn dt-btn-gold" style="height:28px; font-size:11.5px;" onclick="if(typeof dtDecideTradeAccount===\'function\')dtDecideTradeAccount(' +
                                Number(c.id) +
                                ",'active','" +
                                escJs(c.name) +
                                "','" +
                                escJs(tierLabel) +
                                '\')">Approve</button> ' +
                                '  <button type="button" class="dt-btn dt-btn-pale" style="height:28px; font-size:11.5px; color:#b32d2e;" onclick="if(typeof dtDecideTradeAccount===\'function\')dtDecideTradeAccount(' +
                                Number(c.id) +
                                ",'suspended','" +
                                escJs(c.name) +
                                "','" +
                                escJs(tierLabel) +
                                '\')">Reject</button>' +
                                '</td></tr>'
                            );
                        })
                        .join('');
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
                    f.addEventListener(
                        'input',
                        function () {
                            f.dataset.dtDirty = '1';
                        },
                        { passive: true }
                    );
                    f.addEventListener(
                        'change',
                        function () {
                            f.dataset.dtDirty = '1';
                        },
                        { passive: true }
                    );
                });
            }
            apiJson('/api/customers.php?id=' + cid)
                .then(function (data) {
                    if (!data || !data.success || !data.customer) return;
                    var c = data.customer;
                    var parts = String(c.name || '')
                        .trim()
                        .split(/\s+/);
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
                    if (av) av.textContent = (f.charAt(0) + (l.charAt(0) || '')).toUpperCase() || 'C';
                })
                .catch(function () {});
            return;
        }

        if (path.indexOf('/admin/customers/view') === 0 && cid > 0) {
            Promise.all([
                apiJson('/api/customers.php?id=' + cid),
                apiJson('/api/orders.php').catch(function () {
                    return { orders: [] };
                }),
            ])
                .then(function (pair) {
                    var cData = pair[0];
                    var oData = pair[1];
                    if (!cData || !cData.success || !cData.customer) return;
                    var c = cData.customer;
                    var custOrders = (oData.orders || []).filter(function (o) {
                        return (
                            Number(o.customer_id) === cid ||
                            (c.phone && String(o.customer_phone || '').slice(-10) === String(c.phone).slice(-10))
                        );
                    });
                    var hBadge = document.querySelector('.dt-cust-badge');
                    if (hBadge) hBadge.textContent = '#' + cid;
                    var nameEl = document.querySelector('.dt-cust-dossier-name');
                    if (nameEl) nameEl.textContent = c.name || 'Customer';
                    var subEl = document.querySelector('.dt-cust-subtitle');
                    if (subEl)
                        subEl.textContent =
                            'Lifetime orders, address book and account standing for ' + (c.name || '') + '.';
                    document.querySelectorAll('a[href*="/admin/customers/edit.php"]').forEach(function (a) {
                        a.href = '/admin/customers/edit.php?id=' + cid;
                    });
                    var spend =
                        custOrders.reduce(function (s, o) {
                            return s + Number(o.total_amount || 0);
                        }, 0) || Number(c.lifetime_spend || 0);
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
                    var exp = all.filter(function (c) {
                        return String(c.status || 'active') !== 'active';
                    });
                    if (expBody) {
                        expBody.innerHTML =
                            exp.length === 0
                                ? '<tr><td colspan="6" style="text-align:center; padding:32px; color:#64748B;">No expired or inactive coupons.</td></tr>'
                                : exp
                                      .map(function (c) {
                                          var isFlat = c.discount_type === 'flat' || c.discount_type === 'fixed';
                                          return (
                                              '<tr id="expiredRow_' +
                                              Number(c.id) +
                                              '">' +
                                              '<td><code style="font-size:13px; background:#FEF2F2; padding:3px 8px; border-radius:6px; color:#DC2626; font-weight:900; border:1px dashed #F87171;">' +
                                              esc(c.code) +
                                              '</code></td>' +
                                              '<td><strong>' +
                                              esc(c.title || 'Promo Voucher') +
                                              '</strong></td>' +
                                              '<td><strong>' +
                                              (isFlat
                                                  ? RUPEE_SVG + inr(c.discount_value) + ' Flat'
                                                  : Number(c.discount_value) + '%') +
                                              '</strong></td>' +
                                              '<td>' +
                                              Number(c.used_count || 0) +
                                              ' / ' +
                                              (Number(c.usage_limit || 0) > 0 ? Number(c.usage_limit) : 'Unlimited') +
                                              '</td>' +
                                              '<td><span class="adm-badge danger">Inactive</span></td>' +
                                              '<td style="text-align:right;"><button type="button" class="dt-btn dt-btn-gold" style="height:28px; padding:0 10px; font-size:11.5px;" onclick="if(typeof reactivateCoupon===\'function\')reactivateCoupon(' +
                                              Number(c.id) +
                                              ",'" +
                                              escJs(c.code) +
                                              '\')">+ Extend (+30 Days)</button></td>' +
                                              '</tr>'
                                          );
                                      })
                                      .join('');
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
                            '<tr id="couponRow_' +
                            id +
                            '" data-channel="' +
                            esc(chan) +
                            '" data-code="' +
                            esc(String(c.code || '').toLowerCase()) +
                            '" data-title="' +
                            esc(String(c.title || '').toLowerCase()) +
                            '">' +
                            '<td><div style="display:flex; flex-direction:column; gap:3px;"><div style="display:flex; align-items:center; gap:6px;">' +
                            '  <code style="font-size:13px; background:#FAF5E8; padding:3px 8px; border-radius:6px; color:#8A681F; font-weight:900; border:1.5px dashed #D4AF37;">' +
                            esc(c.code) +
                            '</code>' +
                            '  <button type="button" class="dt-btn dt-btn-pale" style="height:22px; padding:0 6px; font-size:10px;" onclick="navigator.clipboard.writeText(\'' +
                            escJs(c.code) +
                            '\')">Copy</button>' +
                            '</div><span style="font-size:11.5px; color:#64748B;">' +
                            esc(c.title || 'Promo Voucher') +
                            '</span></div></td>' +
                            '<td><span class="dt-channel-pill dt-channel-' +
                            esc(chan) +
                            '">' +
                            esc(chan.toUpperCase()) +
                            '</span></td>' +
                            '<td><strong style="color:#181512;">' +
                            (isFlat
                                ? RUPEE_SVG + ' ' + inr(c.discount_value) + ' Flat OFF'
                                : Number(c.discount_value) + '% OFF') +
                            '</strong></td>' +
                            '<td>' +
                            (Number(c.min_order_value || 0) > 0
                                ? RUPEE_SVG + ' ' + inr(c.min_order_value)
                                : 'No Minimum') +
                            '</td>' +
                            '<td>' +
                            (Number(c.max_discount || 0) > 0 ? RUPEE_SVG + ' ' + inr(c.max_discount) : 'No Cap') +
                            '</td>' +
                            '<td><strong>' +
                            Number(c.used_count || 0) +
                            '</strong> / ' +
                            (Number(c.usage_limit || 0) > 0 ? Number(c.usage_limit) : '∞') +
                            '</td>' +
                            '<td><span class="adm-badge ' +
                            (st === 'active' ? 'success' : 'danger') +
                            '">' +
                            esc(st === 'active' ? 'Active' : 'Paused') +
                            '</span></td>' +
                            '<td style="text-align:right; white-space:nowrap;">' +
                            '  <button type="button" class="dt-btn dt-btn-pale" style="height:28px; padding:0 9px; font-size:11px;" onclick="if(typeof toggleCouponStatus===\'function\')toggleCouponStatus(' +
                            id +
                            ",'" +
                            nextSt +
                            '\')">' +
                            nextLabel +
                            '</button> ' +
                            '  <button type="button" class="dt-btn dt-btn-pale" style="height:28px; padding:0 9px; font-size:11px; color:#DC2626; border-color:#FCA5A5;" onclick="if(typeof deleteCoupon===\'function\')deleteCoupon(' +
                            id +
                            ",'" +
                            escJs(c.code) +
                            '\')">Delete</button>' +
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
                        tbody.innerHTML =
                            '<tr><td colspan="8" style="text-align:center; padding:32px; color:#64748B;">No inventory movements recorded yet.</td></tr>';
                        return;
                    }
                    tbody.innerHTML = data.ledger
                        .map(function (rec) {
                            var adj = Number(rec.adjustment_qty || rec.delta || 0);
                            var mtype = String(rec.movement_type || (adj >= 0 ? 'inward' : 'outward'));
                            var col = adj > 0 ? '#15803D' : adj < 0 ? '#DC2626' : '#64748B';
                            return (
                                '<tr>' +
                                '<td><strong>' +
                                esc((rec.created_at || '').slice(0, 19)) +
                                '</strong></td>' +
                                '<td><code style="background:#FAF5E8; padding:2px 6px; border-radius:4px; color:#8A681F; font-weight:700; border:1px solid #D4AF37; font-size:11px;">' +
                                esc(rec.sku || 'DT-SKU') +
                                '</code><div style="font-weight:700; font-size:12px; margin-top:2px;">' +
                                esc(rec.product_title) +
                                '</div></td>' +
                                '<td><span class="adm-badge gold" style="font-size:10.5px;">' +
                                esc(mtype.toUpperCase()) +
                                '</span></td>' +
                                '<td>' +
                                Number(rec.previous_qty || 0) +
                                '</td>' +
                                '<td><strong style="color:' +
                                col +
                                ';">' +
                                (adj > 0 ? '+' : '') +
                                adj +
                                ' pcs</strong></td>' +
                                '<td><strong>' +
                                Number(rec.new_qty || 0) +
                                '</strong></td>' +
                                '<td>' +
                                esc(rec.reason || '—') +
                                (rec.reference_id
                                    ? '<br><small style="color:#8A681F;">Ref: #' + esc(rec.reference_id) + '</small>'
                                    : '') +
                                '</td>' +
                                '<td style="text-align:right;">' +
                                esc(rec.operator || 'Admin') +
                                '</td>' +
                                '</tr>'
                            );
                        })
                        .join('');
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
                    sel.innerHTML = list
                        .map(function (p) {
                            return (
                                '<option value="' +
                                Number(p.id) +
                                '" data-sku="' +
                                esc(p.sku) +
                                '" data-title="' +
                                esc(p.title) +
                                '">' +
                                esc(p.sku) +
                                ' — ' +
                                esc(p.title) +
                                ' (Cur: ' +
                                Number(p.stock_qty || 0) +
                                ')</option>'
                            );
                        })
                        .join('');
                });

                // Low Stock table
                var lowBody = document.getElementById('lowStockTableBody');
                if (lowBody) {
                    var low = list.filter(function (p) {
                        return Number(p.stock_qty || 0) <= 25;
                    });
                    if (low.length === 0)
                        low = list
                            .slice()
                            .sort(function (a, b) {
                                return Number(a.stock_qty) - Number(b.stock_qty);
                            })
                            .slice(0, 3);
                    var bEl = document.querySelector('.adm-page-title .adm-badge');
                    if (bEl) bEl.textContent = low.length + ' SKUs Low';
                    lowBody.innerHTML = low
                        .map(function (p) {
                            var qty = Number(p.stock_qty || 0);
                            return (
                                '<tr id="stockRow_' +
                                Number(p.id) +
                                '">' +
                                '<td><code style="background:#FAF5E8; padding:2px 6px; border-radius:4px; color:#8A681F; font-weight:700; border:1px solid #D4AF37;">' +
                                esc(p.sku) +
                                '</code><div style="font-weight:700; margin-top:3px;">' +
                                esc(p.title) +
                                '</div></td>' +
                                '<td><span class="adm-badge gold">' +
                                esc(p.category_name || 'Sarees') +
                                '</span></td>' +
                                '<td><strong id="stockQtyVal_' +
                                Number(p.id) +
                                '" style="color:' +
                                (qty <= 10 ? '#DC2626' : '#B45309') +
                                ';">' +
                                qty +
                                ' units</strong></td>' +
                                '<td>25 units</td>' +
                                '<td><strong>' +
                                RUPEE_SVG +
                                ' ' +
                                inr(p.retail_price || p.mrp) +
                                '</strong></td>' +
                                '<td style="text-align:right;"><button type="button" class="dt-btn dt-btn-gold" style="height:28px; padding:0 12px; font-size:11.5px;" onclick="if(typeof reorderSingleSku===\'function\')reorderSingleSku(' +
                                Number(p.id) +
                                ",'" +
                                escJs(p.title) +
                                '\',50)">Re-Order +50 pcs</button></td>' +
                                '</tr>'
                            );
                        })
                        .join('');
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
                        if (v1)
                            v1.innerHTML =
                                totalVal >= 100000
                                    ? RUPEE_SVG + (totalVal / 100000).toFixed(2) + ' Lakhs'
                                    : RUPEE_SVG + inr(totalVal);
                    }
                    if (kpiCards[2]) {
                        var v2 = kpiCards[2].querySelector('.adm-kpi-val');
                        if (v2) v2.textContent = String(lowCnt);
                    }
                    invBody.innerHTML = list
                        .map(function (p) {
                            var qty = Number(p.stock_qty || 0);
                            var statusCls = qty <= 0 ? 'danger' : qty <= 15 ? 'warning' : 'success';
                            var statusTxt = qty <= 0 ? 'Out of Stock' : qty <= 15 ? 'Low Stock' : 'Healthy';
                            return (
                                '<tr>' +
                                '<td><code style="background:#FAF5E8; padding:2px 6px; border-radius:4px; color:#8A681F; font-weight:700; border:1px solid #D4AF37;">' +
                                esc(p.sku) +
                                '</code></td>' +
                                '<td><strong>' +
                                esc(p.title) +
                                '</strong><br><small style="color:#64748B;">' +
                                esc(p.category_name) +
                                '</small></td>' +
                                '<td><strong id="stock-val-' +
                                Number(p.id) +
                                '" style="color:' +
                                (qty <= 15 ? '#DC2626' : '#15803D') +
                                ';">' +
                                qty +
                                ' units</strong></td>' +
                                '<td><span id="stock-badge-' +
                                Number(p.id) +
                                '" class="adm-badge ' +
                                statusCls +
                                '">' +
                                statusTxt +
                                '</span></td>' +
                                '<td style="text-align:right; white-space:nowrap;">' +
                                '  <button type="button" class="dt-btn dt-btn-pale" style="height:26px; padding:0 9px; font-size:11px;" onclick="if(typeof quickAdjustStock===\'function\')quickAdjustStock(' +
                                Number(p.id) +
                                ",-10,'" +
                                escJs(p.sku) +
                                '\')">-10</button> ' +
                                '  <button type="button" class="dt-btn dt-btn-gold" style="height:26px; padding:0 9px; font-size:11px;" onclick="if(typeof quickAdjustStock===\'function\')quickAdjustStock(' +
                                Number(p.id) +
                                ",10,'" +
                                escJs(p.sku) +
                                '\')">+10</button>' +
                                '</td></tr>'
                            );
                        })
                        .join('');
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
                    tbody.innerHTML = data.users
                        .map(function (u) {
                            var id = Number(u.id);
                            var isSuper = String(u.role) === 'super_admin';
                            var st = String(u.status || 'active');
                            if (isAdminsSub) {
                                return (
                                    '<tr>' +
                                    '<td><strong style="color:#111827;">' +
                                    esc(u.name) +
                                    '</strong><div style="font-size:0.72rem; color:#94A3B8;">ID #' +
                                    id +
                                    '</div></td>' +
                                    '<td>' +
                                    esc(u.email) +
                                    '</td>' +
                                    '<td>' +
                                    esc(u.phone || '—') +
                                    '</td>' +
                                    '<td><span class="dt-badge ' +
                                    (isSuper ? 'gold' : 'info') +
                                    '">' +
                                    esc(String(u.role || 'admin').replace(/_/g, ' ')) +
                                    '</span></td>' +
                                    '<td><span class="dt-badge ' +
                                    (st === 'active' ? 'success' : 'danger') +
                                    '">' +
                                    esc(st) +
                                    '</span></td>' +
                                    '<td><span class="dt-badge info">Live</span></td>' +
                                    '<td>' +
                                    esc(u.last_login || 'Recently') +
                                    '</td>' +
                                    '<td style="text-align:right;">' +
                                    (!isSuper
                                        ? '<button type="button" onclick="if(typeof dtDeleteUser===\'function\')dtDeleteUser(' +
                                          id +
                                          ",'" +
                                          escJs(u.name) +
                                          '\')" class="dt-btn-danger">Delete</button>'
                                        : '<span class="dt-badge gold">Owner</span>') +
                                    '</td></tr>'
                                );
                            }
                            return (
                                '<tr>' +
                                '<td><div style="font-weight:800; color:#111827;">' +
                                esc(u.name) +
                                '</div><div style="font-size:0.74rem; color:#64748B;">ID #' +
                                id +
                                '</div></td>' +
                                '<td><div style="font-weight:600; color:#1F2937;">' +
                                esc(u.email) +
                                '</div><div style="font-size:0.74rem; color:#64748B;">' +
                                esc(u.phone || 'No phone linked') +
                                '</div></td>' +
                                '<td><span class="dt-badge ' +
                                (isSuper ? 'gold' : 'info') +
                                '">' +
                                esc(String(u.role || 'admin').replace(/_/g, ' ')) +
                                '</span></td>' +
                                '<td><span class="dt-badge ' +
                                (st === 'active' ? 'success' : 'danger') +
                                '">' +
                                esc(st) +
                                '</span></td>' +
                                '<td><span class="dt-badge info">Active</span></td>' +
                                '<td>' +
                                esc(u.last_login || 'Verified') +
                                '</td>' +
                                '<td style="text-align:right;"><div style="display:inline-flex; gap:6px;">' +
                                '  <button type="button" onclick="if(typeof dtOpenEditUser===\'function\')dtOpenEditUser(' +
                                id +
                                ",'" +
                                escJs(u.name) +
                                "','" +
                                escJs(u.email) +
                                "','" +
                                escJs(u.phone || '') +
                                "','" +
                                escJs(u.role) +
                                '\')" class="dt-btn-pale">Edit</button>' +
                                '  <button type="button" onclick="if(typeof dtToggleUserStatus===\'function\')dtToggleUserStatus(' +
                                id +
                                ')" class="dt-btn-pale">' +
                                (st === 'active' ? 'Deactivate' : 'Activate') +
                                '</button>' +
                                (!isSuper
                                    ? '  <button type="button" onclick="if(typeof dtDeleteUser===\'function\')dtDeleteUser(' +
                                      id +
                                      ",'" +
                                      escJs(u.name) +
                                      '\')" class="dt-btn-danger">Delete</button>'
                                    : '') +
                                '</div></td></tr>'
                            );
                        })
                        .join('');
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
                        card.style.cssText =
                            'border:1.5px solid #D4AF37; border-radius:8px; overflow:hidden; background:#FAF5E8; text-align:center;';
                        var url = f.public_url || '/media/' + key;
                        card.innerHTML =
                            '<img src="' +
                            esc(url) +
                            '" onerror="this.src=\'/assets/images/product1.png\';" style="width:100%; height:130px; object-fit:cover; border-bottom:1px solid #E5E1D7;">' +
                            '<div style="padding:8px 6px;">' +
                            '<div style="font-size:0.72rem; font-weight:700; color:#181512; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' +
                            esc(f.filename || key) +
                            '</div>' +
                            '<div style="font-size:0.65rem; color:#8A681F; font-weight:700; margin-top:2px;">' +
                            (Number(f.size_bytes || 0) / 1024).toFixed(1) +
                            ' KB • KV/D1</div>' +
                            '<div style="margin-top:6px; display:flex; gap:4px; justify-content:center;">' +
                            '<a href="' +
                            esc(url) +
                            '" target="_blank" class="dt-btn dt-btn-gold" style="padding:2px 6px; font-size:0.65rem; text-decoration:none;">View</a>' +
                            '<button type="button" class="dt-btn dt-btn-pale" style="padding:2px 6px; font-size:0.65rem; color:#DC2626;" data-del-key="' +
                            esc(key) +
                            '">Delete</button>' +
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
                                    .then(function (r) {
                                        return r.json();
                                    })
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

    // =========================================================================
    // 12. EXTENDED MODULES HYDRATOR (Payments, Returns/Refunds, Reports,
    //     Pricing, Shipping, Customers Analytics/Segments, Marketing,
    //     Notifications/WhatsApp, Reviews, Catalogue, Users Audit/Sessions)
    // =========================================================================
    function hydrateExtendedModules() {
        var fmtNum = function (v) {
            return Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
        };
        var dtBadge = function (txt, tone) {
            var cls = tone || 'gray';
            return '<span class="adm-badge ' + cls + '">' + esc(txt) + '</span>';
        };
        var triggerCsvDownload = function (filename, headers, rows) {
            var escapeCsv = function (c) {
                var s = String(c == null ? '' : c);
                return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
            };
            var lines = [headers.map(escapeCsv).join(',')];
            rows.forEach(function (r) {
                lines.push(r.map(escapeCsv).join(','));
            });
            var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
        };

        // --- A. PAYMENTS MODULE ---
        if (path.indexOf('/admin/payments') === 0) {
            apiJson('/api/payments.php?action=transactions').then(function (data) {
                if (!data || !data.success) return;
                var txs = Array.isArray(data.transactions) ? data.transactions : [];
                var orders = Array.isArray(data.orders) ? data.orders : [];

                if (path === '/admin/payments/' || path === '/admin/payments/index.php' || path === '/admin/payments') {
                    var kpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    var captured = 0,
                        pendingAmt = 0,
                        refundedAmt = 0,
                        failedCnt = 0;
                    txs.forEach(function (t) {
                        var st = String(t.status || '').toLowerCase();
                        var amt = Number(t.amount || 0);
                        if (st === 'captured' || st === 'paid') captured += amt;
                        else if (st === 'pending' || st === 'awaiting_verification') pendingAmt += amt;
                        else if (st === 'refunded') refundedAmt += amt;
                        else if (st === 'failed') failedCnt++;
                    });
                    if (!txs.length && orders.length) {
                        orders.forEach(function (o) {
                            var ps = String(o.payment_status || '').toLowerCase();
                            var amt = Number(o.total_amount || 0);
                            if (ps === 'paid') captured += amt;
                            else if (ps === 'refunded') refundedAmt += amt;
                            else pendingAmt += amt;
                        });
                    }
                    if (kpis[0]) kpis[0].innerHTML = inr(captured);
                    if (kpis[1]) kpis[1].innerHTML = inr(pendingAmt);
                    if (kpis[2]) kpis[2].innerHTML = inr(refundedAmt);
                    if (kpis[3]) kpis[3].textContent = String(failedCnt);

                    var tbody = document.querySelector('#paymentsLedgerTable tbody, .adm-table tbody');
                    if (tbody) {
                        tbody.innerHTML = txs.length
                            ? txs
                                  .map(function (t) {
                                      var st = String(t.status || 'pending').toLowerCase();
                                      var tone =
                                          st === 'captured' || st === 'paid'
                                              ? 'success'
                                              : st === 'refunded'
                                                ? 'gold'
                                                : st === 'failed'
                                                  ? 'danger'
                                                  : 'amber';
                                      return (
                                          '<tr>' +
                                          '<td>#' +
                                          esc(t.id) +
                                          '</td>' +
                                          '<td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td>' +
                                          '<td>' +
                                          esc(t.customer_name || 'Customer') +
                                          (t.customer_phone
                                              ? '<div style="font-size:11px;color:#64748B;">' +
                                                esc(t.customer_phone) +
                                                '</div>'
                                              : '') +
                                          '</td>' +
                                          '<td>' +
                                          dtBadge(String(t.gateway || 'upi').toUpperCase(), 'gray') +
                                          '</td>' +
                                          '<td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td>' +
                                          '<td><code style="font-size:11px;">' +
                                          esc(t.utr_number || t.gateway_payment_id || t.gateway_order_id || '—') +
                                          '</code></td>' +
                                          '<td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td>' +
                                          '<td>' +
                                          dtBadge(st.toUpperCase(), tone) +
                                          '</td>' +
                                          '</tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">No payment transactions recorded yet in D1.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/pending') === 0) {
                    var pendTxs = txs.filter(function (t) {
                        var st = String(t.status || '').toLowerCase();
                        return st === 'pending' || st === 'awaiting_verification';
                    });
                    var pBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (pBadge) pBadge.textContent = pendTxs.length + ' Pending';
                    var pBody = document.querySelector('.adm-table tbody');
                    if (pBody) {
                        pBody.innerHTML = pendTxs.length
                            ? pendTxs
                                  .map(function (t) {
                                      return (
                                          '<tr>' +
                                          '<td>#' +
                                          esc(t.id) +
                                          '</td>' +
                                          '<td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td>' +
                                          '<td>' +
                                          esc(t.customer_name || 'Buyer') +
                                          '</td>' +
                                          '<td>' +
                                          dtBadge(String(t.gateway || 'direct_upi').toUpperCase(), 'amber') +
                                          '</td>' +
                                          '<td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td>' +
                                          '<td><code>' +
                                          esc(t.utr_number || t.gateway_payment_id || 'Awaiting UTR') +
                                          '</code></td>' +
                                          '<td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td>' +
                                          '<td style="text-align:right;white-space:nowrap;">' +
                                          '<button type="button" class="dt-btn dt-btn-gold dt-btn-sm" data-approve-utr="' +
                                          esc(t.id) +
                                          '" data-order-num="' +
                                          esc(t.order_number || '') +
                                          '">Approve UTR</button> ' +
                                          '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-reject-utr="' +
                                          esc(t.id) +
                                          '" data-order-num="' +
                                          esc(t.order_number || '') +
                                          '">Reject</button>' +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#15803D;font-weight:700;">Zero pending UPI / UTR verifications! All settlements clear.</td></tr>';
                        pBody.querySelectorAll('[data-approve-utr]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                fetch('/api/payments.php', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        action: 'approve_utr',
                                        transaction_id: Number(btn.getAttribute('data-approve-utr')),
                                        order_number: btn.getAttribute('data-order-num'),
                                    }),
                                }).then(function () {
                                    window.location.reload();
                                });
                            });
                        });
                        pBody.querySelectorAll('[data-reject-utr]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                fetch('/api/payments.php', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        action: 'reject_utr',
                                        transaction_id: Number(btn.getAttribute('data-reject-utr')),
                                        order_number: btn.getAttribute('data-order-num'),
                                        reason: 'UTR mismatch rejected by admin',
                                    }),
                                }).then(function () {
                                    window.location.reload();
                                });
                            });
                        });
                    }
                } else if (path.indexOf('/admin/payments/successful') === 0) {
                    var cap = txs.filter(function (t) {
                        return ['captured', 'paid', 'success'].indexOf(String(t.status || '').toLowerCase()) !== -1;
                    });
                    var totCap = cap.reduce(function (s, t) {
                        return s + Number(t.amount || 0);
                    }, 0);
                    var sBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (sBadge) sBadge.innerHTML = inr(totCap) + ' Verified';
                    var sBody = document.querySelector('.adm-table tbody');
                    if (sBody) {
                        sBody.innerHTML = cap.length
                            ? cap
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          esc(t.gateway || 'upi') +
                                          '</td><td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td><td><code>' +
                                          esc(t.utr_number || t.gateway_payment_id || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge('CAPTURED', 'success') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">No settled payment transactions found yet.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/refunds') === 0) {
                    var refs = txs.filter(function (t) {
                        return String(t.status || '').toLowerCase() === 'refunded';
                    });
                    var rBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (rBadge) rBadge.textContent = refs.length + ' Refunds';
                    var rBody = document.querySelector('.adm-table tbody');
                    if (rBody) {
                        rBody.innerHTML = refs.length
                            ? refs
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Customer') +
                                          '</td><td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td><td><code>' +
                                          esc(t.gateway_payment_id || t.utr_number || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge('REFUNDED', 'gold') +
                                          '</td><td><a href="/admin/orders/" class="dt-btn dt-btn-pale dt-btn-sm" style="text-decoration:none;">View Order</a></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">Zero processed refunds or chargebacks recorded.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/failed') === 0) {
                    var failed = txs.filter(function (t) {
                        return String(t.status || '').toLowerCase() === 'failed';
                    });
                    var risk = failed.reduce(function (s, t) {
                        return s + Number(t.amount || 0);
                    }, 0);
                    var fkpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    if (fkpis[0]) fkpis[0].innerHTML = inr(risk);
                    if (fkpis[1]) fkpis[1].textContent = String(failed.length);
                    if (fkpis[2])
                        fkpis[2].textContent = String(
                            failed.filter(function (t) {
                                return !!t.recovered_at;
                            }).length
                        );
                    var fBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (fBadge) fBadge.textContent = failed.length + ' Incidents';
                    var fBody = document.querySelector('.adm-table tbody');
                    if (fBody) {
                        fBody.innerHTML = failed.length
                            ? failed
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Customer') +
                                          '</td><td>' +
                                          esc(t.gateway || '—') +
                                          '</td><td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td><td>' +
                                          esc(t.failure_reason || 'Bank / Gateway Declined') +
                                          '</td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge('FAILED', 'danger') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#15803D;font-weight:700;">No failed payments recorded!</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/razorpay') === 0) {
                    var rzp = txs.filter(function (t) {
                        return String(t.gateway || '').toLowerCase() === 'razorpay';
                    });
                    var rzpBody = document.querySelector('.adm-table tbody');
                    if (rzpBody) {
                        rzpBody.innerHTML = rzp.length
                            ? rzp
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          inr(t.amount || 0) +
                                          '</td><td>' +
                                          dtBadge(String(t.status || '').toUpperCase(), 'success') +
                                          '</td><td><code>' +
                                          esc(t.gateway_payment_id || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td><a href="/admin/orders/" class="dt-btn dt-btn-pale dt-btn-sm">Order</a></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:24px;color:#64748B;">No Razorpay transactions yet.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/reconciliation') === 0) {
                    var txByOrder = {};
                    txs.forEach(function (t) {
                        if (t.order_number) txByOrder[t.order_number] = t;
                    });
                    var matchedAmt = 0,
                        discAmt = 0,
                        unpaidCap = 0;
                    var reconRows = orders.map(function (o) {
                        var tx = txByOrder[o.order_number] || null;
                        var ordAmt = Number(o.total_amount || 0);
                        var gwAmt = tx ? Number(tx.amount || 0) : 0;
                        var ps = String(o.payment_status || 'pending').toLowerCase();
                        var diff = Math.abs(ordAmt - gwAmt);
                        var st = 'matched';
                        var notes = 'Balanced across Storefront D1 & Gateway';
                        if (!tx && ps === 'pending') {
                            st = 'unpaid_order';
                            notes = 'Pending payment capture';
                            discAmt += ordAmt;
                        } else if (tx && String(tx.status || '') === 'captured' && ps !== 'paid') {
                            st = 'discrepancy';
                            unpaidCap++;
                            discAmt += diff;
                            notes = 'Gateway captured but order unmarked';
                        } else if (tx && diff > 0.5) {
                            st = 'discrepancy';
                            discAmt += diff;
                            notes = 'Amount variance detected';
                        } else {
                            matchedAmt += ordAmt;
                        }
                        return (
                            '<tr><td><strong>' +
                            esc(o.order_number) +
                            '</strong></td><td><strong>' +
                            inr(ordAmt) +
                            '</strong></td><td>' +
                            dtBadge(ps.toUpperCase(), ps === 'paid' ? 'success' : 'amber') +
                            '</td><td>' +
                            dtBadge(
                                tx
                                    ? String(tx.gateway || 'upi').toUpperCase()
                                    : String(o.payment_method || 'COD').toUpperCase(),
                                'gray'
                            ) +
                            '</td><td>' +
                            inr(gwAmt) +
                            '</td><td><strong style="color:' +
                            (diff > 0.5 ? '#DC2626' : '#15803D') +
                            ';">' +
                            inr(diff) +
                            '</strong></td><td><code>' +
                            esc(tx ? tx.utr_number || tx.gateway_payment_id || '—' : '—') +
                            '</code></td><td>' +
                            dtBadge(
                                st.replace('_', ' ').toUpperCase(),
                                st === 'matched' ? 'success' : st === 'unpaid_order' ? 'danger' : 'amber'
                            ) +
                            '</td><td style="font-size:0.75rem;color:#64748B;">' +
                            esc(notes) +
                            '</td></tr>'
                        );
                    });
                    var rkpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    if (rkpis[0]) rkpis[0].textContent = String(orders.length);
                    if (rkpis[1]) rkpis[1].innerHTML = inr(matchedAmt);
                    if (rkpis[2]) rkpis[2].innerHTML = inr(discAmt);
                    if (rkpis[3]) rkpis[3].textContent = String(unpaidCap);
                    var rBodyEl = document.querySelector('#reconTable tbody');
                    if (rBodyEl)
                        rBodyEl.innerHTML = reconRows.length
                            ? reconRows.join('')
                            : '<tr><td colspan="9" style="text-align:center;padding:24px;color:#64748B;">No orders to reconcile.</td></tr>';
                } else if (
                    path.indexOf('/admin/payments/audit') === 0 ||
                    path.indexOf('/admin/payments/webhooks') === 0
                ) {
                    var aBody = document.querySelector('.adm-table tbody');
                    if (aBody) {
                        aBody.innerHTML = txs.length
                            ? txs
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.gateway || 'upi') +
                                          '</td><td>' +
                                          inr(t.amount || 0) +
                                          '</td><td>' +
                                          dtBadge(String(t.status || '').toUpperCase(), 'gold') +
                                          '</td><td><code>' +
                                          esc(t.gateway_payment_id || t.utr_number || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="7" style="text-align:center;padding:24px;color:#64748B;">No webhook or payment events logged in D1 yet.</td></tr>';
                    }
                }
            });
        }

        // --- B. ORDERS: RETURNS & REFUNDS ---
        if (path.indexOf('/admin/orders/returns') === 0) {
            apiJson('/api/orders.php?action=returns_list').then(function (data) {
                if (!data || !data.success) return;
                var list = Array.isArray(data.returns) ? data.returns : [];
                var s = data.stats || {};
                var setText = function (id, txt) {
                    var el = document.getElementById(id);
                    if (el) el.textContent = txt;
                };
                setText('rmaTotalActiveBadge', String(s.total || list.length) + ' Records');
                setText('rmaTabAllCnt', String(s.total || list.length));
                setText('rmaTabReqCnt', String(s.requested || 0));
                setText('rmaTabAppCnt', String(s.approved || 0));
                setText('rmaTabRecCnt', String(s.received || 0));
                setText('rmaTabCompCnt', String(s.completed || 0));
                var amtEl = document.getElementById('rmaKpiTotalAmt');
                if (amtEl) amtEl.innerHTML = inr(s.total_amount || 0);
                setText('rmaKpiPendingCnt', String(s.requested || 0));
                setText('rmaKpiApprovedCnt', String(s.approved || 0));
                setText('rmaKpiCompletedCnt', String(s.completed || 0));
                var tbody = document.getElementById('rmaTableBody');
                if (tbody) {
                    tbody.innerHTML = list.length
                        ? list
                              .map(function (r) {
                                  var rmaCode = 'RMA-' + r.id;
                                  var st = String(r.status || 'requested').toLowerCase();
                                  return (
                                      '<tr id="row-' +
                                      esc(rmaCode) +
                                      '" data-rma="' +
                                      esc(rmaCode) +
                                      '" data-id="' +
                                      esc(r.id) +
                                      '" data-order="' +
                                      esc(r.order_number || '') +
                                      '" data-customer="' +
                                      esc(r.customer_name || 'Buyer') +
                                      '" data-phone="' +
                                      esc(r.customer_phone || '') +
                                      '" data-item="' +
                                      esc(r.reason || 'Return Request') +
                                      '" data-amount="' +
                                      esc(r.refund_amount || 0) +
                                      '" data-status="' +
                                      esc(st) +
                                      '">' +
                                      '<td><strong>' +
                                      esc(rmaCode) +
                                      '</strong></td>' +
                                      '<td>' +
                                      esc(r.order_number || '—') +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.customer_name || 'Buyer') +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.reason || 'Quality / Size Exchange') +
                                      '</td>' +
                                      '<td><strong>' +
                                      inr(r.refund_amount || 0) +
                                      '</strong></td>' +
                                      '<td>' +
                                      dtBadge(
                                          st.toUpperCase(),
                                          st === 'completed' || st === 'approved'
                                              ? 'success'
                                              : st === 'rejected'
                                                ? 'danger'
                                                : 'amber'
                                      ) +
                                      '</td>' +
                                      '<td style="text-align:right;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="window.dtInspectRma && window.dtInspectRma(\'' +
                                      escJs(rmaCode) +
                                      '\')">Inspect</button></td>' +
                                      '</tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="7" style="text-align:center;padding:32px;color:#64748B;">No customer return / RMA requests recorded yet. Live returns submitted from orders or storefront will appear here.</td></tr>';
                }
            });
        }

        if (path.indexOf('/admin/orders/refunds') === 0) {
            apiJson('/api/payments.php?action=transactions').then(function (data) {
                if (!data || !data.success) return;
                var txs = Array.isArray(data.transactions) ? data.transactions : [];
                var orders = Array.isArray(data.orders) ? data.orders : [];
                var rows = [];
                txs.forEach(function (t) {
                    if (String(t.status || '').toLowerCase() === 'refunded') {
                        rows.push({
                            id: 'REF-' + t.id,
                            tx_id: t.id,
                            order_number: t.order_number || '—',
                            customer: t.customer_name || 'Buyer',
                            phone: t.customer_phone || '',
                            amount: Number(t.amount || 0),
                            gateway: t.gateway || 'upi',
                            status: 'settled',
                            created_at: t.created_at || '',
                        });
                    }
                });
                orders.forEach(function (o) {
                    var ps = String(o.payment_status || '').toLowerCase();
                    var fs = String(o.fulfillment_status || '').toLowerCase();
                    if (
                        (ps === 'refunded' || fs === 'cancelled') &&
                        !rows.some(function (r) {
                            return r.order_number === o.order_number;
                        })
                    ) {
                        rows.push({
                            id: 'ORD-' + o.id,
                            tx_id: 0,
                            order_number: o.order_number || '—',
                            customer: o.customer_name || 'Buyer',
                            phone: o.customer_phone || '',
                            amount: Number(o.total_amount || 0),
                            gateway: o.payment_method || 'upi',
                            status: ps === 'refunded' ? 'settled' : 'pending',
                            created_at: o.created_at || '',
                        });
                    }
                });
                var kpis = document.querySelectorAll('.dt-master-kpi-card .dt-kpi-main-number');
                var pend = rows.filter(function (r) {
                    return r.status === 'pending';
                });
                var sett = rows.filter(function (r) {
                    return r.status === 'settled';
                });
                var totAmt = rows.reduce(function (s, r) {
                    return s + r.amount;
                }, 0);
                if (kpis[0]) kpis[0].innerHTML = inr(totAmt);
                if (kpis[1]) kpis[1].textContent = String(pend.length);
                if (kpis[2]) kpis[2].textContent = String(sett.length);
                if (kpis[3]) kpis[3].textContent = String(rows.length);
                var subSmalls = document.querySelectorAll('.dt-refund-subnav-pill small');
                if (subSmalls[0]) subSmalls[0].textContent = String(rows.length);
                if (subSmalls[1]) subSmalls[1].textContent = String(pend.length);
                if (subSmalls[2]) subSmalls[2].textContent = String(sett.length);

                var tbody = document.getElementById('refundTableBody');
                if (tbody) {
                    tbody.innerHTML = rows.length
                        ? rows
                              .map(function (r) {
                                  return (
                                      '<tr id="row-' +
                                      esc(r.id) +
                                      '" data-ref="' +
                                      esc(r.id) +
                                      '" data-order="' +
                                      esc(r.order_number) +
                                      '" data-customer="' +
                                      esc(r.customer) +
                                      '" data-phone="' +
                                      esc(r.phone) +
                                      '" data-amount="' +
                                      esc(r.amount) +
                                      '" data-gateway="' +
                                      esc(r.gateway) +
                                      '" data-status="' +
                                      esc(r.status) +
                                      '">' +
                                      '<td><strong>' +
                                      esc(r.id) +
                                      '</strong></td>' +
                                      '<td>' +
                                      esc(r.order_number) +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.customer) +
                                      '</td>' +
                                      '<td><strong>' +
                                      inr(r.amount) +
                                      '</strong></td>' +
                                      '<td>' +
                                      esc(String(r.gateway).toUpperCase()) +
                                      '</td>' +
                                      '<td>' +
                                      dtBadge(r.status.toUpperCase(), r.status === 'settled' ? 'success' : 'amber') +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.created_at.slice(0, 10)) +
                                      '</td>' +
                                      '<td style="text-align:right;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="window.openRefundModal && window.openRefundModal(\'' +
                                      escJs(r.id) +
                                      '\')">Process</button></td>' +
                                      '</tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="8" style="text-align:center;padding:32px;color:#64748B;">No refund requests or cancelled prepaid orders in D1.</td></tr>';
                }
            });
        }

        // --- C. REPORTS SUITE ---
        if (path.indexOf('/admin/reports') === 0) {
            var seg = path.replace(/\/$/, '').split('/').pop().replace('.php', '').replace('.html', '');
            var rType = seg === 'reports' || seg === 'index' || seg === '' ? 'sales' : seg;
            apiJson('/api/reports.php?action=data&type=' + encodeURIComponent(rType)).then(function (data) {
                if (!data || !data.success) return;
                var sum = data.summary || data.data || {};
                var setKpis = function (vals) {
                    var els = document.querySelectorAll(
                        '.dt-report-kpi-card .dt-report-kpi-val, .dt-gst-kpi-card .dt-gst-kpi-val'
                    );
                    vals.forEach(function (v, idx) {
                        if (els[idx] && v !== undefined) els[idx].innerHTML = v;
                    });
                };
                if (rType === 'gst') {
                    var hsn = Array.isArray(data.hsn_breakdown) ? data.hsn_breakdown : [];
                    var totTaxable = hsn.reduce(function (s, r) {
                        return s + Number(r.taxable_value || 0);
                    }, 0);
                    var totTax = hsn.reduce(function (s, r) {
                        return s + Number(r.gst_amount || 0);
                    }, 0);
                    var totGross = hsn.reduce(function (s, r) {
                        return s + Number(r.gross_value || Number(r.taxable_value || 0) + Number(r.gst_amount || 0));
                    }, 0);
                    setKpis([inr(totGross), inr(totTaxable), inr(totTax), String(hsn.length) + ' HSN Codes']);
                    var gBody = document.querySelector('table.adm-table tbody, table.dt-report-table tbody');
                    if (gBody) {
                        gBody.innerHTML = hsn.length
                            ? hsn
                                  .map(function (r) {
                                      var halfTax = Number(r.gst_amount || 0) / 2;
                                      var gross = Number(
                                          r.gross_value || Number(r.taxable_value || 0) + Number(r.gst_amount || 0)
                                      );
                                      return (
                                          '<tr><td><code>' +
                                          esc(r.hsn || r.hsn_code || '5007') +
                                          '</code></td><td>' +
                                          esc(r.category || r.category_name || 'Silk Sarees') +
                                          '</td><td>' +
                                          esc(r.items || r.line_count || 0) +
                                          '</td><td>' +
                                          inr(r.taxable_value || 0) +
                                          '</td><td>' +
                                          esc(r.gst_rate || '5%') +
                                          '</td><td>' +
                                          inr(halfTax) +
                                          '</td><td>' +
                                          inr(halfTax) +
                                          '</td><td><strong>' +
                                          inr(gross) +
                                          '</strong></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">No GST invoices generated yet.</td></tr>';
                    }
                } else {
                    var rows = Array.isArray(data.items || data.rows || (data.data && data.data.items))
                        ? data.items || data.rows || data.data.items
                        : [];
                    setKpis([
                        inr(sum.gross_sales || sum.revenue || 0),
                        String(sum.total_orders || 0),
                        inr(sum.avg_order_value || 0),
                        inr(sum.total_tax || 0),
                    ]);
                    var rBody = document.querySelector('table.dt-report-table tbody, table.adm-table tbody');
                    if (rBody && rows.length) {
                        var thCount =
                            (rBody.closest('table') && rBody.closest('table').querySelectorAll('thead th').length) || 5;
                        rBody.innerHTML = rows
                            .slice(0, 50)
                            .map(function (r) {
                                var cols = Object.keys(r);
                                var cells = cols.slice(0, thCount).map(function (k) {
                                    var val = r[k];
                                    if (
                                        /amount|total|price|sales|value|revenue|discount|tax/i.test(k) &&
                                        typeof val === 'number'
                                    )
                                        return '<td><strong>' + inr(val) + '</strong></td>';
                                    return '<td>' + esc(val == null ? '—' : val) + '</td>';
                                });
                                while (cells.length < thCount) cells.push('<td>—</td>');
                                return '<tr>' + cells.join('') + '</tr>';
                            })
                            .join('');
                    } else if (rBody && !rows.length && rType !== 'export') {
                        var colsCnt =
                            (rBody.closest('table') && rBody.closest('table').querySelectorAll('thead th').length) || 5;
                        rBody.innerHTML =
                            '<tr><td colspan="' +
                            colsCnt +
                            '" style="text-align:center;padding:24px;color:#64748B;">No live ' +
                            esc(rType) +
                            ' report records yet.</td></tr>';
                    }
                }
            });
            document.querySelectorAll('[data-export-type]').forEach(function (btn) {
                btn.addEventListener('click', function (e) {
                    e.preventDefault();
                    var t = btn.getAttribute('data-export-type') || 'sales';
                    window.location.href =
                        '/api/reports.php?action=export&type=' + encodeURIComponent(t) + '&format=csv';
                });
            });
        }

        // --- D. PRICING MATRIX & HISTORY ---
        if (path.indexOf('/admin/pricing') === 0) {
            var isHistory = path.indexOf('/history') !== -1;
            apiJson('/api/pricing.php?action=' + (isHistory ? 'history' : 'matrix')).then(function (data) {
                if (!data || !data.success) return;
                if (isHistory) {
                    var hItems = Array.isArray(data.items || data.history) ? data.items || data.history : [];
                    var statsEl = document.querySelectorAll('.ph-stat-num');
                    if (statsEl[0]) statsEl[0].textContent = String(hItems.length);
                    if (statsEl[2])
                        statsEl[2].textContent = String(
                            new Set(
                                hItems.map(function (x) {
                                    return x.product_id;
                                })
                            ).size
                        );
                    var hBody = document.querySelector('.dt-component-table tbody, .adm-table tbody');
                    if (hBody) {
                        hBody.innerHTML = hItems.length
                            ? hItems
                                  .map(function (r) {
                                      var diff = Number(r.new_price || 0) - Number(r.old_price || 0);
                                      return (
                                          '<tr><td>' +
                                          esc((r.created_at || '').slice(0, 16)) +
                                          '</td><td><strong>' +
                                          esc(r.product_title || 'Product #' + r.product_id) +
                                          '</strong></td><td>' +
                                          esc(r.product_type || 'full_set') +
                                          '</td><td>' +
                                          esc(r.role_tier || 'wholesale') +
                                          '</td><td>' +
                                          esc(r.field_name || 'price') +
                                          '</td><td>' +
                                          inr(r.old_price || 0) +
                                          '</td><td><strong>' +
                                          inr(r.new_price || 0) +
                                          '</strong></td><td>' +
                                          dtBadge(
                                              (diff >= 0 ? '+' : '') + fmtNum(diff),
                                              diff >= 0 ? 'amber' : 'success'
                                          ) +
                                          '</td><td>' +
                                          esc(r.admin_name || 'Admin') +
                                          '</td><td>' +
                                          esc(r.reason || 'Rate update') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="10" style="text-align:center;padding:36px;color:#64748B;">No price modification history recorded in D1 yet.</td></tr>';
                    }
                    return;
                }
                if (path.indexOf('/discounts') !== -1) {
                    var cps = Array.isArray(data.coupons) ? data.coupons : [];
                    var dBody = document.querySelector('.adm-table tbody');
                    if (dBody) {
                        dBody.innerHTML = cps.length
                            ? cps
                                  .map(function (c) {
                                      var discTxt =
                                          String(c.discount_type || '').toLowerCase() === 'flat'
                                              ? inr(c.discount_value || 0) + ' off'
                                              : Number(c.discount_value || 0) + '% off';
                                      return (
                                          '<tr><td><code style="background:#FAF5E8;padding:3px 8px;border-radius:6px;color:#8A681F;font-weight:800;">' +
                                          esc(c.code) +
                                          '</code></td><td>' +
                                          discTxt +
                                          '</td><td>' +
                                          inr(c.min_order_value || 0) +
                                          '</td><td>' +
                                          (Number(c.max_discount || 0) > 0 ? inr(c.max_discount) : '—') +
                                          '</td><td>' +
                                          dtBadge(
                                              String(c.status || 'active').toUpperCase(),
                                              c.status === 'active' ? 'success' : 'gray'
                                          ) +
                                          '</td><td style="text-align:right;"><a href="/admin/marketing/coupons.php" class="dt-btn dt-btn-pale dt-btn-sm" style="text-decoration:none;">Manage</a></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:24px;color:#64748B;">No coupons configured.</td></tr>';
                    }
                    return;
                }
                var bands = Array.isArray(data.bands) ? data.bands : [];
                var pKpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                var totSkus = bands.reduce(function (s, b) {
                    return s + Number(b.sku_count || 0);
                }, 0);
                var avgRet = bands.length
                    ? bands.reduce(function (s, b) {
                          return s + Number(b.avg_retail || 0);
                      }, 0) / bands.length
                    : 0;
                var avgWs = bands.length
                    ? bands.reduce(function (s, b) {
                          return s + Number(b.avg_wholesale || 0);
                      }, 0) / bands.length
                    : 0;
                var avgRes = bands.length
                    ? bands.reduce(function (s, b) {
                          return s + Number(b.avg_reseller || 0);
                      }, 0) / bands.length
                    : 0;
                if (pKpis[0]) pKpis[0].textContent = String(totSkus);
                if (pKpis[1]) pKpis[1].innerHTML = inr(avgRet);
                if (pKpis[2]) pKpis[2].innerHTML = inr(avgWs);
                if (pKpis[3]) pKpis[3].innerHTML = inr(avgRes);

                var mBody = document.querySelector('.adm-table tbody');
                if (mBody && bands.length) {
                    if (path.indexOf('/retail') !== -1) {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                var disc =
                                    b.avg_mrp > 0
                                        ? Math.max(0, Math.round(((b.avg_mrp - b.avg_retail) / b.avg_mrp) * 100))
                                        : 0;
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td>' +
                                    inr(b.avg_mrp || b.avg_retail) +
                                    '</td><td>' +
                                    inr(b.avg_retail) +
                                    '</td><td>' +
                                    dtBadge(disc + '% off', 'success') +
                                    '</td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Open Products</a></td></tr>'
                                );
                            })
                            .join('');
                    } else if (path.indexOf('/wholesale') !== -1) {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td><strong style="color:#8A681F;">' +
                                    inr(b.avg_wholesale) +
                                    ' / pc</strong></td><td><strong style="color:#15803D;">' +
                                    inr(b.avg_full_set || b.avg_wholesale) +
                                    ' / pc</strong></td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Open Products</a></td></tr>'
                                );
                            })
                            .join('');
                    } else if (path.indexOf('/reseller') !== -1) {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                var marg =
                                    b.avg_retail > 0
                                        ? Math.round(((b.avg_retail - b.avg_reseller) / b.avg_retail) * 100)
                                        : 0;
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td>' +
                                    inr(b.avg_retail) +
                                    '</td><td>' +
                                    inr(b.avg_reseller) +
                                    '</td><td>' +
                                    dtBadge(marg + '%', 'success') +
                                    '</td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Open Products</a></td></tr>'
                                );
                            })
                            .join('');
                    } else {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td>' +
                                    inr(b.avg_retail) +
                                    '</td><td>' +
                                    inr(b.avg_reseller) +
                                    '</td><td><strong style="color:#8A681F;">' +
                                    inr(b.avg_wholesale) +
                                    '</strong></td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Edit</a></td></tr>'
                                );
                            })
                            .join('');
                    }
                }
            });
        }

        // --- E. SHIPPING LOGISTICS ---
        if (path.indexOf('/admin/shipping') === 0) {
            if (path.indexOf('/zones') !== -1) {
                apiJson('/api/shipping.php?action=zones').then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.zones)) return;
                    var zKpi = document.querySelector('.adm-kpi-card .adm-kpi-val');
                    if (zKpi) zKpi.textContent = data.zones.length + ' Active Zones';
                    var zBody = document.querySelector('.adm-table tbody');
                    if (zBody) {
                        zBody.innerHTML = data.zones
                            .map(function (z) {
                                return (
                                    '<tr><td><strong>' +
                                    esc(z.zone_name) +
                                    '</strong><div style="font-size:11px;color:#64748B;"><code>' +
                                    esc(z.zone_code) +
                                    '</code></div></td><td>' +
                                    esc(z.state_names || 'All India') +
                                    '</td><td>' +
                                    esc(z.city_names || '—') +
                                    '</td><td><code>' +
                                    esc(z.pincode_prefixes || 'ALL') +
                                    '</code></td><td>' +
                                    inr(z.base_rate || 0) +
                                    '</td><td>' +
                                    inr(z.free_threshold || 0) +
                                    '</td><td>' +
                                    dtBadge(z.sla || '2–4 Days', 'gold') +
                                    '</td><td style="text-align:right;"><a href="/admin/shipping/rates.php" class="dt-btn dt-btn-pale dt-btn-sm">Edit Rates</a></td></tr>'
                                );
                            })
                            .join('');
                    }
                });
            } else if (path.indexOf('/rates') !== -1) {
                apiJson('/api/shipping.php?action=rates').then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.rates)) return;
                    data.rates.forEach(function (r) {
                        var tr = document.querySelector('tr[data-zone="' + r.zone_code + '"]');
                        if (!tr) return;
                        var b = tr.querySelector('.rate-base'),
                            u = tr.querySelector('.rate-per-unit'),
                            f = tr.querySelector('.rate-free-threshold'),
                            s = tr.querySelector('.rate-sla');
                        if (b) b.value = r.base_rate;
                        if (u) u.value = r.per_unit_rate;
                        if (f) f.value = r.free_threshold;
                        if (s) s.value = r.sla || '2–4 Days';
                    });
                });
            } else if (path.indexOf('/exceptions') !== -1) {
                apiJson('/api/shipping.php?action=exceptions').then(function (data) {
                    if (!data || !data.success) return;
                    var ex = Array.isArray(data.exceptions) ? data.exceptions : [];
                    var eBody = document.querySelector('.adm-table tbody');
                    if (eBody) {
                        eBody.innerHTML = ex.length
                            ? ex
                                  .map(function (x) {
                                      return (
                                          '<tr><td><strong>' +
                                          esc(x.order_number || '—') +
                                          '</strong></td><td><code>' +
                                          esc(x.awb_number || x.tracking_number || '—') +
                                          '</code></td><td>' +
                                          esc(x.carrier || 'Delhivery') +
                                          '</td><td>' +
                                          esc(x.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          dtBadge(String(x.status || 'exception').toUpperCase(), 'danger') +
                                          '</td><td style="text-align:right;"><button type="button" class="dt-btn dt-btn-gold dt-btn-sm" data-resolve-ex="' +
                                          esc(x.order_number || '') +
                                          '">Resolve</button></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:32px;color:#15803D;font-weight:700;">Zero delivery exceptions or NDR holdbacks! All consignments moving smoothly.</td></tr>';
                        eBody.querySelectorAll('[data-resolve-ex]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                fetch('/api/shipping.php', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        action: 'resolve_exception',
                                        order_number: btn.getAttribute('data-resolve-ex'),
                                    }),
                                }).then(function () {
                                    window.location.reload();
                                });
                            });
                        });
                    }
                });
            } else if (path.indexOf('/audit') !== -1) {
                apiJson('/api/shipping.php?action=audit_logs').then(function (data) {
                    if (!data || !data.success) return;
                    var logs = Array.isArray(data.audit_logs) ? data.audit_logs : [];
                    var bEl = document.querySelector('.adm-card-head .adm-badge');
                    if (bEl) bEl.textContent = logs.length + ' Events Logged';
                    var aBody = document.querySelector('.adm-table tbody');
                    if (aBody) {
                        aBody.innerHTML = logs.length
                            ? logs
                                  .map(function (l) {
                                      return (
                                          '<tr><td style="font-size:11.5px;color:#64748B;">' +
                                          esc(l.created_at || '') +
                                          '</td><td>' +
                                          dtBadge(l.event_type || 'GENERAL', 'gold') +
                                          '</td><td>' +
                                          esc(l.carrier || '—') +
                                          (l.awb_number ? '<br><code>' + esc(l.awb_number) + '</code>' : '') +
                                          '</td><td><strong>' +
                                          esc(l.admin_user || 'Admin') +
                                          '</strong><div style="font-size:10.5px;color:#64748B;">' +
                                          esc(l.ip_address || '') +
                                          '</div></td><td>' +
                                          esc(l.details || '') +
                                          '</td><td style="text-align:right;">' +
                                          dtBadge('HTTP ' + (l.status_code || 200), 'success') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:32px;color:#64748B;">No shipping audit logs recorded in D1 yet.</td></tr>';
                    }
                });
            } else {
                apiJson('/api/shipping.php').then(function (data) {
                    if (!data || !data.success) return;
                    var orders = Array.isArray(data.orders) ? data.orders : [];
                    var kpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    var inTrans = orders.filter(function (o) {
                        return (
                            ['shipped', 'dispatched', 'in_transit'].indexOf(
                                String(o.fulfillment_status || '').toLowerCase()
                            ) !== -1
                        );
                    }).length;
                    var deliv = orders.filter(function (o) {
                        return String(o.fulfillment_status || '').toLowerCase() === 'delivered';
                    }).length;
                    var pendDisp = orders.filter(function (o) {
                        return (
                            ['new', 'pending', 'processing', 'packed'].indexOf(
                                String(o.fulfillment_status || '').toLowerCase()
                            ) !== -1
                        );
                    }).length;
                    if (kpis[0]) kpis[0].textContent = String(orders.length);
                    if (kpis[1]) kpis[1].textContent = String(inTrans);
                    if (kpis[2]) kpis[2].textContent = String(deliv);
                    if (kpis[3]) kpis[3].textContent = String(pendDisp);

                    if (path.indexOf('/tracking') !== -1) {
                        var tBody = document.querySelector('#dispatchesTable tbody');
                        if (tBody) {
                            tBody.innerHTML = orders.length
                                ? orders
                                      .map(function (o) {
                                          var awb = o.tracking_number || o.order_number;
                                          var st = String(o.fulfillment_status || 'processing').toLowerCase();
                                          return (
                                              '<tr id="row-order-' +
                                              esc(o.id) +
                                              '" data-awb="' +
                                              esc(awb) +
                                              '" data-order-id="' +
                                              esc(o.id) +
                                              '"><td><a href="/admin/orders/view.php?id=' +
                                              esc(o.id) +
                                              '" style="color:#8A681F;font-weight:800;text-decoration:none;">#' +
                                              esc(o.order_number) +
                                              '</a></td><td><strong>' +
                                              esc(o.customer_name || 'Buyer') +
                                              '</strong></td><td><code>' +
                                              esc(awb) +
                                              '</code><div style="font-size:11px;color:#64748B;">' +
                                              esc(o.courier_name || 'Delhivery Express') +
                                              '</div></td><td>' +
                                              esc(
                                                  o.shipping_address
                                                      ? o.shipping_address.split(',').slice(-2).join(', ')
                                                      : 'India'
                                              ) +
                                              '</td><td><strong>' +
                                              inr(o.total_amount || 0) +
                                              '</strong></td><td>' +
                                              dtBadge(
                                                  st.replace('_', ' ').toUpperCase(),
                                                  st === 'delivered' ? 'success' : 'amber'
                                              ) +
                                              '</td><td style="text-align:right;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="window.quickTrack && window.quickTrack(\'' +
                                              escJs(awb) +
                                              "'," +
                                              Number(o.id) +
                                              ')">Track</button></td></tr>'
                                          );
                                      })
                                      .join('')
                                : '<tr><td colspan="7" style="text-align:center;padding:28px;color:#64748B;">No active consignments found in D1.</td></tr>';
                        }
                    } else {
                        var sBody = document.querySelector('#shipmentsTable tbody, .adm-table tbody');
                        if (sBody) {
                            sBody.innerHTML = orders.length
                                ? orders
                                      .map(function (o) {
                                          var st = String(o.fulfillment_status || 'pending').toLowerCase();
                                          return (
                                              '<tr><td><strong>#' +
                                              esc(o.order_number) +
                                              '</strong></td><td>' +
                                              esc(o.customer_name || 'Buyer') +
                                              '</td><td>' +
                                              esc(o.courier_name || 'Delhivery Express') +
                                              '</td><td><code>' +
                                              esc(o.tracking_number || 'Pending AWB') +
                                              '</code></td><td>' +
                                              inr(o.total_amount || 0) +
                                              '</td><td>' +
                                              dtBadge(st.toUpperCase(), st === 'delivered' ? 'success' : 'amber') +
                                              '</td><td style="text-align:right;"><a href="/admin/shipping/labels.php?order_id=' +
                                              esc(o.id) +
                                              '" class="dt-btn dt-btn-pale dt-btn-sm">Label</a></td></tr>'
                                          );
                                      })
                                      .join('')
                                : '<tr><td colspan="7" style="text-align:center;padding:28px;color:#64748B;">No dispatch orders recorded yet.</td></tr>';
                        }
                    }
                });
            }
        }

        // --- F. CUSTOMERS: SEGMENTS, TAGS, ANALYTICS ---
        if (
            path.indexOf('/admin/customers/segments') === 0 ||
            path.indexOf('/admin/customers/tags') === 0 ||
            path.indexOf('/admin/customers/analytics') === 0
        ) {
            Promise.all([apiJson('/api/customers.php'), apiJson('/api/orders.php')]).then(function (res) {
                var cData = res[0],
                    oData = res[1];
                var custs = cData && Array.isArray(cData.customers) ? cData.customers : [];
                var ords = oData && Array.isArray(oData.orders) ? oData.orders : [];
                if (path.indexOf('/segments') !== -1) {
                    var cntEl = document.getElementById('dtSegMatchedCount');
                    if (cntEl) cntEl.textContent = String(custs.length);
                    var segBody = document.getElementById('dtSegPreviewBody');
                    if (segBody && !custs.length) {
                        segBody.innerHTML =
                            '<tr><td colspan="6" style="text-align:center;padding:28px;color:#64748B;">No customer profiles yet in D1. Add a customer to build live cohorts.</td></tr>';
                    }
                } else if (path.indexOf('/tags') !== -1) {
                    var tBody = document.querySelector('#dtTagsMasterTable tbody, .adm-table tbody');
                    if (tBody && !custs.length) {
                        tBody.innerHTML =
                            '<tr><td colspan="5" style="text-align:center;padding:28px;color:#64748B;">0 customer records in D1 — label &amp; tier distributions will populate automatically as customers register.</td></tr>';
                    }
                } else if (path.indexOf('/analytics') !== -1) {
                    var caBody = document.querySelector('.dt-cohort-table tbody, .adm-table tbody');
                    if (caBody) {
                        var byPhone = {};
                        ords.forEach(function (o) {
                            var key = o.customer_phone || o.customer_name || 'order_' + o.id;
                            if (!byPhone[key])
                                byPhone[key] = {
                                    name: o.customer_name || 'Guest',
                                    phone: o.customer_phone || '—',
                                    orders: 0,
                                    spend: 0,
                                };
                            byPhone[key].orders++;
                            byPhone[key].spend += Number(o.total_amount || 0);
                        });
                        var ranked = Object.values(byPhone).sort(function (a, b) {
                            return b.spend - a.spend;
                        });
                        caBody.innerHTML = ranked.length
                            ? ranked
                                  .map(function (c) {
                                      return (
                                          '<tr><td><strong>' +
                                          esc(c.name) +
                                          '</strong></td><td>' +
                                          esc(c.phone) +
                                          '</td><td>' +
                                          esc(c.orders) +
                                          '</td><td><strong>' +
                                          inr(c.spend) +
                                          '</strong></td><td>' +
                                          dtBadge(c.orders > 1 ? 'Repeat Buyer' : 'First Order', 'gold') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="5" style="text-align:center;padding:24px;color:#64748B;">No customer cohorts available yet.</td></tr>';
                    }
                }
            });
        }

        // --- G. MARKETING EXTRAS (USAGE, AUDIT, CAMPAIGNS, BANNERS, SLIDERS, ANNOUNCEMENTS, COLLECTIONS, INDEX) ---
        if (path.indexOf('/admin/marketing') === 0) {
            if (path.indexOf('/usage') !== -1) {
                apiJson('/api/coupons.php?action=usage').then(function (data) {
                    if (!data || !data.success) return;
                    var rows = Array.isArray(data.usage) ? data.usage : [];
                    var bEl = document.querySelector('.adm-page-title .adm-badge');
                    if (bEl) bEl.textContent = rows.length + ' Redemptions Logged';
                    var uBody = document.querySelector('.adm-table tbody');
                    if (uBody) {
                        uBody.innerHTML = rows.length
                            ? rows
                                  .map(function (r) {
                                      return (
                                          '<tr><td><strong><code>' +
                                          esc(r.coupon_code) +
                                          '</code></strong></td><td>' +
                                          esc(r.order_number || '—') +
                                          '</td><td>' +
                                          esc(r.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          esc(r.customer_phone || '—') +
                                          '</td><td>' +
                                          inr(r.order_subtotal || 0) +
                                          '</td><td><strong style="color:#15803D;">-' +
                                          inr(r.discount_amount || 0) +
                                          '</strong></td><td>' +
                                          esc((r.created_at || '').slice(0, 16)) +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="7" style="text-align:center;padding:28px;color:#64748B;">No coupon redemptions recorded in D1 yet.</td></tr>';
                    }
                });
            } else if (path.indexOf('/audit') !== -1) {
                apiJson('/api/coupons.php?action=audit').then(function (data) {
                    if (!data || !data.success) return;
                    var logs = Array.isArray(data.audit) ? data.audit : [];
                    var aBody = document.querySelector('.adm-table tbody');
                    if (aBody) {
                        aBody.innerHTML = logs.length
                            ? logs
                                  .map(function (l) {
                                      return (
                                          '<tr><td>' +
                                          esc((l.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge(l.action || 'COUPON_EVENT', 'gold') +
                                          '</td><td><code>' +
                                          esc(l.entity_id || '—') +
                                          '</code></td><td>' +
                                          esc(l.admin_name || 'Admin') +
                                          '</td><td>' +
                                          esc(l.details || '') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="5" style="text-align:center;padding:28px;color:#64748B;">No coupon audit events logged in D1 yet.</td></tr>';
                    }
                });
            } else if (path.indexOf('/campaigns') !== -1) {
                Promise.all([
                    apiJson('/api/whatsapp.php'),
                    apiJson('/api/customers.php'),
                    apiJson('/api/orders.php'),
                ]).then(function (res) {
                    var wa = res[0],
                        cu = res[1],
                        or = res[2];
                    var camps = wa && Array.isArray(wa.campaigns) ? wa.campaigns : [];
                    var custs = cu && Array.isArray(cu.customers) ? cu.customers : [];
                    var ords = or && Array.isArray(or.orders) ? or.orders : [];
                    var totRev = ords.reduce(function (s, o) {
                        return s + Number(o.total_amount || 0);
                    }, 0);
                    var setTxt = function (id, txt) {
                        var el = document.getElementById(id);
                        if (el) el.textContent = txt;
                    };
                    setTxt('campTotalBadge', camps.length + ' Campaigns');
                    setTxt('campReachKpi', custs.length + ' Contacts');
                    setTxt('campCountKpi', String(camps.length));
                    var revEl = document.getElementById('campRevKpi');
                    if (revEl) revEl.innerHTML = inr(totRev);
                    setTxt(
                        'campActiveKpi',
                        String(
                            camps.filter(function (c) {
                                return String(c.status || '').toLowerCase() !== 'draft';
                            }).length
                        )
                    );
                    var cBody = document.getElementById('campaignTableBody');
                    if (cBody) {
                        cBody.innerHTML = camps.length
                            ? camps
                                  .map(function (c) {
                                      return (
                                          '<tr><td><strong>' +
                                          esc(c.title || c.campaign_name || 'Broadcast') +
                                          '</strong></td><td>' +
                                          esc(c.target_segment || 'all') +
                                          '</td><td>' +
                                          esc(c.sent_count || 0) +
                                          '</td><td>' +
                                          dtBadge(String(c.status || 'sent').toUpperCase(), 'success') +
                                          '</td><td>' +
                                          esc((c.created_at || '').slice(0, 16)) +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="5" style="text-align:center;padding:28px;color:#64748B;">No WhatsApp broadcast campaigns sent yet.</td></tr>';
                    }
                });
            } else if (
                path === '/admin/marketing/' ||
                path === '/admin/marketing/index.php' ||
                path === '/admin/marketing'
            ) {
                apiJson('/api/coupons.php').then(function (data) {
                    if (!data || !data.success) return;
                    var cps = Array.isArray(data.coupons) ? data.coupons : [];
                    var kpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    var red = cps.reduce(function (s, c) {
                        return s + Number(c.used_count != null ? c.used_count : c.times_used || 0);
                    }, 0);
                    if (kpis[0]) kpis[0].textContent = cps.length + ' Active';
                    if (kpis[1]) kpis[1].textContent = red + ' Uses';
                    var mBody = document.querySelector('.adm-table tbody');
                    if (mBody) {
                        mBody.innerHTML = cps.length
                            ? cps
                                  .map(function (cp) {
                                      var dVal =
                                          String(cp.discount_type || '') === 'percentage'
                                              ? Number(cp.discount_value || 0) + '% Off'
                                              : inr(cp.discount_value || 0) + ' Flat';
                                      var usedN = cp.used_count != null ? cp.used_count : cp.times_used || 0;
                                      return (
                                          '<tr id="coupon-row-' +
                                          esc(cp.id) +
                                          '"><td><strong style="color:#8A681F;">' +
                                          esc(cp.code) +
                                          '</strong></td><td><strong>' +
                                          dVal +
                                          '</strong></td><td>' +
                                          inr(cp.min_order_value || 0) +
                                          '</td><td><strong>' +
                                          esc(usedN) +
                                          ' used</strong></td><td>' +
                                          dtBadge(
                                              String(cp.status || 'active').toUpperCase(),
                                              cp.status === 'active' ? 'success' : 'gray'
                                          ) +
                                          '</td><td><div style="display:flex;gap:6px;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="navigator.clipboard.writeText(\'' +
                                          escJs(cp.code) +
                                          '\');">Copy</button><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-del-cp="' +
                                          esc(cp.id) +
                                          '" style="color:#DC2626;">Delete</button></div></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:28px;color:#64748B;">No promo coupons in D1 yet.</td></tr>';
                        mBody.querySelectorAll('[data-del-cp]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                if (!confirm('Delete this coupon permanently?')) return;
                                fetch('/api/coupons.php', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        action: 'delete',
                                        id: Number(btn.getAttribute('data-del-cp')),
                                    }),
                                }).then(function () {
                                    window.location.reload();
                                });
                            });
                        });
                    }
                    var cpModalForm = document.querySelector('#createCouponModal form');
                    if (cpModalForm && !cpModalForm.dataset.cfWired) {
                        cpModalForm.dataset.cfWired = '1';
                        cpModalForm.addEventListener('submit', function (e) {
                            e.preventDefault();
                            var fd = new FormData(cpModalForm);
                            fetch('/api/coupons.php', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    action: 'create',
                                    code: fd.get('code'),
                                    discount_type: fd.get('discount_type'),
                                    discount_value: Number(fd.get('discount_value') || 0),
                                    min_order_value: Number(fd.get('min_order_value') || 0),
                                }),
                            }).then(function () {
                                window.location.reload();
                            });
                        });
                    }
                });
            }
        }

        // --- H. NOTIFICATIONS & WHATSAPP LEADS ---
        if (path.indexOf('/admin/notifications') === 0) {
            Promise.all([
                apiJson('/api/notifications.php?action=stats'),
                apiJson('/api/notifications.php?action=logs'),
            ]).then(function (res) {
                var stData = res[0],
                    lgData = res[1];
                var logs = lgData && Array.isArray(lgData.logs) ? lgData.logs : [];
                var stats = stData && stData.stats ? stData.stats : {};
                var nkpis = document.querySelectorAll('.dt-notif-kpi-card .adm-kpi-val');
                if (nkpis[0]) nkpis[0].textContent = String(stats.dispatched_today || logs.length || 0);
                if (nkpis[1])
                    nkpis[1].textContent = String(stats.delivery_rate != null ? stats.delivery_rate : 100) + '%';
                if (nkpis[2]) nkpis[2].textContent = String(stats.failed_count || 0);
                var nBody = document.querySelector('.adm-table tbody');
                if (
                    nBody &&
                    (path.indexOf('/logs') !== -1 ||
                        path.indexOf('/failed') !== -1 ||
                        path === '/admin/notifications/' ||
                        path === '/admin/notifications/index.php' ||
                        path.indexOf('/email') !== -1 ||
                        path.indexOf('/sms') !== -1 ||
                        path.indexOf('/push') !== -1)
                ) {
                    var filt = logs;
                    if (path.indexOf('/failed') !== -1)
                        filt = logs.filter(function (l) {
                            return String(l.status || '').toLowerCase() === 'failed';
                        });
                    else if (path.indexOf('/email') !== -1)
                        filt = logs.filter(function (l) {
                            return String(l.channel || '').toLowerCase() === 'email';
                        });
                    else if (path.indexOf('/sms') !== -1)
                        filt = logs.filter(function (l) {
                            return String(l.channel || '').toLowerCase() === 'sms';
                        });
                    else if (path.indexOf('/push') !== -1)
                        filt = logs.filter(function (l) {
                            return String(l.channel || '').toLowerCase() === 'push';
                        });
                    var thCnt =
                        (nBody.closest('table') && nBody.closest('table').querySelectorAll('thead th').length) || 6;
                    nBody.innerHTML = filt.length
                        ? filt
                              .slice(0, 50)
                              .map(function (l) {
                                  var st = String(l.status || 'sent').toLowerCase();
                                  return (
                                      '<tr><td>' +
                                      dtBadge(String(l.channel || 'email').toUpperCase(), 'gold') +
                                      '</td><td><strong>' +
                                      esc(l.recipient_name || 'Buyer') +
                                      '</strong><div><code>' +
                                      esc(l.recipient || '—') +
                                      '</code></div></td><td>' +
                                      esc((l.message || l.subject || 'Notification').slice(0, 90)) +
                                      '</td><td>' +
                                      dtBadge(st.toUpperCase(), st === 'failed' ? 'danger' : 'success') +
                                      '</td><td>' +
                                      esc((l.sent_at || l.created_at || '').slice(0, 16)) +
                                      '</td><td style="text-align:right;">' +
                                      esc(l.latency_ms ? l.latency_ms + 'ms' : 'D1 Logged') +
                                      '</td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="' +
                          thCnt +
                          '" style="text-align:center;padding:28px;color:#64748B;">No live dispatches logged in this channel yet. Send a test dispatch above to verify live delivery logging.</td></tr>';
                }
            });
        }

        if (path.indexOf('/admin/whatsapp/leads') === 0) {
            apiJson('/api/customers.php').then(function (data) {
                if (!data || !data.success) return;
                var leads = (Array.isArray(data.customers) ? data.customers : []).filter(function (c) {
                    return !!(c.phone || '').trim();
                });
                var lBody = document.querySelector('#leadsTable tbody, .adm-table tbody');
                if (lBody) {
                    lBody.innerHTML = leads.length
                        ? leads
                              .map(function (c) {
                                  var ph = String(c.phone || '')
                                      .replace(/\D/g, '')
                                      .slice(-10);
                                  return (
                                      '<tr><td><strong>' +
                                      esc(c.name || 'Buyer') +
                                      '</strong></td><td><code>+91 ' +
                                      esc(ph) +
                                      '</code></td><td>' +
                                      esc(c.city || 'India') +
                                      '</td><td>' +
                                      dtBadge(String(c.type || 'retail').toUpperCase(), 'gold') +
                                      '</td><td>' +
                                      inr(c.lifetime_spend || 0) +
                                      '</td><td style="text-align:right;"><a href="https://wa.me/91' +
                                      esc(ph) +
                                      '" target="_blank" rel="noopener" class="dt-btn dt-btn-emerald dt-btn-sm" style="color:#fff;text-decoration:none;">WhatsApp Chat</a></td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="6" style="text-align:center;padding:28px;color:#64748B;">No customer WhatsApp leads registered in D1 yet. New B2B/B2C buyer inquiries appear here automatically.</td></tr>';
                }
            });
        }

        // --- I. REVIEWS & AUDIT ---
        if (path.indexOf('/admin/reviews') === 0) {
            var revStatus =
                path.indexOf('/pending') !== -1 ? 'pending' : path.indexOf('/flagged') !== -1 ? 'flagged' : 'all';
            apiJson('/api/reviews.php?status=' + revStatus).then(function (data) {
                if (!data || !data.success) return;
                var revs = Array.isArray(data.reviews) ? data.reviews : [];
                var stats = data.stats || {};
                var rKpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                if (rKpis[0] && stats.avg_rating != null)
                    rKpis[0].textContent = Number(stats.avg_rating).toFixed(1) + ' / 5.0';
                if (rKpis[1] && stats.pending != null) rKpis[1].textContent = String(stats.pending);
                if (rKpis[2] && stats.five_star != null) rKpis[2].textContent = String(stats.five_star);
                var rvBody = document.querySelector('.adm-table tbody');
                if (rvBody) {
                    var colN =
                        (rvBody.closest('table') && rvBody.closest('table').querySelectorAll('thead th').length) || 6;
                    rvBody.innerHTML = revs.length
                        ? revs
                              .map(function (rev) {
                                  var st = String(rev.status || 'pending').toLowerCase();
                                  return (
                                      '<tr><td><strong>' +
                                      esc(rev.customer_name || 'Buyer') +
                                      '</strong><div style="font-size:11px;color:#64748B;">' +
                                      esc(rev.city || 'India') +
                                      '</div></td><td>' +
                                      esc(rev.product_title || 'Product #' + rev.product_id) +
                                      '</td><td><strong>' +
                                      esc(rev.rating || 5) +
                                      ' / 5</strong></td><td><div>' +
                                      esc(rev.comment || rev.review_text || rev.title || '') +
                                      '</div></td><td>' +
                                      dtBadge(
                                          st.toUpperCase(),
                                          st === 'approved' ? 'success' : st === 'rejected' ? 'danger' : 'amber'
                                      ) +
                                      '</td><td style="text-align:right;white-space:nowrap;"><button type="button" class="dt-btn dt-btn-gold dt-btn-sm" data-rev-mod="approved" data-rev-id="' +
                                      esc(rev.id) +
                                      '">Approve</button> <button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-rev-mod="rejected" data-rev-id="' +
                                      esc(rev.id) +
                                      '">Reject</button></td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="' +
                          colN +
                          '" style="text-align:center;padding:28px;color:#64748B;">No reviews found matching this queue.</td></tr>';
                    rvBody.querySelectorAll('[data-rev-mod]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            fetch('/api/reviews.php', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    action: 'moderate',
                                    review_id: Number(btn.getAttribute('data-rev-id')),
                                    status: btn.getAttribute('data-rev-mod'),
                                }),
                            }).then(function () {
                                window.location.reload();
                            });
                        });
                    });
                }
            });
        }

        // --- J. CATALOGUE EXTRAS & USERS SESSIONS/LOGS ---
        if (path.indexOf('/admin/catalogue/subcategories') === 0) {
            apiJson('/api/categories.php').then(function (data) {
                var subs = data && Array.isArray(data.subcategories) ? data.subcategories : [];
                var sBody = document.querySelector('#subcatTable tbody');
                if (sBody && !subs.length)
                    sBody.innerHTML =
                        '<tr><td colspan="7" style="text-align:center;padding:24px;color:#64748B;">No subcategories configured in D1 yet.</td></tr>';
            });
        }
        if (path.indexOf('/admin/users/activity-logs') === 0 || path.indexOf('/admin/audit') === 0) {
            apiJson('/api/audit.php').then(function (data) {
                if (!data || !data.success) return;
                var logs = Array.isArray(data.data || data.logs || data.items)
                    ? data.data || data.logs || data.items
                    : [];
                var aBody = document.querySelector('.adm-table tbody');
                if (aBody) {
                    var cols =
                        (aBody.closest('table') && aBody.closest('table').querySelectorAll('thead th').length) || 5;
                    aBody.innerHTML = logs.length
                        ? logs
                              .slice(0, 60)
                              .map(function (l) {
                                  return (
                                      '<tr><td>' +
                                      esc((l.created_at || '').slice(0, 16)) +
                                      '</td><td><strong>' +
                                      esc(l.actor || l.admin_name || 'Admin') +
                                      '</strong></td><td>' +
                                      dtBadge(l.entity_type || l.category || 'SYSTEM', 'gold') +
                                      '</td><td>' +
                                      esc(l.action || 'EVENT') +
                                      ' — ' +
                                      esc(l.details || l.entity_id || '') +
                                      '</td><td>' +
                                      esc(l.ip_address || 'Edge') +
                                      '</td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="' +
                          cols +
                          '" style="text-align:center;padding:24px;color:#64748B;">No security audit events recorded yet.</td></tr>';
                }
            });
        }

        // --- K. WIRE CSV BUTTON ON PRICING HISTORY & CHECKOUT LINKS ---
        document.querySelectorAll('button').forEach(function (btn) {
            if (/Export CSV/i.test(btn.textContent || '') && path.indexOf('/admin/pricing/history') === 0) {
                btn.onclick = function (e) {
                    e.preventDefault();
                    apiJson('/api/pricing.php?action=history').then(function (d) {
                        var items = (d && (d.items || d.history)) || [];
                        triggerCsvDownload(
                            'dt-price-history.csv',
                            ['Timestamp', 'Product', 'Role Tier', 'Old Price', 'New Price', 'Actor', 'Reason'],
                            items.map(function (r) {
                                return [
                                    r.created_at || '',
                                    r.product_title || '',
                                    r.role_tier || '',
                                    r.old_price || 0,
                                    r.new_price || 0,
                                    r.admin_name || '',
                                    r.reason || '',
                                ];
                            })
                        );
                    });
                };
            }
        });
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
        hydrateExtendedModules();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
