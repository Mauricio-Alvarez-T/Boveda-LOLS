-- =============================================
-- 167 — Retirar «Despachar Transferencia» (inventario.transferencias.despachar)
-- =============================================
-- El botón «Despachar» salió de la interfaz el 2026-04-14 y el ciclo de solicitud quedó en
-- Pedida → Aprobada → Recibida (2026-10-23: bodegueros y conductores fuera del ciclo). Desde
-- entonces ninguna transferencia pasó por PUT /:id/despachar. El dueño pidió retirarlo
-- (2026-12-02): se quitan la ruta, el servicio, el permiso del catálogo JS y la fila
-- «Por despachar» del Inicio (las aprobadas cuentan en «Por recibir», que es lo que sigue).
--
-- Todos los roles que tenían `despachar` tienen también `recibir`: nadie pierde una acción.
-- El estado en_transito y despachado_por/fecha_despacho SIGUEN: los usan push directo y
-- orden de gerencia.
--
-- Idempotente (DELETE WHERE). Grants primero, luego el catálogo (FK). El sync de arranque
-- (permisos.service.js) ya no lo re-inserta porque salió del catálogo JS. Tras correr:
-- re-login para que el JWT deje de traerlo (no cambia nada visible: ya no se usa).

DELETE FROM permisos_rol_v2 WHERE permiso_clave = 'inventario.transferencias.despachar';
DELETE FROM permisos_usuario_override WHERE permiso_clave = 'inventario.transferencias.despachar';
DELETE FROM permisos_catalogo WHERE clave = 'inventario.transferencias.despachar';
