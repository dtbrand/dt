(function () {
    'use strict';

    function escHtml(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function toPdfAscii(str) {
        return String(str == null ? '' : str)
            .replace(/\u20B9/g, 'Rs. ')
            .replace(/[\u2013\u2014]/g, '-')
            .replace(/[\u2018\u2019]/g, "'")
            .replace(/[\u201C\u201D]/g, '"')
            .replace(/\u2022/g, '*')
            .replace(/[^\x20-\x7E]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function pdfEsc(str) {
        return toPdfAscii(str).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    }

    function fmtRs(val) {
        var n = Math.round(Number(val || 0) * 100) / 100;
        return 'Rs. ' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtInrHtml(val) {
        var n = Math.round(Number(val || 0) * 100) / 100;
        return '&#8377; ' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function wrapLines(text, maxChars) {
        var clean = toPdfAscii(text);
        if (!clean) return [''];
        var words = clean.split(' ');
        var lines = [];
        var cur = '';
        for (var i = 0; i < words.length; i++) {
            var w = words[i];
            if (cur.length + w.length + (cur ? 1 : 0) <= maxChars) {
                cur = cur ? cur + ' ' + w : w;
            } else {
                if (cur) lines.push(cur);
                cur = w.length > maxChars ? w.slice(0, maxChars) : w;
            }
        }
        if (cur) lines.push(cur);
        return lines;
    }

    function buildPdfBytes(pageStreams) {
        // Object layout:
        // 1: Catalog -> 2 (Pages)
        // 2: Pages -> Kids [pageObjIds...]
        // 3: Helvetica Regular
        // 4: Helvetica Bold
        // Per page i: pageObjId = 5 + i*2, contentObjId = 6 + i*2
        var objects = [];
        var pageIds = [];
        for (var i = 0; i < pageStreams.length; i++) {
            pageIds.push(5 + i * 2 + ' 0 R');
        }

        objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
        objects[2] = '<< /Type /Pages /Kids [' + pageIds.join(' ') + '] /Count ' + pageStreams.length + ' >>';
        objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
        objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

        for (var p = 0; p < pageStreams.length; p++) {
            var streamBody = pageStreams[p];
            var pObjId = 5 + p * 2;
            var cObjId = 6 + p * 2;
            objects[pObjId] =
                '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' +
                cObjId +
                ' 0 R >>';
            objects[cObjId] = '<< /Length ' + streamBody.length + ' >>\nstream\n' + streamBody + '\nendstream';
        }

        var parts = ['%PDF-1.4\n%\x25\x25DT\n'];
        var offset = parts[0].length;
        var offsets = [0];

        for (var id = 1; id < objects.length; id++) {
            offsets[id] = offset;
            var chunk = id + ' 0 obj\n' + objects[id] + '\nendobj\n';
            parts.push(chunk);
            offset += chunk.length;
        }

        var xrefStart = offset;
        var xref = 'xref\n0 ' + objects.length + '\n0000000000 65535 f \r\n';
        for (var j = 1; j < objects.length; j++) {
            var pad = String(offsets[j]);
            while (pad.length < 10) pad = '0' + pad;
            xref += pad + ' 00000 n \r\n';
        }
        var trailer = 'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF\n';

        parts.push(xref, trailer);
        var fullStr = parts.join('');
        var bytes = new Uint8Array(fullStr.length);
        for (var k = 0; k < fullStr.length; k++) {
            bytes[k] = fullStr.charCodeAt(k) & 0xff;
        }
        return bytes;
    }

    function triggerPdfDownload(filename, bytes) {
        var blob = new Blob([bytes], { type: 'application/pdf' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            if (a.parentNode) a.parentNode.removeChild(a);
            URL.revokeObjectURL(url);
        }, 1200);
    }

    function createCanvasOps() {
        var ops = [];
        return {
            ops: ops,
            rectFill: function (x, y, w, h, r, g, b) {
                ops.push(r.toFixed(3) + ' ' + g.toFixed(3) + ' ' + b.toFixed(3) + ' rg');
                ops.push(x.toFixed(1) + ' ' + y.toFixed(1) + ' ' + w.toFixed(1) + ' ' + h.toFixed(1) + ' re f');
            },
            rectStroke: function (x, y, w, h, r, g, b, lw) {
                ops.push((lw || 0.75).toFixed(2) + ' w');
                ops.push(r.toFixed(3) + ' ' + g.toFixed(3) + ' ' + b.toFixed(3) + ' RG');
                ops.push(x.toFixed(1) + ' ' + y.toFixed(1) + ' ' + w.toFixed(1) + ' ' + h.toFixed(1) + ' re S');
            },
            line: function (x1, y1, x2, y2, r, g, b, lw) {
                ops.push((lw || 0.6).toFixed(2) + ' w');
                ops.push(r.toFixed(3) + ' ' + g.toFixed(3) + ' ' + b.toFixed(3) + ' RG');
                ops.push(x1.toFixed(1) + ' ' + y1.toFixed(1) + ' m ' + x2.toFixed(1) + ' ' + y2.toFixed(1) + ' l S');
            },
            text: function (x, y, txt, size, bold, r, g, b) {
                var fnt = bold ? 'F2' : 'F1';
                ops.push('BT');
                ops.push('/' + fnt + ' ' + (size || 9) + ' Tf');
                ops.push(
                    (r != null ? r : 0.07).toFixed(3) +
                        ' ' +
                        (g != null ? g : 0.09).toFixed(3) +
                        ' ' +
                        (b != null ? b : 0.15).toFixed(3) +
                        ' rg'
                );
                ops.push('1 0 0 1 ' + x.toFixed(1) + ' ' + y.toFixed(1) + ' Tm');
                ops.push('(' + pdfEsc(txt) + ') Tj');
                ops.push('ET');
            },
            textRight: function (xRight, y, txt, size, bold, r, g, b) {
                var safe = toPdfAscii(txt);
                var estWidth = safe.length * (size || 9) * (bold ? 0.54 : 0.5);
                this.text(Math.max(36, xRight - estWidth), y, safe, size, bold, r, g, b);
            },
            build: function () {
                return ops.join('\n');
            },
        };
    }

    function normalizeOrderForPdf(o, buyer) {
        o = o || {};
        buyer = buyer || window.b2bUser || window.DT_CURRENT_USER || window.DT_LOGGED_USER || {};
        var orderNum = String(o.order_number || o.id || 'ORD-' + (o.db_id || '1'));
        var rawItems = Array.isArray(o.items) ? o.items : [];
        var items = [];
        for (var i = 0; i < rawItems.length; i++) {
            var it = rawItems[i] || {};
            var q = Math.max(1, Number(it.quantity || it.qty || 1));
            var uPrice = Number(it.unit_price != null ? it.unit_price : it.price != null ? it.price : 0);
            var tPrice = Number(it.total_price != null ? it.total_price : it.amount != null ? it.amount : uPrice * q);
            if (uPrice <= 0 && tPrice > 0) uPrice = Math.round((tPrice / q) * 100) / 100;
            items.push({
                title: String(it.product_title || it.product_name || it.title || it.name || 'Designer Ethnic Garment'),
                sku: String(it.sku || ''),
                hsn: String(it.hsn || o.hsn || '5407'),
                qty: q,
                unitPrice: uPrice,
                totalPrice: tPrice,
            });
        }
        var total = Number(o.total_amount != null ? o.total_amount : o.total || 0);
        var tax = Number(o.gst_amount != null ? o.gst_amount : o.tax != null ? o.tax : o.tax_amount || 0);
        var discount = Number(o.discount_amount != null ? o.discount_amount : o.discount || 0);
        var shipping = Number(o.shipping_fee != null ? o.shipping_fee : 0);
        var subtotal = Number(o.subtotal || o.sub_total || 0);
        if (subtotal <= 0 && items.length > 0) {
            subtotal = items.reduce(function (s, x) {
                return s + x.totalPrice;
            }, 0);
        }
        if (subtotal <= 0 && total > 0) {
            subtotal = Math.max(0, Math.round((total - tax - shipping + discount) * 100) / 100);
        }
        if (items.length === 0) {
            var qFallback = Math.max(1, Number(o.qty || o.items_count || 1));
            var uFallback = Number(
                o.unitPrice ||
                    o.unit_price ||
                    (subtotal > 0
                        ? Math.round((subtotal / qFallback) * 100) / 100
                        : total > 0
                          ? Math.round((total / qFallback) * 100) / 100
                          : 0)
            );
            items.push({
                title: String(o.productName || o.product_name || 'Order #' + orderNum),
                sku: String(o.sku || ''),
                hsn: String(o.hsn || '5407'),
                qty: qFallback,
                unitPrice: uFallback,
                totalPrice: subtotal > 0 ? subtotal : Math.round(uFallback * qFallback * 100) / 100,
            });
        }

        var payStatus = String(o.payment_status || '').toLowerCase();
        var payMethod = String(o.payment_method || o.payment || 'Online Payment');
        var isPaid =
            payStatus === 'paid' ||
            payStatus === 'captured' ||
            payStatus === 'completed' ||
            payStatus === 'settled' ||
            payStatus === 'verified' ||
            (/upi|razorpay|cashfree|wallet|card|prepaid/i.test(payMethod) &&
                payStatus !== 'pending' &&
                payStatus !== 'failed');
        var paidAmount = isPaid ? total : 0;
        var balanceAmount = isPaid ? 0 : total;

        var addrParts = [
            o.shipping_address || buyer.address_line1 || buyer.address || '',
            o.shipping_city || buyer.city || '',
            o.shipping_state || buyer.state || '',
            o.shipping_pincode || buyer.pincode || '',
        ].filter(Boolean);

        return {
            orderNum: orderNum,
            date: String(o.date || o.created_at || new Date().toLocaleDateString('en-IN')),
            status: String(o.status || o.fulfillment_status || 'Processing'),
            paymentMethod: payMethod,
            paymentStatus: isPaid ? 'Paid' : payStatus === 'failed' ? 'Failed' : 'Pending / COD Due',
            isPaid: isPaid,
            paidAmount: paidAmount,
            balanceAmount: balanceAmount,
            awb: String(o.awb || o.tracking_number || 'Pending Allocation'),
            courier: String(o.courier || o.courier_name || 'DT Express Logistics'),
            buyerName: String(
                o.customer_name || buyer.companyName || buyer.business_name || buyer.name || 'Valued Buyer'
            ),
            buyerPhone: String(o.customer_phone || buyer.phone || ''),
            buyerGstin: String(buyer.gstin || buyer.gst_number || ''),
            buyerAddress: addrParts.join(', ') || 'Registered Delivery Address',
            buyerState: String(o.shipping_state || buyer.state || 'Gujarat'),
            items: items,
            subtotal: subtotal,
            tax: tax,
            discount: discount,
            shipping: shipping,
            total: total,
        };
    }

    function downloadTaxInvoicePdf(order, buyer) {
        var norm = normalizeOrderForPdf(order, buyer);
        var pageStreams = [];
        var c = createCanvasOps();

        // Outer Frame & Gold Header Banner
        c.rectStroke(28, 28, 539, 786, 0.72, 0.56, 0.22, 1.0);
        c.rectFill(28, 742, 539, 72, 0.094, 0.082, 0.071); // #181512 Dark Velvet
        c.text(44, 788, "DT BRAND'S & JAI HANUMAN TEX", 15, true, 0.85, 0.7, 0.24);
        c.text(
            44,
            771,
            'Surat Silk Hub, Ring Road, Surat, Gujarat - 395002 | GSTIN: 24AABCK4820P1Z8',
            8,
            false,
            0.92,
            0.9,
            0.85
        );
        c.text(
            44,
            757,
            'Support: +91 70463 63528 | Web: dtbrands.com | Tax Invoice (Original)',
            8,
            false,
            0.78,
            0.75,
            0.68
        );
        c.textRight(553, 786, 'TAX INVOICE', 14, true, 1.0, 1.0, 1.0);
        c.textRight(553, 769, '#' + norm.orderNum, 10, true, 0.85, 0.7, 0.24);

        // Seller / Invoice Meta Split Box
        c.rectFill(36, 650, 260, 82, 0.98, 0.96, 0.91);
        c.rectStroke(36, 650, 260, 82, 0.86, 0.8, 0.65, 0.6);
        c.text(44, 718, 'BILLED TO / CONSIGNEE', 8, true, 0.54, 0.41, 0.12);
        c.text(44, 703, norm.buyerName, 10, true, 0.07, 0.09, 0.15);
        var bAddrLines = wrapLines(norm.buyerAddress, 46);
        c.text(44, 689, bAddrLines[0] || '', 8, false, 0.28, 0.33, 0.4);
        if (bAddrLines[1]) c.text(44, 678, bAddrLines[1], 8, false, 0.28, 0.33, 0.4);
        c.text(
            44,
            661,
            'Phone: ' + (norm.buyerPhone || 'N/A') + (norm.buyerGstin ? ' | GSTIN: ' + norm.buyerGstin : ''),
            8,
            true,
            0.2,
            0.24,
            0.31
        );

        c.rectFill(304, 650, 255, 82, 0.97, 0.98, 0.99);
        c.rectStroke(304, 650, 255, 82, 0.82, 0.84, 0.88, 0.6);
        c.text(314, 718, 'INVOICE & DISPATCH DETAILS', 8, true, 0.54, 0.41, 0.12);
        c.text(314, 703, 'Invoice No:', 8, false, 0.38, 0.43, 0.51);
        c.textRight(550, 703, norm.orderNum, 8.5, true, 0.07, 0.09, 0.15);
        c.text(314, 690, 'Order Date:', 8, false, 0.38, 0.43, 0.51);
        c.textRight(550, 690, norm.date, 8.5, true, 0.07, 0.09, 0.15);
        c.text(314, 677, 'Status / Pay:', 8, false, 0.38, 0.43, 0.51);
        c.textRight(
            550,
            677,
            norm.status + ' / ' + norm.paymentStatus,
            8.5,
            true,
            norm.isPaid ? 0.08 : 0.7,
            norm.isPaid ? 0.5 : 0.3,
            0.15
        );
        c.text(314, 664, 'Courier / AWB:', 8, false, 0.38, 0.43, 0.51);
        c.textRight(550, 664, norm.courier + ' (' + norm.awb + ')', 8, false, 0.2, 0.24, 0.31);

        // Items Table Header
        var y = 626;
        function drawTableHeader(yPos) {
            c.rectFill(36, yPos - 18, 523, 20, 0.12, 0.16, 0.22);
            c.text(42, yPos - 11, '#', 8, true, 1, 1, 1);
            c.text(62, yPos - 11, 'ITEM DESCRIPTION / SKU', 8, true, 1, 1, 1);
            c.text(290, yPos - 11, 'HSN', 8, true, 1, 1, 1);
            c.textRight(362, yPos - 11, 'QTY', 8, true, 1, 1, 1);
            c.textRight(452, yPos - 11, 'RATE', 8, true, 1, 1, 1);
            c.textRight(552, yPos - 11, 'AMOUNT', 8, true, 1, 1, 1);
            return yPos - 28;
        }

        y = drawTableHeader(y);
        for (var idx = 0; idx < norm.items.length; idx++) {
            var it = norm.items[idx];
            if (y < 230) {
                pageStreams.push(c.build());
                c = createCanvasOps();
                c.rectStroke(28, 28, 539, 786, 0.72, 0.56, 0.22, 1.0);
                c.text(
                    38,
                    792,
                    "DT BRAND'S TAX INVOICE #" + norm.orderNum + ' (Continued)',
                    10,
                    true,
                    0.54,
                    0.41,
                    0.12
                );
                y = drawTableHeader(776);
            }
            if (idx % 2 === 1) {
                c.rectFill(36, y - 8, 523, 22, 0.98, 0.98, 0.99);
            }
            var label = it.title + (it.sku ? ' [' + it.sku + ']' : '');
            var itemLines = wrapLines(label, 42);
            c.text(42, y + 2, String(idx + 1), 8.5, false);
            c.text(62, y + 2, itemLines[0] || '', 8.5, true);
            if (itemLines[1]) c.text(62, y - 7, itemLines[1], 7.5, false, 0.4, 0.45, 0.52);
            c.text(290, y + 2, it.hsn || '5407', 8.5, false);
            c.textRight(362, y + 2, String(it.qty) + ' Pcs', 8.5, false);
            c.textRight(452, y + 2, fmtRs(it.unitPrice), 8.5, false);
            c.textRight(552, y + 2, fmtRs(it.totalPrice), 8.5, true);
            c.line(36, y - 10, 559, y - 10, 0.88, 0.9, 0.93, 0.5);
            y -= itemLines.length > 1 ? 26 : 22;
        }

        // Totals & Tax Summary Box
        if (y < 220) {
            pageStreams.push(c.build());
            c = createCanvasOps();
            c.rectStroke(28, 28, 539, 786, 0.72, 0.56, 0.22, 1.0);
            y = 750;
        }
        var boxTop = Math.min(y - 14, 240);
        if (y - 14 > 240) boxTop = y - 14;

        // Left: Bank & Terms
        c.rectFill(36, boxTop - 105, 275, 105, 0.98, 0.96, 0.91);
        c.rectStroke(36, boxTop - 105, 275, 105, 0.86, 0.8, 0.65, 0.6);
        c.text(44, boxTop - 16, 'PAYMENT MODE & TERMS', 8, true, 0.54, 0.41, 0.12);
        c.text(44, boxTop - 31, 'Payment Method: ' + norm.paymentMethod, 8, false, 0.15, 0.2, 0.28);
        c.text(44, boxTop - 44, 'Amount Received: ' + fmtRs(norm.paidAmount), 8, true, 0.08, 0.5, 0.24);
        c.text(
            44,
            boxTop - 57,
            'Balance Due: ' + fmtRs(norm.balanceAmount),
            8,
            true,
            norm.balanceAmount > 0 ? 0.78 : 0.08,
            norm.balanceAmount > 0 ? 0.15 : 0.5,
            0.15
        );
        c.text(44, boxTop - 75, 'Place of Supply: ' + norm.buyerState, 7.8, false, 0.35, 0.4, 0.48);
        c.text(
            44,
            boxTop - 90,
            'Goods subject to Surat Jurisdiction. Computer generated GST Invoice.',
            7.3,
            false,
            0.42,
            0.46,
            0.53
        );

        // Right: Totals Table
        c.rectFill(321, boxTop - 105, 238, 105, 1, 1, 1);
        c.rectStroke(321, boxTop - 105, 238, 105, 0.82, 0.84, 0.88, 0.6);
        c.text(330, boxTop - 18, 'Taxable Subtotal', 8.5, false, 0.35, 0.4, 0.48);
        c.textRight(550, boxTop - 18, fmtRs(norm.subtotal), 8.5, true);
        var gstLabel =
            norm.tax > 0
                ? 'GST Tax (' + Math.round((norm.tax / Math.max(1, norm.subtotal - norm.discount)) * 1000) / 10 + '%)'
                : 'GST Tax (Inclusive)';
        c.text(330, boxTop - 34, gstLabel, 8.5, false, 0.35, 0.4, 0.48);
        c.textRight(550, boxTop - 34, fmtRs(norm.tax), 8.5, false);
        c.text(330, boxTop - 50, 'Shipping & Handling', 8.5, false, 0.35, 0.4, 0.48);
        c.textRight(550, boxTop - 50, norm.shipping > 0 ? fmtRs(norm.shipping) : 'Free', 8.5, false);
        c.text(330, boxTop - 66, 'Discount Applied', 8.5, false, 0.35, 0.4, 0.48);
        c.textRight(550, boxTop - 66, norm.discount > 0 ? '-' + fmtRs(norm.discount) : fmtRs(0), 8.5, false);
        c.rectFill(321, boxTop - 105, 238, 28, 0.98, 0.95, 0.86);
        c.line(321, boxTop - 77, 559, boxTop - 77, 0.72, 0.56, 0.22, 0.8);
        c.text(330, boxTop - 94, 'GRAND TOTAL', 10, true, 0.54, 0.41, 0.12);
        c.textRight(550, boxTop - 94, fmtRs(norm.total), 10.5, true, 0.07, 0.09, 0.15);

        c.text(
            38,
            46,
            "Verified Digital GST Tax Invoice - DT Brand's & Jai Hanuman Tex (Surat, India)",
            8,
            false,
            0.45,
            0.48,
            0.55
        );
        c.textRight(557, 46, 'Authorised Signatory', 8.5, true, 0.54, 0.41, 0.12);

        pageStreams.push(c.build());
        var bytes = buildPdfBytes(pageStreams);
        var cleanName = norm.orderNum.replace(/[^A-Za-z0-9_-]/g, '_');
        triggerPdfDownload('DT_Brands_Invoice_' + cleanName + '.pdf', bytes);
        return bytes;
    }

    function downloadReportPdf(orders, buyer, portalTitle, dateLabel) {
        orders = Array.isArray(orders) ? orders : [];
        buyer = buyer || window.b2bUser || window.DT_CURRENT_USER || {};
        portalTitle = portalTitle || 'DT BRANDS PROCUREMENT STATEMENT';
        dateLabel =
            dateLabel || new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

        var totalSpend = 0;
        var totalUnits = 0;
        var totalTax = 0;
        for (var i = 0; i < orders.length; i++) {
            totalSpend += Number(orders[i].total_amount || orders[i].total || 0);
            totalUnits += Math.max(1, Number(orders[i].qty || orders[i].items_count || 1));
            totalTax += Number(orders[i].gst_amount || orders[i].tax || 0);
        }

        var pageStreams = [];
        var c = createCanvasOps();

        function drawHeader(isCont) {
            c.rectStroke(28, 28, 539, 786, 0.72, 0.56, 0.22, 1.0);
            c.rectFill(28, 752, 539, 62, 0.094, 0.082, 0.071);
            c.text(42, 790, toPdfAscii(portalTitle).toUpperCase(), 13, true, 0.85, 0.7, 0.24);
            c.text(
                42,
                773,
                'Partner: ' +
                    (buyer.companyName || buyer.business_name || buyer.name || 'Authorized Account') +
                    ' | Phone: ' +
                    (buyer.phone || 'N/A') +
                    (buyer.gstin ? ' | GSTIN: ' + buyer.gstin : ''),
                8,
                false,
                0.92,
                0.9,
                0.85
            );
            c.textRight(553, 790, isCont ? 'STATEMENT (CONT.)' : 'AUDIT REPORT', 11, true, 1, 1, 1);
            c.textRight(553, 773, 'Period: ' + dateLabel, 8.5, false, 0.85, 0.7, 0.24);
        }

        drawHeader(false);

        // Summary KPI ribbon
        c.rectFill(36, 686, 523, 52, 0.98, 0.96, 0.91);
        c.rectStroke(36, 686, 523, 52, 0.86, 0.8, 0.65, 0.6);
        c.text(48, 722, 'TOTAL ORDERS', 7.5, true, 0.54, 0.41, 0.12);
        c.text(48, 702, String(orders.length), 13, true);
        c.text(165, 722, 'TOTAL UNITS', 7.5, true, 0.54, 0.41, 0.12);
        c.text(165, 702, String(totalUnits) + ' Pcs', 13, true);
        c.text(285, 722, 'TOTAL SPEND', 7.5, true, 0.54, 0.41, 0.12);
        c.text(285, 702, fmtRs(totalSpend), 13, true);
        c.text(440, 722, 'RECORDED GST', 7.5, true, 0.54, 0.41, 0.12);
        c.text(440, 702, fmtRs(totalTax), 13, true);

        function drawCols(yPos) {
            c.rectFill(36, yPos - 18, 523, 20, 0.12, 0.16, 0.22);
            c.text(42, yPos - 11, 'ORDER NO', 7.8, true, 1, 1, 1);
            c.text(132, yPos - 11, 'DATE', 7.8, true, 1, 1, 1);
            c.text(210, yPos - 11, 'PRODUCT SUMMARY', 7.8, true, 1, 1, 1);
            c.textRight(408, yPos - 11, 'QTY', 7.8, true, 1, 1, 1);
            c.text(420, yPos - 11, 'STATUS', 7.8, true, 1, 1, 1);
            c.textRight(552, yPos - 11, 'TOTAL', 7.8, true, 1, 1, 1);
            return yPos - 28;
        }

        var y = drawCols(672);
        if (orders.length === 0) {
            c.text(
                44,
                y - 10,
                'No verified database orders recorded for the selected account/period.',
                9,
                false,
                0.4,
                0.45,
                0.52
            );
        } else {
            for (var r = 0; r < orders.length; r++) {
                var o = normalizeOrderForPdf(orders[r], buyer);
                if (y < 76) {
                    pageStreams.push(c.build());
                    c = createCanvasOps();
                    drawHeader(true);
                    y = drawCols(736);
                }
                if (r % 2 === 1) c.rectFill(36, y - 6, 523, 20, 0.98, 0.98, 0.99);
                var pDesc = o.items.length
                    ? o.items[0].title + (o.items.length > 1 ? ' (+' + (o.items.length - 1) + ' more)' : '')
                    : 'Order';
                if (pDesc.length > 29) pDesc = pDesc.slice(0, 27) + '..';
                var qtySum = o.items.reduce(function (s, x) {
                    return s + x.qty;
                }, 0);
                c.text(42, y + 2, o.orderNum, 8, true);
                c.text(132, y + 2, (o.date || '').slice(0, 14), 7.8, false);
                c.text(210, y + 2, pDesc, 8, false);
                c.textRight(408, y + 2, String(qtySum), 8, false);
                c.text(420, y + 2, o.status, 7.8, true);
                c.textRight(552, y + 2, fmtRs(o.total), 8, true);
                c.line(36, y - 8, 559, y - 8, 0.9, 0.91, 0.94, 0.4);
                y -= 20;
            }
        }

        c.text(
            38,
            44,
            "Generated directly from DT Brand's Live Database - 100% Real Verified Statement",
            7.8,
            false,
            0.45,
            0.48,
            0.55
        );
        pageStreams.push(c.build());

        var bytes = buildPdfBytes(pageStreams);
        var stamp = new Date().toISOString().slice(0, 10);
        triggerPdfDownload('DT_Brands_Report_' + stamp + '.pdf', bytes);
        return bytes;
    }

    function printHtmlClean(title, bodyHtml) {
        var iframe = document.getElementById('dtIsolatedPrintFrame');
        if (!iframe) {
            iframe = document.createElement('iframe');
            iframe.id = 'dtIsolatedPrintFrame';
            iframe.style.position = 'fixed';
            iframe.style.right = '0';
            iframe.style.bottom = '0';
            iframe.style.width = '0';
            iframe.style.height = '0';
            iframe.style.border = '0';
            document.body.appendChild(iframe);
        }
        var doc = iframe.contentWindow.document;
        doc.open();
        doc.write(
            '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>' +
                escHtml(title || 'DT Brands Document') +
                '</title>' +
                '<style>' +
                '@page { size: A4 portrait; margin: 12mm; }' +
                'body { font-family: Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif; color: #111827; margin: 0; padding: 12px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }' +
                'table { width: 100%; border-collapse: collapse; }' +
                'th, td { border: 1px solid #CBD5E1; padding: 6px 8px; font-size: 11px; }' +
                'th { background: #1E293B; color: #FFFFFF; text-align: left; }' +
                '.dt-pr-head { background: #181512; color: #FAF5E8; padding: 14px 16px; border-radius: 6px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; }' +
                '.dt-pr-gold { color: #D4AF37; font-weight: 800; }' +
                '</style></head><body>' +
                bodyHtml +
                '</body></html>'
        );
        doc.close();
        setTimeout(function () {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } catch {
                window.print();
            }
        }, 120);
    }

    function printElementClean(elId, title) {
        var el = document.getElementById(elId);
        if (!el) {
            window.print();
            return;
        }
        var styleLinks = Array.from(document.querySelectorAll('style'))
            .map(function (s) {
                return '<style>' + s.innerHTML + '</style>';
            })
            .join('\n');
        var iframe = document.getElementById('dtIsolatedPrintFrame');
        if (!iframe) {
            iframe = document.createElement('iframe');
            iframe.id = 'dtIsolatedPrintFrame';
            iframe.style.position = 'fixed';
            iframe.style.right = '0';
            iframe.style.bottom = '0';
            iframe.style.width = '0';
            iframe.style.height = '0';
            iframe.style.border = '0';
            document.body.appendChild(iframe);
        }
        var doc = iframe.contentWindow.document;
        doc.open();
        doc.write(
            '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>' +
                escHtml(title || 'DT Brands Document') +
                '</title>' +
                styleLinks +
                '<style>@page{size:A4 portrait;margin:10mm;} body{background:#FFFFFF !important;padding:0;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact;} .ws-modal-overlay,.ws-modal-header,.ws-modal-close-btn{position:static !important;}</style>' +
                '</head><body><div style="background:#FFFFFF;padding:8px;">' +
                el.outerHTML +
                '</div></body></html>'
        );
        doc.close();
        setTimeout(function () {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } catch {
                window.print();
            }
        }, 150);
    }

    function buildInvoiceHtml(norm) {
        var rowsHtml = norm.items
            .map(function (it, i) {
                return (
                    '<tr>' +
                    '<td style="text-align:center;">' +
                    (i + 1) +
                    '</td>' +
                    '<td><strong>' +
                    escHtml(it.title) +
                    '</strong>' +
                    (it.sku
                        ? '<br><span style="color:#64748B;font-size:10px;">SKU: ' + escHtml(it.sku) + '</span>'
                        : '') +
                    '</td>' +
                    '<td style="text-align:center;">' +
                    escHtml(it.hsn || '5407') +
                    '</td>' +
                    '<td style="text-align:right;">' +
                    it.qty +
                    ' Pcs</td>' +
                    '<td style="text-align:right;">' +
                    fmtInrHtml(it.unitPrice) +
                    '</td>' +
                    '<td style="text-align:right;font-weight:700;">' +
                    fmtInrHtml(it.totalPrice) +
                    '</td>' +
                    '</tr>'
                );
            })
            .join('');

        return (
            '<div class="dt-pr-head">' +
            '<div><div class="dt-pr-gold" style="font-size:16px;">DT BRAND\'S &amp; JAI HANUMAN TEX</div><div style="font-size:11px;color:#E2E8F0;margin-top:2px;">Surat Silk Hub, Ring Road, Surat, Gujarat - 395002 | GSTIN: 24AABCK4820P1Z8</div></div>' +
            '<div style="text-align:right;"><div style="font-size:14px;font-weight:800;">TAX INVOICE</div><div class="dt-pr-gold" style="font-size:11px;">#' +
            escHtml(norm.orderNum) +
            '</div></div>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;font-size:11px;">' +
            '<div style="border:1px solid #E2E8F0;border-radius:6px;padding:10px;background:#FAF8F4;">' +
            '<div style="font-size:10px;font-weight:800;color:#8A681F;text-transform:uppercase;margin-bottom:4px;">Billed To / Consignee</div>' +
            '<div style="font-weight:800;font-size:12px;">' +
            escHtml(norm.buyerName) +
            '</div>' +
            '<div style="color:#334155;margin-top:2px;">' +
            escHtml(norm.buyerAddress) +
            '</div>' +
            '<div style="color:#334155;margin-top:4px;">Phone: <strong>' +
            escHtml(norm.buyerPhone || 'N/A') +
            '</strong>' +
            (norm.buyerGstin ? ' | GSTIN: <strong>' + escHtml(norm.buyerGstin) + '</strong>' : '') +
            '</div>' +
            '</div>' +
            '<div style="border:1px solid #E2E8F0;border-radius:6px;padding:10px;background:#FFFFFF;">' +
            '<div style="font-size:10px;font-weight:800;color:#8A681F;text-transform:uppercase;margin-bottom:4px;">Order &amp; Logistics</div>' +
            '<div>Date: <strong>' +
            escHtml(norm.date) +
            '</strong></div>' +
            '<div>Status: <strong>' +
            escHtml(norm.status) +
            '</strong></div>' +
            '<div>Payment: <strong>' +
            escHtml(norm.paymentMethod) +
            '</strong> (' +
            escHtml(norm.paymentStatus) +
            ')</div>' +
            '<div>Courier: <strong>' +
            escHtml(norm.courier) +
            '</strong> • AWB: <strong>' +
            escHtml(norm.awb) +
            '</strong></div>' +
            '</div>' +
            '</div>' +
            '<table><thead><tr><th>#</th><th>Item Description</th><th>HSN</th><th style="text-align:right;">Qty</th><th style="text-align:right;">Rate</th><th style="text-align:right;">Amount</th></tr></thead><tbody>' +
            rowsHtml +
            '</tbody></table>' +
            '<div style="display:grid;grid-template-columns:1fr 250px;gap:12px;margin-top:12px;font-size:11px;">' +
            '<div style="border:1px solid #E2E8F0;border-radius:6px;padding:10px;background:#F8FAFC;">' +
            '<div><strong>Amount Paid:</strong> <span style="color:#15803D;font-weight:800;">' +
            fmtInrHtml(norm.paidAmount) +
            '</span></div>' +
            '<div><strong>Balance Due:</strong> <span style="color:' +
            (norm.balanceAmount > 0 ? '#DC2626' : '#15803D') +
            ';font-weight:800;">' +
            fmtInrHtml(norm.balanceAmount) +
            '</span></div>' +
            '<div style="color:#64748B;margin-top:6px;">Place of Supply: ' +
            escHtml(norm.buyerState) +
            ' • Computer Generated Tax Invoice</div>' +
            '</div>' +
            '<table style="width:100%;">' +
            '<tr><td>Taxable Subtotal</td><td style="text-align:right;font-weight:700;">' +
            fmtInrHtml(norm.subtotal) +
            '</td></tr>' +
            '<tr><td>GST Tax' +
            (norm.tax > 0 ? '' : ' (Incl.)') +
            '</td><td style="text-align:right;">' +
            fmtInrHtml(norm.tax) +
            '</td></tr>' +
            '<tr><td>Shipping</td><td style="text-align:right;">' +
            (norm.shipping > 0 ? fmtInrHtml(norm.shipping) : 'Free') +
            '</td></tr>' +
            (norm.discount > 0
                ? '<tr><td>Discount</td><td style="text-align:right;color:#15803D;">-' +
                  fmtInrHtml(norm.discount) +
                  '</td></tr>'
                : '') +
            '<tr style="background:#FAF5E8;"><td style="font-weight:800;color:#8A681F;">Grand Total</td><td style="text-align:right;font-weight:800;color:#111827;">' +
            fmtInrHtml(norm.total) +
            '</td></tr>' +
            '</table>' +
            '</div>'
        );
    }

    function openCustomerInvoiceModal(order, buyer) {
        var norm = normalizeOrderForPdf(order, buyer);
        window.DT_PDF.currentOrder = order;
        window.DT_PDF.currentBuyer = buyer || window.DT_CURRENT_USER || {};

        var modal = document.getElementById('dtCustomerInvoiceModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'dtCustomerInvoiceModal';
            modal.style.cssText =
                'position:fixed;inset:0;z-index:2200000;background:rgba(17,24,39,0.68);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;padding:14px;';
            modal.innerHTML =
                '<div style="background:#FFFFFF;border-radius:14px;max-width:780px;width:100%;max-height:90vh;display:flex;flex-direction:column;overflow:hidden;border:1.5px solid #D4AF37;box-shadow:0 24px 60px rgba(0,0,0,0.28);">' +
                '<div style="padding:12px 18px;background:#FAF8F4;border-bottom:1px solid #E5E7EB;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
                '<div style="display:flex;align-items:center;gap:8px;">' +
                '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>' +
                '<strong style="font-size:0.95rem;color:#111827;">GST Tax Invoice &amp; Order Summary</strong>' +
                '</div>' +
                '<div style="display:flex;gap:8px;align-items:center;">' +
                '<button type="button" id="dtCustPdfDownloadBtn" style="display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:8px;background:linear-gradient(135deg,#B8860B,#D4AF37);color:#111827;font-weight:800;font-size:0.78rem;border:1px solid #8A681F;cursor:pointer;">' +
                '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>' +
                '<span>Download PDF</span>' +
                '</button>' +
                '<button type="button" id="dtCustPdfPrintBtn" style="display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:8px;background:#FAF5E8;color:#705114;font-weight:800;font-size:0.78rem;border:1px solid #D4AF37;cursor:pointer;">' +
                '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>' +
                '<span>Print A4</span>' +
                '</button>' +
                '<button type="button" id="dtCustPdfCloseBtn" style="width:30px;height:30px;border-radius:8px;border:1px solid #CBD5E1;background:#FFFFFF;color:#334155;font-size:1.1rem;font-weight:800;cursor:pointer;">&times;</button>' +
                '</div>' +
                '</div>' +
                '<div id="dtCustInvoiceBody" style="padding:18px;overflow:auto;font-family:Inter,sans-serif;"></div>' +
                '</div>';
            modal.addEventListener('click', function (ev) {
                if (ev.target === modal) modal.style.display = 'none';
            });
            document.body.appendChild(modal);
            modal.querySelector('#dtCustPdfCloseBtn').addEventListener('click', function () {
                modal.style.display = 'none';
            });
            modal.querySelector('#dtCustPdfDownloadBtn').addEventListener('click', function () {
                downloadTaxInvoicePdf(window.DT_PDF.currentOrder, window.DT_PDF.currentBuyer);
            });
            modal.querySelector('#dtCustPdfPrintBtn').addEventListener('click', function () {
                var html = buildInvoiceHtml(
                    normalizeOrderForPdf(window.DT_PDF.currentOrder, window.DT_PDF.currentBuyer)
                );
                printHtmlClean('Invoice #' + norm.orderNum, html);
            });
        }

        var body = modal.querySelector('#dtCustInvoiceBody');
        body.innerHTML = buildInvoiceHtml(norm);
        modal.style.display = 'flex';
    }

    window.DT_PDF = {
        currentOrder: null,
        currentBuyer: null,
        normalizeOrder: normalizeOrderForPdf,
        downloadTaxInvoicePdf: downloadTaxInvoicePdf,
        downloadReportPdf: downloadReportPdf,
        printHtmlClean: printHtmlClean,
        printElementClean: printElementClean,
        openCustomerInvoiceModal: openCustomerInvoiceModal,
    };
})();
