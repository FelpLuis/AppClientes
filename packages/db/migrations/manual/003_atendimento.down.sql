DROP FUNCTION IF EXISTS garantir_particoes_mensagens(integer);
DROP FUNCTION IF EXISTS criar_particao_mensagens(date);
DROP TABLE IF EXISTS media_objects;
DROP TABLE IF EXISTS messages;   -- derruba todas as particoes junto
DROP TABLE IF EXISTS tickets;
