/**
 * Shared crypto, cookie, session, normalization, and SQL helpers for Cloudflare Workers.
 */

export const SESSION_COOKIE = 'dt_cf_session';
export const ADMIN_COOKIE = 'dt_cf_admin';
export const SID_COOKIE = 'dt_cf_sid';
export const REF_COOKIE = 'dt_cf_ref';
export const LINK_UNLOCK_COOKIE = 'dt_cf_link_unlock';

export function jsonResponse(payload, status = 200, extraHeaders = {}) {
    return new Response(JSON.stringify(payload), {
        status,
        headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
            ...extraHeaders,
        },
    });
}

export function parseCookies(request) {
    const raw = request.headers.get('cookie') || '';
    const map = {};
    for (const part of raw.split(';')) {
        const idx = part.indexOf('=');
        if (idx === -1) continue;
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k) {
            try {
                map[k] = decodeURIComponent(v);
            } catch {
                map[k] = v;
            }
        }
    }
    return map;
}

export function toBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
        out[i] = bin.charCodeAt(i);
    }
    return out;
}

export async function getSigningSecret(env) {
    if (env.SESSION_SECRET && String(env.SESSION_SECRET).length >= 16) {
        return String(env.SESSION_SECRET);
    }
    if (env.KV) {
        const kvVal = await env.KV.get('cfg:session_secret');
        if (kvVal) return kvVal;
    }
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)').run();
    const row = await env.DB.prepare('SELECT value FROM app_config WHERE key = ?').bind('session_secret').first();
    if (row && row.value) {
        if (env.KV) await env.KV.put('cfg:session_secret', row.value);
        return row.value;
    }
    const rand = new Uint8Array(32);
    crypto.getRandomValues(rand);
    const generated = toBase64Url(rand);
    await env.DB.prepare('INSERT OR IGNORE INTO app_config (key, value) VALUES (?, ?)')
        .bind('session_secret', generated)
        .run();
    const stored = await env.DB.prepare('SELECT value FROM app_config WHERE key = ?').bind('session_secret').first();
    const finalSecret = stored ? stored.value : generated;
    if (env.KV) await env.KV.put('cfg:session_secret', finalSecret);
    return finalSecret;
}

