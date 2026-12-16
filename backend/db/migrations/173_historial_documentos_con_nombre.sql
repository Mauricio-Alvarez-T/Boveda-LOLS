-- =============================================
-- 173 — Historial: los documentos dicen de quién son y qué documento es
-- =============================================
-- Mauricio 2026-12-16: el Historial de Actividad debe permitir identificar fácil cada registro. Las filas de
-- `modulo = 'documentos'` (emitir, descargar, imprimir, eliminar documentos; ~1.240 en producción, más de la mitad
-- del historial reciente) se guardaban SIN entidad: la lista no decía de quién era el documento y el detalle mostraba
-- «Trabajador: 640».
--
-- Desde esta fecha `log-config.js` resuelve la entidad de `documentos` al escribir. Esta migración completa con la
-- MISMA etiqueta las filas anteriores: «<nombres> <apellido paterno> · <tipo de documento>» (p. ej.
-- «JUAN PÉREZ · Finiquito (Bóveda)»; la persona primero para que no se corte en la lista), entidad_tipo = 'documento'.
-- Si cambia una expresión, cambiar la otra.
--
-- Solo llena `entidad_tipo` / `entidad_label` donde están vacías: no toca la acción, el detalle, la fecha ni quién lo
-- hizo. Idempotente: la segunda corrida no encuentra filas vacías. Una fila cuyo documento ya no existe queda igual.
-- Decisión del dueño (2026-12-16): completar las filas antiguas, no solo las nuevas.
--
-- Por qué la tabla temporal: `logs_actividad.item_id` es VARCHAR y en otros módulos trae textos ('obra_3', 'ventas').
-- Un `CAST(item_id AS UNSIGNED)` dentro del JOIN de un UPDATE puede evaluarse sobre esas filas antes del filtro y, en
-- modo estricto, el aviso «Truncated incorrect INTEGER value» se vuelve error. Acá el CAST va en el SELECT, que solo
-- corre sobre las filas que ya pasaron el WHERE (módulo documentos + item_id numérico). Mismo patrón que la mig 139.

DROP TEMPORARY TABLE IF EXISTS _mig173_docs;
CREATE TEMPORARY TABLE _mig173_docs (
    log_id INT NOT NULL PRIMARY KEY,
    documento_id BIGINT UNSIGNED NOT NULL
);

INSERT INTO _mig173_docs (log_id, documento_id)
SELECT l.id, CAST(l.item_id AS UNSIGNED)
FROM logs_actividad l
WHERE l.modulo = 'documentos'
  AND (l.entidad_label IS NULL OR l.entidad_label = '')
  AND l.item_id REGEXP '^[0-9]{1,18}$';

UPDATE logs_actividad l
JOIN _mig173_docs x ON x.log_id = l.id
JOIN documentos d ON d.id = x.documento_id
LEFT JOIN tipos_documento td ON td.id = d.tipo_documento_id
LEFT JOIN trabajadores t ON t.id = d.trabajador_id
SET l.entidad_tipo = 'documento',
    l.entidad_label = LEFT(CONCAT_WS(' · ', CONCAT(t.nombres, ' ', t.apellido_paterno), td.nombre), 160)
WHERE td.id IS NOT NULL OR t.id IS NOT NULL;

DROP TEMPORARY TABLE IF EXISTS _mig173_docs;
