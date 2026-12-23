/**
 * Saldo de vacaciones (mig 164, docs/reglas/rrhh-trabajadores.md § Vacaciones).
 *
 * El saldo se CALCULA cada vez (utils/vacacionesCalculos): ganado desde el ingreso del período actual (o
 * desde el corte del saldo inicial), menos los días V hábiles de `asistencias` (fila vigente), más los
 * ajustes. La tabla `vacaciones_movimientos` guarda solo el saldo inicial y los ajustes.
 *
 * Sin la mig 164 (errno 1146) los movimientos se leen vacíos: el saldo sale igual, calculado desde el
 * ingreso, y las escrituras responden 409 MIGRACION_PENDIENTE.
 */
const db = require('../config/db');
const { logManualActivity } = require('../middleware/logger');
const { hoyChile, sumarDias } = require('../utils/fechaChile');
const { feriadosEntre } = require('../utils/feriadosSet');
const C = require('../utils/vacacionesCalculos');
const cargoSueldoService = require('./cargoSueldo.service');

const MAX_FILAS = 500;
const ERR_SIN_TABLA = new Set([1146, 1054]);
const esErrorEsquema = err => err && ERR_SIN_TABLA.has(err.errno);

const VIGENTE = `AND NOT EXISTS (
    SELECT 1 FROM asistencias a2
     WHERE a2.trabajador_id = a.trabajador_id AND a2.fecha = a.fecha
       AND a2.obra_id <> a.obra_id AND a2.id > a.id)`;

const errorHttp = (statusCode, message, code) => Object.assign(new Error(message), { statusCode, code });
const ymd = (v) => {
    if (!v) return null;
    if (typeof v === 'string') return v.slice(0, 10);
    return v.toISOString().slice(0, 10);
};
const normalizarRut = (r) => String(r || '').replace(/[.\s-]/g, '').toUpperCase();
const nombreDe = (t) => [t.nombres, t.apellido_paterno, t.apellido_materno].filter(Boolean).join(' ');
const idValido = (v) => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : null;
};

const SELECT_TRAB = `
    SELECT t.id, t.rut, t.nombres, t.apellido_paterno, t.apellido_materno, t.activo, t.es_prueba,
           DATE_FORMAT(t.fecha_ingreso, '%Y-%m-%d') AS ingreso,
           DATE_FORMAT(t.fecha_desvinculacion, '%Y-%m-%d') AS egreso,
           t.cargo_id, c.nombre AS cargo, o.nombre AS obra
      FROM trabajadores t
      LEFT JOIN cargos c ON c.id = t.cargo_id
      LEFT JOIN obras o ON o.id = t.obra_id`;

/** Movimientos NO anulados de varios trabajadores → Map<id, [{id, tipo, fecha, dias, motivo, ...}]>. */
async function movimientosDe(ids, conn = db) {
    const mapa = new Map();
    if (!ids.length) return mapa;
    let rows = [];
    try {
        [rows] = await conn.query(
            `SELECT m.id, m.trabajador_id, m.tipo, DATE_FORMAT(m.fecha, '%Y-%m-%d') AS fecha, m.dias, m.motivo,
                    m.creado_en, u.nombre AS creado_por_nombre
               FROM vacaciones_movimientos m
               LEFT JOIN usuarios u ON u.id = m.creado_por
              WHERE m.trabajador_id IN (?) AND m.anulado_en IS NULL
              ORDER BY m.id ASC`,
            [ids]
        );
    } catch (err) {
        if (!esErrorEsquema(err)) throw err;
    }
    for (const r of rows) {
        const lista = mapa.get(r.trabajador_id) || [];
        lista.push({ ...r, dias: Number(r.dias) });
        mapa.set(r.trabajador_id, lista);
    }
    return mapa;
}

