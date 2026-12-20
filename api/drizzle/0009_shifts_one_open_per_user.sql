-- #493: one open shift per user, enforced by the DB (start-shift check is read-then-insert).
-- Fails if a user already has 2+ open shifts. Check first (read-only):
--   SELECT user_id, COUNT(*) FROM shifts WHERE status = 'open' GROUP BY user_id HAVING COUNT(*) > 1;
-- Rows are deliberately not auto-closed here: closing a shift fixes expected_cash (money).
CREATE UNIQUE INDEX `uq_shifts_one_open_per_user` ON `shifts` (`user_id`) WHERE status = 'open';
