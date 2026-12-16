<?php
/**
 * install.php — Permanently Locked Installer
 * DT Brand's & Jai Hanuman Tex
 * @author DT Brand's Engineering
 *
 * NOTE: This script is permanently locked for security reasons.
 * It returns HTTP 403 Forbidden regardless of installation state or environment.
 * To re-enable installation, please contact an administrator or remove this file.
 */

http_response_code(403);
header('Content-Type: text/html; charset=utf-8');
?><!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Installer Locked — DT Brand's</title>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&family=Cinzel:wght@700;800&display=swap" rel="stylesheet">
    <style>
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            min-height: 100vh;
            background: linear-gradient(135deg, #181512 0%, #2A241E 100%);
            display: flex; align-items: center; justify-content: center;
            font-family: 'Plus Jakarta Sans', sans-serif;
            -webkit-font-smoothing: antialiased;
        }
        .card {
            background: #FAF5E8;
            border: 2px solid #D4AF37;
            border-radius: 24px;
            padding: clamp(32px, 5vw, 56px) clamp(24px, 4vw, 48px);
            max-width: 500px;
            width: 95%;
            text-align: center;
            box-shadow: 0 20px 60px rgba(0,0,0,0.4);
        }
        .icon {
            width: 80px; height: 80px;
            background: linear-gradient(135deg, #B8860B, #D4AF37);
            border-radius: 50%; margin: 0 auto 24px;
            display: flex; align-items: center; justify-content: center;
        }
        h1 { font-family: 'Cinzel', serif; font-size: 1.8rem; color: #181512; font-weight: 800; margin-bottom: 12px; }
        p { color: #64748B; font-size: 0.95rem; line-height: 1.6; margin-bottom: 8px; }
        .meta { background: #fff; border: 1px solid #D4AF37; border-radius: 12px; padding: 16px; margin: 20px 0; text-align: left; }
        .meta-row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #F0E8D0; font-size: 0.85rem; color: #334155; }
        .meta-row:last-child { border-bottom: none; }
        .meta-row strong { color: #8A681F; }
        .btn { display: inline-flex; align-items: center; gap: 8px; padding: 14px 28px; border-radius: 12px; font-weight: 700; font-size: 0.95rem; text-decoration: none; cursor: pointer; border: none; margin: 6px; transition: all 0.2s; }
        .btn-gold { background: linear-gradient(135deg, #B8860B, #D4AF37, #E6CA65); color: #111827; border: 1px solid #8A681F; }
        .btn-gold:hover { transform: translateY(-2px); box-shadow: 0 6px 20px rgba(184,134,11,0.4); }
        .btn-dark { background: linear-gradient(135deg, #181512, #2A241E); color: #FAF5E8; border: 1px solid #8A681F; }
        .btn-dark:hover { transform: translateY(-2px); border-color: #D4AF37; }
        .security-lock { background: #DCFCE7; border: 1px solid #15803D; border-radius: 10px; padding: 12px 16px; font-size: 0.82rem; color: #166534; margin-top: 16px; font-weight: 600; }
    </style>
</head>
<body>
<div class="card">
    <div class="icon">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
            <polyline points="9 12 11 14 15 10"></polyline>
        </svg>
    </div>
    <h1>Installer Locked</h1>
    <p>DT Brand's &amp; Jai Hanuman Tex is live. Re-installation is permanently disabled for production security.</p>

    <?php if (!empty($installedData)): ?>
    <div class="meta">
        <?php if (!empty($installedData['domain'])): ?>
        <div class="meta-row"><span>Environment</span><strong><?= htmlspecialchars($installedData['domain']) ?></strong></div>
        <?php endif; ?>
        <?php if (!empty($installedData['version'])): ?>
        <div class="meta-row"><span>System Core</span><strong>v<?= htmlspecialchars($installedData['version']) ?> Production</strong></div>
        <?php endif; ?>
        <?php if (!empty($installedData['installed_at'])): ?>
        <div class="meta-row"><span>Deployment</span><strong><?= htmlspecialchars(date('d M Y, h:i A', strtotime($installedData['installed_at']))) ?></strong></div>
        <?php endif; ?>
    </div>
    <?php endif; ?>

    <div>
        <a href="/" class="btn btn-gold">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>
            Go to Store
        </a>
        <a href="/admin/" class="btn btn-dark">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            Admin Panel
        </a>
    </div>
    <div class="security-lock" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
        </svg>
        <span><strong>Security Lockdown Active:</strong> HTTP 403 Forbidden. Installer access locked down.</span>
    </div>
</div>
</body>
</html><?php
    exit;
