import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker, { readCatalog } from '../src/worker.js';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0001_catalog.sql', import.meta.url), 'utf8'));
  return { sqlite, prepare: sql => ({ sql }), async batch(statements) {
    return statements.map(({ sql }) => ({ results: sqlite.prepare(sql).all() }));
  } };
}

test('initial catalog has categories and no invented products', async () => {
  const db = database();
  try {
    const data = await readCatalog(db);
    assert.equal(data.categories.length, 6);
    assert.equal(data.products.length, 0);
    assert.equal(data.offers.length, 0);
    assert.deepEqual(data.categories[0].tags.slice(0, 2), ['اللبن المبستر', 'الزبادي']);
    assert.equal(data.settings.whatsappNumber, '');
  } finally { db.sqlite.close(); }
});

test('catalog includes available products in active categories', async () => {
  const db = database();
  try {
    db.sqlite.exec("INSERT INTO products (id,category_id,name,price,available) VALUES ('test','dairy','اختبار',12.5,1),('hidden','dairy','مخفي',2,0)");
    const response = await worker.fetch(new Request('https://example.test/api/catalog'), { DB: db });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.products.length, 1);
    assert.equal(data.products[0].categoryId, 'dairy');
    assert.equal(data.products[0].price, 12.5);
  } finally { db.sqlite.close(); }
});

test('catalog reports a database failure', async () => {
  const response = await worker.fetch(new Request('https://example.test/api/catalog'), { DB: null });
  assert.equal(response.status, 503);
});
