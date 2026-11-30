-- =============================================
-- 164 — Saldo de vacaciones (feriado legal)
-- =============================================
-- Bóveda ya registra las vacaciones (estado V en asistencias / periodos_ausencia), pero no sabía cuántos
-- días le quedan a cada trabajador. El saldo se CALCULA (1,25 días hábiles por mes desde el ingreso del
-- período actual, menos los días V hábiles); esta tabla guarda solo lo que el cálculo no puede saber:
--   · saldo_inicial: lo que RR.HH. informa a una fecha de corte (vacaciones tomadas antes de Bóveda).
--   · ajuste: correcciones posteriores (+/-) con motivo; p. ej. el feriado progresivo (art. 68).
-- Solo inserción: corregir = anular la fila (anulado_en) y cargar otra. Regla completa en
-- docs/reglas/rrhh-trabajadores.md § Vacaciones.
--
-- Permiso vacaciones.ajustar: cargar saldos y ajustar. Solo al Super Administrador; el dueño lo asigna a
-- RR.HH. a mano (va en el JWT → re-login). Ver el saldo no pide permiso nuevo (trabajadores.ver o
-- asistencia.periodo.crear).

CREATE TABLE IF NOT EXISTS vacaciones_movimientos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    trabajador_id INT NOT NULL,
    tipo ENUM('saldo_inicial', 'ajuste') NOT NULL,
    fecha DATE NOT NULL,
    dias DECIMAL(6,2) NOT NULL,
    motivo VARCHAR(300) DEFAULT NULL,
    creado_por INT DEFAULT NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    anulado_en DATETIME DEFAULT NULL,
    anulado_por INT DEFAULT NULL,
    CONSTRAINT fk_vacmov_trabajador FOREIGN KEY (trabajador_id) REFERENCES trabajadores(id) ON DELETE CASCADE ON UPDATE CASCADE,
    INDEX idx_vacmov_trab (trabajador_id, tipo, fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO permisos_catalogo (clave, modulo, nombre, descripcion, orden) VALUES
    ('vacaciones.ajustar', 'Trabajadores',
     'Cargar y ajustar saldos de vacaciones',
     'Ficha del trabajador e Inicio: cargar el saldo de vacaciones a una fecha de corte (uno a uno o con Excel), ajustarlo con motivo y ver quién acumula más de 2 períodos', 12);

INSERT IGNORE INTO permisos_rol_v2 (rol_id, permiso_clave)
VALUES (1, 'vacaciones.ajustar');
