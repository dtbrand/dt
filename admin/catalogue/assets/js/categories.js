/**
 * categories.js — Category Management Actions & Live Form Previews
 */
window.DT_CATEGORIES = {
    toggleFeatured: function (btn, catId, catName) {
        const nextFeatured = !btn.classList.contains('active');
        fetch('/api/categories.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'update', id: Number(catId), is_featured: nextFeatured ? 1 : 0 }),
        })
            .then(function (r) {
                return r.json();
            })
            .then(function (res) {
                if (!res || !res.success) {
                    window.DT_CATALOGUE.showToast((res && res.message) || 'Could not update category featured flag.');
                    return;
                }
                btn.classList.toggle('active', nextFeatured);
                const svg = btn.querySelector('svg');
                if (svg) svg.setAttribute('fill', nextFeatured ? '#D4AF37' : 'none');
                window.DT_CATALOGUE.showToast(`"${catName}" ${nextFeatured ? 'featured' : 'unfeatured'} in database!`);
            })
            .catch(function () {
                window.DT_CATALOGUE.showToast('Network error updating category.');
            });
    },

    saveCategoryForm: function (e) {
        if (e) e.preventDefault();
        const entityId = Number(document.getElementById('catId')?.value || 0);
        const formType = document.getElementById('catFormType')?.value === 'subcategory' ? 'subcategory' : 'category';
        const name = (document.getElementById('catName')?.value || '').trim();
        const slug = (document.getElementById('catSlug')?.value || '').trim();
        const description = (document.getElementById('catDesc')?.value || '').trim();
        const shortDesc = (document.getElementById('catShortDesc')?.value || '').trim();
        const parentSel = document.getElementById('catParent');
        const parentId = Number(parentSel?.value || 0);
        const activeChk = document.getElementById('catActiveChk');
        const featuredChk = document.getElementById('catFeaturedChk');
        const menuChk = document.getElementById('catShowMenuChk');
        const filtersChk = document.getElementById('catShowFiltersChk');
        const dispSel = document.getElementById('catDisplayStyle');
        const thumbPreview = document.getElementById('catThumbPreview');
        const bannerPreview = document.getElementById('catBannerPreview');
        const thumbHidden = document.getElementById('catImageUrl');
        const bannerHidden = document.getElementById('catBannerUrl');

        if (
            (thumbPreview && thumbPreview.dataset.uploading === '1') ||
            (bannerPreview && bannerPreview.dataset.uploading === '1')
        ) {
            window.DT_CATALOGUE.showToast('Please wait for image upload to finish...');
            return false;
        }
        if (!name) {
            window.DT_CATALOGUE.showToast(
                `Please enter ${formType === 'subcategory' ? 'Subcategory' : 'Category'} Name`
            );
            return false;
        }
        if (formType === 'subcategory' && !parentId) {
            window.DT_CATALOGUE.showToast('Please select a Parent Master Category');
            return false;
        }

        const safeUrl = (imgEl, hiddenEl) => {
            const hVal = hiddenEl ? String(hiddenEl.value || '').trim() : '';
            if (hVal && !hVal.startsWith('data:')) return hVal;
            const sVal = imgEl ? String(imgEl.getAttribute('src') || '').trim() : '';
            return sVal && !sVal.startsWith('data:') ? sVal : '';
        };

        const payload = {
            action:
                formType === 'subcategory'
                    ? entityId > 0
                        ? 'update_subcategory'
                        : 'create_subcategory'
                    : entityId > 0
                      ? 'update'
                      : 'create',
            name: name,
            slug: slug,
            description: description,
            short_desc: shortDesc,
            status: !activeChk || activeChk.checked ? 'active' : 'inactive',
            is_featured: featuredChk && featuredChk.checked ? 1 : 0,
            show_menu: !menuChk || menuChk.checked ? 1 : 0,
            show_filters: !filtersChk || filtersChk.checked ? 1 : 0,
            display_style: dispSel ? dispSel.value : 'banner_grid',
            image: safeUrl(thumbPreview, thumbHidden),
            banner_image: safeUrl(bannerPreview, bannerHidden),
        };
        if (entityId > 0) payload.id = entityId;
        if (formType === 'subcategory') {
            payload.category_id = parentId;
        } else {
            payload.parent_id = parentId;
        }

        fetch('/api/categories.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        })
            .then(function (r) {
                return r
                    .json()
                    .catch(function () {
                        return {};
                    })
                    .then(function (d) {
                        return { ok: r.ok, d: d };
                    });
            })
            .then(function (res) {
                if (!res.ok || !res.d || !res.d.success) {
                    window.DT_CATALOGUE.showToast((res.d && res.d.message) || 'Failed to save in database.');
                    return;
                }
                window.DT_CATALOGUE.showToast(
                    res.d.message || `${formType === 'subcategory' ? 'Subcategory' : 'Category'} saved to database!`,
                    'gold'
                );
                setTimeout(() => {
                    window.location.href =
                        formType === 'subcategory' ? '/admin/catalogue/subcategories/' : '/admin/catalogue/categories/';
                }, 600);
            })
            .catch(function () {
                window.DT_CATALOGUE.showToast('Network error saving to database.');
            });
        return false;
    },
};

