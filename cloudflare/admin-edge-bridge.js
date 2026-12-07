/**
 * DT Brand's — Real Admin Panel Edge Bridge for Cloudflare Workers (D1 + KV + Email Outbox).
 * Wires login, first-time super-admin setup, global CSRF headers, live D1 KPI & detail hydration,
 * all 27 legacy/inline admin forms, and Global Command Search (Ctrl+K) directly into Cloudflare D1 APIs.
 */

(function () {
    'use strict';

    // Defensive global fetch CSRF patch (also injected early in <head> by worker.js)
    (function patchFetchCsrf() {
        const origFetch = window.fetch;
        if (!origFetch || origFetch.__dtBridgePatched) return;
        const wrapped = function (input, init) {
            const isReq = typeof Request !== 'undefined' && input instanceof Request;
            const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
            const method = String((init && init.method) || (isReq && input.method) || 'GET').toUpperCase();
            if (urlStr.indexOf('/api/') !== -1 && method !== 'GET' && method !== 'HEAD') {
                const nextInit = Object.assign({}, init || {});
                const headers = new Headers(nextInit.headers || (isReq ? input.headers : {}));
                const tk =
                    window.DT_ADMIN_CSRF_TOKEN ||
                    window.DT_CSRF_TOKEN ||
                    (document.querySelector('meta[name="csrf-token"]') || {}).content ||
                    '';
                if (!headers.has('X-CSRF-Token') && tk) {
                    headers.set('X-CSRF-Token', tk);
                }
                nextInit.headers = headers;
                if (!nextInit.credentials) nextInit.credentials = 'same-origin';
                return origFetch.call(this, input, nextInit);
            }
            return origFetch.call(this, input, init);
        };
        wrapped.__dtBridgePatched = true;
        window.fetch = wrapped;
    })();

    function notify(msg, type = 'success') {
        if (typeof window.showToast === 'function') {
            window.showToast(msg, type);
        } else {
            console.log(`[DT Admin ${type}]`, msg);
        }
    }

    function escapeText(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // 1. Login Page Handler (/admin/login/)
    function initLoginBridge() {
        const loginForm = document.querySelector('form.adm-login-form');
        if (!loginForm) return;

        const needsSetup = Boolean(window.DT_ADMIN_NEEDS_SETUP);
        const submitBtn = loginForm.querySelector('button[type="submit"]');
        const emailGroup = loginForm.querySelector('.adm-field-group');
        const subtitleEl = document.querySelector('.adm-login-sub, .adm-card-subtitle, .adm-login-header p');
        const setupMode = needsSetup;

        function ensureAlert(msg, isSuccess) {
            let box = document.getElementById('cfLoginAlert');
            if (!box) {
                box = document.createElement('div');
                box.id = 'cfLoginAlert';
                box.setAttribute('role', 'alert');
                loginForm.parentNode.insertBefore(box, loginForm);
            }
            box.className = isSuccess ? 'adm-alert success' : 'adm-alert danger';
            const icon = isSuccess
                ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><polyline points="20 6 9 17 4 12"></polyline></svg>'
                : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
            box.innerHTML = `${icon}<span>${escapeText(msg)}</span>`;
        }

        // Surface server redirect error/status messages from query string if present
        try {
            const qs = new URLSearchParams(window.location.search);
            const errParam = qs.get('error');
            if (errParam === 'rate_limited') {
                const retry = qs.get('retry');
                ensureAlert(
                    `Too many failed login attempts (10 max). Please wait ${retry ? retry + 's' : '5 minutes'} before retrying.`,
                    false
                );
            } else if (errParam === '1') {
                const rem = qs.get('remaining');
                ensureAlert(
                    rem !== null && rem !== ''
                        ? `Invalid admin credentials. (${rem} of 10 attempts remaining)`
                        : 'Invalid admin credentials. Please check your email and password.',
                    false
                );
            }
        } catch {
            // Ignore malformed query
        }

        if (needsSetup && emailGroup && !document.getElementById('adminSetupName')) {
            const nameGroup = document.createElement('div');
            nameGroup.className = 'adm-field-group';
            nameGroup.innerHTML =
                '<label class="adm-field-label" for="adminSetupName">Super Admin Name (One-Time Setup)</label>' +
                '<div class="adm-input-wrapper">' +
                '<input type="text" id="adminSetupName" name="name" class="adm-form-input" value="DT Brand Admin" required>' +
                '</div>';
            emailGroup.parentNode.insertBefore(nameGroup, emailGroup);
            if (subtitleEl) subtitleEl.textContent = 'Create your initial Super Admin account in Cloudflare D1 SQL.';
            if (submitBtn) {
                const sp = submitBtn.querySelector('span');
                if (sp) sp.textContent = 'Initialize Admin Account';
            }
        }

        loginForm.addEventListener('submit', async function (e) {
            e.preventDefault();
            const email = (document.getElementById('adminEmail')?.value || '').trim();
            const password = document.getElementById('adminPassword')?.value || '';
            const name = document.getElementById('adminSetupName')?.value || 'DT Brand Admin';
            if (submitBtn) submitBtn.disabled = true;

            try {
                const action = setupMode ? 'admin_setup' : 'admin_login';
                const res = await fetch('/api/auth.php?action=' + action, {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({ name, email, password }),
                });
                const data = await res.json();
                if (data && data.success) {
                    ensureAlert('Authenticated cleanly. Entering Admin Console...', true);
                    window.location.href = '/admin/';
                } else {
                    ensureAlert((data && data.message) || 'Invalid credentials.', false);
                    if (submitBtn) submitBtn.disabled = false;
                }
            } catch (err) {
                ensureAlert('Network error: ' + (err && err.message ? err.message : 'Retry'), false);
                if (submitBtn) submitBtn.disabled = false;
            }
        });

        window.handleForgotSubmit = function (e) {
            e.preventDefault();
            const msg = document.getElementById('forgotStatusMsg');
            const btn = document.getElementById('forgotSubmitBtn');
            if (btn) btn.disabled = true;
            if (msg) {
                msg.style.display = 'block';
                msg.textContent =
                    'Contact Super Admin or update admin credentials securely via Cloudflare D1 CLI / Support (+91 70463 63528).';
            }
            setTimeout(() => {
                if (btn) btn.disabled = false;
            }, 1200);
        };
    }

    // 2. Patch `window.DT_DASH` & inline dashboard handlers -> Cloudflare D1 SQL
    function wireDashboardActions() {
        if (typeof window.saveProductForm === 'function') {
            const origSave = window.saveProductForm;
            window.saveProductForm = async function (e) {
                if (e) e.preventDefault();
                const id = document.getElementById('admProductId')?.value || '';
                const payload = {
                    action: id ? 'update' : 'create',
                    id: id ? Number(id) : undefined,
                    title: (document.getElementById('admProductName')?.value || '').trim(),
                    sku: (document.getElementById('admProductSku')?.value || '').trim(),
                    hsn: (document.getElementById('admProductHsn')?.value || '').trim(),
                    category_name: document.getElementById('admProductCategory')?.value || 'Kanjivaram Silk',
                    retail_price: Number(document.getElementById('admProductRetailPrice')?.value || 0),
                    wholesale_price: Number(document.getElementById('admProductWholesalePrice')?.value || 0),
                    moq: Number(document.getElementById('admProductMoq')?.value || 8),
                    stock_qty: Number(document.getElementById('admProductStock')?.value || 0),
                    fabric: (document.getElementById('admProductFabric')?.value || '').trim(),
                    status: (document.getElementById('admProductStatus')?.value || 'in_stock')
                        .toLowerCase()
                        .replace(/\s+/g, '_'),
                };
                try {
                    const res = await fetch('/api/products.php', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: {
                            'Content-Type': 'application/json',
                            'X-CSRF-Token': window.DT_ADMIN_CSRF_TOKEN || '',
                        },
                        body: JSON.stringify(payload),
                    });
                    const data = await res.json();
                    if (data && data.success) {
                        notify(data.message || 'Saved to Cloudflare D1!');
                        if (window.closeAdmModal) window.closeAdmModal('admProductModal');
                        setTimeout(() => window.location.reload(), 450);
                        return;
                    }
                    notify((data && data.message) || 'Save failed', 'error');
                } catch {
                    origSave(e);
                }
            };
        }

        if (typeof window.deleteProduct === 'function') {
            window.deleteProduct = async function (id) {
                if (!confirm('Are you sure you want to delete this product from Cloudflare D1?')) return;
                const res = await fetch('/api/products.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRF-Token': window.DT_ADMIN_CSRF_TOKEN || '',
                    },
                    body: JSON.stringify({ action: 'delete', id: Number(id) }),
                });
                const data = await res.json();
                if (data && data.success) {
                    notify('Product deleted from Cloudflare D1.');
                    setTimeout(() => window.location.reload(), 350);
                }
            };
        }

        if (typeof window.approveKYC === 'function') {
            window.approveKYC = async function (partnerId) {
                const numericId = Number(String(partnerId).replace(/\D+/g, '')) || 0;
                if (numericId > 0) {
                    await fetch('/api/customers.php', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'update_status', id: numericId, status: 'active' }),
                    });
                }
                notify('Partner status set to Active in D1.');
                setTimeout(() => window.location.reload(), 400);
            };
        }

        // Wire dashboard inline quick buttons that previously showed demo toasts
        document.querySelectorAll('[onclick*="showToast"]').forEach((btn) => {
            const raw = btn.getAttribute('onclick') || '';
            if (raw.includes('Database Backup Snapshot')) {
                btn.removeAttribute('onclick');
                btn.addEventListener('click', async function () {
                    notify('Generating live Cloudflare D1 JSON backup...', 'info');
                    const res = await fetch('/api/system/backup.php', { method: 'POST' }).then((r) => r.json());
                    if (res && res.success && res.backup?.url) {
                        notify('D1 cloud backup created: ' + res.backup.filename);
                        window.open(res.backup.url, '_blank');
                    } else {
                        notify((res && res.message) || 'Backup failed', 'error');
                    }
                });
            } else if (raw.includes('Template editor')) {
                btn.removeAttribute('onclick');
                btn.addEventListener('click', () => {
                    window.location.href = '/admin/notifications/templates.php';
                });
            } else if (raw.includes('Add Price Tier Rule') || raw.includes('Edit Tier')) {
                btn.removeAttribute('onclick');
                btn.addEventListener('click', () => {
                    window.location.href = '/admin/pricing/';
                });
            } else if (raw.includes('Generate Shipping Manifest')) {
                btn.removeAttribute('onclick');
                btn.addEventListener('click', () => {
                    window.location.href = '/admin/shipping/tracking.php';
                });
            }
        });
    }

    // 3. Map ALL remaining PHP-POST & inline-stub forms across 234 pages to Cloudflare D1 APIs
    function resolvePostEndpoint(pathname) {
        if (pathname.endsWith('/admin/products.php') || pathname.includes('/admin/inventory/'))
            return '/api/products.php';
        if (pathname.endsWith('/admin/categories.php')) return '/api/categories.php';
        if (pathname.includes('/admin/settings')) return '/api/settings.php';
        if (pathname.includes('/admin/payments/')) return '/api/payments.php';
        if (pathname.includes('/admin/customers/')) return '/api/customers.php';
        if (
            pathname.includes('/admin/marketing/banners') ||
            pathname.includes('/admin/marketing/announcements') ||
            pathname.includes('/admin/marketing/collections') ||
            pathname.includes('/admin/marketing/curation') ||
            pathname.includes('/admin/marketing/homepage') ||
            pathname.includes('/admin/marketing/seo') ||
            pathname.includes('/admin/marketing/share-templates') ||
            pathname.includes('/admin/marketing/sliders') ||
            pathname.includes('/admin/marketing/social') ||
            pathname.includes('/admin/catalogue/banners') ||
            pathname.includes('/admin/cms/')
        ) {
            return '/api/content.php';
        }
        if (pathname.includes('/admin/marketing')) return '/api/coupons.php';
        return '';
    }

    function wireLegacyForms() {
        const path = window.location.pathname;
        document.querySelectorAll('form').forEach((form) => {
            if (form.classList.contains('adm-login-form')) return;
            const actionAttr = (form.getAttribute('action') || '').trim();
            if (actionAttr.startsWith('/api/')) return; // Already wired to API

            const subAttr = form.getAttribute('onsubmit') || '';
            if (subAttr) {
                // Upgrade inline demo forms in admin/index.php, cms/about.php, and catalogue/banners/add|edit.php
                if (subAttr.includes('Store settings saved')) {
                    form.removeAttribute('onsubmit');
                    form.addEventListener('submit', async function (e) {
                        e.preventDefault();
                        const payload = {};
                        form.querySelectorAll('input, select, textarea').forEach((el, idx) => {
                            const k = el.name || el.id || 'setting_' + idx;
                            payload[k] = el.value;
                        });
                        const res = await fetch('/api/settings.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(payload),
                        }).then((r) => r.json());
                        notify(res.message || 'Store settings saved to D1.');
                    });
                    return;
                }
                if (subAttr.includes('About Us story updated')) {
                    form.removeAttribute('onsubmit');
                    form.addEventListener('submit', async function (e) {
                        e.preventDefault();
                        const payload = { action: 'save_cms_page', page: 'about_us' };
                        form.querySelectorAll('input, select, textarea').forEach((el, idx) => {
                            const k = el.name || el.id || 'field_' + idx;
                            payload[k] = el.value;
                        });
                        const res = await fetch('/api/content.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(payload),
                        }).then((r) => r.json());
                        notify(
                            (res && res.message) || 'About Us story saved in D1!',
                            res && res.success ? 'success' : 'error'
                        );
                    });
                    return;
                }
                if (subAttr.includes('DT_CATALOGUE') && subAttr.includes('Banner')) {
                    const isEdit = path.includes('edit.php');
                    form.removeAttribute('onsubmit');
                    form.addEventListener('submit', async function (e) {
                        e.preventDefault();
                        const payload = {
                            action: isEdit ? 'update_banner' : 'create_banner',
                            id: isEdit ? Number(new URLSearchParams(window.location.search).get('id') || 1) : undefined,
                        };
                        form.querySelectorAll('input, select, textarea').forEach((el, idx) => {
                            if (el.type === 'file') return;
                            const k = el.name || el.id || 'field_' + idx;
                            payload[k] = el.value;
                        });
                        if (!payload.title) {
                            const firstText = form.querySelector('input[type="text"]');
                            if (firstText) payload.title = firstText.value;
                        }
                        const res = await fetch('/api/content.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(payload),
                        }).then((r) => r.json());
                        notify((res && res.message) || 'Banner saved in D1!', res && res.success ? 'success' : 'error');
                        if (res && res.success && !isEdit) {
                            setTimeout(() => {
                                window.location.href = '/admin/marketing/banners.php';
                            }, 550);
                        }
                    });
                    return;
                }
                if (!subAttr.startsWith('return confirm')) return;
            }

            const method = (form.getAttribute('method') || 'GET').toUpperCase();
            if (method !== 'POST') return;

            const endpoint = resolvePostEndpoint(path);
            if (!endpoint) return;

            form.addEventListener('submit', async function (e) {
                e.preventDefault();
                const body = {};
                new FormData(form).forEach((v, k) => {
                    body[k] = typeof v === 'string' ? v : '';
                });
                const res = await fetch(endpoint, {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRF-Token': window.DT_ADMIN_CSRF_TOKEN || '',
                    },
                    body: JSON.stringify(body),
                }).then((r) => r.json());
                notify((res && res.message) || 'Saved in D1!', res && res.success ? 'success' : 'error');
                if (res && res.success) setTimeout(() => window.location.reload(), 450);
            });
        });
    }

    // 4. Hydrate Sidebar, Header Identity, Alerts, Overview & ALL Dashboard Tabs directly from D1 (`window.DT_DASH`, `window.DT_ADMIN_USER`)
    function hydrateSidebarAndStatus() {
        const admUser = window.DT_ADMIN_USER;
        if (admUser && typeof admUser === 'object') {
            const uName = String(admUser.name || 'DT Brand Admin').trim() || 'DT Brand Admin';
            const uEmail = String(admUser.email || 'gkv906@gmail.com').trim();
            const uRoleRaw = String(admUser.role || 'super_admin');
            const uRole = uRoleRaw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
            const setTxt = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val;
            };
            setTxt('admHdrAdminName', uName);
            setTxt('admHdrAdminRole', uRole);
            setTxt('admDdAdminName', uName);
            setTxt('admDdAdminEmail', uEmail);
            setTxt('admDdAdminRole', uRole);
            setTxt('admSbAdminName', uName);
            setTxt('admSbAdminRole', uRole);
            setTxt('admHeroAdminName', `Hi ${uName},`);
            setTxt('admHeroAdminRole', uRole);
            document.querySelectorAll('.adm-user-name, .adm-user-role, .adm-dd-title').forEach((el) => {
                if (el.textContent && el.textContent.includes('Gautam Sethi')) el.textContent = uName;
                if (el.textContent && el.textContent.includes('admin@dtbrand.in')) el.textContent = uEmail;
            });
        }

        const dash = window.DT_DASH;
        if (!dash) return;
        const sc = dash.sidebar_counts || {};
        const k = dash.kpis || {};

        // Live Header Bell Alert Count & Popover
        const openOrdersCnt = Number(
            (k.fulfillment && (k.fulfillment.unfulfilled || 0) + (k.fulfillment.processing || 0)) || 0
        );
        const pendTradeCnt = Number(sc.pending_trade || 0);
        const pendRevCnt = Number(sc.reviews_pending || 0);
        const failedNotifCnt = Number(sc.notifications_failed || 0);
        const totalAlerts = openOrdersCnt + pendTradeCnt + pendRevCnt + failedNotifCnt;
        const bellBadge = document.getElementById('admHeaderBellBadge');
        if (bellBadge) {
            bellBadge.textContent = String(totalAlerts);
            bellBadge.style.display = totalAlerts > 0 ? 'flex' : 'none';
        }
        window.dtOpenHeaderAlerts = function (ev) {
            if (ev) ev.preventDefault();
            const items = [
                { label: `${openOrdersCnt} order(s) awaiting fulfillment`, href: '/admin/orders/' },
                { label: `${pendTradeCnt} pending trade KYC approval(s)`, href: '/admin/customers/pending.php' },
                { label: `${pendRevCnt} product review(s) awaiting moderation`, href: '/admin/reviews/pending.php' },
                { label: `${failedNotifCnt} failed notification delivery log(s)`, href: '/admin/notifications/' },
            ];
            const html =
                '<div style="display:flex;flex-direction:column;gap:10px;">' +
                items
                    .map(
                        (it) =>
                            `<a href="${it.href}" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:8px;border:1px solid #EAE5D9;background:#FAF8F4;color:#111827;text-decoration:none;font-weight:600;font-size:0.86rem;"><span>${escapeText(it.label)}</span><span style="color:#8A681F;font-weight:800;">Open &rarr;</span></a>`
                    )
                    .join('') +
                '</div>';
            if (typeof window.openUniversalModal === 'function') {
                window.openUniversalModal('Live Admin Action Queue', html);
            } else {
                notify(`${openOrdersCnt} open order(s) • ${pendTradeCnt} KYC • ${pendRevCnt} review(s)`);
            }
        };

        const badgeMap = [
            ['/admin/products/', sc.products],
            ['/admin/catalogue/', sc.categories],
            ['/admin/orders/', sc.orders],
            ['/admin/customers/wholesalers.php', sc.wholesale],
            ['/admin/customers/resellers.php', sc.resellers],
            ['/admin/customers/', sc.customers],
        ];
        badgeMap.forEach(([href, val]) => {
            if (typeof val !== 'number') return;
            const link = document.querySelector(`.adm-sidebar a[href="${href}"]`);
            if (!link) return;
            const badge = link.querySelector('.adm-nav-badge, .adm-sb-count, .adm-badge');
            if (badge && /^\d[\d,]*$/.test(badge.textContent.trim())) {
                badge.textContent = val.toLocaleString('en-IN');
            }
        });

        if (k) {
            const kpiVals = document.querySelectorAll('.adm-desktop-ref-suite .adm-ref-kpi-card .adm-ref-kpi-val');
            if (kpiVals.length >= 5) {
                kpiVals[0].textContent = Number(k.total_orders || 0).toLocaleString('en-IN');
                kpiVals[1].textContent = '₹' + Number(k.total_sales || 0).toLocaleString('en-IN');
                kpiVals[2].textContent = '₹' + Number(k.net_revenue || 0).toLocaleString('en-IN');
                kpiVals[3].textContent = Number(k.total_products || 0).toLocaleString('en-IN');
                kpiVals[4].textContent = Number(k.total_categories || 0).toLocaleString('en-IN');
            }
            const tickers = document.querySelectorAll('.adm-live-ticker-strip .adm-live-ticker-val');
            if (tickers.length >= 7 && k.fulfillment) {
                tickers[0].textContent = Number(
                    (k.fulfillment.unfulfilled || 0) + (k.fulfillment.processing || 0)
                ).toLocaleString('en-IN');
                tickers[1].textContent = Number(k.live_orders_today || 0).toLocaleString('en-IN');
                tickers[2].textContent = Number(k.fulfillment.dispatched || 0).toLocaleString('en-IN');
                tickers[3].textContent = '₹' + Number(k.pending_payments || 0).toLocaleString('en-IN');
                tickers[4].textContent = '₹' + Number(k.today_sales || 0).toLocaleString('en-IN');
                tickers[5].textContent = '+' + Number(k.new_customers_today || 0).toLocaleString('en-IN');
                tickers[6].textContent = Number(k.low_stock_count || 0).toLocaleString('en-IN') + ' Items';
            }
        }

        // Re-sync Overview chart caption/period/amount from live DT_DASH.sales
        if (typeof window.switchAdmRefTimeRange === 'function' && dash.sales && dash.sales['1M']) {
            const activePill = document.querySelector('.adm-ref-time-pill.active');
            window.switchAdmRefTimeRange('1M', activePill);
        }

        // Hydrate Overview Store Performance dial boxes
        if (k.fulfillment) {
            const delivEl = document.querySelectorAll('.adm-ref-perf-stats-grid .adm-ref-stat-box-val');
            const totalNonCancelled = Math.max(0, Number(k.total_orders || 0) - Number(k.fulfillment.cancelled || 0));
            const delCnt = Number(k.fulfillment.delivered || 0);
            const shipCnt = Number(k.fulfillment.dispatched || 0);
            const openCnt = Number((k.fulfillment.unfulfilled || 0) + (k.fulfillment.processing || 0));
            if (delivEl.length >= 3) {
                delivEl[0].textContent = delCnt.toLocaleString('en-IN');
                delivEl[1].textContent = shipCnt.toLocaleString('en-IN');
                delivEl[2].textContent = openCnt.toLocaleString('en-IN');
            }
            const scoreVal = document.querySelector('.adm-ref-gauge-score-val');
            if (scoreVal && totalNonCancelled > 0) {
                const pct = ((shipCnt + delCnt) / totalNonCancelled) * 100;
                scoreVal.innerHTML = `${pct.toFixed(1)}<span style="font-size:1.25rem; color:#8A681F; font-weight:800;">%</span>`;
            }
        }

        // Hydrate SPA Tabs on `/admin/`
        const setHtml = (id, h) => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = h;
        };
        const setEl = (id, t) => {
            const el = document.getElementById(id);
            if (el) el.textContent = t;
        };

        // Tab: Products metrics & filter selects
        const prods = Array.isArray(dash.products) ? dash.products : [];
        const valSum = prods.reduce((s, p) => s + Number(p.stock || 0) * Number(p.retail_price || 0), 0);
        setEl('admProdTabTotalBadge', Number(k.total_products || prods.length).toLocaleString('en-IN'));
        setEl('admProdTabCatsBadge', Number(k.total_categories || 0).toLocaleString('en-IN'));
        setEl('admProdTabBrandsBadge', Number((dash.brands_list || []).length).toLocaleString('en-IN'));
        setEl('admProdTabFeatBadge', Number(k.featured_count || 0).toLocaleString('en-IN'));
        setEl('admProdTabBestBadge', Number(k.bestseller_count || 0).toLocaleString('en-IN'));
        setEl('admProdTabNewBadge', Number(k.new_arrival_count || 0).toLocaleString('en-IN'));
        setEl('admProdTabTotalKpi', `${Number(k.total_products || prods.length).toLocaleString('en-IN')} Products`);
        setEl('admProdTabStockKpi', `${Number(k.total_stock_qty || 0).toLocaleString('en-IN')} Units`);
        setEl('admProdTabValKpi', '₹' + valSum.toLocaleString('en-IN'));
        setEl(
            'admProdTabMarginKpi',
            `${Number(k.avg_margin_pct || 0) > 0 ? '+' + Number(k.avg_margin_pct).toFixed(1) + '% Margin' : '0% Margin'}`
        );
        const catSel = document.getElementById('admProdCatFilter');
        if (catSel && Array.isArray(dash.categories_list) && dash.categories_list.length > 0) {
            catSel.innerHTML =
                '<option value="all">All Categories</option>' +
                dash.categories_list
                    .map((c) => `<option value="${escapeText(c.name)}">${escapeText(c.name)}</option>`)
                    .join('');
        }
        const brandSel = document.getElementById('admProdBrandFilter');
        if (brandSel && Array.isArray(dash.brands_list)) {
            brandSel.innerHTML =
                '<option value="all">All Brands</option>' +
                dash.brands_list
                    .map((b) => `<option value="${escapeText(b.name)}">${escapeText(b.name)}</option>`)
                    .join('');
        }

        // Tab: WhatsApp CRM audience & lead badge
        const waLeads = Array.isArray(dash.wa_leads) ? dash.wa_leads : [];
        setEl('admWaTabLeadCount', `${waLeads.length} Verified Contacts`);
        const waAudSel = document.getElementById('admBroadcastAudience');
        if (waAudSel) {
            const tc = Number(k.total_customers || 0);
            const wc = Number(k.wholesale_count || 0);
            const rc = Number(k.reseller_count || 0);
            waAudSel.innerHTML = `<option value="all">All Registered Contacts (${tc})</option><option value="wholesalers">Verified Wholesalers Only (${wc})</option><option value="resellers">Active Resellers (${rc})</option><option value="vip">Retail Customers (${Math.max(0, tc - wc - rc)})</option>`;
        }

        // Tab: Reports & GST
        setEl('admRepTaxableVal', '₹' + Number(k.net_revenue || 0).toLocaleString('en-IN'));
        setEl('admRepGstVal', '₹' + Number(k.gst_collected || 0).toLocaleString('en-IN'));
        setEl(
            'admRepCgstSgst',
            `CGST: ₹${Number((k.gst_collected || 0) / 2).toLocaleString('en-IN')} | SGST: ₹${Number((k.gst_collected || 0) / 2).toLocaleString('en-IN')}`
        );
        setEl('admRepDiscountVal', '₹' + Number(k.discount_given || 0).toLocaleString('en-IN'));
        const hsnRows = Array.isArray(dash.hsn_breakdown) ? dash.hsn_breakdown : [];
        setHtml(
            'admReportsHsnBody',
            hsnRows.length > 0
                ? hsnRows
                      .map((h) => {
                          const txv = Number(h.taxable_value || 0);
                          return `<tr><td><code>${escapeText(h.hsn_code || '5007')}</code></td><td>${Number(h.line_count || 0)} order item(s)</td><td>5%</td><td>${Number(h.qty || 0).toLocaleString('en-IN')} pcs</td><td>₹${txv.toLocaleString('en-IN')}</td><td><strong>₹${Math.round(txv * 0.05).toLocaleString('en-IN')}</strong></td></tr>`;
                      })
                      .join('')
                : '<tr><td colspan="6" style="text-align:center; padding:28px 16px; color:#64748B;">No itemized HSN tax entries recorded yet.</td></tr>'
        );

        // Tab: Pricing
        const coupons = Array.isArray(dash.coupons_list) ? dash.coupons_list : [];
        const activeCoupons = coupons.filter((c) => String(c.status || '').toLowerCase() === 'active');
        setEl('admPricingMarginVal', `${Number(k.avg_margin_pct || 0).toFixed(1)}%`);
        setEl('admPricingCouponsVal', `${activeCoupons.length} Codes`);
        setEl('admPricingCouponsBadge', activeCoupons[0] ? String(activeCoupons[0].code) : 'None active');

        // Tab: Reviews
        const revCnts = dash.review_counts || {};
        const revs = Array.isArray(dash.reviews_list) ? dash.reviews_list : [];
        setHtml(
            'admRevTabRatingBadge',
            `<svg width="11" height="11" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><span>${Number(revCnts.avg || 0).toFixed(1)} Rating</span>`
        );
        setEl('admRevTabPendingLink', `Pending Moderation (${Number(revCnts.pending || 0)})`);
        const setSpan = (id, txt) => {
            const el = document.querySelector(`#${id} span`);
            if (el) el.innerHTML = el.querySelector('svg') ? el.querySelector('svg').outerHTML + txt : txt;
        };
        setSpan('admRevSubAll', `All Reviews (${Number(revCnts.total || 0)})`);
        setSpan('admRevSubPending', `Pending (${Number(revCnts.pending || 0)})`);
        setSpan('admRevSubApproved', `Approved (${Number(revCnts.approved || 0)})`);
        setSpan('admRevSubRejected', `Rejected (${Number(revCnts.rejected || 0)})`);
        if (document.getElementById('admReviewsTabBody')) {
            setHtml(
                'admReviewsTabBody',
                revs.length > 0
                    ? revs
                          .map((rv) => {
                              const st = String(rv.status || 'approved').toLowerCase();
                              const cls = st === 'approved' ? 'success' : st === 'pending' ? 'warning' : 'danger';
                              return `<tr><td><strong>${escapeText(rv.customer_name || 'Buyer')}</strong><br><small style="color:#7A7266;">${rv.verified_buyer ? 'Verified Buyer' : 'Customer Review'}</small></td><td><strong>${escapeText(rv.product_title || 'Product #' + rv.product_id)}</strong><br><small style="color:#8A681F;">SKU: ${escapeText(rv.product_sku || '-')}</small></td><td><span style="color:#B8860B; font-weight:800;">★ ${Number(rv.rating || 5).toFixed(1)}</span></td><td>"${escapeText(rv.review_text || '')}"</td><td>${escapeText(String(rv.created_at || '').slice(0, 16) || 'Recent')}</td><td><span class="adm-badge ${cls}">${escapeText(st.charAt(0).toUpperCase() + st.slice(1))}</span></td><td><div class="adm-action-btn-group"><button type="button" class="adm-action-btn dt-btn dt-btn-pale" title="Approve Review" onclick="window.moderateTabReview(${Number(rv.id)}, 'approved', this)">✓</button><a href="/admin/reviews/view.php?id=${Number(rv.id)}" class="adm-action-btn dt-btn dt-btn-pale" style="text-decoration:none;" title="View">View</a></div></td></tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="7" style="text-align:center; padding:32px; color:#64748B;">No customer reviews submitted yet.</td></tr>'
            );
        }

        // Tab: Shipping
        const ships = Array.isArray(dash.shipping_orders) ? dash.shipping_orders : [];
        setEl('admShippingTabCount', `${ships.length} Shipments`);
        if (document.getElementById('admShippingTabBody')) {
            setHtml(
                'admShippingTabBody',
                ships.length > 0
                    ? ships
                          .map((s) => {
                              const ord = String(s.order_number || 'ORD-' + s.id);
                              const st = String(s.fulfillment_status || s.order_status || 'processing');
                              return `<tr><td><code>${escapeText(s.tracking_number || s.awb_number || 'Pending AWB')}</code></td><td><strong><a href="/admin/orders/view.php?id=${encodeURIComponent(ord)}" style="color:#8A681F;text-decoration:none;">${escapeText(ord)}</a></strong></td><td>${escapeText(s.courier_name || s.courier_partner || 'Unassigned')}</td><td>${escapeText([s.city, s.state].filter(Boolean).join(', ') || '—')}</td><td>${escapeText(String(s.channel || 'Retail').toUpperCase())}</td><td><span class="adm-badge ${st === 'delivered' ? 'success' : 'info'}">${escapeText(st)}</span></td><td><button type="button" class="adm-btn-secondary adm-btn-sm dt-btn dt-btn-pale" onclick="window.sendOrderWhatsApp('${escapeText(ord)}')">WhatsApp Track</button></td></tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="7" style="text-align:center; padding:32px 16px; color:#64748B;">No active shipments or manifests yet.</td></tr>'
            );
        }

        // Tab: Marketing
        if (document.getElementById('admMarketingTabBody')) {
            setHtml(
                'admMarketingTabBody',
                coupons.length > 0
                    ? coupons
                          .map((c) => {
                              const val =
                                  String(c.discount_type || 'percentage') === 'percentage'
                                      ? `${Number(c.discount_value || 0)}% Off`
                                      : `Flat ₹${Number(c.discount_value || 0)} Off`;
                              const st = String(c.status || 'active').toLowerCase();
                              return `<tr><td><code style="font-weight:800; color:#8A681F; font-size:0.9rem;">${escapeText(c.code)}</code></td><td>${escapeText(val)}</td><td>₹${Number(c.min_order_value || 0).toLocaleString('en-IN')}</td><td>${escapeText(String(c.channel || 'all').toUpperCase())}</td><td>${Number(c.used_count || 0)} uses</td><td><span class="adm-badge ${st === 'active' ? 'success' : 'warning'}">${escapeText(st)}</span></td></tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="6" style="text-align:center; padding:28px 16px; color:#64748B;">No promotional coupons created yet.</td></tr>'
            );
        }

        // Tab: Media
        const mediaFiles = Number(sc.media_files || 0);
        setEl('admMediaTabBadge', mediaFiles > 0 ? `${mediaFiles} Vault Files` : `${prods.length} Catalog Assets`);
        if (document.getElementById('admMediaTabGrid') && prods.length > 0) {
            setHtml(
                'admMediaTabGrid',
                prods
                    .slice(0, 8)
                    .map(
                        (p) =>
                            `<div class="adm-card" style="padding:8px; text-align:center;"><img src="${escapeText(p.image || '/assets/images/product1.png')}" onerror="this.src='/assets/images/product1.png';" style="width:100%; height:110px; object-fit:cover; border-radius:6px;" alt="${escapeText(p.name)}"><div style="font-size:0.7rem; font-weight:700; margin-top:6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeText(p.sku || p.name)}</div></div>`
                    )
                    .join('')
            );
        }

        // Tab: Notifications
        const notifs = Array.isArray(dash.notifications_list) ? dash.notifications_list : [];
        if (document.getElementById('admNotifTabBody')) {
            setHtml(
                'admNotifTabBody',
                notifs.length > 0
                    ? notifs
                          .map(
                              (nt) =>
                                  `<tr><td><strong>${escapeText(nt.title || nt.template_key || 'Template')}</strong></td><td>${escapeText(String(nt.channel || 'email').toUpperCase())}</td><td>${escapeText(nt.subject || nt.template_key || '—')}</td><td><span class="adm-badge ${nt.is_active === 0 ? 'warning' : 'success'}">${nt.is_active === 0 ? 'Paused' : 'Active'}</span></td><td><a href="/admin/notifications/templates.php" class="adm-btn-secondary adm-btn-sm dt-btn dt-btn-pale" style="text-decoration:none;">Configure</a></td></tr>`
                          )
                          .join('')
                    : '<tr><td colspan="5" style="text-align:center; padding:28px 16px; color:#64748B;">No notification templates saved yet.</td></tr>'
            );
        }

        // Tab: Users
        const usersList = Array.isArray(dash.users_list) ? dash.users_list : [];
        if (document.getElementById('admUsersTabBody') && usersList.length > 0) {
            setHtml(
                'admUsersTabBody',
                usersList
                    .map((u) => {
                        const st = String(u.status || 'active').toLowerCase();
                        return `<tr><td><strong>${escapeText(u.name || 'Admin')}</strong></td><td>${escapeText(u.email || '')}</td><td><span class="adm-badge gold">${escapeText(String(u.role || 'admin').replace(/_/g, ' '))}</span></td><td>${escapeText(String(u.last_login || 'Active'))}</td><td><span class="adm-badge ${st === 'active' ? 'success' : 'warning'}">${escapeText(st)}</span></td></tr>`;
                    })
                    .join('')
            );
        }
    }

    // 5. Dynamic `?id=...` hydration across Products, Orders, and Customers detail/edit pages
    async function hydrateDetailPage() {
        const params = new URLSearchParams(window.location.search);
        const rawId = (params.get('id') || params.get('order_id') || params.get('order_number') || '').trim();
        const numId = Number(rawId);
        const p = window.location.pathname;

        if ((p.includes('/admin/products/edit.php') || p.includes('/admin/products/view.php')) && numId > 0) {
            try {
                const res = await fetch('/api/products.php?id=' + encodeURIComponent(numId));
                const data = await res.json();
                if (!data || !data.product) return;
                const prod = data.product;
                window.DT_PRODUCT = prod;
                const fieldMap = {
                    pFormId: prod.id,
                    pFormTitle: prod.title,
                    pFormSku: prod.sku,
                    pFormRetailPrice: prod.retail_price,
                    pFormWholesalePrice: prod.wholesale_price,
                    pFormResellerPrice: prod.reseller_price,
                    pFormStock: prod.stock_qty,
                    pFormFabric: prod.fabric,
                    pFormDescription: prod.description,
                };
                Object.entries(fieldMap).forEach(([elId, val]) => {
                    const el = document.getElementById(elId);
                    if (el && val !== undefined) el.value = val;
                });
            } catch {
                // Non-blocking fallback
            }
        }

        if ((p.includes('/admin/orders/view.php') || p.includes('/admin/orders/invoice.php')) && rawId) {
            try {
                const res = await fetch('/api/orders.php?action=details&id=' + encodeURIComponent(rawId));
                const data = await res.json();
                if (!data || !data.order) return;
                const ord = data.order;
                window.DT_ORDER = ord;
                const h1 = document.querySelector('.adm-page-title span, h1');
                if (h1 && ord.order_number) {
                    h1.textContent = p.includes('invoice')
                        ? `Tax Invoice ${ord.order_number}`
                        : `Order ${ord.order_number}`;
                }
            } catch {
                // Non-blocking fallback
            }
        }

        if (p.startsWith('/admin/reviews/') && !p.includes('audit.php') && !p.includes('analytics.php')) {
            try {
                const res = await fetch('/api/reviews.php?status=all');
                const data = await res.json();
                if (data && Array.isArray(data.reviews)) {
                    const allRevs = data.reviews;
                    const tbody = document.querySelector('.adm-table tbody');
                    const filterStatus = p.includes('pending')
                        ? 'pending'
                        : p.includes('approved')
                          ? 'approved'
                          : p.includes('rejected')
                            ? 'rejected'
                            : p.includes('flagged')
                              ? 'flagged'
                              : 'all';
                    const rows =
                        filterStatus === 'all'
                            ? allRevs
                            : allRevs.filter((r) => String(r.status || '') === filterStatus);
                    if (tbody) {
                        if (rows.length === 0) {
                            tbody.innerHTML =
                                '<tr><td colspan="6" style="text-align:center;padding:36px;color:#64748B;"><div style="font-weight:700;font-size:14px;margin-bottom:4px;">No customer reviews in this status queue</div></td></tr>';
                        } else {
                            tbody.innerHTML = rows
                                .map((rev) => {
                                    const rId = Number(rev.id);
                                    const st = String(rev.status || 'pending').toLowerCase();
                                    const badgeCls =
                                        st === 'approved' ? 'success' : st === 'rejected' ? 'danger' : 'warning';
                                    const badgeTxt =
                                        st === 'approved'
                                            ? 'Approved & Live'
                                            : st === 'rejected'
                                              ? 'Rejected / Hidden'
                                              : st === 'flagged'
                                                ? 'Flagged / Support'
                                                : 'Pending Moderation';
                                    const rating = Math.min(5, Math.max(1, Number(rev.rating || 5)));
                                    let stars = '';
                                    for (let si = 1; si <= 5; si++) {
                                        stars += `<svg width="12" height="12" viewBox="0 0 24 24" class="${si <= rating ? 'dt-star-fill' : 'dt-star-empty'}" stroke-width="1.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
                                    }
                                    const reply = rev.store_reply || rev.admin_reply || '';
                                    return `<tr id="revRow_${rId}">
                                        <td>
                                            <div style="font-weight:700;color:#111827;display:flex;align-items:center;gap:4px;"><span>${escapeText(rev.customer_name || 'Buyer')}</span>${rev.verified_buyer ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>' : ''}</div>
                                            <div style="font-size:11px;color:#64748B;margin-top:2px;">${escapeText(rev.city || 'India')} &bull; ${escapeText(rev.created_at || '')}</div>
                                        </td>
                                        <td>
                                            <div style="font-weight:600;color:#1F2937;font-size:12.5px;">${escapeText(rev.product_title || 'Handloom Saree')}</div>
                                            <div style="font-size:11px;color:#8A681F;font-weight:700;margin-top:2px;">SKU: ${escapeText(rev.product_sku || 'PROD-' + (rev.product_id || 1))}</div>
                                        </td>
                                        <td><div style="display:inline-flex;align-items:center;gap:2px;">${stars}<span style="font-weight:800;font-size:11px;color:#111827;margin-left:3px;">(${rating}.0)</span></div></td>
                                        <td style="max-width:320px;">
                                            ${rev.review_title ? `<div style="font-weight:700;font-size:12px;color:#111827;margin-bottom:2px;">${escapeText(rev.review_title)}</div>` : ''}
                                            <div style="font-size:12px;color:#334155;line-height:1.4;">&ldquo;${escapeText(String(rev.review_text || '').slice(0, 120))}&rdquo;</div>
                                            ${reply ? `<div style="margin-top:6px;background:#FAF5E8;border-left:3px solid #8A681F;padding:4px 8px;border-radius:3px;font-size:11px;color:#705114;"><strong>DT Brand's:</strong> ${escapeText(reply)}</div>` : ''}
                                        </td>
                                        <td><span class="adm-badge ${badgeCls}" id="badgeStatus_${rId}">${badgeTxt}</span></td>
                                        <td style="text-align:right;">
                                            <div style="display:inline-flex;gap:4px;">
                                                <button type="button" class="dt-btn dt-btn-pale dt-btn-sm" style="display:inline-flex;align-items:center;gap:4px;" onclick="openReviewInspector(${rId})"><span>Inspect</span></button>
                                                ${st === 'pending' ? `<button type="button" class="dt-btn dt-btn-emerald dt-btn-sm" onclick="dtModerateReview(${rId}, 'approve')">Approve</button>` : ''}
                                                <button type="button" class="dt-btn dt-btn-pale dt-btn-sm" style="color:#DC2626;border-color:#FECACA;background:#FEF2F2;" onclick="dtModerateReview(${rId}, 'delete')">Delete</button>
                                            </div>
                                        </td>
                                    </tr>`;
                                })
                                .join('');
                        }
                    }
                    const kpiEls = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    if (kpiEls.length >= 4 && allRevs.length > 0) {
                        const avg =
                            allRevs.reduce((s, r) => s + Number(r.rating || 5), 0) / Math.max(1, allRevs.length);
                        const pendCnt = allRevs.filter((r) => r.status === 'pending').length;
                        const fiveCnt = allRevs.filter((r) => Number(r.rating) === 5).length;
                        kpiEls[0].textContent = avg.toFixed(1) + ' / 5.0';
                        kpiEls[1].textContent = String(pendCnt);
                        kpiEls[2].textContent = String(fiveCnt);
                    }
                }
            } catch {
                // Non-blocking fallback
            }
        }

        if ((p.includes('/admin/customers/edit.php') || p.includes('/admin/customers/view.php')) && numId > 0) {
            try {
                const res = await fetch('/api/customers.php?id=' + encodeURIComponent(numId));
                const data = await res.json();
                if (!data || !data.customer) {
                    const hdr = document.querySelector('.adm-page-subtitle, .dt-hero-subtitle');
                    if (hdr) hdr.textContent = `Customer #${numId} is not currently in Cloudflare D1.`;
                    return;
                }
                const cust = data.customer;
                window.DT_CUSTOMER = cust;
                const nameMap = {
                    name: cust.name || '',
                    first_name: String(cust.name || '').split(' ')[0] || '',
                    last_name: String(cust.name || '')
                        .split(' ')
                        .slice(1)
                        .join(' '),
                    email: cust.email || '',
                    phone: cust.phone || '',
                    city: cust.city || '',
                    state: cust.state || '',
                    gstin: cust.gstin || '',
                    tier: cust.tier || 'Standard',
                    status: cust.status || 'active',
                };
                Object.entries(nameMap).forEach(([fieldName, val]) => {
                    const el =
                        document.querySelector(`[name="${fieldName}"]`) || document.getElementById(`cust_${fieldName}`);
                    if (el && val !== undefined) el.value = val;
                });
            } catch {
                // Non-blocking fallback
            }
        }
    }

    // 6. Next-Level Command Palette (Ctrl+K) + Edge Security & Health Bar
    function initCommandPaletteAndStatusBar() {
        const quickLinks = [
            { label: 'Executive Dashboard', hint: 'KPIs & Live Orders', url: '/admin/' },
            { label: 'Orders Directory', hint: 'Manage B2B & Retail Orders', url: '/admin/orders/' },
            { label: 'Create Manual Order', hint: 'Orders / Invoice Desk', url: '/admin/orders/create.php' },
            { label: 'Product Catalogue', hint: 'Manage SKUs, Stock & Pricing', url: '/admin/products/' },
            { label: 'Categories & Subcategories', hint: 'Taxonomy Tree', url: '/admin/products/categories/' },
            { label: 'Attributes & Swatches', hint: 'Variants & Colors', url: '/admin/products/attributes/' },
            { label: 'Customers & B2B Partners', hint: 'Retail, Wholesale & Resellers', url: '/admin/customers/' },
            { label: 'Pending UPI Approvals', hint: 'Verify 12-Digit UTR Queue', url: '/admin/payments/pending.php' },
            { label: 'Payment Webhooks & HMAC', hint: 'Razorpay & Cashfree Logs', url: '/admin/payments/webhooks.php' },
            {
                label: 'Shipping Zones & Carriers',
                hint: 'Delhivery, BlueDart, Pin Check',
                url: '/admin/shipping/zones.php',
            },
            {
                label: 'Marketing Banners & Coupons',
                hint: 'Promotions & Hero Carousel',
                url: '/admin/marketing/banners.php',
            },
            { label: 'Reports & CSV/Excel Exports', hint: 'Sales, GST, Inventory', url: '/admin/reports/' },
            { label: 'System Health & Backups', hint: 'D1 SQL, KV Storage, Snapshots', url: '/admin/system/' },
            { label: 'Security & Audit Trail', hint: 'Admin Roles & Logs', url: '/admin/audit/' },
            { label: 'UI Component Library', hint: 'DT Brand Design System', url: '/admin/components/' },
            { label: 'API Health & Docs', hint: '83 Mapped Endpoints', url: '/admin/developer/api-health.php' },
        ];

        // Inject Edge Quick Search Pill cleanly into admin header actions
        const headerRight = document.querySelector('.adm-header-right, .adm-header-actions, .adm-topbar-right');
        if (headerRight && !document.getElementById('dtCmdSearchTrigger')) {
            const pillBtn = document.createElement('button');
            pillBtn.type = 'button';
            pillBtn.id = 'dtCmdSearchTrigger';
            pillBtn.className = 'dt-btn dt-btn-pale';
            pillBtn.style.cssText =
                'display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px;border-radius:7px;font-size:11.5px;font-weight:700;border:1px solid #D4AF37;background:#FAF5E8;color:#705114;cursor:pointer;';
            pillBtn.innerHTML =
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>' +
                '<span>Quick Jump</span>' +
                '<kbd style="background:#FFFFFF;border:1px solid #D4AF37;border-radius:4px;padding:1px 5px;font-size:10px;color:#8A681F;">Ctrl+K</kbd>';
            pillBtn.addEventListener('click', openPalette);
            headerRight.insertBefore(pillBtn, headerRight.firstChild);
        }

        const headerSearch = document.querySelector('.adm-search-global input, .adm-topbar-search input');
        if (headerSearch) {
            headerSearch.addEventListener('focus', function () {
                if (!this.value.trim()) openPalette();
            });
        }

        let modal = null;
        let searchTimer = null;

        function ensureModal() {
            if (modal) return modal;
            modal = document.createElement('div');
            modal.id = 'dtCommandPalette';
            modal.style.cssText =
                'display:none;position:fixed;inset:0;background:rgba(17,24,39,0.72);backdrop-filter:blur(4px);z-index:9999999;align-items:flex-start;justify-content:center;padding-top:10vh;';
            modal.innerHTML = `
                <div style="width:94%;max-width:620px;background:#FFFFFF;border:2px solid #D4AF37;border-radius:12px;box-shadow:0 24px 60px rgba(0,0,0,0.4);overflow:hidden;font-family:Inter,Plus Jakarta Sans,sans-serif;">
                    <div style="display:flex;align-items:center;gap:10px;padding:12px 16px;background:#181512;border-bottom:1.5px solid #D4AF37;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="2.3"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        <input id="dtCmdInput" type="text" placeholder="Search orders, SKUs, customers, or jump to any admin tool..." style="flex:1;background:transparent;border:none !important;box-shadow:none !important;animation:none !important;color:#FAF5E8 !important;font-size:13.5px;font-weight:600;outline:none;">
                        <button type="button" id="dtCmdClose" class="dt-btn dt-btn-dark" style="height:26px;padding:0 9px;border-radius:5px;border:1px solid #8A681F;background:#2A241E;color:#FAF5E8;font-size:11px;font-weight:700;cursor:pointer;">Esc</button>
                    </div>
                    <div id="dtCmdResults" style="max-height:58vh;overflow-y:auto;padding:8px;"></div>
                </div>
            `;
            document.body.appendChild(modal);
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closePalette();
            });
            document.getElementById('dtCmdClose').addEventListener('click', closePalette);
            document.getElementById('dtCmdInput').addEventListener('input', onSearchInput);
            return modal;
        }

        function renderResults(items) {
            const box = document.getElementById('dtCmdResults');
            if (!box) return;
            if (items.length === 0) {
                box.innerHTML =
                    '<div style="padding:24px;text-align:center;color:#64748B;font-size:12.5px;">No matching routes or D1 records found.</div>';
                return;
            }
            box.innerHTML = items
                .map(
                    (it) => `
                    <a href="${escapeText(it.url)}" style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:8px;text-decoration:none;color:#111827;border:1px solid transparent;margin-bottom:2px;" onmouseover="this.style.background='#FAF5E8';this.style.borderColor='#D4AF37'" onmouseout="this.style.background='transparent';this.style.borderColor='transparent'">
                        <div>
                            <div style="font-size:13px;font-weight:700;color:#111827;">${escapeText(it.label)}</div>
                            <div style="font-size:11.5px;color:#64748B;">${escapeText(it.hint)}</div>
                        </div>
                        <span style="font-size:10.5px;font-weight:700;color:#8A681F;background:#FAF5E8;border:1px solid rgba(212,175,55,0.45);padding:2px 8px;border-radius:99px;">${escapeText(it.badge || 'Open')}</span>
                    </a>`
                )
                .join('');
        }

        function onSearchInput(e) {
            const q = String(e.target.value || '').trim();
            const localMatches = quickLinks
                .filter((x) => !q || `${x.label} ${x.hint}`.toLowerCase().includes(q.toLowerCase()))
                .slice(0, 8)
                .map((x) => ({ ...x, badge: 'Module' }));
            renderResults(localMatches);
            if (!q) return;
            clearTimeout(searchTimer);
            searchTimer = setTimeout(async () => {
                try {
                    const data = await fetch('/api/search.php?q=' + encodeURIComponent(q)).then((r) => r.json());
                    if (!data || !data.success) return;
                    const dyn = [];
                    (data.orders || []).forEach((o) =>
                        dyn.push({
                            label: `Order ${o.order_number} — ${o.customer_name}`,
                            hint: `₹${Number(o.total_amount || 0).toLocaleString('en-IN')} · ${o.fulfillment_status || 'processing'}`,
                            url: '/admin/orders/view.php?id=' + encodeURIComponent(o.order_number),
                            badge: 'Order',
                        })
                    );
                    (data.customers || []).forEach((c) =>
                        dyn.push({
                            label: `${c.name} (${c.phone})`,
                            hint: `${c.type || 'customer'} · ${c.city || 'India'} · ${c.status}`,
                            url: '/admin/customers/edit.php?id=' + encodeURIComponent(c.id),
                            badge: 'Customer',
                        })
                    );
                    (data.products || []).slice(0, 6).forEach((p) =>
                        dyn.push({
                            label: `${p.title} (${p.sku})`,
                            hint: `₹${Number(p.retail_price || 0).toLocaleString('en-IN')} Retail · Stock ${p.stock_qty}`,
                            url: '/admin/products/edit.php?id=' + encodeURIComponent(p.id),
                            badge: 'Product',
                        })
                    );
                    renderResults([...dyn, ...localMatches].slice(0, 14));
                } catch {
                    // Keep local matches
                }
            }, 180);
        }

        function openPalette() {
            const m = ensureModal();
            m.style.display = 'flex';
            const inp = document.getElementById('dtCmdInput');
            if (inp) {
                inp.value = '';
                renderResults(quickLinks.slice(0, 10).map((x) => ({ ...x, badge: 'Module' })));
                setTimeout(() => inp.focus(), 30);
            }
        }

        function closePalette() {
            if (modal) modal.style.display = 'none';
        }

        document.addEventListener('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                if (modal && modal.style.display === 'flex') closePalette();
                else openPalette();
            } else if (e.key === 'Escape' && modal && modal.style.display === 'flex') {
                closePalette();
            }
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        if (window.location.pathname.includes('/admin/login')) {
            initLoginBridge();
            return;
        }
        wireDashboardActions();
        wireLegacyForms();
        hydrateSidebarAndStatus();
        hydrateDetailPage();
        initCommandPaletteAndStatusBar();
    });
})();
