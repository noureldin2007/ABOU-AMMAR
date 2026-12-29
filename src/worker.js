function list(value) {
  try { const parsed = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed : []; }
  catch { return []; }
}

export async function readCatalog(db) {
  const results = await db.batch([
    db.prepare('SELECT * FROM categories WHERE active = 1 ORDER BY sort_order, name'),
    db.prepare('SELECT p.* FROM products p JOIN categories c ON c.id = p.category_id WHERE p.available = 1 AND c.active = 1 ORDER BY p.name'),
    db.prepare('SELECT * FROM offers WHERE active = 1 ORDER BY title'),
    db.prepare('SELECT * FROM store_settings WHERE id = 1'),
  ]);
  const [categories, products, offers, settings] = results.map(result => result.results || []);
  return {
    categories: categories.map(c => ({ id: c.id, name: c.name, image: c.image, active: !!c.active, order: c.sort_order, tags: list(c.tags) })),
    products: products.map(p => ({ id: p.id, categoryId: p.category_id, name: p.name, price: p.price, unit: p.unit, saleType: p.sale_type, image: p.image, additionalImages: list(p.additional_images), brand: p.brand, available: !!p.available, isDemo: false, minimumWeightGrams: p.minimum_weight_grams, weightStepGrams: p.weight_step_grams, amountStep: p.amount_step })),
    offers: offers.map(o => ({ id: o.id, title: o.title, description: o.description, price: o.price, image: o.image, active: !!o.active, startsAt: o.starts_at, endsAt: o.ends_at })),
    settings: { whatsappNumber: settings[0]?.whatsapp_number || '', phoneNumber: settings[0]?.phone_number || '', facebookUrl: settings[0]?.facebook_url || '' },
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/catalog' && request.method === 'GET') {
      try { return Response.json(await readCatalog(env.DB), { headers: { 'Cache-Control': 'no-store' } }); }
      catch { return Response.json({ error: 'تعذر تحميل الكتالوج حاليًا' }, { status: 503 }); }
    }
    return new Response('Not found', { status: 404 });
  },
};