/**
 * banners.js — Banner status fallback
 */
window.DT_BANNERS = window.DT_BANNERS || {
    toggleStatus: function (btn, bannerTitle) {
        const isLive = btn.textContent.trim().toLowerCase() === 'active';
        btn.className = isLive ? 'dt-badge red' : 'dt-badge green';
        btn.textContent = isLive ? 'Inactive' : 'Active';
        window.DT_CATALOGUE.showToast(`"${bannerTitle}" ${isLive ? 'deactivated' : 'activated live!'}`);
    },
};

/**
 * merchandising.js — Visual Merchandising Pinning & Visibility
 */
window.DT_MERCH = window.DT_MERCH || {
    togglePin: function (btn, cardId, prodName) {
        const card = document.getElementById(cardId);
        if (!card) return;
        const isPinned = card.classList.contains('is-pinned');
        card.classList.toggle('is-pinned', !isPinned);
        btn.textContent = isPinned ? 'Pin' : 'Pinned';
        const badge = card.querySelector('.dt-merch-rank-badge');
        if (badge) {
            const base = badge.textContent.replace(/\s*PINNED$/i, '').trim();
            badge.textContent = isPinned ? base : `${base} PINNED`;
        }
        window.DT_CATALOGUE.showToast(`"${prodName}" ${isPinned ? 'unpinned' : 'pinned to Category Top!'}`);
    },

    toggleHide: function (btn, cardId, prodName) {
        const card = document.getElementById(cardId);
        if (!card) return;
        const isHidden = card.classList.toggle('is-hidden');
        card.style.opacity = isHidden ? '0.48' : '1';
        window.DT_CATALOGUE.showToast(`"${prodName}" ${isHidden ? 'hidden from storefront' : 'visible in storefront'}`);
    },
};

/**
 * filters.js — Fallback Catalogue Filtering Controller
 */
window.DT_FILTERS = window.DT_FILTERS || {
    applyStatusFilter: function (status, activeLink) {
        if (activeLink) {
            document.querySelectorAll('.wp-subsubsub a').forEach((a) => a.classList.remove('current'));
            activeLink.classList.add('current');
        }
        const rows = document.querySelectorAll('.dt-cat-table tbody tr');
        rows.forEach((r) => {
            if (!status) {
                r.style.display = '';
            } else {
                const rStatus = r.getAttribute('data-status') || '';
                r.style.display = rStatus.toLowerCase().trim() === status.toLowerCase().trim() ? '' : 'none';
            }
        });
        window.DT_CATALOGUE.showToast(status ? `Showing ${status} items` : 'Showing all items');
    },
};
