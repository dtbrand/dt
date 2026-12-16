import { test, expect } from '@playwright/test';

test.describe("DT Brand's Phase 3 UI, Theme, Tracking & Support E2E Parity", () => {
    test('Storefront pages expose pinch-zoom viewports, single theme tag, AI help drawer & zero horizontal overflow', async ({
        page,
    }) => {
        const viewports = [
            { width: 1280, height: 800 },
            { width: 375, height: 667 },
        ];
        for (const vp of viewports) {
            await page.setViewportSize(vp);
            for (const route of ['/index.php', '/shop.php', '/product.php?id=1', '/cart.php', '/checkout.php']) {
                await page.goto(route, { waitUntil: 'domcontentloaded' });
                const viewportMeta = await page.locator('meta[name="viewport"]').first().getAttribute('content');
                expect(viewportMeta || '').not.toContain('user-scalable=no');

                const themeTagCount = await page.locator('style#dtCustomizerThemeTokens').count();
                expect(themeTagCount).toBe(1);

                const overflow = await page.evaluate(
                    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 5
                );
                expect(overflow, `${route} horizontal overflow at ${vp.width}px`).toBe(true);
            }
        }
    });

    test('Storefront AI Help Widget opens cleanly on user click and responds', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/shop.php', { waitUntil: 'domcontentloaded' });

        const launcher = page.locator('.dt-ai-launcher').first();
        await expect(launcher).toBeVisible();
        await launcher.click();

        const drawer = page.locator('#dtAiHelpDrawer');
        await expect(drawer).toBeVisible();

        const input = drawer.locator('#dtAiHelpInput');
        await input.fill('shipping policy');
        await drawer.locator('#dtAiHelpSendBtn').click();
        await expect(drawer.locator('#dtAiHelpMessages')).toContainText(/shipping|1,999|courier|support/i);
    });

    test('Track Order pipeline displays Dispatched Stage 4 vs Cancelled Halt Banner', async ({ page }) => {
        await page.goto('/track.php?order_number=DT-TRK-901&phone=9800112244', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('body')).toContainText('AWB901XYZ');
        await expect(page.locator('.timeline-step.active')).toContainText('Dispatched (In Transit)');

        await page.goto('/track.php?order_number=DT-TRK-902&phone=9800112244', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('.dt-track-halt-alert')).toContainText('Order Status: Cancelled');
        await expect(page.locator('.timeline-step.active')).toHaveCount(0);
    });

    test('Admin CRM Support Desk, Honest Footer & Customer #addresses hash tab work end-to-end', async ({ page }) => {
        const adminEmail = process.env.DT_ADMIN_EMAIL || '';
        const adminPassword = process.env.DT_ADMIN_PASSWORD || '';
        if (!adminEmail || !adminPassword) {
            throw new Error('Set DT_ADMIN_EMAIL and DT_ADMIN_PASSWORD environment variables to run admin E2E tests.');
        }

        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/admin/login/', { waitUntil: 'domcontentloaded' });
        await page.fill('input[name="email"]', adminEmail);
        await page.fill('input[name="password"]', adminPassword);
        await page.locator('button[type="submit"]').first().click();
        await page.waitForURL(/\/admin\//);

        // Verify honest footer status (no fake WebSockets count or hardcoded version)
        const footerText = await page.locator('.adm-desktop-footer').first().innerText();
        expect(footerText).not.toContain('14 Sessions');
        expect(footerText).not.toContain('v2.8.4');

        // Navigate to Support Tickets Desk
        await page.goto('/admin/customers/support.php', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('#supTableBody')).toContainText('TCK-1001');
        await expect(page.locator('#supTableBody')).toContainText('Meera Silks Surat');

        // Reply & Resolve ticket and verify reload persistence
        await page.locator('#supTableBody button:has-text("Reply")').first().click();
        await expect(page.locator('#supReplyModal')).toHaveClass(/open/);
        await page.fill('#supEditReply', 'GST tax invoice emailed cleanly.');
        await page.selectOption('#supEditStatus', 'Resolved');
        await page.locator('#supReplyModal button:has-text("Save Reply")').click();
        await expect(page.locator('#supReplyModal')).not.toHaveClass(/open/);
        await expect(page.locator('#supTableBody')).toContainText('GST tax invoice emailed cleanly.');

        await page.reload({ waitUntil: 'domcontentloaded' });
        await expect(page.locator('#supTableBody')).toContainText('Resolved');

        // Verify #addresses hash tab activates Addresses Pane automatically
        await page.goto('/admin/customers/view.php?id=101#addresses', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('#dtCustTabPane-addresses')).toBeVisible();
        await expect(page.locator('#dtCustTabPane-orders')).toBeHidden();
    });
});
