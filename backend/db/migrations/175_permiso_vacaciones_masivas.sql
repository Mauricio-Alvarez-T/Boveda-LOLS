-- =============================================
-- 175 — Vacaciones masivas en Asistencia: RR.HH.
-- =============================================
-- Daphne Lazcano 2026-12-23 (por Marcos): un botón en Asistencia para poner las mismas vacaciones a varios
-- trabajadores de una vez, visible para ella, Matías Millanao y Paula Martínez: el rol «RR.HH» (mig 139).
--
-- Permiso NUEVO `asistencia.vacaciones_masivas`: ve el botón y crea esos períodos. Aparte de
-- `asistencia.periodo.crear` (de a uno), que tienen otras personas. Catálogo primero (FK permisos_rol_v2 →
-- permisos_catalogo); el rol 1 lo tiene igual (todo el catálogo), se anota como en la mig 174.
--
-- Re-login (los permisos viajan en el token): se sube roles.version de «RR.HH» SOLO si todavía no lo tenía, y ANTES de
-- dárselo; repetirla no saca a nadie.
-- Idempotente: INSERT IGNORE (permisos_rol_v2 tiene PK (rol_id, permiso_clave)).

-- 1. El permiso en el catálogo.
INSERT IGNORE INTO permisos_catalogo (clave, modulo, nombre, descripcion, orden) VALUES
    ('asistencia.vacaciones_masivas', 'Asistencia', 'Vacaciones masivas',
     'Asistencia: poner las mismas vacaciones a varios trabajadores de una vez', 7);

-- 2. Re-login de RR.HH, antes de darlo y solo si el rol todavía no lo tiene.
UPDATE roles r
SET r.version = r.version + 1
WHERE r.nombre = 'RR.HH'
  AND r.id <> 1
  AND NOT EXISTS (
      SELECT 1 FROM permisos_rol_v2 pr
      WHERE pr.rol_id = r.id AND pr.permiso_clave = 'asistencia.vacaciones_masivas'
  );

-- 3. Super Administrador y RR.HH.
INSERT IGNORE INTO permisos_rol_v2 (rol_id, permiso_clave)
SELECT r.id, 'asistencia.vacaciones_masivas'
FROM roles r
WHERE r.id = 1 OR r.nombre = 'RR.HH';
