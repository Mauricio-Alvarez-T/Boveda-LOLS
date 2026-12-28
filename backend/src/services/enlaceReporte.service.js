const crypto = require('crypto');
const db = require('../config/db');

/**
 * Enlaces cortos del Excel de asistencia (mig 176): `/api/r/<código>`, el que va en el WhatsApp diario.
 * Dan lo mismo que el token firmado de `/asistencias/d/:token` (un reporte, 24 horas, sin sesión) en 10 letras.
 */
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'; // sin 0/O ni 1/l/I
const LARGO = 10; // 57^10 ≈ 58 bits: no se adivina en 24 horas
const CODIGO_RE = /^[A-Za-z0-9]{10}$/;
const CAMPOS_REPORTE = ['obra_id', 'fecha_inicio', 'fecha_fin'];

const generarCodigo = () => Array.from({ length: LARGO }, () => ALFABETO[crypto.randomInt(ALFABETO.length)]).join('');
const hash = (codigo) => crypto.createHash('sha256').update(codigo).digest('hex');

const enlaceReporteService = {
    /** Crea el enlace y borra los vencidos. Solo guarda los campos del reporte, nunca otros que vengan en `params`. */
    async crear(params = {}) {
        const reporte = {};
        for (const campo of CAMPOS_REPORTE) {
            if (params[campo] !== undefined) reporte[campo] = params[campo];
        }
        const codigo = generarCodigo();
        await db.query('DELETE FROM enlaces_reporte WHERE expira_en < NOW()');
        await db.query(
            'INSERT INTO enlaces_reporte (codigo_hash, parametros, expira_en) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR))',
            [hash(codigo), JSON.stringify(reporte)]
        );
        return codigo;
    },

    /** Filtros del reporte, o null si el código no existe o ya venció. */
    async resolver(codigo) {
        if (!CODIGO_RE.test(String(codigo || ''))) return null;
        const [filas] = await db.query(
            'SELECT parametros FROM enlaces_reporte WHERE codigo_hash = ? AND expira_en > NOW()',
            [hash(codigo)]
        );
        return filas.length ? JSON.parse(filas[0].parametros) : null;
    },
};

module.exports = enlaceReporteService;