export async function signToken(payloadObj, secret) {
    const payloadBytes = new TextEncoder().encode(JSON.stringify(payloadObj));
    const payloadB64 = toBase64Url(payloadBytes);
    const key = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
    return `${payloadB64}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

export async function verifyToken(token, secret) {
    if (!token || !token.includes('.')) return null;
    const [payloadB64, sigB64] = token.split('.', 2);
    if (!payloadB64 || !sigB64) return null;
    try {
        const key = await crypto.subtle.importKey(
            'raw',
            new TextEncoder().encode(secret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['verify']
        );
        const ok = await crypto.subtle.verify('HMAC', key, fromBase64Url(sigB64), new TextEncoder().encode(payloadB64));
        if (!ok) return null;
        const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64)));
        if (parsed.exp && Date.now() > parsed.exp) return null;
        return parsed;
    } catch {
        return null;
    }
}

export async function hashPassword(password) {
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
        'deriveBits',
    ]);
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
        keyMaterial,
        256
    );
    return `pbkdf2$${toBase64Url(salt)}$${toBase64Url(new Uint8Array(bits))}`;
}

export async function verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.startsWith('pbkdf2$')) return false;
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const salt = fromBase64Url(parts[1]);
    const expected = fromBase64Url(parts[2]);
    const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
        'deriveBits',
    ]);
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
        keyMaterial,
        256
    );
    const actual = new Uint8Array(bits);
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) {
        diff |= actual[i] ^ expected[i];
    }
    return diff === 0;
}

export function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

export function csvCell(val) {
    let s = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
}

export async function verifyHmacHex(payloadText, secret, signatureHex) {
    if (!secret || !signatureHex) return false;
    try {
        const key = await crypto.subtle.importKey(
            'raw',
            new TextEncoder().encode(secret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
        );
        const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadText));
        const actualHex = Array.from(new Uint8Array(sigBuf))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
        const expected = String(signatureHex).trim().toLowerCase();
        if (actualHex.length !== expected.length) return false;
        let diff = 0;
        for (let i = 0; i < actualHex.length; i++) {
            diff |= actualHex.charCodeAt(i) ^ expected.charCodeAt(i);
        }
        return diff === 0;
    } catch {
        return false;
    }
}

export async function verifyHmacBase64(payloadText, secret, signatureB64) {
    if (!secret || !signatureB64) return false;
    try {
        const key = await crypto.subtle.importKey(
            'raw',
            new TextEncoder().encode(secret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
        );
        const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadText));
        const bytes = new Uint8Array(sigBuf);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        const actualB64 = btoa(bin);
        const expected = String(signatureB64).trim();
        if (actualB64.length !== expected.length) return false;
        let diff = 0;
        for (let i = 0; i < actualB64.length; i++) {
            diff |= actualB64.charCodeAt(i) ^ expected.charCodeAt(i);
        }
        return diff === 0;
    } catch {
        return false;
    }
}

const memRateLimit = new Map();

export async function checkRateLimit(env, key, maxAttempts = 5, windowSec = 300) {
    const cleanKey = `rl:${String(key)}`;
    const now = Math.floor(Date.now() / 1000);
    if (env.KV) {
        try {
            const raw = await env.KV.get(cleanKey);
            const cur = raw ? JSON.parse(raw) : { count: 0, resetAt: now + windowSec };
            if (cur.resetAt <= now) {
                cur.count = 0;
                cur.resetAt = now + windowSec;
            }
            if (cur.count >= maxAttempts) {
                return { limited: true, remaining: 0, retryAfter: Math.max(1, cur.resetAt - now) };
            }
            cur.count += 1;
            await env.KV.put(cleanKey, JSON.stringify(cur), { expirationTtl: Math.max(60, cur.resetAt - now) });
            return { limited: false, remaining: maxAttempts - cur.count, retryAfter: 0 };
        } catch {
            // Fall through to memory fallback
        }
    }
    const cur = memRateLimit.get(cleanKey) || { count: 0, resetAt: now + windowSec };
    if (cur.resetAt <= now) {
        cur.count = 0;
        cur.resetAt = now + windowSec;
    }
    if (cur.count >= maxAttempts) {
        return { limited: true, remaining: 0, retryAfter: Math.max(1, cur.resetAt - now) };
    }
    cur.count += 1;
    memRateLimit.set(cleanKey, cur);
    return { limited: false, remaining: maxAttempts - cur.count, retryAfter: 0 };
}

export async function clearRateLimit(env, key) {
    const cleanKey = `rl:${String(key)}`;
    memRateLimit.delete(cleanKey);
    if (env.KV) {
        try {
            await env.KV.delete(cleanKey);
        } catch {
            // Non-blocking
        }
    }
}

let runtimeSchemaSynced = false;

export async function ensureRuntimeSchema(env) {
    if (runtimeSchemaSynced || !env?.DB) return;
    runtimeSchemaSynced = true;
    const alterStmts = [
        "CREATE TABLE IF NOT EXISTS homepage_sections (id INTEGER PRIMARY KEY AUTOINCREMENT, section_key TEXT NOT NULL UNIQUE, title TEXT NOT NULL, subtitle TEXT DEFAULT '', display_order INTEGER DEFAULT 1, is_active INTEGER DEFAULT 1)",
        "CREATE TABLE IF NOT EXISTS social_channels (id INTEGER PRIMARY KEY AUTOINCREMENT, platform TEXT DEFAULT 'whatsapp', title TEXT NOT NULL, handle TEXT DEFAULT '', url TEXT NOT NULL, display_order INTEGER DEFAULT 1, status TEXT DEFAULT 'active')",
        "CREATE TABLE IF NOT EXISTS cms_pages (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, content TEXT DEFAULT '', status TEXT DEFAULT 'published', created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)",
        "ALTER TABLE orders ADD COLUMN notes TEXT DEFAULT ''",
        'ALTER TABLE cart_items ADD COLUMN variant_id INTEGER DEFAULT NULL',
        "ALTER TABLE cart_items ADD COLUMN lot_type TEXT DEFAULT 'single'",
        "ALTER TABLE categories ADD COLUMN subcategories_json TEXT DEFAULT '[]'",
        "ALTER TABLE brands ADD COLUMN description TEXT DEFAULT ''",
        "ALTER TABLE brands ADD COLUMN tier TEXT DEFAULT 'Primary Flagship'",
        "ALTER TABLE attributes ADD COLUMN type TEXT DEFAULT 'Text Badge / Pill'",
        "ALTER TABLE banners ADD COLUMN image_mobile_url TEXT DEFAULT ''",
        "ALTER TABLE announcements ADD COLUMN title TEXT DEFAULT ''",
        "ALTER TABLE announcements ADD COLUMN placement TEXT DEFAULT 'top_bar'",
        "ALTER TABLE customers ADD COLUMN business_name TEXT DEFAULT ''",
        "ALTER TABLE customers ADD COLUMN tier TEXT DEFAULT 'Standard'",
        'ALTER TABLE customers ADD COLUMN credit_limit REAL DEFAULT 0',
        'ALTER TABLE customers ADD COLUMN outstanding_balance REAL DEFAULT 0',
        'ALTER TABLE customers ADD COLUMN commission_rate REAL DEFAULT 15',
        'ALTER TABLE customers ADD COLUMN total_orders INTEGER DEFAULT 0',
        'ALTER TABLE customers ADD COLUMN lifetime_spend REAL DEFAULT 0',
        'ALTER TABLE customers ADD COLUMN gst_verified INTEGER DEFAULT 0',
        "ALTER TABLE customers ADD COLUMN kyc_status TEXT DEFAULT 'pending'",
        'ALTER TABLE addresses ADD COLUMN is_billing_default INTEGER DEFAULT 0',
        "ALTER TABLE reviews ADD COLUMN admin_reply TEXT DEFAULT ''",
        "ALTER TABLE reviews ADD COLUMN rejection_reason TEXT DEFAULT ''",
        "ALTER TABLE reviews ADD COLUMN customer_email TEXT DEFAULT ''",
        "ALTER TABLE reviews ADD COLUMN customer_phone TEXT DEFAULT ''",
        'ALTER TABLE products ADD COLUMN is_featured INTEGER DEFAULT 0',
        "ALTER TABLE products ADD COLUMN brand TEXT DEFAULT 'DT Brand''s'",
        "ALTER TABLE inventory_ledger ADD COLUMN movement_type TEXT DEFAULT 'adjustment'",
        'ALTER TABLE inventory_ledger ADD COLUMN adjustment_qty INTEGER DEFAULT 0',
        'ALTER TABLE coupons ADD COLUMN usage_limit INTEGER DEFAULT 1000',
        'ALTER TABLE coupons ADD COLUMN used_count INTEGER DEFAULT 0',
        'ALTER TABLE coupons ADD COLUMN starts_at TEXT DEFAULT NULL',
        'ALTER TABLE coupons ADD COLUMN expires_at TEXT DEFAULT NULL',
    ];
    for (const sql of alterStmts) {
        try {
            await env.DB.prepare(sql).run();
        } catch {
            // Column/table already exists
        }
    }
}

export function safeParseJsonArray(raw, fallback = []) {
    try {
        const parsed = JSON.parse(raw || '[]');
        return Array.isArray(parsed) ? parsed : fallback;
    } catch {
        return fallback;
    }
}

export function normalizePhone10(phone) {
    const d = String(phone || '').replace(/\D+/g, '');
    return d.length > 10 ? d.slice(-10) : d;
}

export function slugify(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

export function buildCookieHeader(name, value, maxAgeSeconds = 86400 * 7, httpOnly = true) {
    const parts = [
        `${name}=${encodeURIComponent(value)}`,
        'Path=/',
        `Max-Age=${maxAgeSeconds}`,
        'SameSite=Lax',
        'Secure',
    ];
    if (httpOnly) parts.push('HttpOnly');
    return parts.join('; ');
}

export async function readRequestBody(request) {
    if (request.method === 'GET' || request.method === 'HEAD') return {};
    const ct = (request.headers.get('content-type') || '').toLowerCase();
    try {
        if (ct.includes('application/json')) {
            const parsed = await request.json();
            return parsed && typeof parsed === 'object' ? parsed : {};
        }
        if (ct.includes('application/x-www-form-urlencoded') || ct.includes('multipart/form-data')) {
            const fd = await request.formData();
            const obj = {};
            for (const [k, v] of fd.entries()) {
                obj[k] = typeof v === 'string' ? v : '';
            }
            return obj;
        }
        const text = await request.text();
        if (!text) return {};
        try {
            const parsed = JSON.parse(text);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            const params = new URLSearchParams(text);
            const obj = {};
            for (const [k, v] of params.entries()) obj[k] = v;
            return obj;
        }
    } catch {
        return {};
    }
}

export function normalizeProduct(row, userRole = 'guest') {
    const mrp = Number(row.mrp) || 0;
    const retail = Number(row.retail_price) || 0;
    const wholesale = Number(row.wholesale_price) || retail;
    const reseller = Number(row.reseller_price) || retail;

    let effectivePrice = retail;
    let priceLabel = 'Retail Price';
    if (userRole === 'wholesale') {
        effectivePrice = wholesale;
        priceLabel = 'Wholesale Price';
    } else if (userRole === 'reseller') {
        effectivePrice = reseller;
        priceLabel = 'Reseller Price';
    }

    const discount = mrp > effectivePrice ? Math.round(((mrp - effectivePrice) / mrp) * 100) : 0;
    const gallery = safeParseJsonArray(row.gallery_json, [row.primary_image]);
    const colors = safeParseJsonArray(row.colors_json, ['Signature Gold']);
    const sizes = safeParseJsonArray(row.sizes_json, ['Free Size']);

    const out = {
        id: Number(row.id),
        sku: row.sku,
        title: row.title,
        name: row.title,
        slug: row.slug,
        category_id: Number(row.category_id),
        category: row.category_name,
        category_name: row.category_name,
        subcategory: row.subcategory || '',
        fabric: row.fabric || 'Pure Silk',
        weave: row.weave || '',
        zari_type: row.zari_type || '',
        pallu_style: row.pallu_style || '',
        blouse_piece: row.blouse_piece || '',
        occasion: row.occasion || '',
        mrp,
        old_price: mrp,
        retail_price: retail,
        price: effectivePrice,
        base_price: mrp,
        sale_price: effectivePrice,
        effective_price: effectivePrice,
        show_sale: mrp > effectivePrice,
        price_label: priceLabel,
        discount,
        moq_single: Number(row.moq_single || 1),
        moq_half_set: Number(row.moq_half_set || 4),
        moq_full_set: Number(row.moq_full_set || 8),
        moq_master_bale: Number(row.moq_master_bale || 24),
        stock_qty: Number(row.stock_qty || 0),
        rating: Number(row.rating || 4.9),
        reviews_count: Number(row.reviews_count || 0),
        image: row.primary_image,
        primary_image: row.primary_image,
        images: gallery,
        gallery,
        colors,
        color: colors[0] || '',
        size: sizes,
        sizes,
        badge: row.badge || '',
        brand: row.brand || "DT Brand's",
        is_featured: Number(row.is_featured || 0) === 1 || Number(row.rating || 0) >= 4.9,
        selling_type: row.selling_type || 'single_piece',
        status: row.status || 'in_stock',
        description: row.description || '',
        created_at: row.created_at || '',
    };

    if (userRole === 'guest' || userRole === 'customer') {
        delete out.wholesale_price;
        delete out.reseller_price;
    } else if (userRole === 'reseller') {
        out.reseller_price = reseller;
        delete out.wholesale_price;
    } else if (userRole === 'wholesale' || userRole === 'retailer' || userRole === 'admin') {
        out.wholesale_price = wholesale;
        out.reseller_price = reseller;
    }

    return out;
}

export async function getSessionContext(request, env) {
    const cookies = parseCookies(request);
    let sid = cookies[SID_COOKIE];
    let sidNew = false;
    if (!sid || !/^[a-zA-Z0-9_-]{12,64}$/.test(sid)) {
        const rand = new Uint8Array(18);
        crypto.getRandomValues(rand);
        sid = toBase64Url(rand);
        sidNew = true;
    }

    let user = null;
    let admin = null;
    const secret = await getSigningSecret(env);

    if (cookies[SESSION_COOKIE]) {
        const tokenData = await verifyToken(cookies[SESSION_COOKIE], secret);
        if (tokenData && tokenData.uid) {
            const dbUser = await env.DB.prepare(
                'SELECT id, name, business_name, phone, email, type, city, state, gstin, pan, tier, credit_limit, outstanding_balance, status FROM customers WHERE id = ? LIMIT 1'
            )
                .bind(Number(tokenData.uid))
                .first();
            if (dbUser && dbUser.status === 'active') {
                const rawType = String(dbUser.type || 'customer').trim().toLowerCase();
                const normType = rawType === 'wholesaler' ? 'wholesale' : rawType === 'retail' ? 'customer' : rawType;
                user = {
                    id: Number(dbUser.id),
                    name: dbUser.name,
                    business_name: dbUser.business_name || '',
                    phone: dbUser.phone,
                    email: dbUser.email || '',
                    type: normType || 'customer',
                    role: normType || 'customer',
                    city: dbUser.city || '',
                    state: dbUser.state || '',
                    gstin: dbUser.gstin || '',
                    pan: dbUser.pan || '',
                    tier: dbUser.tier || 'Standard',
                    credit_limit: Number(dbUser.credit_limit || 0),
                    outstanding_balance: Number(dbUser.outstanding_balance || 0),
                };
            }
        }
    }

    if (cookies[ADMIN_COOKIE]) {
        const adminData = await verifyToken(cookies[ADMIN_COOKIE], secret);
        if (adminData && adminData.aid) {
            const dbAdmin = await env.DB.prepare('SELECT id, name, email, role, status FROM users WHERE id = ? LIMIT 1')
                .bind(Number(adminData.aid))
                .first();
            if (dbAdmin && dbAdmin.status === 'active') {
                admin = {
                    id: Number(dbAdmin.id),
                    name: dbAdmin.name,
                    email: dbAdmin.email,
                    role: dbAdmin.role || 'admin',
                };
            }
        }
    }

    const userRole = admin
        ? 'admin'
        : user
          ? user.type === 'wholesaler'
              ? 'wholesale'
              : user.type === 'retail'
                ? 'customer'
                : user.type
          : 'guest';

    return { sid, sidNew, user, admin, isAdmin: admin !== null, userRole };
}

export async function logAudit(env, actor, action, entityType, entityId, details, request) {
    try {
        const ip = request?.headers.get('cf-connecting-ip') || '0.0.0.0';
        await env.DB.prepare(
            'INSERT INTO audit_logs (actor, action, entity_type, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)'
        )
            .bind(String(actor), String(action), String(entityType), String(entityId), String(details), ip)
            .run();
    } catch {
        // Non-blocking audit logging
    }
}

let _b2bExtendedSchemaReady = false;

export async function ensureB2bAndLinkSchema(env) {
    if (_b2bExtendedSchemaReady) return;
    const stmts = [
        `CREATE TABLE IF NOT EXISTS personal_links (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id INTEGER NOT NULL UNIQUE,
            code TEXT NOT NULL UNIQUE,
            title TEXT DEFAULT 'Private Collection & Invite Link',
            channel TEXT DEFAULT 'customer',
            is_private INTEGER DEFAULT 1,
            access_pin_hash TEXT DEFAULT '',
            status TEXT DEFAULT 'active',
            clicks_count INTEGER DEFAULT 0,
            signups_count INTEGER DEFAULT 0,
            orders_count INTEGER DEFAULT 0,
            revenue_generated REAL DEFAULT 0,
            last_visited_at TEXT DEFAULT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS wallets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id INTEGER NOT NULL UNIQUE,
            balance REAL DEFAULT 0,
            pending_payout REAL DEFAULT 0,
            lifetime_earned REAL DEFAULT 0,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS support_tickets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_code TEXT NOT NULL UNIQUE,
            customer_id INTEGER NOT NULL,
            channel TEXT DEFAULT 'wholesale',
            order_number TEXT DEFAULT '',
            category TEXT DEFAULT 'General Query',
            message TEXT NOT NULL,
            status TEXT DEFAULT 'In Progress',
            admin_reply TEXT DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        "ALTER TABLE wallet_transactions ADD COLUMN status TEXT DEFAULT 'completed'",
        'ALTER TABLE wallet_transactions ADD COLUMN balance_after REAL DEFAULT 0',
        "ALTER TABLE wallet_transactions ADD COLUMN reference_note TEXT DEFAULT ''",
        'ALTER TABLE wallet_transactions ADD COLUMN order_id INTEGER DEFAULT NULL',
        "ALTER TABLE wallet_transactions ADD COLUMN transaction_type TEXT DEFAULT 'credit'",
    ];
    for (const sql of stmts) {
        try {
            await env.DB.prepare(sql).run();
        } catch {
            // Table or column already exists
        }
    }
    _b2bExtendedSchemaReady = true;
}

