-- 013 — Corrige duas falhas do esquema de midia, achadas pelo teste e2e da sessao 2

-- 1. `UNIQUE (sha256)` impedia a propria deduplicacao que ele deveria servir.
--
--    A intencao era "o mesmo arquivo ocupa espaco uma vez so". Mas `media_objects` tem
--    UMA LINHA POR ANEXO, nao por arquivo: se dois clientes mandam o mesmo print do
--    roteador, sao dois anexos, em duas conversas, com o mesmo conteudo. Com a coluna
--    unica, o segundo envio estourava violacao de chave.
--
--    O dedup de verdade acontece em `bucket_key`: as duas linhas apontam para o mesmo
--    objeto no MinIO. O indice continua existindo, sem a unicidade, porque a busca
--    "ja temos este conteudo?" e feita por ele.
ALTER TABLE media_objects DROP CONSTRAINT IF EXISTS media_objects_sha256_key;
CREATE INDEX IF NOT EXISTS media_objects_sha256 ON media_objects (sha256);

-- 2. Faltava estado para "recusado".
--
--    Arquivo cujo conteudo nao bate com o tipo declarado (um .exe renomeado para .png)
--    nao e `infected` — nao houve varredura, houve incompatibilidade. E apagar a linha
--    tambem nao serve: ela e a prova de que alguem tentou, e a aplicacao nem tem
--    permissao de DELETE (§4: exclusao logica, nada e apagado fisicamente).
ALTER TABLE media_objects DROP CONSTRAINT IF EXISTS media_objects_scan_status_check;
ALTER TABLE media_objects ADD CONSTRAINT media_objects_scan_status_check
  CHECK (scan_status IN ('pending', 'clean', 'infected', 'rejected'));

ALTER TABLE media_objects ADD COLUMN IF NOT EXISTS rejection_reason text;

COMMENT ON COLUMN media_objects.scan_status IS
  'pending -> aguardando pos-processamento; clean -> liberada; infected -> ameaca encontrada; rejected -> tipo declarado nao bate com o conteudo.';
