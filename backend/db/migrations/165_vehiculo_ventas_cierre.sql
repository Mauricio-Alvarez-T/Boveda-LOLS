-- =============================================
-- 165 — Cierre de la venta de un vehículo
-- =============================================
-- Pedido del dueño (01-dic-2026): al vender un vehículo hay que subir el comprobante de venta y marcar
-- tres trámites: seguro dado de baja, TAG devuelto (con comprobante opcional) y GPS dado de baja/retirado.
-- Desde el día siguiente a registrar la venta, a quienes ven Vehículos les llega un aviso diario hasta que
-- estén las cuatro cosas (comprobante + 3 casillas). Regla en docs/reglas/seguridad-rbac.md § Avisos al celular.
--
-- Las rutas de archivo NO salen en el JSON (descarga autenticada por endpoint). Un archivo reemplazado
-- queda en disco, como los documentos de vehículos.
-- Idempotente: ADD COLUMN IF NOT EXISTS (MariaDB 10.6). Sin UPDATE ni DELETE.

ALTER TABLE vehiculo_ventas
    ADD COLUMN IF NOT EXISTS comprobante_nombre VARCHAR(255) NULL,
    ADD COLUMN IF NOT EXISTS comprobante_ruta VARCHAR(500) NULL,
    ADD COLUMN IF NOT EXISTS seguro_baja TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS tag_devuelto TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS tag_comprobante_nombre VARCHAR(255) NULL,
    ADD COLUMN IF NOT EXISTS tag_comprobante_ruta VARCHAR(500) NULL,
    ADD COLUMN IF NOT EXISTS gps_baja TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS cierre_actualizado_por INT NULL,
    ADD COLUMN IF NOT EXISTS cierre_actualizado_at DATETIME NULL;
