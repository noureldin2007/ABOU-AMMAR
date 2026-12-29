(function initializeCatalogSite(global) {
  const store = global.StorefrontStore;
  const purchase = global.StorefrontPurchase;
  const pageName = document.body.dataset.page || "home";
  const themeKey = "supermarket-catalog.theme.v1";
  let searchRequest = 0;
  const pendingActions = new WeakSet();
  let orderOpenInProgress = false;

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[character]);
  }

  function safeImageSource(value) {
    const source = String(value || "").trim();
    if (!source) return "";
    try {
      const url = new URL(source, global.location.href);
      if (url.protocol === "https:" || url.protocol === "http:") return url.href;
      if (url.protocol === "data:" && /^data:image\/(jpeg|png|webp);base64,/i.test(source)) return source;
      if (url.origin === global.location.origin && (source.startsWith("/") || source.startsWith("./"))) return url.href;
    } catch { /* Use the image placeholder for malformed input. */ }
    return "";
  }

  function formatPrice(value) {
    if (value === null || value === "" || value === undefined || !Number.isFinite(Number(value))) return "السعر يحدد من المتجر";
    return new Intl.NumberFormat("ar-EG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0);
  }

  function hasPrice(product) { return purchase.isPriced(product.price); }
  function unitPriceLabel(product) { return product.saleType === "weight" ? "سعر الكيلو" : product.saleType === "liter" ? "سعر اللتر" : "سعر القطعة"; }
  function amountForLine(product, line) {
    return purchase.lineTotal(product, line.quantity) ?? 0;
  }
  function formatQuantity(value) {
    return new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 3 }).format(Number(value) || 0);
  }

  function normalizedPhone(value) {
    const digits = String(value || "").replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15 ? digits : "";
  }

  function safeHttpsUrl(value) {
    try {
      const url = new URL(String(value || ""));
      return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
    } catch { return ""; }
  }
  function isLocalPreviewHost() {
    try {
      const current = new URL(global.location.href);
      return current.protocol === "file:" || ["localhost", "127.0.0.1", "[::1]"].includes(current.hostname);
    } catch { return false; }
  }
  function formatWeight(grams) {
    const amount = Number(grams) || 0;
    return amount >= 1000 && amount % 1000 === 0 ? `${formatQuantity(amount / 1000)} كيلو` : `${formatQuantity(amount)} جرام`;
  }

  function getImageMarkup(source, alt, className = "catalog-image") {
    const image = safeImageSource(source);
    return `<span class="image-placeholder" aria-hidden="true">✿</span>${image ? `<img class="${className}" src="${escapeHtml(image)}" alt="${escapeHtml(alt)}" loading="lazy" />` : ""}`;
  }

  function getProductCard(product, category) {
    const detailUrl = `product.html?id=${encodeURIComponent(product.id)}`;
    const purchaseLabel = product.saleType === "weight" ? "اختيار الوزن" : product.saleType === "liter" ? "اختيار اللترات" : "أضف للسلة";
    const canAddDirectly = product.saleType === "piece" && hasPrice(product);
    return `<article class="product-card">
      <a class="product-media" href="${detailUrl}" aria-label="تفاصيل ${escapeHtml(product.name)}">
        ${getImageMarkup(product.image, product.name)}
        ${product.isDemo ? '<span class="demo-badge">بيانات تجريبية</span>' : ""}
        ${product.brand === "abu-ammar" ? '<span class="brand-product-badge">أبو عمار Products</span>' : ""}
      </a>
      <div class="product-card-copy">
        <a class="product-category-link" href="category.html?id=${encodeURIComponent(product.categoryId)}">${escapeHtml(category?.name || "")}</a>
        <h3><a href="${detailUrl}">${escapeHtml(product.name)}</a></h3>
        <div class="product-card-bottom"><span class="product-price">${formatPrice(product.price)}</span><span class="product-unit">${hasPrice(product) ? escapeHtml(unitPriceLabel(product)) : escapeHtml(product.unit || "")}</span></div>
        ${canAddDirectly ? `<button class="button button-primary product-add-button" type="button" data-action="add-cart" data-product-id="${escapeHtml(product.id)}">${purchaseLabel} <span aria-hidden="true">＋</span></button>` : `<a class="button button-primary product-add-button" href="${detailUrl}">${hasPrice(product) ? purchaseLabel : "تفاصيل المنتج"} <span aria-hidden="true">←</span></a>`}
      </div>
    </article>`;
  }

  function getProductGallery(product) {
    const images = [product.image, ...(Array.isArray(product.additionalImages) ? product.additionalImages : [])].filter(Boolean);
    if (!images.length) return `<div class="product-detail-media">${getImageMarkup("", product.name)}</div>`;
    return `<div class="product-detail-gallery">${images.map((image, index) => `<div class="product-detail-media">${getImageMarkup(image, `${product.name} ${index + 1}`)}${index === 0 && product.isDemo ? '<span class="demo-badge">بيانات تجريبية</span>' : ""}</div>`).join("")}</div>`;
  }

  function getPurchaseControls(product) {
    if (!hasPrice(product)) return `<p class="price-pending-notice">لم يحدد المتجر السعر بعد. أضف السعر في كتالوج المتجر قبل الطلب.</p>`;
    if (product.saleType === "weight") {
      const { minimum, step } = purchase.weightRules(product);
      const firstPreset = Math.max(minimum, Math.ceil(250 / step) * step);
      const presets = [250, 500, 750, 1000].filter((grams) => grams >= minimum && grams % step === 0);
      if (!presets.length) presets.push(firstPreset);
      const budgetMode = Number(product.price) > 0 ? `<button type="button" data-weight-mode="price">اختيار السعر</button>` : "";
      return `<form class="purchase-controls weight-purchase-controls" data-purchase-form data-sale-type="weight" data-product-id="${escapeHtml(product.id)}" data-price="${Number(product.price)}" data-minimum="${minimum}" data-step="${step}">
        <div class="purchase-mode-tabs" role="group" aria-label="طريقة تحديد الكمية"><button type="button" class="is-selected" data-weight-mode="weight">اختيار الوزن</button>${budgetMode}</div>
        <div class="weight-mode-panel" data-weight-panel="weight"><div class="weight-preset-list" aria-label="أوزان شائعة">${presets.map((grams) => `<button type="button" data-weight-preset="${grams}">${grams < 1000 ? `${grams} جرام` : "كيلو"}</button>`).join("")}</div><label>وزن مخصص بالجرام<input type="number" min="${minimum}" step="${step}" value="${firstPreset}" data-weight-grams /></label></div>
        <div class="weight-mode-panel" data-weight-panel="price" hidden><label>المبلغ المطلوب بالجنيه<input type="number" min="${(Math.ceil(Number(product.price) * minimum / 1000 * 100) / 100).toFixed(2)}" step="0.01" value="${(Number(product.price) * firstPreset / 1000).toFixed(2)}" data-weight-money /></label></div>
        <p class="weight-estimate" data-weight-estimate aria-live="polite"></p>
        <button class="button button-primary" type="button" data-action="add-selected-cart">أضف الوزن إلى السلة <span aria-hidden="true">＋</span></button>
      </form>`;
    }
    const unitLabel = product.saleType === "liter" ? "الكمية باللتر" : "الكمية بالقطعة";
    const step = product.saleType === "liter" ? Math.max(0.01, Number(product.amountStep) || 0.25) : 1;
    return `<form class="purchase-controls" data-purchase-form data-sale-type="${escapeHtml(product.saleType)}" data-product-id="${escapeHtml(product.id)}"><label>${unitLabel}<input type="number" min="${step}" step="${step}" value="${step}" data-product-quantity /></label><button class="button button-primary" type="button" data-action="add-selected-cart">أضف إلى السلة <span aria-hidden="true">＋</span></button></form>`;
  }

  function normalizedWeight(form) {
    const product = { saleType: "weight", price: Number(form.dataset.price),
      minimumWeightGrams: Number(form.dataset.minimum), weightStepGrams: Number(form.dataset.step) };
    if (form.dataset.currentMode === "price") {
      return purchase.weightForBudget(form.querySelector("[data-weight-money]")?.value, product);
    }
    const grams = Number(form.querySelector("[data-weight-grams]")?.value);
    return purchase.validQuantity(product, grams) ? grams : null;
  }

  function updateWeightEstimate(form) {
    const estimate = form.querySelector("[data-weight-estimate]");
    if (!estimate) return;
    const grams = normalizedWeight(form);
    const button = form.querySelector('[data-action="add-selected-cart"]');
    if (button) button.disabled = grams === null;
    if (grams === null) {
      estimate.textContent = "أدخل قيمة توافق الحد الأدنى ودقة الميزان.";
      return;
    }
    const total = purchase.lineTotal({ saleType: "weight", price: Number(form.dataset.price),
      minimumWeightGrams: Number(form.dataset.minimum), weightStepGrams: Number(form.dataset.step) }, grams);
    estimate.textContent = `الوزن: ${formatWeight(grams)} · سعر الكيلو: ${formatPrice(form.dataset.price)} · الإجمالي: ${formatPrice(total)}` +
      (form.dataset.currentMode === "price" ? " · يُقرّب الوزن لأسفل حسب دقة الميزان" : "");
  }

  function categoryArtwork(category) {
    const image = safeImageSource(category.image);
    if (image) return `<span class="category-picture"><img src="${escapeHtml(image)}" alt="" loading="lazy" /></span>`;
    const firstCharacter = escapeHtml((category.name || "س").trim().slice(0, 1));
    return `<span class="category-art" aria-hidden="true"><span>${firstCharacter}</span><i></i><b></b></span>`;
  }

  function categoryCard(category, index) {
    return `<a class="category-card" href="category.html?id=${encodeURIComponent(category.id)}">
      <span class="category-number">${String(index + 1).padStart(2, "0")}</span>
      ${categoryArtwork(category)}
      <h3>${escapeHtml(category.name)}</h3>
      <p>${category.tags?.length ? escapeHtml(category.tags.slice(0, 2).join(" · ")) : "استكشف منتجات القسم"}</p>
      <span class="category-arrow" aria-hidden="true">↙</span>
    </a>`;
  }

  function getHeaderMarkup() {
    return `<div class="announcement-bar"><p>منتجات السوبر ماركت والألبان</p><span class="announcement-dot" aria-hidden="true"></span><p>أبو عمار Products</p></div>
      <header class="site-header">
        <div class="container header-inner">
          <a class="brand" href="index.html" aria-label="أبو عمار Products، الرئيسية">
            <span class="brand-logo-shell"><img class="brand-logo" src="assets/brand/abu-ammar-logo.svg" alt="شعار أبو عمار Products" /></span>
            <span class="brand-copy"><strong>أبو عمار</strong><small>Abu Ammar Products</small></span>
          </a>
          <button class="menu-toggle" type="button" aria-label="فتح القائمة" aria-expanded="false" aria-controls="primary-navigation"><span></span><span></span><span></span></button>
          <nav class="primary-navigation" id="primary-navigation" aria-label="القائمة الرئيسية">
            <a class="nav-link${pageName === "home" ? " is-current" : ""}" href="index.html">الرئيسية</a>
            <a class="nav-link" href="index.html#categories">الأقسام</a>
            <a class="nav-link" href="index.html#featured-products">المنتجات</a>
            <a class="nav-link" href="index.html#contact">تواصل معنا</a>
          </nav>
          <div class="header-actions">
            <button class="theme-toggle" type="button" data-theme-toggle aria-label="تفعيل الوضع الداكن" aria-pressed="false"><span aria-hidden="true">◐</span><span class="theme-label">الوضع الداكن</span></button>
            <a class="cart-preview" href="cart.html" aria-label="السلة، 0 منتجات"><span class="cart-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 1.9-1.4L21 8H6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="19" r="1.35" fill="currentColor"/><circle cx="18" cy="19" r="1.35" fill="currentColor"/></svg></span><span>السلة</span><span class="cart-count" aria-hidden="true">0</span></a>
          </div>
          <div class="header-search" role="search">
            <label class="search-box" for="global-search"><span aria-hidden="true">⌕</span><input id="global-search" type="search" placeholder="ابحث عن أي منتج في جميع الأقسام" autocomplete="off" aria-controls="search-results" aria-expanded="false" /><kbd>بحث</kbd></label>
            <div class="search-results" id="search-results" role="listbox" hidden></div>
          </div>
        </div>
      </header>
      <section class="offers-ribbon" aria-label="عروض أبو عمار النشطة"><div class="container offers-ribbon-inner"><div class="offers-ribbon-heading"><span>عروض المتجر</span><div class="offer-scroll-controls"><button type="button" data-offer-scroll data-direction="previous" aria-label="العروض السابقة">‹</button><button type="button" data-offer-scroll data-direction="next" aria-label="العروض التالية">›</button></div></div><div class="offers-track" id="offer-track" aria-live="polite"></div></div></section>`;
  }

  function getFooterMarkup() {
    return `<footer class="site-footer" id="contact"><div class="container footer-main">
        <a class="brand footer-brand" href="index.html" aria-label="أبو عمار Products، إلى الرئيسية"><span class="brand-logo-shell"><img class="brand-logo" src="assets/brand/abu-ammar-logo.svg" alt="شعار أبو عمار Products" /></span><span class="brand-copy"><strong>أبو عمار</strong><small>Abu Ammar Products</small></span></a>
        <p class="footer-message">منتجات السوبر ماركت ومنتجات ألبان أبو عمار.</p>
        <div class="footer-contact-links"><a data-footer-facebook target="_blank" rel="noopener noreferrer" hidden>Facebook</a><a data-footer-phone hidden></a><a data-footer-whatsapp target="_blank" rel="noopener noreferrer" hidden>WhatsApp</a></div>
        <a class="footer-top-link" href="#top">للأعلى <span aria-hidden="true">↑</span></a>
      </div><div class="container footer-bottom"><span>© <span id="current-year"></span> أبو عمار Products</span><span>الأسعار والتوفر حسب بيانات المتجر</span></div></footer><div class="toast-message" role="status" aria-live="polite" hidden></div>`;
  }

  function updateContactLinks(settings) {
    const facebook = document.querySelector("[data-footer-facebook]");
    const phone = document.querySelector("[data-footer-phone]");
    const whatsapp = document.querySelector("[data-footer-whatsapp]");
    const facebookUrl = safeHttpsUrl(settings.facebookUrl);
    const phoneNumber = normalizedPhone(settings.phoneNumber);
    const whatsappNumber = normalizedPhone(settings.whatsappNumber);
    if (facebook) facebook.hidden = !facebookUrl;
    if (phone) phone.hidden = !phoneNumber;
    if (whatsapp) whatsapp.hidden = !whatsappNumber;
    if (facebook && facebookUrl) { facebook.href = facebookUrl; facebook.hidden = false; }
    if (phone && phoneNumber) {
      phone.href = `tel:${phoneNumber}`;
      phone.textContent = `اتصل: ${phoneNumber}`;
      phone.hidden = false;
    }
    if (whatsapp && whatsappNumber) { whatsapp.href = `https://wa.me/${whatsappNumber}`; whatsapp.hidden = false; }
  }

  async function renderOfferStrip() {
    const track = document.querySelector("#offer-track");
    if (!track) return;
    let offers;
    try { offers = await store.getOffers(false); }
    catch { track.innerHTML = '<p class="offers-empty">تعذر تحميل العروض حاليًا.</p>'; return; }
    track.innerHTML = offers.length ? offers.map((offer) => `<article class="offer-card">
      <div class="offer-card-image">${getImageMarkup(offer.image, offer.title, "offer-image")}</div>
      <div class="offer-card-copy"><h2>${escapeHtml(offer.title)}</h2>${offer.description ? `<p>${escapeHtml(offer.description)}</p>` : ""}${offer.price !== null ? `<strong>${formatPrice(offer.price)}</strong>` : ""}</div>
    </article>`).join("") : `<p class="offers-empty">لا توجد عروض نشطة حاليًا.</p>`;
    const ribbon = track.closest(".offers-ribbon");
    ribbon?.querySelectorAll("[data-offer-scroll]").forEach((button) => { button.onclick = () => {
      const direction = global.getComputedStyle(track).direction === "rtl" ? -1 : 1;
      track.scrollBy({ left: direction * (button.dataset.direction === "next" ? 1 : -1) * Math.max(track.clientWidth * 0.78, 220), behavior: "smooth" });
    }; });
  }

  function applyTheme(theme) {
    const selectedTheme = theme === "dark" ? "dark" : "light";
    document.body.dataset.theme = selectedTheme;
    const button = document.querySelector("[data-theme-toggle]");
    if (button) {
      button.setAttribute("aria-pressed", String(selectedTheme === "dark"));
      button.setAttribute("aria-label", selectedTheme === "dark" ? "تفعيل الوضع الفاتح" : "تفعيل الوضع الداكن");
      const label = button.querySelector(".theme-label");
      if (label) label.textContent = selectedTheme === "dark" ? "الوضع الفاتح" : "الوضع الداكن";
      button.querySelector("[aria-hidden]").textContent = selectedTheme === "dark" ? "☼" : "◐";
    }
    try { global.localStorage.setItem(themeKey, selectedTheme); } catch { /* Theme remains active for this page. */ }
  }

  async function updateCartBadge() {
    const cart = await store.getCart();
    const count = cart.length;
    const link = document.querySelector(".cart-preview");
    const badge = document.querySelector(".cart-count");
    if (badge) badge.textContent = String(count);
    if (link) link.setAttribute("aria-label", `السلة، ${count} منتجات`);
  }

  function showToast(message) {
    const toast = document.querySelector(".toast-message");
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    global.clearTimeout(showToast.timer);
    showToast.timer = global.setTimeout(() => { toast.hidden = true; }, 2400);
  }

  function filterPublicProducts(products, categories, query = "") {
    const activeIds = new Set(categories.map((category) => category.id));
    const normalized = query.trim().toLocaleLowerCase();
    return products.filter((product) => product.available && !product.isDemo && activeIds.has(product.categoryId) &&
      (!normalized || product.name.toLocaleLowerCase().includes(normalized)));
  }

  async function renderSearchResults(query) {
    const request = ++searchRequest;
    const panel = document.querySelector("#search-results");
    const input = document.querySelector("#global-search");
    if (!panel || !input) return;
    if (!query.trim()) {
      panel.hidden = true;
      input.setAttribute("aria-expanded", "false");
      return;
    }
    const [categories, products] = await Promise.all([store.getCategories(), store.getProducts()]);
    if (request !== searchRequest || input.value !== query) return;
    const categoryMap = new Map(categories.map((category) => [category.id, category]));
    const results = filterPublicProducts(products, categories, query).slice(0, 8);
    panel.innerHTML = results.length ? results.map((product, index) => {
      const category = categoryMap.get(product.categoryId);
      return `<div class="search-result" role="option" aria-selected="false">
        <a class="search-result-main" href="product.html?id=${encodeURIComponent(product.id)}"><span class="search-result-image">${getImageMarkup(product.image, product.name)}</span><span class="search-result-copy"><strong>${escapeHtml(product.name)}${product.brand === "abu-ammar" ? ' <small class="brand-product-badge">أبو عمار</small>' : ""}${product.isDemo ? ' <small class="demo-inline">تجريبي</small>' : ""}</strong><small>${escapeHtml(category?.name || "")}</small></span><span class="search-result-price">${formatPrice(product.price)}</span></a>
        ${product.saleType === "piece" && hasPrice(product) ? `<button type="button" class="search-add-button" data-action="add-cart" data-product-id="${escapeHtml(product.id)}" aria-label="أضف ${escapeHtml(product.name)} إلى السلة">＋</button>` : `<a class="search-add-button search-detail-link" href="product.html?id=${encodeURIComponent(product.id)}" aria-label="تفاصيل ${escapeHtml(product.name)}">عرض</a>`}
      </div>`;
    }).join("") : `<p class="search-empty">لا توجد منتجات متاحة تطابق البحث في جميع الأقسام.</p>`;
    panel.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function renderHomeShell() {
    return `<section class="hero-section" id="home"><div class="container hero-grid">
        <div class="hero-copy"><p class="eyebrow"><span aria-hidden="true">✳</span> من يومك إلى بيتك</p><h1>كل اللي يحتاجه بيتك، <em>أقرب وأسهل.</em></h1><p class="hero-description">مكان واحد يجمع أساسيات يومك، بتجربة مرتبة وواضحة تخليك تختار براحة.</p><div class="hero-actions"><a class="button button-primary" href="#categories">استكشف الأقسام <span aria-hidden="true">←</span></a><a class="text-link" href="#featured-products">تصفح المنتجات <span aria-hidden="true">↙</span></a></div><div class="hero-note"><span class="note-check" aria-hidden="true">✓</span><span>اختيارات يومية تليق ببيتك</span></div></div>
        <div class="hero-art" role="img" aria-label="شعار أبو عمار Products"><div class="art-orbit orbit-one"></div><div class="art-orbit orbit-two"></div><span class="art-spark spark-one" aria-hidden="true">✳</span><span class="art-spark spark-two" aria-hidden="true">✦</span><div class="art-caption caption-top"><span class="caption-icon" aria-hidden="true">♡</span><span><b>على ذوق البيت</b><small>تفاصيل يومية ألطف</small></span></div><div class="hero-brand-mark"><img src="assets/brand/abu-ammar-logo.svg" alt="شعار أبو عمار Products"></div><div class="art-caption caption-bottom"><span class="caption-icon leaf-icon" aria-hidden="true">✿</span><span><b>اختيار بعناية</b><small>لأيام أجمل في البيت</small></span></div></div>
      </div><a class="scroll-cue" href="#categories"><span></span> اكتشف أكثر</a></section>
      <section class="categories-section section-space" id="categories"><div class="container"><div class="section-heading"><div><p class="eyebrow">كل شيء بمكانه</p><h2>أقسام تخلي مشوارك <em>أبسط</em></h2></div><p class="section-intro">استكشف الأقسام ورتّب احتياجاتك بسهولة.</p></div><div class="category-grid" id="home-category-grid"></div></div></section>
      <section class="featured-section section-space" id="featured-products"><div class="container"><div class="section-heading"><div><p class="eyebrow">اختيارات المتجر</p><h2>منتجات <em>متاحة</em></h2></div><a class="text-link" href="#categories">جميع الأقسام <span aria-hidden="true">←</span></a></div><div class="product-grid" id="featured-product-grid"></div></div></section>
      <section class="brand-featured-section section-space" id="abu-ammar-products"><div class="container"><div class="section-heading"><div><p class="eyebrow">علامة أبو عمار</p><h2>منتجات ألبان <em>أبو عمار</em></h2></div><a class="text-link" href="category.html?brand=abu-ammar">عرض المجموعة <span aria-hidden="true">←</span></a></div><div class="product-grid" id="abu-ammar-product-grid"></div></div></section>
      <section class="values-section section-space"><div class="container values-grid"><div class="values-heading"><p class="eyebrow">تجربة تهمّنا</p><h2>تفاصيل صغيرة، <em>فرق كبير.</em></h2></div><article class="value-item"><span class="value-icon" aria-hidden="true">⌖</span><div><h3>قريب من يومك</h3><p>فكرة المتجر أن تكون احتياجاتك اليومية أقرب إليك.</p></div></article><article class="value-item"><span class="value-icon" aria-hidden="true">☼</span><div><h3>تجربة واضحة</h3><p>تصميم مرتب يساعدك تستكشف الأقسام براحة.</p></div></article><article class="value-item"><span class="value-icon" aria-hidden="true">♡</span><div><h3>اهتمام بالبيت</h3><p>كل تفصيلة في التجربة تبدأ من احتياج البيت.</p></div></article></div></section>`;
  }

  async function renderHome() {
    const root = document.querySelector("#page-content");
    if (!root) return;
    root.innerHTML = renderHomeShell();
    for (const selector of ["#home-category-grid", "#featured-product-grid", "#abu-ammar-product-grid"]) {
      const grid = document.querySelector(selector);
      if (grid) grid.innerHTML = '<p class="section-intro" role="status">جارٍ تحميل الكتالوج…</p>';
    }
    const [categories, products] = await Promise.all([store.getCategories(), store.getProducts()]);
    const grid = document.querySelector("#home-category-grid");
    if (grid) grid.innerHTML = categories.length ? categories.map(categoryCard).join("") : `<div class="empty-state"><h3>لا توجد أقسام ظاهرة حاليًا</h3><p>يمكن لصاحب المتجر تفعيل الأقسام في كتالوج المتجر.</p></div>`;
    const categoryMap = new Map(categories.map((category) => [category.id, category]));
    const available = filterPublicProducts(products, categories).slice(0, 4);
    const productsRoot = document.querySelector("#featured-product-grid");
    if (productsRoot) productsRoot.innerHTML = available.length ? available.map((product) => getProductCard(product, categoryMap.get(product.categoryId))).join("") : `<div class="empty-state"><h3>لا توجد منتجات متاحة</h3><p>ستظهر هنا المنتجات التي يضيفها صاحب المتجر ويجعلها متاحة.</p></div>`;
    const brandRoot = document.querySelector("#abu-ammar-product-grid");
    const brandedProducts = filterPublicProducts(products, categories).filter((product) => product.brand === "abu-ammar");
    if (brandRoot) brandRoot.innerHTML = brandedProducts.length ? brandedProducts.map((product) => getProductCard(product, categoryMap.get(product.categoryId))).join("") : `<div class="empty-state"><h3>لا توجد منتجات نشطة في مجموعة أبو عمار الآن</h3><p>ستظهر المنتجات التي يضيفها صاحب المتجر ويتيحها.</p></div>`;
  }

  async function renderCategory() {
    const root = document.querySelector("#page-content");
    const parameters = new URLSearchParams(global.location.search);
    const id = parameters.get("id");
    const [categories, products] = await Promise.all([store.getCategories(), store.getProducts()]);
    if (root && parameters.get("brand") === "abu-ammar") {
      const categoryMap = new Map(categories.map((category) => [category.id, category]));
      const branded = filterPublicProducts(products, categories).filter((product) => product.brand === "abu-ammar");
      document.title = "منتجات أبو عمار | أبو عمار Products";
      root.innerHTML = `<section class="container page-section category-page"><nav class="breadcrumbs" aria-label="مسار الصفحة"><a href="index.html">الرئيسية</a><span aria-hidden="true">/</span><span>منتجات أبو عمار</span></nav><div class="category-page-heading"><div><p class="eyebrow">علامة أبو عمار</p><h1>منتجات ألبان أبو عمار</h1><p>المنتجات المتاحة من علامة أبو عمار.</p></div></div><div class="product-grid">${branded.length ? branded.map((product) => getProductCard(product, categoryMap.get(product.categoryId))).join("") : '<div class="empty-state"><h2>لا توجد منتجات متاحة حاليًا</h2></div>'}</div></section>`;
      return;
    }
    const category = categories.find((item) => item.id === id);
    if (!root) return;
    if (!category) {
      root.innerHTML = `<section class="container page-section"><div class="empty-state"><p class="eyebrow">القسم غير متاح</p><h1>لم نعثر على هذا القسم</h1><p>قد يكون مخفيًا أو لم يعد موجودًا.</p><a class="button button-primary" href="index.html#categories">العودة إلى الأقسام</a></div></section>`;
      document.title = "القسم غير موجود | أبو عمار Products";
      return;
    }
    document.title = `${category.name} | أبو عمار Products`;
    const categoryProducts = filterPublicProducts(products, categories).filter((product) => product.categoryId === category.id);
    root.innerHTML = `<section class="container page-section category-page"><nav class="breadcrumbs" aria-label="مسار الصفحة"><a href="index.html">الرئيسية</a><span aria-hidden="true">/</span><span>${escapeHtml(category.name)}</span></nav><div class="category-page-heading"><div><p class="eyebrow">تصفح القسم</p><h1>${escapeHtml(category.name)}</h1><p>المنتجات المتاحة في هذا القسم.</p></div><span class="category-hero-art">${categoryArtwork(category)}</span></div>${category.tags?.length ? `<div class="category-tags" aria-label="تصنيفات القسم">${category.tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>` : ""}<div class="section-heading category-products-heading"><div><p class="eyebrow">كتالوج القسم</p><h2>المنتجات <em>المتاحة</em></h2></div></div><div class="product-grid">${categoryProducts.length ? categoryProducts.map((product) => getProductCard(product, category)).join("") : `<div class="empty-state"><h3>لا توجد منتجات متاحة في هذا القسم بعد</h3><p>لن نعرض أسعارًا أو منتجات قبل إضافتها في كتالوج المتجر.</p></div>`}</div></section>`;
  }

  async function renderProduct() {
    const root = document.querySelector("#page-content");
    const id = new URLSearchParams(global.location.search).get("id");
    const product = await store.getProduct(id);
    const categories = await store.getCategories();
    const category = product ? categories.find((item) => item.id === product.categoryId) : null;
    if (!root) return;
    if (!product || !product.available || product.isDemo || !category) {
      root.innerHTML = `<section class="container page-section"><div class="empty-state"><p class="eyebrow">المنتج غير متاح</p><h1>لم نعثر على هذا المنتج</h1><p>قد يكون غير متاح حاليًا أو لم يعد موجودًا.</p><a class="button button-primary" href="index.html#featured-products">العودة إلى المنتجات</a></div></section>`;
      document.title = "المنتج غير موجود | أبو عمار Products";
      return;
    }
    document.title = `${product.name} | أبو عمار Products`;
    root.innerHTML = `<section class="container page-section product-detail-page"><nav class="breadcrumbs" aria-label="مسار الصفحة"><a href="index.html">الرئيسية</a><span aria-hidden="true">/</span><a href="category.html?id=${encodeURIComponent(category.id)}">${escapeHtml(category.name)}</a><span aria-hidden="true">/</span><span>${escapeHtml(product.name)}</span></nav><article class="product-detail">${getProductGallery(product)}<div class="product-detail-copy"><a class="product-category-link" href="category.html?id=${encodeURIComponent(category.id)}">${escapeHtml(category.name)}</a>${product.brand === "abu-ammar" ? '<span class="brand-product-badge detail-brand-badge">أبو عمار Products</span>' : ""}<h1>${escapeHtml(product.name)}</h1>${product.isDemo ? '<p class="demo-notice">هذه بيانات تجريبية للمنتج والسعر، وليست بيانات متجر حقيقية.</p>' : ""}<p class="product-detail-price">${formatPrice(product.price)} <small>${escapeHtml(unitPriceLabel(product))}</small></p><p class="product-availability"><span aria-hidden="true">●</span> ${product.available ? "متاح حاليًا" : "غير متاح حاليًا"}</p>${getPurchaseControls(product)}</div></article></section>`;
    const purchaseForm = root.querySelector("[data-purchase-form][data-sale-type='weight']");
    if (purchaseForm) updateWeightEstimate(purchaseForm);
  }

  async function loadCartSnapshot() {
    const [cart, products, categories, settings] = await Promise.all([store.getCart(), store.getProducts(), store.getCategories(), store.getSettings()]);
    const productMap = new Map(products.map((product) => [product.id, product]));
    const categoryMap = new Map(categories.map((category) => [category.id, category]));
    const lines = cart.map((line) => ({ ...line, product: productMap.get(line.productId) }))
      .filter((line) => line.product);
    const containsDemo = lines.some((line) => line.product.isDemo);
    const subtotal = Math.round(lines.reduce((sum, line) => sum + (purchase.lineTotal(line.product, line.quantity) ?? 0), 0) * 100) / 100;
    const validForOrder = lines.length > 0 && lines.length === cart.length && lines.every((line) =>
      !line.product.isDemo && line.product.available && hasPrice(line.product) && (!line.saleType || line.saleType === line.product.saleType) && purchase.validQuantity(line.product, line.quantity) && categoryMap.get(line.product.categoryId)?.active);
    const whatsappNumber = normalizedPhone(settings.whatsappNumber);
    return { cart, lines, categoryMap, subtotal, containsDemo, whatsappNumber, validForOrder };
  }

  async function renderCart() {
    const root = document.querySelector("#page-content");
    if (!root) return;
    const { cart, lines, categoryMap, subtotal, containsDemo, whatsappNumber, validForOrder } = await loadCartSnapshot();
      root.innerHTML = `<section class="container page-section cart-page"><nav class="breadcrumbs" aria-label="مسار الصفحة"><a href="index.html">الرئيسية</a><span aria-hidden="true">/</span><span>السلة</span></nav><div class="section-heading"><div><p class="eyebrow">اختياراتك</p><h1>سلة <em>المشتريات</em></h1></div></div>${containsDemo ? '<div class="demo-notice cart-demo-notice">تحتوي السلة على بيانات تجريبية. احذفها قبل تجهيز طلب حقيقي.</div>' : ""}<div class="cart-layout"><div class="cart-lines">${lines.length ? lines.map((line) => {
      const product = line.product;
      const lineId = line.id || line.productId;
      const quantityLabel = product.saleType === "weight" ? formatWeight(line.quantity) : product.saleType === "liter" ? `${formatQuantity(line.quantity)} لتر` : `${line.quantity} ${escapeHtml(product.unit || "قطعة")}`;
      const unitLabel = product.saleType === "weight" ? `${formatPrice(product.price)} للكيلو` : product.saleType === "liter" ? `${formatPrice(product.price)} للتر` : `${formatPrice(product.price)} للقطعة`;
      const inputStep = product.saleType === "weight" ? Math.max(1, Number(product.weightStepGrams) || 50) : product.saleType === "liter" ? Math.max(0.01, Number(product.amountStep) || 0.25) : 1;
      const inputMinimum = product.saleType === "weight" ? purchase.weightRules(product).minimum : inputStep;
      return `<article class="cart-line"><div class="cart-line-media">${getImageMarkup(product.image, product.name)}</div><div class="cart-line-copy"><a class="product-category-link" href="category.html?id=${encodeURIComponent(product.categoryId)}">${escapeHtml(categoryMap.get(product.categoryId)?.name || "قسم مخفي")}</a><h2><a href="product.html?id=${encodeURIComponent(product.id)}">${escapeHtml(product.name)}</a>${product.brand === "abu-ammar" ? '<span class="brand-product-badge">أبو عمار</span>' : ""}${product.isDemo ? '<span class="demo-inline">تجريبي</span>' : ""}</h2><p>${unitLabel}</p><p class="cart-line-quantity-summary">الكمية المختارة: ${quantityLabel}</p>${product.available && categoryMap.get(product.categoryId)?.active && hasPrice(product) ? "" : '<p class="unavailable-copy">السعر غير محدد أو المنتج غير متاح</p>'}</div><label class="quantity-control"><span>${product.saleType === "weight" ? "الوزن بالجرام" : product.saleType === "liter" ? "الكمية باللتر" : "الكمية"}</span><input type="number" min="${inputMinimum}" step="${inputStep}" value="${Number(line.quantity) || inputMinimum}" data-cart-quantity="${escapeHtml(lineId)}" aria-label="كمية ${escapeHtml(product.name)}" /></label><strong class="cart-line-total">${hasPrice(product) ? formatPrice(amountForLine(product, line)) : "السعر غير محدد"}</strong><button class="remove-cart-item" type="button" data-action="remove-cart" data-product-id="${escapeHtml(lineId)}">حذف</button></article>`;
      }).join("") : `<div class="empty-state"><h2>سلتك فارغة الآن</h2><p>أضف المنتجات المتاحة من الكتالوج لتظهر هنا.</p><a class="button button-primary" href="index.html#featured-products">استكشف المنتجات</a></div>`}</div>${lines.length ? `<aside class="cart-summary"><h2>ملخص الطلب</h2><div><span>عدد الأصناف</span><strong>${lines.length}</strong></div><div class="cart-total"><span>الإجمالي المبدئي</span><strong>${formatPrice(subtotal)}</strong></div><form class="order-customer-form" id="order-customer-form"><label>اسم العميل<input name="name" autocomplete="name" required minlength="2" maxlength="80" /></label><label>رقم هاتف العميل<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required minlength="8" maxlength="20" /></label><label>ملاحظات للمتجر <span class="field-hint">اختياري</span><textarea name="notes" rows="3" maxlength="400"></textarea></label><p class="order-disclaimer">سيتم فتح رسالة WhatsApp لتأكيد الطلب مع المتجر. الطلب غير مسجّل في قاعدة البيانات، والسعر النهائي يؤكده المتجر.</p><button class="button button-primary whatsapp-button" type="submit" ${whatsappNumber && validForOrder ? "" : "disabled"}>إرسال الطلب عبر WhatsApp</button></form>${!whatsappNumber ? '<p class="admin-help">رقم WhatsApp للمتجر غير مضبوط.</p>' : !validForOrder ? '<p class="admin-help">احذف البيانات التجريبية أو راجع حالة المنتجات قبل إرسال الطلب.</p>' : ""}<button class="clear-cart-button" type="button" data-action="clear-cart">إفراغ السلة</button></aside>` : ""}</div></section>`;
    if (cart.length > lines.length) {
      root.querySelector(".cart-lines")?.insertAdjacentHTML("afterbegin", '<p class="price-pending-notice">بعض المنتجات في السلة لم تعد موجودة. أفرغ السلة أو راجع اختياراتك قبل الطلب.</p>');
      if (!lines.length) root.querySelector(".cart-lines")?.insertAdjacentHTML("beforeend", '<button class="clear-cart-button" type="button" data-action="clear-cart">إفراغ السلة</button>');
    }
  }

  async function openWhatsAppOrder(form) {
    if (orderOpenInProgress) return;
    orderOpenInProgress = true;
    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = true;
    try {
      const customer = purchase.normalizeCustomer(Object.fromEntries(new FormData(form).entries()));
      if (!customer) {
        showToast("اكتب الاسم ورقم هاتف صحيحين، واجعل الملاحظات أقل من 400 حرف.");
        orderOpenInProgress = false;
        if (submitButton) submitButton.disabled = false;
        return;
      }
      const [cart, products, categories, settings] = await Promise.all([store.getCart(), store.getProducts(), store.getCategories(), store.getSettings()]);
      const productMap = new Map(products.map((product) => [product.id, product]));
      const categoryMap = new Map(categories.map((category) => [category.id, category]));
      const lines = cart.map((line) => ({ ...line, product: productMap.get(line.productId) })).filter((line) => line.product);
      const validForOrder = lines.length > 0 && lines.length === cart.length && lines.every((line) =>
        !line.product.isDemo && line.product.available && hasPrice(line.product) && (!line.saleType || line.saleType === line.product.saleType) &&
        purchase.validQuantity(line.product, line.quantity) && categoryMap.get(line.product.categoryId)?.active);
      const whatsappNumber = normalizedPhone(settings.whatsappNumber);
      const order = purchase.orderMessage(lines, {
        price: (value) => `${formatPrice(value)} جنيه`, weight: formatWeight, quantity: formatQuantity,
      }, customer);
      if (!whatsappNumber || !validForOrder || !order) {
        showToast(!whatsappNumber ? "رقم WhatsApp للمتجر غير مضبوط." : "راجع توفر المنتجات وأسعارها وكمياتها قبل إرسال الطلب.");
        orderOpenInProgress = false;
        if (submitButton) submitButton.disabled = false;
        return;
      }
      global.location.assign(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(order.message)}`);
    } catch {
      showToast("تعذر تجهيز الطلب. حاول مرة أخرى.");
      orderOpenInProgress = false;
      if (submitButton) submitButton.disabled = false;
    }
  }

  async function renderCurrentPage() {
    const root = document.querySelector("#page-content");
    root?.setAttribute("aria-busy", "true");
    try {
      if (pageName === "home") return await renderHome();
      if (pageName === "category") return await renderCategory();
      if (pageName === "product") return await renderProduct();
      if (pageName === "cart") return await renderCart();
    } catch (error) {
      if (root) root.innerHTML = `<section class="container page-section"><div class="empty-state"><h1>تعذر تحميل الكتالوج</h1><p>${escapeHtml(error.message || "حاول مرة أخرى.")}</p><button class="button button-primary" type="button" data-action="retry-data">إعادة المحاولة</button></div></section>`;
    } finally {
      root?.setAttribute("aria-busy", "false");
    }
  }

  async function initialize() {
    const header = document.querySelector("#site-header");
    const footer = document.querySelector("#site-footer");
    if (header) header.innerHTML = getHeaderMarkup();
    if (footer) footer.innerHTML = getFooterMarkup();
    let savedTheme = "light";
    try { savedTheme = global.localStorage.getItem(themeKey) || "light"; } catch { /* Use the light theme. */ }
    applyTheme(savedTheme);
    const year = document.querySelector("#current-year");
    if (year) year.textContent = String(new Date().getFullYear());
    const root = document.querySelector("#page-content");
    if (global.StorefrontConfig?.dataSource !== "cloudflare" && !isLocalPreviewHost()) {
      if (root) root.innerHTML = '<section class="container page-section"><div class="empty-state"><h1>المتجر غير مهيأ للإطلاق</h1><p>بيانات المعاينة متاحة على الجهاز المحلي فقط. استخدم إعداد Supabase المعتمد قبل عرض الكتالوج للعملاء.</p></div></section>';
      return;
    }
    if (root) root.innerHTML = '<section class="container page-section"><p role="status">جارٍ تحميل الكتالوج…</p></section>';
    const contentReady = Promise.allSettled([
      renderOfferStrip(),
      store.getSettings().then(updateContactLinks),
      renderCurrentPage(),
      updateCartBadge(),
    ]);

    const menuToggle = document.querySelector(".menu-toggle");
    const navigation = document.querySelector(".primary-navigation");
    if (menuToggle && navigation) {
      menuToggle.addEventListener("click", () => {
        const open = menuToggle.getAttribute("aria-expanded") !== "true";
        menuToggle.setAttribute("aria-expanded", String(open));
        menuToggle.setAttribute("aria-label", open ? "إغلاق القائمة" : "فتح القائمة");
        navigation.classList.toggle("is-open", open);
      });
      navigation.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => {
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "فتح القائمة");
        navigation.classList.remove("is-open");
      }));
    }

    document.querySelector("[data-theme-toggle]")?.addEventListener("click", () => {
      applyTheme(document.body.dataset.theme === "dark" ? "light" : "dark");
    });

    const searchInput = document.querySelector("#global-search");
    searchInput?.addEventListener("input", (event) => {
      renderSearchResults(event.currentTarget.value).catch(() => {
        const panel = document.querySelector("#search-results");
        if (panel) { panel.innerHTML = '<p class="search-empty">تعذر تحميل نتائج البحث.</p>'; panel.hidden = false; }
      });
    });
    document.addEventListener("click", (event) => {
      const panel = document.querySelector("#search-results");
      const search = document.querySelector(".header-search");
      if (panel && search && !search.contains(event.target)) {
        panel.hidden = true;
        document.querySelector("#global-search")?.setAttribute("aria-expanded", "false");
      }
      const modeButton = event.target.closest("[data-weight-mode]");
      if (modeButton) {
        const form = modeButton.closest("[data-purchase-form]");
        if (form) {
          form.dataset.currentMode = modeButton.dataset.weightMode;
          form.querySelectorAll("[data-weight-mode]").forEach((button) => button.classList.toggle("is-selected", button === modeButton));
          form.querySelectorAll("[data-weight-panel]").forEach((panel) => { panel.hidden = panel.dataset.weightPanel !== form.dataset.currentMode; });
          updateWeightEstimate(form);
        }
      }
      const preset = event.target.closest("[data-weight-preset]");
      if (preset) {
        const form = preset.closest("[data-purchase-form]");
        if (form) {
          form.dataset.currentMode = "weight";
          form.querySelectorAll("[data-weight-mode]").forEach((button) => button.classList.toggle("is-selected", button.dataset.weightMode === "weight"));
          form.querySelectorAll("[data-weight-panel]").forEach((panel) => { panel.hidden = panel.dataset.weightPanel !== "weight"; });
          const input = form.querySelector("[data-weight-grams]");
          if (input) input.value = preset.dataset.weightPreset;
          updateWeightEstimate(form);
        }
      }
      const action = event.target.closest("[data-action]");
      if (action) handleAction(action);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        const panel = document.querySelector("#search-results");
        if (panel) panel.hidden = true;
        document.querySelector("#global-search")?.setAttribute("aria-expanded", "false");
        if (menuToggle && navigation) {
          menuToggle.setAttribute("aria-expanded", "false");
          navigation.classList.remove("is-open");
        }
      }
    });
    document.addEventListener("change", async (event) => {
      const input = event.target.closest("[data-cart-quantity]");
      if (input) {
        try {
          await store.setCartQuantity(input.dataset.cartQuantity, Number(input.value));
        } catch (error) {
          showToast(error.message || "الكمية غير صحيحة.");
        }
        await renderCart();
      }
    });
    document.addEventListener("submit", (event) => {
      const form = event.target.closest("#order-customer-form");
      if (!form) return;
      event.preventDefault();
      openWhatsAppOrder(form);
    });
    document.addEventListener("input", (event) => {
      const form = event.target.closest("[data-purchase-form][data-sale-type='weight']");
      if (form) updateWeightEstimate(form);
    });
    global.addEventListener("catalog:datachange", async () => {
      try { updateContactLinks(await store.getSettings()); } catch { /* Keep the current contact links. */ }
      await updateCartBadge();
      await renderOfferStrip();
      if (pageName !== "admin") await renderCurrentPage();
    });
    global.addEventListener("storage", async (event) => {
      if (event.key?.startsWith("supermarket-catalog.")) {
        try { updateContactLinks(await store.getSettings()); } catch { /* Keep the current contact links. */ }
        await updateCartBadge();
        await renderOfferStrip();
        if (pageName !== "admin") await renderCurrentPage();
      }
    });
    await contentReady;
  }

  async function handleAction(button) {
    if (pendingActions.has(button) || button.disabled) return;
    pendingActions.add(button);
    button.disabled = true;
    const action = button.dataset.action;
    try {
      if (action === "retry-data") {
        await renderCurrentPage();
        await renderOfferStrip();
      } else if (action === "add-cart") {
        await store.addToCart(button.dataset.productId);
        showToast("أضيف المنتج إلى السلة.");
      } else if (action === "add-selected-cart") {
        const form = button.closest("[data-purchase-form]");
        const productId = form?.dataset.productId;
        if (!form || !productId) throw new Error("تعذر قراءة الكمية المحددة.");
        const quantity = form.dataset.saleType === "weight" ? normalizedWeight(form) : Number(form.querySelector("[data-product-quantity]")?.value);
        if (quantity === null) throw new Error("أدخل كمية توافق الحد الأدنى ودقة البيع.");
        await store.addToCart(productId, { quantity });
        showToast("أضيف المنتج بالكمية المختارة إلى السلة.");
      } else if (action === "remove-cart") {
        await store.removeFromCart(button.dataset.productId);
        await renderCart();
        showToast("حُذف المنتج من السلة.");
      } else if (action === "clear-cart") {
        await store.clearCart();
        await renderCart();
        showToast("أُفرغت السلة.");
      }
    } catch (error) {
      showToast(error.message || "تعذر تنفيذ هذا الإجراء.");
    } finally {
      pendingActions.delete(button);
      if (button.isConnected) button.disabled = false;
    }
  }

  document.addEventListener("DOMContentLoaded", initialize, { once: true });
})(window);