/** Días con V (fila vigente) desde `desde` → Map<id, string[]>. */
async function fechasVDe(ids, desde) {
    const mapa = new Map();
    if (!ids.length) return mapa;
    const [rows] = await db.query(
        `SELECT a.trabajador_id, DATE_FORMAT(a.fecha, '%Y-%m-%d') AS f
           FROM asistencias a
           JOIN estados_asistencia e ON e.id = a.estado_id
          WHERE a.trabajador_id IN (?) AND e.codigo = 'V' AND a.fecha >= ? ${VIGENTE}`,
        [ids, desde]
    );
    for (const r of rows) {
        const lista = mapa.get(r.trabajador_id) || [];
        lista.push(r.f);
        mapa.set(r.trabajador_id, lista);
    }
    return mapa;
}

async function primeraAsistenciaDe(ids) {
    const mapa = new Map();
    if (!ids.length) return mapa;
    const [rows] = await db.query(
        `SELECT trabajador_id, DATE_FORMAT(MIN(fecha), '%Y-%m-%d') AS f
           FROM asistencias WHERE trabajador_id IN (?) GROUP BY trabajador_id`,
        [ids]
    );
    for (const r of rows) mapa.set(r.trabajador_id, r.f);
    return mapa;
}

/** Saldo inicial vigente (el último cargado) y ajustes de una lista de movimientos. */
function separar(movs = []) {
    const iniciales = movs.filter(m => m.tipo === 'saldo_inicial');
    return {
        inicial: iniciales.length ? iniciales[iniciales.length - 1] : null,
        ajustes: movs.filter(m => m.tipo === 'ajuste'),
    };
}

/** Hasta dónde se mira: hoy, o la baja si está desvinculado (lo que tenía al irse). */
const corteDe = (t, hoy) => (Number(t.activo) === 1 || !t.egreso ? hoy : (t.egreso < hoy ? t.egreso : hoy));

/**
 * Saldos de varios trabajadores con 4 queries en total (sin N+1).
 * @returns Map<id, {t, saldo, movs}>
 */
async function calcular(trabs, { hoy = hoyChile() } = {}) {
    const conIngreso = trabs.filter(t => t.ingreso);
    const ids = conIngreso.map(t => t.id);
    const res = new Map();
    if (!ids.length) return res;
    const desdeMin = conIngreso.reduce((m, t) => (t.ingreso < m ? t.ingreso : m), hoy);
    const [movs, fechasV, primeras, feriados] = await Promise.all([
        movimientosDe(ids),
        fechasVDe(ids, desdeMin),
        primeraAsistenciaDe(ids),
        feriadosEntre(desdeMin, sumarDias(hoy, 400), { sinObra: true }),
    ]);
    for (const t of conIngreso) {
        const m = movs.get(t.id) || [];
        const { inicial, ajustes } = separar(m);
        const saldo = C.saldoDe({
            ingreso: t.ingreso, inicial, ajustes, fechasV: fechasV.get(t.id) || [],
            hoy: corteDe(t, hoy), feriados, primeraAsistencia: primeras.get(t.id) || null,
        });
        res.set(t.id, { t, saldo, movs: m, feriados });
    }
    return res;
}

async function trabajadorPorId(id, conn = db) {
    const tid = idValido(id);
    if (!tid) return null;
    const [[t]] = await conn.query(`${SELECT_TRAB} WHERE t.id = ?`, [tid]);
    return t || null;
}

/** ¿Este movimiento entra hoy al saldo? (para pintar la lista de la ficha). */
function cuenta(mov, saldo, inicialId) {
    if (!saldo) return false;
    if (mov.fecha < saldo.ingreso) return false;
    const vigente = saldo.saldo_inicial ? inicialId : null;
    if (mov.tipo === 'saldo_inicial') return mov.id === vigente;
    return !vigente || mov.id > vigente;
}

