/**
 * Vacaciones masivas (mig 175, docs/reglas/asistencia.md § Vacaciones masivas): el mismo período V a varios
 * trabajadores. Cada uno se crea con `crearPeriodo` (mismas reglas que de a uno), en su propia transacción.
 *
 * A diferencia de asignar de a uno, NUNCA reemplaza un período que ya exista: quien tenga vacaciones, licencia u otro
 * período en esas fechas se omite con el motivo y se resuelve en su calendario. Por eso repetir el envío es seguro.
 */
const db = require('../config/db');
const asistenciaService = require('./asistencia.service');
const vacacionesService = require('./vacaciones.service');
const logger = require('../utils/logger-structured');
const { SQL_CERRADOS, SQL_SIN_CERRADOS } = require('../utils/periodosLaborales');

const MAX_DIAS = 62;
const errorHttp = (statusCode, message, code) => Object.assign(new Error(message), { statusCode, code });
const fechaCorta = (ymd) => ymd.split('-').reverse().join('/');
const nombreDe = (t) => [t.apellido_paterno, t.apellido_materno, t.nombres].filter(Boolean).join(' ');

function validarRango(desde, hasta) {
    if (hasta < desde) throw errorHttp(400, 'La fecha de término no puede ser anterior a la de inicio', 'RANGO_INVALIDO');
    const dias = Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000) + 1;
    if (dias > MAX_DIAS) throw errorHttp(400, `Son ${dias} días: el máximo es ${MAX_DIAS}. Revisa las fechas`, 'RANGO_INVALIDO');
}

async function trabajadoresDe(ids) {
    const sql = extra => `SELECT t.id, t.nombres, t.apellido_paterno, t.apellido_materno, t.activo, t.obra_id,
            DATE_FORMAT(t.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso,
            DATE_FORMAT(t.fecha_desvinculacion, '%Y-%m-%d') AS fecha_desvinculacion, ${extra}
       FROM trabajadores t WHERE t.id IN (?)`;
    const [rows] = await db.query(sql(SQL_CERRADOS), [ids]).catch(err => {
        if (![1146, 1054].includes(err && err.errno)) throw err;
        return db.query(sql(SQL_SIN_CERRADOS), [ids]);
    });
    return rows;
}

const vacacionesMasivasService = {
    /**
     * Qué pasaría con cada trabajador: `bloqueo` (motivo por el que no se le puede poner, o null), los días hábiles que
     * usaría, cómo queda su saldo y cuántos días del rango ya tienen asistencia guardada (pasarían a vacaciones).
     */
    async revisar({ trabajador_ids, fecha_inicio, fecha_fin }) {
        validarRango(fecha_inicio, fecha_fin);
        const ids = [...new Set(trabajador_ids.map(Number))];
        const [trabs, [periodos], [marcados], saldos] = await Promise.all([
            trabajadoresDe(ids),
            db.query(
                `SELECT p.trabajador_id, ea.nombre AS estado,
                        DATE_FORMAT(p.fecha_inicio, '%Y-%m-%d') AS desde, DATE_FORMAT(p.fecha_fin, '%Y-%m-%d') AS hasta
                   FROM periodos_ausencia p
                   JOIN estados_asistencia ea ON ea.id = p.estado_id
                  WHERE p.trabajador_id IN (?) AND p.activo = TRUE AND p.fecha_inicio <= ? AND p.fecha_fin >= ?
                  ORDER BY p.fecha_inicio`,
                [ids, fecha_fin, fecha_inicio]
            ),
            db.query(
                `SELECT a.trabajador_id, COUNT(DISTINCT a.fecha) AS n
                   FROM asistencias a
                   JOIN estados_asistencia ea ON ea.id = a.estado_id
                  WHERE a.trabajador_id IN (?) AND a.fecha BETWEEN ? AND ? AND ea.codigo <> 'V'
                  GROUP BY a.trabajador_id`,
                [ids, fecha_inicio, fecha_fin]
            ),
            vacacionesService.simularVarios(ids, fecha_inicio, fecha_fin),
        ]);
        const periodoDe = new Map();
        for (const p of periodos) if (!periodoDe.has(p.trabajador_id)) periodoDe.set(p.trabajador_id, p);
        const marcadosDe = new Map(marcados.map(m => [m.trabajador_id, Number(m.n)]));

        return trabs.map(t => {
            const p = periodoDe.get(t.id);
            let bloqueo = null;
            if (Number(t.activo) !== 1) bloqueo = 'Ya no trabaja en la empresa';
            else if (!t.obra_id) bloqueo = 'No tiene obra asignada';
            else if (p) bloqueo = `Ya tiene ${p.estado} del ${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)}`;
            else bloqueo = asistenciaService.errorRangoLaboral(t, fecha_inicio, fecha_fin);
            const s = saldos.get(t.id);
            return {
                trabajador_id: t.id,
                nombre: nombreDe(t),
                obra_id: t.obra_id,
                bloqueo,
                habiles: s ? s.nuevos : 0,
                queda: s ? s.queda : null,
                sin_saldo_inicial: !!(s && s.saldo && s.saldo.sin_saldo_inicial),
                dias_marcados: marcadosDe.get(t.id) || 0,
            };
        });
    },

    /** Crea el período V a cada uno. @returns {creados: [{trabajador_id, periodo_id}], omitidos: [{trabajador_id, nombre, motivo}]} */
    async crear({ trabajador_ids, fecha_inicio, fecha_fin, observacion }, userId, req) {
        const revision = await this.revisar({ trabajador_ids, fecha_inicio, fecha_fin });
        const [[estado]] = await db.query("SELECT id FROM estados_asistencia WHERE codigo = 'V' LIMIT 1");
        if (!estado) throw errorHttp(409, 'No existe el estado «Vacaciones» en Bóveda', 'SIN_ESTADO');

        const creados = [];
        const omitidos = [];
        for (const r of revision) {
            const omitir = motivo => omitidos.push({ trabajador_id: r.trabajador_id, nombre: r.nombre, motivo });
            if (r.bloqueo) { omitir(r.bloqueo); continue; }
            try {
                const p = await asistenciaService.crearPeriodo({
                    trabajador_id: r.trabajador_id, obra_id: r.obra_id, estado_id: estado.id,
                    fecha_inicio, fecha_fin, observacion: observacion || null,
                }, userId, req);
                creados.push({ trabajador_id: r.trabajador_id, periodo_id: p.id });
            } catch (err) {
                // Uno que falla no detiene a los demás; el motivo técnico queda en el log.
                logger.error('Vacaciones masivas: no se pudo crear el período', { trabajador_id: r.trabajador_id, err: err.message });
                omitir(err.statusCode && err.statusCode < 500 ? err.message : 'No se pudo guardar. Inténtalo de nuevo');
            }
        }
        return { creados, omitidos };
    },
};

module.exports = vacacionesMasivasService;
