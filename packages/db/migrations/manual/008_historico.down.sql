DROP TRIGGER IF EXISTS raffles_historico ON raffles;
DROP TRIGGER IF EXISTS offers_historico ON offers;
DROP TRIGGER IF EXISTS tickets_historico ON tickets;
DROP TRIGGER IF EXISTS contracts_historico ON contracts;
DROP TABLE IF EXISTS raffles_history;
DROP TABLE IF EXISTS offers_history;
DROP TABLE IF EXISTS tickets_history;
DROP TABLE IF EXISTS contracts_history;
DROP FUNCTION IF EXISTS registrar_historico();
