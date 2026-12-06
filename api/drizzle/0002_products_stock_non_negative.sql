DROP TRIGGER IF EXISTS `trg_products_stock_non_negative_update`;--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_products_stock_non_negative_update` BEFORE UPDATE OF `stock` ON `products` WHEN NEW.`stock` < 0 AND NEW.`stock` < OLD.`stock` BEGIN SELECT RAISE(ABORT, 'insufficient stock'); END;--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_products_stock_non_negative_insert` BEFORE INSERT ON `products` WHEN NEW.`stock` < 0 BEGIN SELECT RAISE(ABORT, 'insufficient stock'); END;
