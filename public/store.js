(function (global) {
  const cartKey = 'abu-ammar-cloudflare.cart.v1';
  let catalogPromise;
  function catalog() {
    if (!catalogPromise) catalogPromise = fetch('/api/catalog').then(response => {
      if (!response.ok) throw new Error('تعذر تحميل كتالوج المتجر. حاول مرة أخرى.');
      return response.json();
    }).catch(error => { catalogPromise = undefined; throw error; });
    return catalogPromise;
  }
  function getCart() {
    try { const value = JSON.parse(global.localStorage.getItem(cartKey) || '[]'); return Array.isArray(value) ? value : []; }
    catch { return []; }
  }
  function saveCart(lines) {
    global.localStorage.setItem(cartKey, JSON.stringify(lines));
    return lines;
  }
  async function addToCart(productId, selection = {}) {
    const product = (await catalog()).products.find(p => p.id === productId);
    const quantity = Number(selection.quantity ?? 1);
    if (!product || !product.available || !global.StorefrontPurchase.isPriced(product.price) || !global.StorefrontPurchase.validQuantity(product, quantity))
      throw new Error('المنتج أو الكمية غير متاحين للطلب.');
    const lines = getCart();
    const existing = lines.find(line => line.productId === productId && line.saleType === product.saleType);
    if (existing) {
      if (!global.StorefrontPurchase.validQuantity(product, Number(existing.quantity) + quantity)) throw new Error('الكمية غير صالحة.');
      existing.quantity = Number(existing.quantity) + quantity;
    } else lines.push({ id: productId, productId, quantity, saleType: product.saleType });
    return saveCart(lines);
  }
  async function setCartQuantity(id, quantity) {
    const lines = getCart();
    const line = lines.find(item => item.id === id || item.productId === id);
    if (!line) return lines;
    const product = (await catalog()).products.find(p => p.id === line.productId);
    if (!product || !global.StorefrontPurchase.validQuantity(product, quantity)) throw new Error('الكمية غير صالحة.');
    line.quantity = Number(quantity);
    return saveCart(lines);
  }
  global.StorefrontConfig = { dataSource: 'cloudflare' };
  global.StorefrontStore = Object.freeze({
    getCategories: async () => (await catalog()).categories,
    getCategory: async id => (await catalog()).categories.find(c => c.id === id) || null,
    getProducts: async () => (await catalog()).products,
    getProduct: async id => (await catalog()).products.find(p => p.id === id) || null,
    getOffers: async (includeInactive = true) => {
      const offers = (await catalog()).offers;
      if (includeInactive) return offers;
      const now = Date.now();
      return offers.filter(o => o.active && (!o.startsAt || Date.parse(o.startsAt.length === 10 ? o.startsAt + 'T00:00:00' : o.startsAt) <= now) &&
        (!o.endsAt || Date.parse(o.endsAt.length === 10 ? o.endsAt + 'T23:59:59' : o.endsAt) >= now));
    },
    getSettings: async () => (await catalog()).settings,
    getCart: async () => getCart(),
    addToCart, setCartQuantity,
    removeFromCart: async id => saveCart(getCart().filter(line => line.id !== id && line.productId !== id)),
    clearCart: async () => saveCart([]),
  });
})(window);