export function generatePrivateLinkCode(customerId) {
    const rnd = new Uint8Array(4);
    crypto.getRandomValues(rnd);
    const hex = Array.from(rnd)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    const uidPart = Math.max(1, Number(customerId || 1)).toString(36);
    return `dt-${uidPart}-${hex}`;
}

export function formatPersonalLink(row, origin = '') {
    if (!row) return null;
    const base = String(origin || '').replace(/\/+$/, '');
    const code = String(row.code || '');
    return {
        id: Number(row.id || 0),
        customer_id: Number(row.customer_id || 0),
        code,
        url: base ? `${base}/s/${encodeURIComponent(code)}` : `/s/${encodeURIComponent(code)}`,
        invite_url: base
            ? `${base}/account.php?tab=register&invite=${encodeURIComponent(code)}`
            : `/account.php?tab=register&invite=${encodeURIComponent(code)}`,
        title: row.title || 'Private Collection & Invite Link',
        channel: row.channel || 'customer',
        is_private: Number(row.is_private ?? 1) === 1,
        has_pin: Boolean(row.access_pin_hash && String(row.access_pin_hash).trim().length > 0),
        status: row.status || 'active',
        clicks_count: Number(row.clicks_count || 0),
        signups_count: Number(row.signups_count || 0),
        orders_count: Number(row.orders_count || 0),
        revenue_generated: Math.round(Number(row.revenue_generated || 0) * 100) / 100,
        last_visited_at: row.last_visited_at || null,
        created_at: row.created_at || '',
        updated_at: row.updated_at || '',
    };
}

