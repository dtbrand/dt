/**
 * assets/js/profile-save.js
 * DT Brand's & Jai Hanuman Tex — B2B Portal Profile, WhatsApp Mobile & Password Save Controller.
 * Wires #wsDetailsForm directly to /api/{channel}.php (with /api/auth.php fallback) in D1 SQL
 * and keeps window.b2bUser, Settings inputs, header/sidebar names, and Address Book synchronized live.
 */
(function () {
    'use strict';

    var USER_KEY = 'dtbrands_user';

    function toast(msg, type) {
        if (typeof window.showWsToast === 'function') {
            window.showWsToast(msg, type || 'success');
            return;
        }
        if (typeof window.showToast === 'function') {
            window.showToast(msg, type || 'success');
            return;
        }
    }

    function detectChannel() {
        if (window.DT_B2B && typeof window.DT_B2B.detectChannel === 'function') {
            return window.DT_B2B.detectChannel();
        }
        var p = String(window.location.pathname || '').toLowerCase();
        if (p.indexOf('retailer') !== -1) return 'retailer';
        if (p.indexOf('reseller') !== -1) return 'reseller';
        if (p.indexOf('wholesale') !== -1) return 'wholesale';
        return '';
    }

    function readStoredUser() {
        try {
            return JSON.parse(localStorage.getItem(USER_KEY)) || {};
        } catch {
            return {};
        }
    }

    function getCsrf() {
        var meta = document.querySelector('meta[name="csrf-token"]');
        if (meta && meta.getAttribute('content')) return meta.getAttribute('content');
        var m = document.cookie.match(/(?:^|;\s*)dt_csrf=([^;]+)/);
        if (m && m[1]) return decodeURIComponent(m[1]);
        return window.DT_CSRF_TOKEN || '';
    }

    function syncSavedUserState(serverUser, channel) {
        var curB2b = window.b2bUser && typeof window.b2bUser === 'object' ? window.b2bUser : {};
        var merged = Object.assign({}, readStoredUser(), curB2b, serverUser || {});
        if (merged.phone) {
            merged.rawPhone = String(merged.phone)
                .replace(/[^0-9]/g, '')
                .slice(-10);
        }
        if (merged.business_name) {
            merged.companyName = merged.business_name;
            merged.company_name = merged.business_name;
        }
        if (merged.gstin != null) {
            merged.gst_number = merged.gstin;
        }
        window.b2bUser = merged;
        window.DT_CURRENT_USER = merged;
        window.DT_LOGGED_USER = merged;
        window.DT_CUSTOMER_PROFILE = merged;
        try {
            localStorage.setItem(USER_KEY, JSON.stringify(merged));
        } catch {
            /* ignore localStorage write failure */
        }

        if (window.DT_B2B && typeof window.DT_B2B.syncPartnerProfileAndTaxDom === 'function') {
            window.DT_B2B.syncPartnerProfileAndTaxDom(merged, channel, window.b2bOrders);
        }
        if (typeof window.renderAddressBookData === 'function') {
            try {
                window.renderAddressBookData(merged);
            } catch {
                /* ignore address book render error */
            }
        }
        ['loadSavedRetailerData', 'loadSavedWholesalerData', 'loadSavedResellerData'].forEach(function (fn) {
            if (typeof window[fn] === 'function') {
                try {
                    window[fn]();
                } catch {
                    /* ignore channel state reload error */
                }
            }
        });
        if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function' && channel) {
            try {
                window.DT_B2B.refreshDashboardLive(channel, { quiet: true });
            } catch {
                /* ignore live dashboard refresh error */
            }
        }
        return merged;
    }

    window.handleSaveWholesalerDetails = function (event) {
        if (event && typeof event.preventDefault === 'function') event.preventDefault();

        var nameEl = document.getElementById('wsProfName');
        var phoneEl = document.getElementById('wsProfPhone');
        var emailEl = document.getElementById('wsProfEmail');
        var curPassEl = document.getElementById('wsCurrentPass');
        var newPassEl = document.getElementById('wsNewPass');

        var name = nameEl ? nameEl.value.trim() : '';
        var phoneDigits = phoneEl ? phoneEl.value.replace(/[^0-9]/g, '').slice(-10) : '';
        var email = emailEl ? emailEl.value.trim() : '';
        var curPass = curPassEl ? curPassEl.value : '';
        var newPass = newPassEl ? newPassEl.value : '';

        if (!name) {
            toast('Please enter your Full Name / Authorized Rep.', 'error');
            if (nameEl) nameEl.focus();
            return false;
        }
        if (!phoneDigits || phoneDigits.length !== 10) {
            toast('Please enter a valid 10-digit WhatsApp mobile number.', 'error');
            if (phoneEl) phoneEl.focus();
            return false;
        }
        if (phoneEl && phoneEl.value !== phoneDigits) {
            phoneEl.value = phoneDigits;
        }
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            toast('Please enter a valid registered business email.', 'error');
            if (emailEl) emailEl.focus();
            return false;
        }
        if ((curPass || newPass) && newPass.length < 6) {
            toast('New password must be at least 6 characters.', 'error');
            if (newPassEl) newPassEl.focus();
            return false;
        }
        if (newPass && !curPass) {
            toast('Please enter your current password to set a new one.', 'error');
            if (curPassEl) curPassEl.focus();
            return false;
        }

        var btn = document.querySelector('#wsDetailsForm button[type="submit"]');
        var btnHtml = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span>Saving to SQL...</span>';
        }

        function restoreBtn() {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = btnHtml;
            }
        }

        var channel = detectChannel();
        var endpoint = channel ? '/api/' + channel + '.php' : '/api/auth.php';
        var csrf = getCsrf();
        var headers = { 'Content-Type': 'application/json' };
        if (csrf) headers['X-CSRF-Token'] = csrf;

        var payload = {
            action: 'update_profile',
            csrf_token: csrf,
            name: name,
            phone: phoneDigits,
            email: email,
        };
        if (newPass) {
            payload.current_password = curPass;
            payload.new_password = newPass;
        }

        fetch(endpoint, {
            method: 'POST',
            credentials: 'same-origin',
            headers: headers,
            body: JSON.stringify(payload),
        })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .catch(function () {
                restoreBtn();
                toast('Network error saving profile details. Please try again.', 'error');
                return null;
            })
            .then(function (res) {
                if (!res) return;
                restoreBtn();
                if (res.success && res.user) {
                    if (curPassEl) curPassEl.value = '';
                    if (newPassEl) newPassEl.value = '';
                    syncSavedUserState(res.user, channel);
                    toast(res.message || 'Profile & WhatsApp details updated in live SQL database!', 'success');
                } else {
                    toast((res && (res.message || res.error)) || 'Could not save profile changes.', 'error');
                }
            });

        return false;
    };
    window.handleSaveResellerDetails = window.handleSaveWholesalerDetails;
})();
