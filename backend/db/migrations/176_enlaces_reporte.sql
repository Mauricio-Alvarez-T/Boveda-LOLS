-- =============================================
-- 176 — Enlaces cortos para descargar el Excel de asistencia desde WhatsApp
-- =============================================
-- El WhatsApp de la asistencia diaria llevaba un enlace de más de 200 letras (el token firmado iba entero en la
-- dirección). Ahora lleva `/api/r/<código>`: aquí se guarda a qué reporte corresponde cada código y hasta cuándo sirve.
--
-- `codigo_hash`: SHA-256 del código. El código mismo no se guarda: quien lea esta tabla no puede armar el enlace.
-- `parametros`: los mismos filtros que llevaba el token (obra y fechas), en JSON.
-- Las filas vencidas las borra el backend al crear un enlace nuevo.
-- Idempotente: CREATE TABLE IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS enlaces_reporte (
    codigo_hash CHAR(64) NOT NULL,
    parametros TEXT NOT NULL,
    expira_en DATETIME NOT NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (codigo_hash),
    KEY idx_enlaces_reporte_expira (expira_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