export async function ensurePersonalLinkForUser(env, userRow, origin = '') {
    const cid = Number(userRow?.id || 0);
    if (cid <= 0) return null;
    await ensureB2bAndLinkSchema(env);
    let existing = await env.DB.prepare('SELECT * FROM personal_links WHERE customer_id = ? LIMIT 1')
        .bind(cid)
        .first();
    if (!existing) {
        const code = generatePrivateLinkCode(cid);
        const channel = String(userRow?.type || 'customer').toLowerCase();
        const defaultTitle =
            channel === 'reseller'
                ? `${userRow?.name || 'Reseller'}'s Private Boutique Link`
                : channel === 'wholesale' || channel === 'wholesaler'
                  ? `${userRow?.name || 'Wholesale'}'s Private Trade Link`
                  : channel === 'retailer'
                    ? `${userRow?.name || 'Retailer'}'s Private Showroom Link`
                    : `${userRow?.name || 'Member'}'s Private VIP Invite`;
        await env.DB.prepare(
            "INSERT OR IGNORE INTO personal_links (customer_id, code, title, channel, is_private, status) VALUES (?, ?, ?, ?, 1, 'active')"
        )
            .bind(cid, code, defaultTitle, channel)
            .run();
        existing = await env.DB.prepare('SELECT * FROM personal_links WHERE customer_id = ? LIMIT 1')
            .bind(cid)
            .first();
    }
    return formatPersonalLink(existing, origin);
}

