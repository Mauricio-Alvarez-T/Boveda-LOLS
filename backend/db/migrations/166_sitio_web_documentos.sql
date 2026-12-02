-- =============================================
-- 166 — Sitio web, Etapa B: los textos del sitio (documentos) se editan en la Bóveda
-- =============================================
-- Plan del editor visual aprobado por el dueño (17-11-2026, Etapa B): además de las obras, la Bóveda edita
-- «documentos» de lols.cl, un JSON por clave en src/content/sitio/<clave>.json (empresa, inicio…). El contrato
-- lo manda el sitio: src/esquemas/sitio.ts y su copia JSON Schema src/esquemas/sitio.schema.json, que la
-- Bóveda guarda al importar o resincronizar y contra la que valida (backend/src/utils/esquemaJson.js).
--
--   sitio_documentos     un documento por clave: el borrador que se edita, sus faltantes, y lo último
--                        publicado (publicado_*), igual que sitio_obras. `updated_at` con milisegundos es la
--                        versión que compara la edición (409 si otra persona guardó antes).
--   sitio_web_esquema    cada copia del contrato leída del repo (la última manda). Si su sha cambia, los
--                        borradores se revalidan; una versión que la Bóveda no conoce no se usa.
--   sitio_publicaciones  + documentos_json: {clave: sha256} de lo enviado en esa publicación.
--   sitio_web_historial  + documento: la clave, cuando la entidad es un documento.
--
-- Permiso nuevo sitio_web.administrar: cambiar los campos marcados `x-permiso: "administrar"` en el esquema
-- (datos legales y de contacto: razón social, RUT, dirección, teléfono, correo). Solo el rol 1 aquí.
--
-- Idempotente (MariaDB): CREATE TABLE IF NOT EXISTS + ADD COLUMN IF NOT EXISTS + INSERT IGNORE.

CREATE TABLE IF NOT EXISTS sitio_documentos (
    clave VARCHAR(40) NOT NULL PRIMARY KEY COMMENT '= nombre del archivo en src/content/sitio/ (empresa, inicio…)',
    borrador_json MEDIUMTEXT NOT NULL COMMENT 'Lo que se edita (forma del esquema, puede tener faltantes)',
    faltantes_json TEXT NULL COMMENT 'Lista de punteros JSON obligatorios que faltan en el borrador',
    esquema_sha CHAR(64) NULL COMMENT 'sha256 del contrato con que se validó el borrador',
    publicado_hash CHAR(64) NULL COMMENT 'sha256 del JSON que entró al último commit OK',
    publicado_json MEDIUMTEXT NULL COMMENT 'Último JSON publicado OK (se reusa si el borrador queda con faltantes)',
    publicado_at DATETIME NULL,
    actualizado_por INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sitio_web_esquema (
    id INT AUTO_INCREMENT PRIMARY KEY,
    version INT NOT NULL COMMENT 'Campo `version` del contrato: la Bóveda solo usa las que conoce',
    sha CHAR(64) NOT NULL COMMENT 'sha256 del texto del contrato tal como está en el repo',
    esquema_json MEDIUMTEXT NOT NULL,
    commit_sha CHAR(40) NULL COMMENT 'Commit del sitio de donde se leyó (null si vino de un ZIP)',
    origen VARCHAR(20) NOT NULL COMMENT 'importacion|resincronizacion|publicacion',
    usuario_id INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_sitio_esquema_sha (sha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE sitio_publicaciones
    ADD COLUMN IF NOT EXISTS documentos_json MEDIUMTEXT NULL COMMENT '{clave: sha256} de los documentos enviados' AFTER obras_json;

ALTER TABLE sitio_web_historial
    ADD COLUMN IF NOT EXISTS documento VARCHAR(40) NULL COMMENT 'Clave del documento (entidad = documento)' AFTER sitio_obra_id;

-- Catálogo primero y luego el rol (FK permisos_rol_v2.permiso_clave → permisos_catalogo.clave).
-- Mismos textos que backend/src/config/permisos.config.js.
INSERT IGNORE INTO permisos_catalogo (clave, modulo, nombre, descripcion, orden) VALUES
    ('sitio_web.administrar', 'Sitio web', 'Datos legales y de contacto del sitio',
     'Sitio web: cambiar razón social, RUT, dirección, teléfono y correo de lols.cl (los campos que el sitio marca como de administración)', 4);

INSERT IGNORE INTO permisos_rol_v2 (rol_id, permiso_clave) VALUES
    (1, 'sitio_web.administrar');
