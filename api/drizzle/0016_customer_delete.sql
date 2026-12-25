-- Customer delete (#646, part of #637): DELETE /customers/:id is gated by customer.delete. Every role in every workspace that holds customer.update
-- (the old delete button sat behind customer.write) gains customer.delete, so no existing role loses or silently gains anything else.
-- Output is the role's own keys plus customer.delete in canonical order (same as normalizePermissions); duplicates collapse, unknown keys are dropped.
-- super_admin is rewritten to the full list (same as 0015). Rows that already hold customer.delete, lack customer.update, or hold malformed / non-array JSON
-- are left unchanged, so re-running is a no-op. No row is deleted or rebuilt.
WITH canon(k, ord) AS (VALUES
    ('product.read',1),
    ('product.create',2),
    ('product.update',3),
    ('product.delete',4),
    ('category.read',5),
    ('category.create',6),
    ('category.update',7),
    ('category.delete',8),
    ('customer.read',9),
    ('customer.create',10),
    ('customer.update',11),
    ('customer.delete',12),
    ('promotion.read',13),
    ('promotion.create',14),
    ('promotion.update',15),
    ('promotion.delete',16),
    ('user.read',17),
    ('user.create',18),
    ('user.update',19),
    ('user.delete',20),
    ('pos.use',21),
    ('data.read',22),
    ('order.cancel',23),
    ('order.refund',24),
    ('report.view',25),
    ('role.manage',26),
    ('settings.manage',27),
    ('activity_log.view',28)
)
UPDATE `roles` SET `permissions` = (
  SELECT json_group_array(k) FROM (
    SELECT k FROM canon
    WHERE `roles`.`name` = 'super_admin'
      OR k = 'customer.delete'
      OR k IN (SELECT j.value FROM json_each(`roles`.`permissions`) j)
    ORDER BY ord
  )
)
WHERE CASE WHEN json_valid(`permissions`) THEN
  CASE WHEN json_type(`permissions`) = 'array' THEN
    (`name` = 'super_admin'
      OR (EXISTS (SELECT 1 FROM json_each(`roles`.`permissions`) j WHERE j.value = 'customer.update')
        AND NOT EXISTS (SELECT 1 FROM json_each(`roles`.`permissions`) j WHERE j.value = 'customer.delete')))
  ELSE 0 END
ELSE 0 END;
