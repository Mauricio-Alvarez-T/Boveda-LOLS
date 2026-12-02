-- =============================================
-- 168 — Transferencias: borrar la columna transportista_id
-- =============================================
-- Segunda mitad del retiro de «Despachar» (mig 167, dueño 2026-12-02). Solo despachar() llenaba
-- transportista_id y desde el 2026-04-14 nadie lo usaba: en prod ninguna transferencia la tiene.
-- El código ya no la lee (quién despachó = despachado_por, que llenan push directo y orden de
-- gerencia), así que se borra junto con su FK a usuarios.
--
-- Va en su PROPIO release, después del código que dejó de leerla: si hubiera que volver atrás el
-- código, la columna todavía existe.
--
-- Idempotente: cada paso mira information_schema antes de actuar.
--   1. Respaldo: si alguna fila tuviera transportista_id y no despachado_por, se copia (no se pierde
--      quién despachó). En prod no hay ninguna.
--   2. Se borra la FK sobre la columna, con el nombre que tenga en esta base (la mig 018 la llamó
--      fk_trf_transportista, pero se busca por columna).
--   3. Se borra la columna (DROP COLUMN IF EXISTS; su índice cae con ella).

SET @hay_col := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transferencias' AND COLUMN_NAME = 'transportista_id'
);
SET @sql := IF(@hay_col > 0,
    'UPDATE transferencias SET despachado_por = transportista_id WHERE despachado_por IS NULL AND transportista_id IS NOT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @fk := (
    SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transferencias' AND COLUMN_NAME = 'transportista_id'
      AND REFERENCED_TABLE_NAME IS NOT NULL
    LIMIT 1
);
SET @sql := IF(@fk IS NULL, 'SELECT 1', CONCAT('ALTER TABLE transferencias DROP FOREIGN KEY `', @fk, '`'));
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

ALTER TABLE transferencias DROP COLUMN IF EXISTS transportista_id;
