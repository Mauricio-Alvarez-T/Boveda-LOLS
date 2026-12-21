-- =============================================
-- 174 — Ayuda: RR.HH. ve todos los tutoriales
-- =============================================
-- Marcos 2026-12-21: Daphne no veía los videos de Inventario en Ayuda (cada persona ve solo los de su cargo, por sus
-- permisos, y RR.HH. no pide ni recibe material). Pidió que la gente de oficina de RR.HH. (Paula Martínez, Matías
-- Millanao y Daphne Lazcano, rol «RR.HH.» desde la mig 139) vea TODOS los videos de Ayuda, para responder las dudas
-- de quien pregunte.
--
-- Permiso NUEVO `ayuda.ver_todos` («Ver todos los tutoriales de Ayuda», módulo Sistema): con él se ven todos los
-- videos y los recorridos paso a paso (estos usan datos de ejemplo, no cambian nada). Se da al rol «RR.HH.», no como
-- permiso propio de cada una. A otra persona (Leonardo, Rodrigo, don Luis) se le puede dar a mano en Configuración.
-- Catálogo primero (FK permisos_rol_v2 → permisos_catalogo); el rol 1 lo tiene igual (todo el catálogo), se anota como
-- en la mig 163.
--
-- Re-login (los permisos viajan en el token): se sube roles.version de «RR.HH.» SOLO si todavía no lo tenía, y ANTES
-- de dárselo; repetirla no saca a nadie.
-- Idempotente: INSERT IGNORE (permisos_rol_v2 tiene PK (rol_id, permiso_clave)).

-- 1. El permiso en el catálogo.
INSERT IGNORE INTO permisos_catalogo (clave, modulo, nombre, descripcion, orden) VALUES
    ('ayuda.ver_todos', 'Sistema', 'Ver todos los tutoriales de Ayuda',
     'Ayuda: ver todos los videos y recorridos paso a paso, no solo los de su cargo, para orientar a quien tenga dudas. Los recorridos usan datos de ejemplo: no cambian nada', 12);

-- 2. Re-login de RR.HH., antes de darlo y solo si el rol todavía no lo tiene.
UPDATE roles r
SET r.version = r.version + 1
WHERE r.nombre = 'RR.HH'
  AND r.id <> 1
  AND NOT EXISTS (
      SELECT 1 FROM permisos_rol_v2 pr
      WHERE pr.rol_id = r.id AND pr.permiso_clave = 'ayuda.ver_todos'
  );

-- 3. Super Administrador y RR.HH.
INSERT IGNORE INTO permisos_rol_v2 (rol_id, permiso_clave)
SELECT r.id, 'ayuda.ver_todos'
FROM roles r
WHERE r.id = 1 OR r.nombre = 'RR.HH';