export async function getWalletForCustomer(env, customerId) {
    const cid = Number(customerId || 0);
    const empty = { balance: 0, pending_payout: 0, lifetime_earned: 0, transactions: [] };
    if (cid <= 0) return empty;
    await ensureB2bAndLinkSchema(env);
    const w = await env.DB.prepare('SELECT balance, pending_payout, lifetime_earned FROM wallets WHERE customer_id = ? LIMIT 1')
        .bind(cid)
        .first();
    const txRes = await env.DB.prepare(
        'SELECT id, order_id, type, transaction_type, amount, balance_after, reference, reference_note, description, status, created_at FROM wallet_transactions WHERE customer_id = ? ORDER BY id DESC LIMIT 25'
    )
        .bind(cid)
        .all()
        .catch(() => ({ results: [] }));
    const txRows = (txRes.results || []).map((r) => ({
        id: Number(r.id),
        order_id: r.order_id ? Number(r.order_id) : null,
        type: r.type || r.transaction_type || 'credit',
        transaction_type: r.transaction_type || r.type || 'credit',
        amount: Number(r.amount || 0),
        balance_after: Number(r.balance_after || 0),
        reference: r.reference || '',
        reference_note: r.reference_note || r.description || r.reference || 'Wallet Ledger Entry',
        description: r.description || r.reference_note || r.reference || 'Wallet Ledger Entry',
        status: r.status || 'completed',
        created_at: r.created_at || '',
    }));
    return {
        balance: Number(w?.balance || 0),
        pending_payout: Number(w?.pending_payout || 0),
        lifetime_earned: Number(w?.lifetime_earned || 0),
        transactions: txRows,
    };
}

