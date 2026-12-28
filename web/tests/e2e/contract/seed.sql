-- Contract E2E seed (#249): users for the 3 roles + 2 products. Applied after
-- `api/scripts/seed.sql` (payment methods, cancellation reasons, categories).
-- Password for all three users: contract123 (better-auth scrypt hash, generated
-- with `hashPassword` from better-auth/crypto). Local/CI only, never production.
INSERT OR IGNORE INTO roles (id, name, permissions, is_system) VALUES
  ('role-admin', 'admin', '["product.read","product.create","product.update","product.delete","category.read","category.create","category.update","category.delete","customer.read","customer.create","customer.update","customer.delete","promotion.read","promotion.create","promotion.update","promotion.delete","user.read","user.create","user.update","user.delete","pos.use","data.read","order.cancel","order.refund","report.view","settings.manage","activity_log.view"]', 0),
  ('role-manager', 'manager', '["product.read","product.create","product.update","category.read","category.create","category.update","category.delete","customer.read","customer.create","customer.update","customer.delete","promotion.read","promotion.create","promotion.update","promotion.delete","user.read","pos.use","data.read","order.cancel","order.refund","report.view"]', 0),
  ('role-cashier', 'cashier', '["pos.use","data.read"]', 0);

INSERT OR IGNORE INTO user (id, name, email, email_verified, role_id, is_active, created_at, updated_at) VALUES
  ('contract-admin', 'Contract Admin', 'contract-admin@example.com', 1, 'role-admin', 1, CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000),
  ('contract-manager', 'Contract Manager', 'contract-manager@example.com', 1, 'role-manager', 1, CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000),
  ('contract-cashier', 'Contract Cashier', 'contract-cashier@example.com', 1, 'role-cashier', 1, CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);

INSERT OR IGNORE INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES
  ('acc-contract-admin', 'contract-admin', 'credential', 'contract-admin', 'e8520c60e41b4face19a04b38c4d545b:1eac8c73191b236eb430b60d784740c4beed53769bdfa105a6f6ae07f2f1de550bedde5be05d753b24c009e528306b47ee61505cced1e55e79cc02fa7643e569', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000),
  ('acc-contract-manager', 'contract-manager', 'credential', 'contract-manager', 'e8520c60e41b4face19a04b38c4d545b:1eac8c73191b236eb430b60d784740c4beed53769bdfa105a6f6ae07f2f1de550bedde5be05d753b24c009e528306b47ee61505cced1e55e79cc02fa7643e569', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000),
  ('acc-contract-cashier', 'contract-cashier', 'credential', 'contract-cashier', 'e8520c60e41b4face19a04b38c4d545b:1eac8c73191b236eb430b60d784740c4beed53769bdfa105a6f6ae07f2f1de550bedde5be05d753b24c009e528306b47ee61505cced1e55e79cc02fa7643e569', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);

INSERT OR IGNORE INTO products (id, name, category_id, price, cost_price, stock) VALUES
  ('contract-p1', 'E2E Kopi Susu', 2, 15000, 5000, 100),
  ('contract-p2', 'E2E Teh Manis', 2, 8000, 3000, 100);
