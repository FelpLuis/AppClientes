-- Desfaz a 017. O que foi excluido pelo painel VOLTA a aparecer: a coluna era a unica
-- coisa que escondia a linha.

ALTER TABLE referrals     DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE raffles       DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE partner_users DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE offers        DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE videos        DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE roles         DROP COLUMN IF EXISTS deleted_at;
