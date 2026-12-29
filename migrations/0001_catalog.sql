CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  image TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  tags TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id),
  name TEXT NOT NULL,
  price REAL,
  unit TEXT NOT NULL DEFAULT 'قطعة',
  sale_type TEXT NOT NULL DEFAULT 'piece',
  image TEXT NOT NULL DEFAULT '',
  additional_images TEXT NOT NULL DEFAULT '[]',
  brand TEXT NOT NULL DEFAULT '',
  available INTEGER NOT NULL DEFAULT 0,
  minimum_weight_grams INTEGER NOT NULL DEFAULT 50,
  weight_step_grams INTEGER NOT NULL DEFAULT 50,
  amount_step REAL NOT NULL DEFAULT 0.25
);
CREATE INDEX IF NOT EXISTS products_category ON products(category_id);
CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price REAL,
  image TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 0,
  starts_at TEXT NOT NULL DEFAULT '',
  ends_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS store_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  whatsapp_number TEXT NOT NULL DEFAULT '',
  phone_number TEXT NOT NULL DEFAULT '',
  facebook_url TEXT NOT NULL DEFAULT ''
);
INSERT OR IGNORE INTO store_settings (id) VALUES (1);
INSERT OR IGNORE INTO categories (id, name, sort_order, tags) VALUES
  ('dairy', 'الألبان', 1, '["اللبن المبستر","الزبادي","الرز بلبن","الزبدة","السمنة البلدي"]'),
  ('abu-ammar-dairy', 'منتجات ألبان أبو عمار', 2, '["اللبن السايب","الزبادي","السمنة البلدي","الرز بلبن","الزبدة البلدي","الجبن البلدي"]'),
  ('cheese-fridge', 'الجبن والثلاجة', 3, '["الجبن البيضاء","اللبن السايب","اللانشون","المربات السايبة"]'),
  ('canned-food', 'المعلبات', 4, '["التونة","المربى المعلبة","الفول الجاهز","الفاصوليا الجاهزة"]'),
  ('drinks', 'المشروبات', 5, '["النسكافيه","الشاي","القهوة","باقي المشروبات"]'),
  ('cleaning', 'المنظفات', 6, '["منظفات الملابس","منظفات الأطباق","منظفات الأرضيات","باقي منتجات التنظيف"]');