export async function submitWalletRequest(env, customerId, kind, amount, note = '') {
    const cid = Number(customerId || 0);
    const amt = Math.round(Number(amount || 0) * 100) / 100;
    if (cid <= 0 || !Number.isFinite(amt) || amt <= 0) {
        return { success: false, error: 'Valid customer and positive amount are required.' };
    }
    await ensureB2bAndLinkSchema(env);
    await env.DB.prepare(
        'INSERT OR IGNORE INTO wallets (customer_id, balance, pending_payout, lifetime_earned) VALUES (?, 0, 0, 0)'
    )
        .bind(cid)
        .run();
    const w = await env.DB.prepare('SELECT balance, pending_payout FROM wallets WHERE customer_id = ? LIMIT 1')
        .bind(cid)
        .first();
    const balance = Number(w?.balance || 0);
    const pending = Number(w?.pending_payout || 0);

    let txType = 'credit';
    let refNote = String(note || '').trim();
    if (kind === 'withdraw') {
        const withdrawable = Math.max(0, balance - pending);
        if (amt > withdrawable) {
            return {
                success: false,
                error: `Requested payout exceeds available withdrawable balance (₹${withdrawable.toLocaleString('en-IN')}).`,
            };
        }
        const upd = await env.DB.prepare(
            'UPDATE wallets SET pending_payout = pending_payout + ?, updated_at = CURRENT_TIMESTAMP WHERE customer_id = ? AND (balance - pending_payout) >= ?'
        )
            .bind(amt, cid, amt)
            .run();
        if (!upd.meta || Number(upd.meta.changes || 0) === 0) {
            return { success: false, error: 'Withdrawal failed balance lock check. Please retry.' };
        }
        txType = 'payout';
        if (!refNote) refNote = 'Bank payout withdrawal request';
    } else {
        if (!refNote) refNote = 'Prepaid wallet recharge request (awaiting payment verification)';
    }

    const refCode = `WLT-${Date.now().toString(36).toUpperCase()}`;
    await env.DB.prepare(
        "INSERT INTO wallet_transactions (customer_id, type, transaction_type, amount, balance_after, reference, reference_note, description, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')"
    )
        .bind(cid, txType, txType, amt, balance, refCode, refNote, refNote)
        .run();

    return { success: true, wallet: await getWalletForCustomer(env, cid) };
}

export async function getTicketsForCustomer(env, customerId, channel = '') {
    const cid = Number(customerId || 0);
    if (cid <= 0) return [];
    await ensureB2bAndLinkSchema(env);
    const sql = channel
        ? 'SELECT * FROM support_tickets WHERE customer_id = ? AND channel = ? ORDER BY id DESC LIMIT 50'
        : 'SELECT * FROM support_tickets WHERE customer_id = ? ORDER BY id DESC LIMIT 50';
    const res = channel
        ? await env.DB.prepare(sql).bind(cid, channel).all()
        : await env.DB.prepare(sql).bind(cid).all();
    return (res.results || []).map((t) => ({
        id: t.ticket_code || `TCK-${t.id}`,
        db_id: Number(t.id),
        orderId: t.order_number || 'General',
        category: t.category || 'General Query',
        message: t.message || '',
        status: t.status || 'In Progress',
        admin_reply: t.admin_reply || '',
        date: t.created_at || '',
    }));
}
