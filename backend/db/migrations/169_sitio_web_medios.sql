-- =============================================
-- 169 — Sitio web, bloque 3a: fotos y banners del sitio (no de las obras)
-- =============================================
-- Pedido del dueño (03-12-2026, «mismas reglas» que la portada de una obra): las fotos de los banners de cada página,
-- de los servicios, del equipamiento y de los tipos de andamio se suben desde la Bóveda. El sitio declara cada lugar
-- en su contrato como un «medio» (x-formato "medio" en src/esquemas/sitio.schema.json de lols.cl, documento `fotos`).
--
--   sitio_medios   una fila por foto subida para un lugar (documento + puntero JSON del campo). Las dos llaves van
--                  atadas a los BYTES igual que en sitio_obra_fotos: quien sube confirma «no se reconoce a nadie»
--                  (confirmado_*) y quien tiene sitio_web.publicar aprueba ESE hash (aprobada_hash). «Rechazar» es
--                  el bloqueo de emergencia: la fila rechazada no se borra y la misma imagen (por su hash, en esta
--                  tabla o en sitio_obra_fotos) no vuelve a subirse ni aprobarse. La publicación pone en el documento
--                  la aprobada vigente de cada lugar y sube sus WebP a public/sitio/<documento>/.
--
-- Sin permisos nuevos: subir y confirmar = sitio_web.editar; aprobar y rechazar = sitio_web.publicar.
-- Idempotente: CREATE TABLE IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS sitio_medios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    documento VARCHAR(40) NOT NULL COMMENT 'Clave del documento del sitio (fotos)',
    campo VARCHAR(120) NOT NULL COMMENT 'Puntero JSON del lugar en el documento (/banners/proyectos)',
    alt VARCHAR(200) NULL,
    ruta VARCHAR(255) NOT NULL COMMENT 'Prefijo relativo a uploads (sitio-web/medios/<hash>), nunca sale al JSON',
    hash CHAR(64) NOT NULL COMMENT 'sha256 de la maestra sin metadatos, nombra los archivos publicados',
    ancho INT NOT NULL COMMENT 'De la versión de 1600 (la que se publica como la grande)',
    alto INT NOT NULL,
    tamano_bytes INT NOT NULL,
    subido_por INT NULL,
    sin_personas_confirmado BOOLEAN NOT NULL DEFAULT 0,
    confirmado_por INT NULL,
    confirmado_at DATETIME NULL,
    aprobada_por INT NULL,
    aprobada_at DATETIME NULL,
    aprobada_hash CHAR(64) NULL COMMENT 'Bytes aprobados',
    rechazada_por INT NULL,
    rechazada_at DATETIME NULL COMMENT 'Bloqueo de emergencia: la fila queda para siempre',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_sitio_medios_lugar (documento, campo),
    INDEX idx_sitio_medios_hash (hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
