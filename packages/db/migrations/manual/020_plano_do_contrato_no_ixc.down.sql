-- Desfaz a 020.

ALTER TABLE contracts DROP COLUMN IF EXISTS ixc_plan_name;
