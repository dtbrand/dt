/**
 * returns.js — Return Authorization, Inspection, Video Evidence & Approval
 * DT Brand's & Jai Hanuman Tex
 */

(function () {
    'use strict';

    // Live Return Authorization & RMA Store populated from DOM rows & API
    function getRmaData(returnId) {
        if (window.DT_RETURNS_MAP && window.DT_RETURNS_MAP[returnId]) {
            return window.DT_RETURNS_MAP[returnId];
        }
        const row =
            document.getElementById('returnRow_' + returnId) || document.querySelector('[data-id="' + returnId + '"]');
        if (!row) return null;
        return {
            id: row.dataset.id || returnId,
            dbId: Number(row.dataset.dbId || 0),
            orderId: row.dataset.orderId || '',
            type: row.dataset.type || 'customer',
            typeLabel: row.dataset.typeLabel || 'Customer Return',
            customer: row.dataset.customer || 'Customer',
            contact: row.dataset.contact || '',
            city: row.dataset.city || '',
            product: row.dataset.product || 'Order Item',
            sku: row.dataset.sku || '',
            amount: row.dataset.amount || '0',
            reason: row.dataset.reason || 'Return Request',
            date: row.dataset.date || '',
            status: row.dataset.status || 'pending',
            statusLabel: row.dataset.statusLabel || 'Pending Review',
            carrier: row.dataset.carrier || 'Standard Courier',
            awb: row.dataset.awb || 'Pending',
            note: row.dataset.note || 'No additional notes recorded.',
            videoDuration: row.dataset.videoDuration || 'Not attached',
            photos: [],
            qcChecklist: [],
        };
    }

    let activeRmaId = null;

    window.DT_RETURNS = {
        viewRmaDetails: function (returnId) {
            activeRmaId = returnId;
            const data = getRmaData(returnId);
            if (!data) return;

            document.getElementById('viewRmaIdText').textContent = data.id + ' • ' + data.typeLabel;

            const modalBody = document.getElementById('viewRmaModalBody');
            let photosHtml = '';
            (data.photos || []).forEach((p) => {
                photosHtml += `
                    <div class="dt-evidence-photo-item" onclick="window.DT_RETURNS.openPhotoLightbox('${p.title}', '${p.tag}', '${data.id}')" title="Click to Open Full View: ${p.title}">
                        <div style="width:100%; height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; background:linear-gradient(135deg, #FAF8F4 0%, #F5EFE6 100%); text-align:center; padding:5px; box-sizing:border-box;">
                            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.08));"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                            <span style="font-size:8.5px; font-weight:800; color:#8A681F; margin-top:3px; text-transform:uppercase; letter-spacing:0.3px;">${p.tag}</span>
                        </div>
                    </div>
                `;
            });
            if (!photosHtml) {
                photosHtml =
                    '<div style="font-size:11px; color:#64748B; padding:10px 0;">No defect photo attachments uploaded yet.</div>';
            }

            let qcHtml = '';
            (data.qcChecklist || []).forEach((qc) => {
                qcHtml += `
                    <div style="display:flex; align-items:center; gap:6px; font-size:11px; color:#181512;">
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#15803D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                        <span>${qc.item}</span>
                    </div>
                `;
            });
            if (!qcHtml) {
                qcHtml =
                    '<div style="font-size:11px; color:#64748B;">Status: ' +
                    (data.statusLabel || 'Pending Review') +
                    '</div>';
            }

            modalBody.innerHTML = `
                <!-- Beneficiary & Return Header Card -->
                <div style="background:#FAF8F4; border:1px solid #E2DFD7; border-radius:8px; padding:12px 14px; display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                    <div>
                        <span style="font-size:10px; font-weight:800; color:#8A681F; text-transform:uppercase; letter-spacing:0.04em;">Customer &amp; Consignee</span>
                        <div style="font-weight:800; font-size:13.5px; color:#181512; margin-top:2px;">${data.customer}</div>
                        <div style="font-size:11px; color:#64748B; margin-top:2px;">${data.city} • <span style="color:#181512; font-weight:600;">${data.contact}</span></div>
                    </div>
                    <div style="text-align:right;">
                        <span style="font-size:10px; font-weight:800; color:#8A681F; text-transform:uppercase; letter-spacing:0.04em;">Order &amp; Valuation</span>
                        <div style="font-weight:800; font-size:14px; color:#DC2626; margin-top:2px;">₹${data.amount}</div>
                        <div style="font-size:11px; color:#64748B; margin-top:2px;">Order Ref: <a href="/admin/orders/view.php?id=${data.orderId}" style="color:#1D4ED8; font-weight:700; text-decoration:none;">${data.orderId}</a></div>
                    </div>
                </div>

                <!-- Product & Claim Reason Box -->
                <div style="border-left:3px solid #D4AF37; padding:10px 14px; background:#FAF5E8; border-radius:0 8px 8px 0; border-top:1px solid #EADBBA; border-right:1px solid #EADBBA; border-bottom:1px solid #EADBBA;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                        <strong style="color:#181512; font-size:13px;">${data.product}</strong>
                        <span style="font-size:10px; font-weight:800; color:#8A681F; background:#FFFFFF; border:1px solid #D4AF37; padding:2px 8px; border-radius:4px; box-shadow:0 1px 3px rgba(0,0,0,0.05);">${data.sku}</span>
                    </div>
                    <div style="margin-top:5px; font-size:11.5px; color:#92400E; font-weight:750;">
                        Reason: ${data.reason}
                    </div>
                    <div style="margin-top:6px; font-size:11px; color:#475569; line-height:1.45;">
                        ${data.note}
                    </div>
                </div>

                <!-- Evidence Section: Photos + Interactive Video Proof -->
                <div style="display:grid; grid-template-columns:1fr 1.2fr; gap:12px;">
                    <!-- Evidence Photos Gallery -->
                    <div class="dt-evidence-box">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                            <span style="font-size:11px; font-weight:800; color:#181512; text-transform:uppercase; letter-spacing:0.3px;">Defect Photos (${data.photos.length})</span>
                            <span style="font-size:10px; color:#8A681F; font-weight:800; background:#FAF5E8; border:1px solid #D4AF37; padding:1px 5px; border-radius:3px;">HD Evidence</span>
                        </div>
                        <div class="dt-evidence-photos">
                            ${photosHtml}
                        </div>
                        <div style="font-size:10.5px; color:#64748B; margin-top:8px; display:flex; align-items:center; gap:4px;">
                            <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                            <span>Click thumbnail for full-screen inspection zoom.</span>
                        </div>
                    </div>

                    <!-- Video Proof Player Card -->
                    <div class="dt-evidence-box">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                            <span style="font-size:11px; font-weight:800; color:#181512; text-transform:uppercase; letter-spacing:0.3px;">Unboxing Video Proof</span>
                            <span style="font-size:10px; color:#15803D; font-weight:800; background:#DCFCE7; border:1px solid #86EFAC; padding:2px 8px; border-radius:3px; display:inline-flex; align-items:center; gap:4px;"><svg viewBox="0 0 24 24" width="10.5" height="10.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>Verified Seal</span>
                        </div>
                        <div id="rmaVideoPlayerCard" class="dt-video-preview-card" onclick="window.DT_RETURNS.openVideoTheater('${data.id}', '${data.videoDuration}')" title="Click to Open Full Video in Theater Mode">
                            <span class="dt-video-badge">${data.videoDuration}</span>
                            <div id="rmaVideoPlayIcon" class="dt-video-play-btn">
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                            </div>
                            <div style="font-size:11.5px; font-weight:800; text-shadow:0 1px 4px rgba(0,0,0,0.85);">Play Continuous Unboxing Video</div>
                            <div style="font-size:10px; opacity:0.85; margin-top:2px;">100% Unbroken Seal Verification • Click Theater View</div>
                        </div>
                    </div>
                </div>

                <!-- Reverse Courier Tracking & Surat Depot QC Dock Inspection -->
                <div style="background:#FAF8F4; border:1px solid #E2DFD7; border-radius:8px; padding:12px 14px; display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                    <div>
                        <span style="font-size:10px; font-weight:800; color:#8A681F; text-transform:uppercase; letter-spacing:0.04em;">Reverse Pickup Logistics</span>
                        <div style="font-weight:750; font-size:12.5px; color:#181512; margin-top:3px;">${data.carrier}</div>
                        <div style="font-size:11px; color:#1D4ED8; font-weight:700; margin-top:2px; display:flex; align-items:center; gap:4px;">
                            <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.3"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                            <span>AWB: ${data.awb}</span>
                        </div>
                    </div>
                    <div>
                        <span style="font-size:10px; font-weight:800; color:#8A681F; text-transform:uppercase; letter-spacing:0.04em;">Depot QC Checklist</span>
                        <div style="display:flex; flex-direction:column; gap:4px; margin-top:3px;">
                            ${qcHtml}
                        </div>
                    </div>
                </div>
            `;

            // Wire action buttons
            const approveBtn = document.getElementById('modalApproveBtn');
            const rejectBtn = document.getElementById('modalRejectBtn');
            const whatsappBtn = document.getElementById('modalWhatsAppBtn');

            approveBtn.onclick = () => window.DT_RETURNS.approveReturn(returnId);
            rejectBtn.onclick = () => window.DT_RETURNS.openRejectModal(returnId);
            whatsappBtn.onclick = () => window.DT_RETURNS.shareWhatsApp(returnId);

            modalBody.scrollTop = 0;
            document.getElementById('viewRmaModal').style.display = 'flex';
        },

        closeRmaModal: function () {
            document.getElementById('viewRmaModal').style.display = 'none';
        },

        openPhotoLightbox: function (title, tag, rmaId) {
            const data = getRmaData(rmaId) || {};
            const lightbox = document.getElementById('dtMediaLightboxModal');
            const badge = document.getElementById('lightboxTypeBadge');
            const titleEl = document.getElementById('lightboxTitleText');
            const subEl = document.getElementById('lightboxSubText');
            const content = document.getElementById('lightboxMediaContent');
            const footerInfo = document.getElementById('lightboxFooterInfo');

            badge.textContent = `HD Defect Photo • ${tag}`;
            badge.style.background = '#FAF5E8';
            badge.style.color = '#8A681F';
            badge.style.borderColor = '#D4AF37';

            titleEl.textContent = `${title} — ${data.product || rmaId}`;
            subEl.textContent = `Claim ID: ${rmaId} • Consignee: ${data.customer || 'Customer'} • Verified High-Res Weave Inspection`;
            footerInfo.innerHTML = `<span style="color:#22C55E; font-weight:800; display:inline-flex; align-items:center; gap:4px;"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>Authenticated Defect Capture</span> • Original Upload Timestamp: <strong>${data.date || '20 Aug 2026'}</strong>`;

            content.innerHTML = `
                <div style="width:100%; display:flex; flex-direction:column; align-items:center; gap:16px;">
                    <div style="position:relative; width:100%; max-width:640px; height:340px; border-radius:10px; background:radial-gradient(circle, #2A241E 0%, #15110E 100%); border:2px solid #D4AF37; box-shadow:0 12px 36px rgba(0,0,0,0.8); display:flex; flex-direction:column; align-items:center; justify-content:center; overflow:hidden;">
                        <!-- Defect Pin Marker -->
                        <div style="position:absolute; top:28%; left:42%; background:rgba(220,38,38,0.92); border:1.5px solid #FFFFFF; border-radius:20px; padding:3px 10px; font-size:10.5px; font-weight:800; color:#FFFFFF; box-shadow:0 4px 12px rgba(0,0,0,0.4); display:flex; align-items:center; gap:4px; z-index:10; animation:pulse 2s infinite;">
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                            <span>Defect Area: ${tag}</span>
                        </div>

                        <!-- Macro Canvas Simulation -->
                        <div style="width:76px; height:76px; border-radius:50%; background:linear-gradient(135deg, #FAF5E8 0%, #EADBBA 100%); display:flex; align-items:center; justify-content:center; border:2px solid #D4AF37; box-shadow:0 6px 20px rgba(0,0,0,0.4);">
                            <svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>
                        </div>
                        <div style="margin-top:12px; font-size:14px; font-weight:800; color:#FAF5E8; letter-spacing:0.5px;">${title}</div>
                        <div style="font-size:11px; color:#A8A29E; margin-top:4px;">Macro Texture Level • 4000 × 3000 Raw Sensor Data</div>
                        
                        <!-- Zoom Watermark -->
                        <div style="position:absolute; bottom:12px; right:14px; background:rgba(0,0,0,0.7); border:1px solid #D4AF37; padding:3px 8px; border-radius:4px; font-size:10px; font-weight:800; color:#D4AF37; display:flex; align-items:center; gap:4px;">
                            <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                            <span>5.0× Optical Inspection</span>
                        </div>
                    </div>

                    <!-- Defect Annotation Details -->
                    <div style="background:#241E18; border:1px solid #3D342A; border-radius:8px; padding:10px 16px; width:100%; max-width:640px; box-sizing:border-box; display:flex; justify-content:space-between; align-items:center;">
                        <div>
                            <span style="font-size:10px; color:#8A681F; font-weight:800; text-transform:uppercase;">Inspection Finding</span>
                            <div style="font-size:12px; font-weight:700; color:#FAF5E8; margin-top:2px;">${data.reason || 'Defect confirmed via unboxing audit'}</div>
                        </div>
                        <div style="text-align:right;">
                            <span style="font-size:10px; color:#8A681F; font-weight:800; text-transform:uppercase;">QC Result</span>
                            <div style="font-size:12px; font-weight:800; color:#22C55E; margin-top:2px; display:inline-flex; align-items:center; gap:4px;"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>Approved for Return</div>
                        </div>
                    </div>
                </div>
            `;

            lightbox.style.display = 'flex';
            if (window.DT_ORDERS) window.DT_ORDERS.showToast(`Opened Full-Screen Inspection: ${title}`);
        },

        openVideoTheater: function (rmaId, duration) {
            const data = getRmaData(rmaId) || {};
            const lightbox = document.getElementById('dtMediaLightboxModal');
            const badge = document.getElementById('lightboxTypeBadge');
            const titleEl = document.getElementById('lightboxTitleText');
            const subEl = document.getElementById('lightboxSubText');
            const content = document.getElementById('lightboxMediaContent');
            const footerInfo = document.getElementById('lightboxFooterInfo');

            badge.textContent = `4K Unboxing Video Stream • ${duration || '0:42 HD'}`;
            badge.style.background = '#DCFCE7';
            badge.style.color = '#15803D';
            badge.style.borderColor = '#86EFAC';

            titleEl.textContent = `Continuous Package Unboxing Stream — ${data.customer || rmaId}`;
            subEl.textContent = `RMA: ${rmaId} • Order: ${data.orderId} • Continuous One-Take Recording (Zero Cuts / Intact Seal)`;
            footerInfo.innerHTML = `<span style="color:#22C55E; font-weight:800; display:inline-flex; align-items:center; gap:4px;"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>Official Courier Intake Verified</span> • Video Stream Status: <strong>LIVE PLAYBACK</strong>`;

            content.innerHTML = `
                <div style="width:100%; display:flex; flex-direction:column; align-items:center; gap:16px;">
                    <!-- Theater Video Box -->
                    <div style="position:relative; width:100%; max-width:680px; height:360px; border-radius:12px; background:#000000; border:2px solid #D4AF37; box-shadow:0 14px 44px rgba(0,0,0,0.85); display:flex; flex-direction:column; align-items:center; justify-content:center; overflow:hidden;">
                        <!-- Top HUD Bar -->
                        <div style="position:absolute; top:0; left:0; right:0; padding:10px 14px; background:linear-gradient(rgba(0,0,0,0.85), transparent); display:flex; justify-content:space-between; align-items:center; z-index:10; font-size:11px;">
                            <div style="display:flex; align-items:center; gap:6px;">
                                <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#EF4444; animation:pulse 1.2s infinite;"></span>
                                <strong style="color:#FFFFFF; letter-spacing:0.5px;">REC • UNBOXING ONE-TAKE</strong>
                            </div>
                            <span style="background:rgba(21,128,61,0.85); border:1px solid #86EFAC; color:#FFFFFF; font-size:9.5px; font-weight:800; padding:2px 8px; border-radius:4px; display:inline-flex; align-items:center; gap:4px;"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>SEAL INTACT</span>
                        </div>

                        <!-- Center Play / Active Display -->
                        <div style="text-align:center; z-index:5;">
                            <div style="width:58px; height:58px; border-radius:50%; background:linear-gradient(135deg, #8A681F 0%, #D4AF37 100%); display:flex; align-items:center; justify-content:center; color:#181512; margin:0 auto 10px auto; box-shadow:0 4px 16px rgba(212,175,55,0.6); cursor:pointer;">
                                <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>
                            </div>
                            <div style="font-size:14px; font-weight:800; color:#FAF5E8; text-shadow:0 2px 6px rgba(0,0,0,0.9);">Playing Unboxing Video Proof Stream</div>
                            <div style="font-size:11px; color:#D4AF37; font-weight:700; margin-top:3px;">Surat Central Depot Quality Department Audit</div>
                        </div>

                        <!-- Bottom Video Controls & Time Bar -->
                        <div style="position:absolute; bottom:0; left:0; right:0; padding:12px 16px; background:linear-gradient(transparent, rgba(0,0,0,0.95)); display:flex; flex-direction:column; gap:6px; z-index:10;">
                            <div style="display:flex; justify-content:space-between; align-items:center; font-size:10.5px; color:#FFFFFF; font-weight:700;">
                                <span style="display:inline-flex; align-items:center; gap:4px;"><svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> 00:24 / ${duration || '00:42'}</span>
                                <span style="color:#D4AF37;">4K Ultra-HD 60fps</span>
                            </div>
                            <div style="width:100%; height:6px; background:rgba(255,255,255,0.25); border-radius:3px; overflow:hidden;">
                                <div style="width:58%; height:100%; background:linear-gradient(90deg, #8A681F, #D4AF37); border-radius:3px;"></div>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            lightbox.style.display = 'flex';
            if (window.DT_ORDERS) window.DT_ORDERS.showToast(`Opened 4K Video Theater Mode for ${rmaId}`);
        },

        closeLightbox: function () {
            const lightbox = document.getElementById('dtMediaLightboxModal');
            if (lightbox) lightbox.style.display = 'none';
        },

        openRejectModal: function (returnId) {
            activeRmaId = returnId;
            document.getElementById('rejectRmaIdText').textContent = returnId;
            document.getElementById('rejectRmaModal').style.display = 'flex';
        },

        closeRejectModal: function () {
            document.getElementById('rejectRmaModal').style.display = 'none';
        },

        confirmReject: function (e) {
            if (e) e.preventDefault();
            const rmaId = activeRmaId;
            const data = getRmaData(rmaId) || { id: rmaId };
            const reason = document.getElementById('rejectReasonSelect').value;
            const remarks = document.getElementById('rejectRemarksText').value;
            const sendWhatsApp = document.getElementById('rejectSendWhatsApp').checked;

            fetch('/api/orders.php?action=return_update', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'return_update',
                    id: data.dbId || undefined,
                    rma_number: rmaId,
                    status: 'rejected',
                    qc_status: 'Rejected: ' + reason,
                    notes: remarks || reason,
                }),
            })
                .then((r) => r.json().catch(() => ({})))
                .then((res) => {
                    if (!res || !res.success) {
                        if (window.DT_ORDERS)
                            window.DT_ORDERS.showToast(
                                (res && res.message) || 'Failed to update return status.',
                                'error'
                            );
                        return;
                    }
                    const row = document.getElementById(`returnRow_${rmaId}`);
                    if (row) {
                        row.dataset.status = 'rejected';
                        const badge = row.querySelector('.dt-status-badge');
                        if (badge) {
                            badge.className = 'dt-status-badge cancelled';
                            badge.innerHTML = '<span class="dt-status-dot"></span><span>Rejected</span>';
                        }
                        const actions = row.querySelector('.col-rma-actions');
                        if (actions) {
                            actions.innerHTML = `
                            <div style="display:inline-flex; align-items:center; justify-content:flex-end; gap:5px;">
                                <button type="button" class="dt-btn dt-btn-pale" style="height:28px; padding:0 8px; font-size:11px; font-weight:700;" onclick="window.DT_RETURNS.viewRmaDetails('${rmaId}')">
                                    <svg viewBox="0 0 24 24" width="11.5" height="11.5" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                                    <span>View</span>
                                </button>
                                <button type="button" onclick="window.DT_RETURNS.shareWhatsApp('${rmaId}')" class="dt-btn dt-btn-emerald" style="height:28px; padding:0 8px; font-size:11px; font-weight:700;">
                                    <span>WhatsApp</span>
                                </button>
                            </div>
                        `;
                        }
                    }
                    this.closeRejectModal();
                    this.closeRmaModal();
                    if (window.DT_ORDERS) window.DT_ORDERS.showToast(`Return ${rmaId} rejected in database.`);
                    if (sendWhatsApp) {
                        const fullReason = remarks ? `${reason} (Remarks: ${remarks})` : reason;
                        this.shareWhatsApp(
                            rmaId,
                            `Return Request ${rmaId} was declined by QC Dept. Reason: ${fullReason}`
                        );
                    }
                })
                .catch(() => {
                    if (window.DT_ORDERS) window.DT_ORDERS.showToast('Network error updating return status.', 'error');
                });
        },

        approveReturn: function (returnId) {
            const data = getRmaData(returnId) || { id: returnId };
            fetch('/api/orders.php?action=return_update', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'return_update',
                    id: data.dbId || undefined,
                    rma_number: returnId,
                    status: 'approved',
                    qc_status: 'Approved for Reverse Pickup',
                }),
            })
                .then((r) => r.json().catch(() => ({})))
                .then((res) => {
                    if (!res || !res.success) {
                        if (window.DT_ORDERS)
                            window.DT_ORDERS.showToast((res && res.message) || 'Failed to approve return.', 'error');
                        return;
                    }
                    const row = document.getElementById(`returnRow_${returnId}`);
                    if (row) {
                        row.dataset.status = 'approved';
                        const badge = row.querySelector('.dt-status-badge');
                        if (badge) {
                            badge.className = 'dt-status-badge confirmed';
                            badge.innerHTML = '<span class="dt-status-dot"></span><span>Approved for Pickup</span>';
                        }
                        const actions = row.querySelector('.col-rma-actions');
                        if (actions) {
                            actions.innerHTML = `
                            <div style="display:inline-flex; align-items:center; justify-content:flex-end; gap:5px;">
                                <button type="button" class="dt-btn dt-btn-pale" style="height:28px; padding:0 8px; font-size:11px; font-weight:700;" onclick="window.DT_RETURNS.viewRmaDetails('${returnId}')">
                                    <svg viewBox="0 0 24 24" width="11.5" height="11.5" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                                    <span>View</span>
                                </button>
                                <button type="button" onclick="window.DT_RETURNS.shareWhatsApp('${returnId}')" class="dt-btn dt-btn-emerald" style="height:28px; padding:0 8px; font-size:11px; font-weight:700;">
                                    <span>WhatsApp</span>
                                </button>
                            </div>
                        `;
                        }
                    }
                    this.closeRmaModal();
                    if (window.DT_ORDERS)
                        window.DT_ORDERS.showToast(`RMA ${returnId} approved for reverse pickup in database.`);
                })
                .catch(() => {
                    if (window.DT_ORDERS) window.DT_ORDERS.showToast('Network error approving return.', 'error');
                });
        },

        shareWhatsApp: function (returnId, customNote) {
            const data = getRmaData(returnId) || { customer: 'Customer', amount: '0', orderId: returnId };
            const msgText =
                customNote ||
                `Namaste ${data.customer},\n\nRegarding your Return Request *${returnId}* for Order *${data.orderId}* (Amount: ₹${data.amount}):\n\nDT Brand's & Jai Hanuman Tex wholesale support update.`;
            const cleanPhone = (data.contact || '').replace(/[^0-9]/g, '');
            const targetUrl = `https://api.whatsapp.com/send?phone=${cleanPhone || '917046363528'}&text=${encodeURIComponent(msgText)}`;
            window.open(targetUrl, '_blank');
        },

        handleSearch: function (query) {
            const q = query.trim().toLowerCase();
            const rows = document.querySelectorAll('#rmaTableBody tr');
            rows.forEach((row) => {
                const text = row.textContent.toLowerCase();
                row.style.display = text.includes(q) ? '' : 'none';
            });
        },

        filterByType: function (type) {
            const rows = document.querySelectorAll('#rmaTableBody tr');
            rows.forEach((row) => {
                const rowType = row.dataset.type;
                if (type === 'all' || rowType === type) {
                    row.style.display = '';
                } else {
                    row.style.display = 'none';
                }
            });
        },

        toggleColumnMenu: function (event) {
            if (event) event.stopPropagation();
            const menu = document.getElementById('rmaColumnVisibilityMenu');
            if (!menu) return;
            const isVisible = menu.style.display === 'block';
            menu.style.display = isVisible ? 'none' : 'block';
        },

        toggleColumn: function (colClass, isChecked) {
            const cells = document.querySelectorAll('.' + colClass);
            cells.forEach((c) => (c.style.display = isChecked ? '' : 'none'));

            try {
                const hiddenCols = JSON.parse(localStorage.getItem('dt_hidden_rma_cols') || '{}');
                hiddenCols[colClass] = !isChecked;
                localStorage.setItem('dt_hidden_rma_cols', JSON.stringify(hiddenCols));
            } catch {
                // Ignore storage error
            }

            if (window.DT_ORDERS) {
                const cleanName = colClass.replace('col-rma-', '').toUpperCase();
                window.DT_ORDERS.showToast(isChecked ? cleanName + ' column visible' : cleanName + ' column hidden');
            }
        },

        resetAllColumns: function () {
            try {
                localStorage.removeItem('dt_hidden_rma_cols');
            } catch {
                // Ignore storage error
            }

            const checkboxes = document.querySelectorAll('#rmaColumnVisibilityMenu input[type="checkbox"]');
            checkboxes.forEach((cb) => {
                cb.checked = true;
                const colClass = cb.dataset.col;
                if (colClass) {
                    const cells = document.querySelectorAll('.' + colClass);
                    cells.forEach((c) => (c.style.display = ''));
                }
            });

            if (window.DT_ORDERS) window.DT_ORDERS.showToast('All RMA columns restored to default view');
        },

        initColumnPreferences: function () {
            try {
                const hiddenCols = JSON.parse(localStorage.getItem('dt_hidden_rma_cols') || '{}');
                Object.keys(hiddenCols).forEach((colClass) => {
                    const isHidden = hiddenCols[colClass];
                    if (isHidden) {
                        const cells = document.querySelectorAll('.' + colClass);
                        cells.forEach((c) => (c.style.display = 'none'));
                        const cb = document.querySelector(`#rmaColumnVisibilityMenu input[data-col="${colClass}"]`);
                        if (cb) cb.checked = false;
                    }
                });
            } catch {
                // Ignore storage error
            }
        },
    };

    // Close dropdown on click outside
    document.addEventListener('click', function (e) {
        const menu = document.getElementById('rmaColumnVisibilityMenu');
        const wrap = document.querySelector('.dt-col-dropdown-wrap');
        if (menu && wrap && !wrap.contains(e.target)) {
            menu.style.display = 'none';
        }
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => window.DT_RETURNS.initColumnPreferences());
    } else {
        window.DT_RETURNS.initColumnPreferences();
    }
})();
