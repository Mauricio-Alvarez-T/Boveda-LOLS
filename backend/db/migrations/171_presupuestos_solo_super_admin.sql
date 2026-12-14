-- =============================================
-- Migración 171: Presupuestos queda OCULTO para todos menos el Super Administrador
-- =============================================
-- Marcos 2026-12-14: «ahora no lo quieren» (el módulo Presupuestos / costos de obra, mig 122-124, pedido
-- por Rodrigo en octubre). Por ahora SOLO se oculta: lo siguen viendo Marcos y Mauricio (rol 1, Super
-- Administrador) y después deciden entre los dos cómo retirarlo. NO se borra código, tablas, fotos ni el
-- permiso del catálogo: solo se le quita `costos.gestionar` a todos los demás.
--   · del ROL (hoy Supervisor y Gerente, mig 142) y
--   · del permiso propio («grant») de cualquier persona que no sea Super Administrador (p. ej. el arquitecto).
-- Los «deny» quedan. Sin el permiso desaparecen el menú «Presupuestos», la pantalla /costos, /api/costos/*
-- (403) y los dos extras que cuelgan de él (otros gastos y presupuesto en Análisis de trabajadores → Costos →
-- Por obra; superficie sugerida en Sitio web).
--
-- Re-login (los permisos viajan en el token): PRIMERO se sube roles.version de los roles afectados (los que
-- tienen el permiso o tienen a alguien con el permiso propio) y DESPUÉS se borra; así repetirla no vuelve a
-- sacar a nadie. Nunca el rol 1. Idempotente: en la segunda corrida ninguna sentencia encuentra filas.
--
-- Para devolverlo a alguien: Configuración → Roles (o permisos de la persona) → «Presupuestos y gastos de
-- cada obra». Nada se perdió.

-- 1. Re-login de los roles afectados (antes de borrar).
UPDATE roles
SET version = version + 1
WHERE id <> 1
  AND (
        id IN (SELECT rol_id FROM permisos_rol_v2 WHERE permiso_clave = 'costos.gestionar')
     OR id IN (SELECT u.rol_id
               FROM permisos_usuario_override o
               JOIN usuarios u ON u.id = o.usuario_id
               WHERE o.permiso_clave = 'costos.gestionar' AND o.tipo = 'grant')
      );

-- 2. Del rol.
DELETE FROM permisos_rol_v2
WHERE permiso_clave = 'costos.gestionar'
  AND rol_id <> 1;

-- 3. El permiso propio (solo «grant») de quien no es Super Administrador.
DELETE o
FROM permisos_usuario_override o
JOIN usuarios u ON u.id = o.usuario_id
WHERE o.permiso_clave = 'costos.gestionar'
  AND o.tipo = 'grant'
  AND u.rol_id <> 1;
