-- =============================================
-- 172 — Eliminar documentos laborales: Paula y Daphne (RR.HH.)
-- =============================================
-- Marcos 2026-12-15: «necesito darle el permiso a paula y daphne» de eliminar un contrato ya emitido (aunque esté
-- firmado) para volver a emitirlo con los datos bien. Es `documentos.laborales.eliminar` (mig 151: la papelera de
-- «Documentos laborales (Bóveda)» en la ficha; por defecto solo el Super Administrador). Volver a emitir ya lo
-- pueden hacer: el rol RR.HH. tiene `documentos.laborales.emitir`.
--
-- Se da como permiso PROPIO de cada una (permisos_usuario_override, tipo 'grant'), NO al rol RR.HH.: Matías no lo
-- recibe. Paula Martínez ya lo tenía como permiso propio (dado en Configuración; visto en la copia del 02-12): para
-- ella esto solo lo asegura. Daphne Lazcano lo recibe. A cada una se la busca por su CORREO: si no existe (otro
-- entorno), no se agrega nada. Si alguna lo tenía negado a mano («deny»), queda concedido (decisión de Marcos).
--
-- Re-login (los permisos viajan en el token): se le cierra la sesión SOLO a quien todavía no lo tenía concedido
-- (`usuarios.permisos_cambiados_en`, mig 146), ANTES de concederlo; así Paula no se ve afectada y repetirla no saca a
-- nadie. Si la columna no existiera (entorno sin la 146), se sube roles.version de RR.HH. (las tres personas vuelven
-- a iniciar sesión una vez), igual que la mig 160.
-- Idempotente: no duplica el permiso; en la segunda corrida nadie pierde la sesión.

-- 1. Cierre de sesión de quien no lo tiene todavía (antes de concederlo).
SET @col_cierre := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'permisos_cambiados_en'
);
SET @faltan := (
    SELECT COUNT(*) FROM usuarios u
    WHERE u.email IN ('paulamartinez@lols.cl', 'daphnelazcano@lols.cl')
      AND NOT EXISTS (
          SELECT 1 FROM permisos_usuario_override o
          WHERE o.usuario_id = u.id AND o.permiso_clave = 'documentos.laborales.eliminar' AND o.tipo = 'grant'
      )
);
SET @sql := IF(@faltan = 0, 'DO 0', IF(@col_cierre > 0,
    'UPDATE usuarios u SET u.permisos_cambiados_en = UTC_TIMESTAMP() WHERE u.email IN (''paulamartinez@lols.cl'', ''daphnelazcano@lols.cl'') AND NOT EXISTS (SELECT 1 FROM permisos_usuario_override o WHERE o.usuario_id = u.id AND o.permiso_clave = ''documentos.laborales.eliminar'' AND o.tipo = ''grant'')',
    'UPDATE roles SET version = version + 1 WHERE nombre IN (''RR.HH'', ''RRHH'') AND id <> 1'
));
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. El permiso propio de cada una.
INSERT INTO permisos_usuario_override (usuario_id, permiso_clave, tipo)
SELECT u.id, 'documentos.laborales.eliminar', 'grant'
FROM usuarios u
WHERE u.email IN ('paulamartinez@lols.cl', 'daphnelazcano@lols.cl')
ON DUPLICATE KEY UPDATE tipo = 'grant';