const vacacionesService = {
    normalizarRut,

    /** Saldo + movimientos de una persona. null si no existe. */
    async saldoTrabajador(id) {
        const t = await trabajadorPorId(id);
        if (!t) return null;
        const r = (await calcular([t])).get(t.id);
        const saldo = r ? r.saldo : null;
        const { inicial } = separar(r ? r.movs : []);
        const movimientos = (r ? r.movs : []).map(m => ({
            id: m.id, tipo: m.tipo, fecha: m.fecha, dias: m.dias, motivo: m.motivo,
            creado_en: m.creado_en, creado_por_nombre: m.creado_por_nombre, cuenta: cuenta(m, saldo, inicial && inicial.id),
        })).reverse();
        return {
            trabajador: { id: t.id, nombre: nombreDe(t), activo: Number(t.activo) === 1, ingreso: t.ingreso, egreso: t.egreso },
            saldo,
            movimientos,
        };
    },

    /**
     * Cuánto usaría un período V [desde, hasta] y cómo queda el saldo. Los días que ya son V no se
     * descuentan dos veces (reasignar el mismo período no «gasta» de nuevo).
     */
    async simular(id, desde, hasta) {
        const tid = idValido(id);
        return tid ? (await this.simularVarios([tid], desde, hasta)).get(tid) || null : null;
    },

    /** Lo mismo para varios, sin N+1 → Map<id, simulación> (sin quien no exista). */
    async simularVarios(ids, desde, hasta) {
        const res = new Map();
        if (!ids.length) return res;
        const [trabs] = await db.query(`${SELECT_TRAB} WHERE t.id IN (?)`, [ids]);
        const [saldos, yaVDe, feriados] = await Promise.all([
            calcular(trabs),
            fechasVDe(ids, desde),
            feriadosEntre(desde, hasta, { sinObra: true }),
        ]);
        const habilesDe = [];
        for (let d = desde; d <= hasta; d = sumarDias(d, 1)) if (C.diasHabilesEntre(d, d, feriados)) habilesDe.push(d);
        const corridos = Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000) + 1;
        for (const t of trabs) {
            const r = saldos.get(t.id);
            if (!r) { res.set(t.id, { habiles: 0, corridos: 0, nuevos: 0, saldo: null, queda: null }); continue; }
            const yaV = new Set(yaVDe.get(t.id) || []);
            const nuevos = habilesDe.filter(d => !yaV.has(d)).length;
            res.set(t.id, {
                habiles: habilesDe.length, corridos, nuevos,
                saldo: r.saldo,
                queda: C.redondear(r.saldo.despues_programado - nuevos),
            });
        }
        return res;
    },

    /**
     * Feriado proporcional al término (art. 73): días hábiles = saldo disponible a la fecha de término;
     * días corridos según la DT. Monto (sueldo base del cargo / 30 × corridos) solo con `verSueldo`.
     */
    async proporcional(id, fecha, { verSueldo = false } = {}) {
        const t = await trabajadorPorId(id);
        if (!t) return null;
        const hoy = hoyChile();
        const fechaT = fecha || t.egreso || hoy;
        if (!t.ingreso || fechaT < t.ingreso) {
            return { fecha: fechaT, dias_habiles: 0, dias_corridos: 0, monto: null, base: 'sueldo_base', sin_sueldo: false };
        }
        // Se mira el saldo AL DÍA del término: lo programado después no existe para el finiquito.
        const r = (await calcular([{ ...t, activo: 1 }], { hoy: fechaT })).get(t.id);
        const dias = Math.max(0, r ? r.saldo.disponible : 0);
        const feriados = await feriadosEntre(fechaT, sumarDias(fechaT, 120), { sinObra: true });
        const corridos = C.habilesACorridos(dias, fechaT, feriados);
        let monto = null;
        let sinSueldo = false;
        if (verSueldo) {
            const s = t.cargo_id ? await cargoSueldoService.getPorCargo(t.cargo_id) : null;
            const base = s ? Number(s.sueldo_base) : 0;
            if (base > 0) monto = Math.round((base / 30) * corridos);
            else sinSueldo = true;
        }
        return { fecha: fechaT, dias_habiles: C.redondear(dias), dias_corridos: corridos, monto, base: 'sueldo_base', sin_sueldo: sinSueldo };
    },

    /**
     * Para el Inicio de RR.HH.: activos (sin prueba) que acumulan más de 2 períodos y los que no tienen
     * saldo inicial cargado.
     */
    async pendientes() {
        const [trabs] = await db.query(`${SELECT_TRAB} WHERE t.activo = 1 AND COALESCE(t.es_prueba, 0) = 0 AND t.fecha_ingreso IS NOT NULL`);
        const saldos = await calcular(trabs);
        const fila = ({ t, saldo }) => ({
            id: t.id, nombre: nombreDe(t), rut: t.rut, cargo: t.cargo, obra: t.obra, ingreso: t.ingreso,
            disponible: saldo.disponible, programados: saldo.programados,
        });
        const acumulan = [];
        const sinSaldo = [];
        for (const r of saldos.values()) {
            if (r.saldo.acumula) acumulan.push(fila(r));
            if (r.saldo.sin_saldo_inicial) sinSaldo.push(fila(r));
        }
        acumulan.sort((a, b) => b.disponible - a.disponible);
        sinSaldo.sort((a, b) => (a.ingreso < b.ingreso ? -1 : 1));
        return { tope: C.TOPE_ACUMULACION, acumulan, sin_saldo: sinSaldo };
    },

    /** Activos para la plantilla de carga masiva (RUT, nombre, ingreso, saldo inicial vigente si hay). */
    async plantilla() {
        const [trabs] = await db.query(`${SELECT_TRAB} WHERE t.activo = 1 AND COALESCE(t.es_prueba, 0) = 0 ORDER BY t.apellido_paterno, t.nombres`);
        const movs = await movimientosDe(trabs.map(t => t.id));
        return trabs.map(t => {
            const { inicial } = separar(movs.get(t.id));
            return {
                id: t.id, rut: t.rut, nombre: nombreDe(t), ingreso: t.ingreso, obra: t.obra,
                saldo_inicial: inicial && inicial.fecha >= (t.ingreso || '') ? { fecha: inicial.fecha, dias: inicial.dias } : null,
            };
        });
    },

    /**
     * Carga masiva de saldos iniciales a una fecha de corte. Todo o nada: cualquier fila con problema → 400
     * con la lista de problemas y nada se guarda.
     */
    async cargarIniciales({ fecha_corte, filas }, userId, req) {
        const hoy = hoyChile();
        if (fecha_corte > hoy) throw errorHttp(400, 'La fecha de corte no puede ser futura', 'CORTE_FUTURO');
        if (!Array.isArray(filas) || !filas.length) throw errorHttp(400, 'No hay filas para cargar', 'SIN_FILAS');
        if (filas.length > MAX_FILAS) throw errorHttp(400, `Máximo ${MAX_FILAS} filas por carga`, 'DEMASIADAS_FILAS');

        const [trabs] = await db.query(SELECT_TRAB);
        const porRut = new Map(trabs.map(t => [normalizarRut(t.rut), t]));
        const problemas = [];
        const vistos = new Set();
        const listas = [];
        filas.forEach((f, i) => {
            const n = i + 1;
            const rut = normalizarRut(f.rut);
            const dias = Number(f.dias);
            const t = porRut.get(rut);
            if (!rut) return problemas.push({ fila: n, rut: f.rut, error: 'Falta el RUT' });
            if (vistos.has(rut)) return problemas.push({ fila: n, rut: f.rut, error: 'RUT repetido en el archivo' });
            vistos.add(rut);
            if (!t) return problemas.push({ fila: n, rut: f.rut, error: 'RUT no encontrado en Bóveda' });
            if (!Number.isFinite(dias) || dias < -60 || dias > 200) return problemas.push({ fila: n, rut: f.rut, error: 'Saldo fuera de rango (−60 a 200)' });
            if (t.ingreso && fecha_corte < t.ingreso) return problemas.push({ fila: n, rut: f.rut, error: `La fecha de corte es anterior a su ingreso (${t.ingreso})` });
            listas.push({ t, dias: C.redondear(dias) });
            return null;
        });
        if (problemas.length) throw Object.assign(errorHttp(400, 'Hay filas con problemas; no se guardó nada', 'FILAS_CON_PROBLEMAS'), { problemas });

        const previos = await movimientosDe(listas.map(l => l.t.id));
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            for (const l of listas) {
                await conn.query(
                    `INSERT INTO vacaciones_movimientos (trabajador_id, tipo, fecha, dias, motivo, creado_por)
                     VALUES (?, 'saldo_inicial', ?, ?, ?, ?)`,
                    [l.t.id, fecha_corte, l.dias, 'Carga masiva desde Excel', userId]
                );
            }
            await conn.commit();
        } catch (err) {
            await conn.rollback();
            if (esErrorEsquema(err)) throw errorHttp(409, 'Falta aplicar la migración 164. Avisa a TI.', 'MIGRACION_PENDIENTE');
            throw err;
        } finally {
            conn.release();
        }
        const reemplazados = listas.filter(l => separar(previos.get(l.t.id)).inicial).length;
        logManualActivity(userId, 'vacaciones', 'CREATE', null,
            JSON.stringify({ resumen: `Saldos de vacaciones cargados al ${fecha_corte}: ${listas.length} trabajadores (${reemplazados} reemplazados)` }), req)
            .catch(() => {});
        return { cargados: listas.length, reemplazados };
    },

    /** Saldo inicial o ajuste de una persona. */
    async registrar(id, { tipo, fecha, dias, motivo }, userId, req) {
        const t = await trabajadorPorId(id);
        if (!t) throw errorHttp(404, 'Trabajador no encontrado', 'NO_ENCONTRADO');
        const hoy = hoyChile();
        const f = fecha || hoy;
        const d = C.redondear(Number(dias));
        if (f > hoy) throw errorHttp(400, 'La fecha no puede ser futura', 'FECHA_FUTURA');
        if (t.ingreso && f < t.ingreso) throw errorHttp(400, `La fecha es anterior a su ingreso (${t.ingreso})`, 'ANTES_DEL_INGRESO');
        if (tipo === 'ajuste' && (!d || !String(motivo || '').trim())) {
            throw errorHttp(400, 'El ajuste necesita días distintos de 0 y un motivo', 'AJUSTE_INCOMPLETO');
        }
        let insertId;
        try {
            const [r] = await db.query(
                `INSERT INTO vacaciones_movimientos (trabajador_id, tipo, fecha, dias, motivo, creado_por)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [t.id, tipo, f, d, String(motivo || '').trim() || null, userId]
            );
            insertId = r.insertId;
        } catch (err) {
            if (esErrorEsquema(err)) throw errorHttp(409, 'Falta aplicar la migración 164. Avisa a TI.', 'MIGRACION_PENDIENTE');
            throw err;
        }
        const que = tipo === 'saldo_inicial' ? `Saldo de vacaciones al ${f}: ${d} días` : `Ajuste de vacaciones ${d > 0 ? '+' : ''}${d} días`;
        logManualActivity(userId, 'vacaciones', 'CREATE', insertId,
            JSON.stringify({ resumen: `${que} — ${nombreDe(t)}` }), req).catch(() => {});
        return { id: insertId };
    },

    /** Anula un movimiento (no se borra: queda quién y cuándo). */
    async anular(movId, userId, req) {
        const mid = idValido(movId);
        if (!mid) throw errorHttp(404, 'Movimiento no encontrado', 'NO_ENCONTRADO');
        let r;
        try {
            [r] = await db.query(
                'UPDATE vacaciones_movimientos SET anulado_en = NOW(), anulado_por = ? WHERE id = ? AND anulado_en IS NULL',
                [userId, mid]
            );
        } catch (err) {
            if (esErrorEsquema(err)) throw errorHttp(409, 'Falta aplicar la migración 164. Avisa a TI.', 'MIGRACION_PENDIENTE');
            throw err;
        }
        if (!r.affectedRows) throw errorHttp(404, 'Movimiento no encontrado o ya anulado', 'NO_ENCONTRADO');
        logManualActivity(userId, 'vacaciones', 'DELETE', mid, JSON.stringify({ resumen: `Movimiento de vacaciones #${mid} anulado` }), req).catch(() => {});
        return { id: mid };
    },

    _internal: { calcular, separar, cuenta },
};

module.exports = vacacionesService;
