-- =============================================
-- 170 — Sitio web, bloque 6: videos del sitio (portada, Empresa, Trabaja con nosotros)
-- =============================================
-- Pedido del dueño (03-12-2026): los videos del sitio (hoy de stock, Mixkit) se suben desde la Bóveda. El sitio declara
-- cada lugar en su contrato como un medio de video (x-formato "video", documento `videos` de lols.cl). Un video es una
-- fila más de sitio_medios, con:
--   tipo         'foto' (bloque 3a) o 'video'. En un video el hash es el del MP4 LIMPIO (utils/mp4Limpio.js: sin audio,
--                sin GPS ni datos del teléfono) y la «portada» (póster) va en los mismos archivos que una foto
--                (-maestra.jpg, -800.webp, -1600.webp); el MP4 en <ruta>-video.mp4.
--   duracion_ms  la duración del video.
-- «No se reconoce a nadie» NO aplica a los videos (decisión del dueño 03-12-2026): la confirmación se marca sola al
-- subir. Las demás reglas son las de las fotos: descripción, aprobación de quien publica, rechazo = bloqueo para siempre.
-- Idempotente: ADD COLUMN IF NOT EXISTS.

ALTER TABLE sitio_medios
    ADD COLUMN IF NOT EXISTS tipo VARCHAR(10) NOT NULL DEFAULT 'foto' COMMENT 'foto | video (bloque 6)' AFTER campo,
    ADD COLUMN IF NOT EXISTS duracion_ms INT NULL COMMENT 'Solo videos' AFTER alto;
