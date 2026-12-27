-- Seeder default untuk POS-Kasir UMKM (D1 SQLite)

INSERT OR IGNORE INTO categories (id, name) VALUES
  (1, 'Makanan'),
  (2, 'Minuman'),
  (3, 'Snack');

INSERT OR IGNORE INTO payment_methods (id, name, type, is_active, sort_order) VALUES
  (1, 'Tunai', 'cash', 1, 0),
  (2, 'QRIS', 'qris', 1, 1),
  (3, 'Transfer Bank', 'manual', 1, 2),
  (4, 'Debit / EDC', 'manual', 1, 3);

INSERT OR IGNORE INTO cancellation_reasons (id, reason, description, is_active) VALUES
  (1, 'Pelanggan Membatalkan', 'Pelanggan berubah pikiran sebelum diproses', 1),
  (2, 'Stok Habis', 'Bahan atau produk tidak tersedia', 1),
  (3, 'Salah Input Kasir', 'Kesalahan pencatatan pesanan oleh kasir', 1);

INSERT OR IGNORE INTO products (id, name, category_id, price, cost_price, stock) VALUES
  ('prod-001', 'Kopi Susu Gula Aren', 2, 18000, 7500, 100),
  ('prod-002', 'Americano Iced', 2, 15000, 5000, 100),
  ('prod-003', 'Nasi Goreng Spesial', 1, 25000, 12000, 50),
  ('prod-004', 'Roti Bakar Coklat Keju', 3, 16000, 7000, 40);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('branding', '{"storeName":"Warung Kopi Nusantara","storeAddress":"Jl. Merdeka No. 10","storePhone":"081234567890","receiptFooter":"Terima kasih sudah berkunjung!"}'),
  ('printer', '{"mode":"web_bluetooth","paperWidth":58}');
