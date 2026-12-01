/**
 * Costo de cada obra (Gestiones → Análisis → Costos, pedido Daphne 2026-12-01). Cálculos puros, sin DB:
 * el service trae las filas y acá se arman período, sueldos estimados, arriendo a mes completo,
 * ritmo/proyección y arriendo ocioso. Fechas 'YYYY-MM-DD' / meses 'YYYY-MM'.
 * Reglas: docs/reglas/rrhh-trabajadores.md § Análisis → Costo de cada obra.
 */
const { toYmd } = require('./periodosLaborales');
const { sumarMeses, mesDe } = require('./analisisCalculos');

const MAX_MESES_OBRA = 240;
/** Una obra activa sin asistencia hace más de estos días se considera parada (arriendo ocioso). */
const DIAS_SIN_ASISTENCIA = 30;
/** Ritmo = promedio de los últimos N meses completos. */
const MESES_RITMO = 3;

const ymd = (v) => (v ? toYmd(v) : null);

/** Meses 'YYYY-MM' entre dos fechas (inclusive). */
function mesesEntre(desde, hasta) {
    const out = [];
    const fin = mesDe(hasta);
    for (let m = mesDe(desde); m <= fin && out.length < MAX_MESES_OBRA; m = sumarMeses(m, 1)) out.push(m);
    return out;
}

/** Días entre dos 'YYYY-MM-DD' (hasta − desde). */
function diasEntre(desde, hasta) {
    return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
}

/**
 * Período de la obra: inicio = fecha_inicio → asistencia_desde → primera asistencia → creación; fin =
 * (finalizada) fecha_termino → última asistencia → hoy; (en curso) hoy. Nunca pasa de hoy ni queda al revés.
 */
function periodoObra(o, hoy) {
    let inicio = ymd(o.fecha_inicio) || ymd(o.asistencia_desde) || ymd(o.primera_asistencia) || ymd(o.created_at) || hoy;
    let fin = o.finalizada ? (ymd(o.fecha_termino) || ymd(o.ultima_asistencia) || hoy) : hoy;
    if (fin > hoy) fin = hoy;
    if (inicio > fin) inicio = fin;
    return { inicio, fin, meses: mesesEntre(inicio, fin), en_curso: !o.finalizada };
}

/** Días de lunes a viernes del mes calendario (con feriados: la asistencia los marca como día pagado). */
function diasHabilesMes(mes) {
    const [y, m] = mes.split('-').map(Number);
    const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let n = 0;
    for (let d = 1; d <= total; d++) {
        const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
        if (dow !== 0 && dow !== 6) n++;
    }
    return n;
}

/**
 * Sueldo ESTIMADO por fila (obra, trabajador, mes): sueldo mensual del cargo × días pagados de lunes a
 * viernes en la obra ÷ días de lunes a viernes del mes. La fila vigente deja un solo registro por persona
 * y día, así que la suma de un trabajador en un mes nunca pasa de un sueldo; igual se topa por seguridad.
 * `sueldoDe(cargo_id)` → monto mensual o null (cargo sin sueldo: sus días se cuentan aparte).
 */
function sueldosEstimados(filas, sueldoDe) {
    const porTrabMes = new Map();
    for (const f of filas) {
        const k = `${f.trabajador_id}|${f.mes}`;
        porTrabMes.set(k, (porTrabMes.get(k) || 0) + Number(f.dias || 0));
    }
    return filas.map((f) => {
        const dias = Number(f.dias || 0);
        const habiles = diasHabilesMes(f.mes);
        const totalMes = porTrabMes.get(`${f.trabajador_id}|${f.mes}`) || dias;
        const sueldo = sueldoDe(f.cargo_id);
        // Si (por datos raros) suma más días que hábiles, se reparte un sueldo entre sus obras.
        const factor = totalMes > habiles ? dias / totalMes : dias / habiles;
        return {
            obra_id: f.obra_id, trabajador_id: f.trabajador_id, cargo_id: f.cargo_id ?? null, mes: f.mes, dias,
            monto: sueldo ? sueldo * Math.min(factor, 1) : 0,
            sin_sueldo: !sueldo,
        };
    });
}

/**
 * Cantidad MÁXIMA de un ítem en una obra en cada mes, reconstruida hacia atrás desde el stock de hoy con
 * los movimientos del kardex ([{ fecha, delta }]). Solo meses desde `kardexDesde` (antes no hay registro).
 */
function cantidadesPorMes(stockHoy, movimientos, meses, kardexDesde) {
    const movs = [...movimientos].map(m => ({ fecha: ymd(m.fecha), delta: Number(m.delta) || 0 }))
        .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
    // Cantidad antes del primer movimiento registrado.
    let q = (Number(stockHoy) || 0) - movs.reduce((s, m) => s + m.delta, 0);
    const mesKardex = kardexDesde ? mesDe(ymd(kardexDesde)) : null;
    const out = {};
    let i = 0;
    for (const mes of meses) {
        // Avanza los movimientos de meses anteriores.
        while (i < movs.length && mesDe(movs[i].fecha) < mes) { q += movs[i].delta; i++; }
        let max = q;
        while (i < movs.length && mesDe(movs[i].fecha) === mes) { q += movs[i].delta; i++; max = Math.max(max, q); }
        if (mesKardex && mes < mesKardex) continue;
        if (max > 0) out[mes] = max;
    }
    return out;
}

/**
 * Arriendo a MES COMPLETO de una obra: por cada ítem y mes, cantidad máxima × precio mensual × (m2 o 1);
 * al total se le aplica el descuento de la obra. `items` = [{ item_id, precio, m2, stock, movs }].
 */
function arriendoObra(items, meses, kardexDesde, descuentoPct = 0) {
    const factor = 1 - (Number(descuentoPct) || 0) / 100;
    const porMes = {};
    const porItem = [];
    for (const it of items) {
        const unit = (Number(it.precio) || 0) * (Number(it.m2) || 1) * factor;
        if (!unit) continue;
        const cant = cantidadesPorMes(it.stock, it.movs || [], meses, kardexDesde);
        let total = 0;
        let mesesCobrados = 0;
        for (const [mes, q] of Object.entries(cant)) {
            const monto = q * unit;
            porMes[mes] = (porMes[mes] || 0) + monto;
            total += monto;
            mesesCobrados++;
        }
        if (total > 0) porItem.push({ item_id: it.item_id, monto: total, meses: mesesCobrados, cantidad_hoy: Number(it.stock) || 0 });
    }
    return { porMes, porItem, total: porItem.reduce((s, x) => s + x.monto, 0) };
}

/** Arriendo mensual de lo que hay HOY en la obra (con descuento). */
function arriendoMensualHoy(items, descuentoPct = 0) {
    const factor = 1 - (Number(descuentoPct) || 0) / 100;
    return items.reduce((s, it) => s + Math.max(Number(it.stock) || 0, 0) * (Number(it.precio) || 0) * (Number(it.m2) || 1) * factor, 0);
}

/**
 * Ritmo (promedio de los últimos 3 meses COMPLETOS con gasto) y proyección:
 *  · con presupuesto: en cuántos meses y en qué mes se acaba al ritmo actual (null si ya se pasó o no hay ritmo);
 *  · con fecha de término futura: total proyectado a esa fecha.
 * `serie` = [{ mes, total }] en orden. Una obra finalizada no proyecta.
 */
function ritmoYProyeccion(serie, { gastado, presupuesto, fechaTermino, finalizada, hoy }) {
    const mesHoy = mesDe(hoy);
    const completos = serie.filter(s => s.mes < mesHoy);
    const ultimos = completos.slice(-MESES_RITMO);
    const ritmo = ultimos.length ? ultimos.reduce((s, x) => s + x.total, 0) / ultimos.length : null;
    const out = { ritmo_mensual: ritmo, meses_para_agotar: null, mes_agota: null, total_al_termino: null, fecha_termino: null };
    if (finalizada || !ritmo) return out;
    if (presupuesto && presupuesto > gastado) {
        const meses = (presupuesto - gastado) / ritmo;
        out.meses_para_agotar = meses;
        out.mes_agota = sumarMeses(mesHoy, Math.ceil(meses));
    }
    const fin = ymd(fechaTermino);
    if (fin && fin > hoy) {
        const mesesRestantes = Math.max(mesesEntre(hoy, fin).length - 1, 0);
        out.total_al_termino = gastado + ritmo * mesesRestantes;
        out.fecha_termino = fin;
    }
    return out;
}

/**
 * ¿La obra está pagando arriendo sin uso? Finalizada con stock, o en curso sin asistencia hace más de 30
 * días (solo si alguna vez tomó asistencia: hay obras que no la toman).
 */
function motivoOcioso(o, hoy) {
    if (o.finalizada) return { motivo: 'finalizada', dias: null };
    const ult = ymd(o.ultima_asistencia);
    if (!ult) return null;
    const dias = diasEntre(ult, hoy);
    return dias > DIAS_SIN_ASISTENCIA ? { motivo: 'sin_asistencia', dias } : null;
}

/** Porcentaje usado del presupuesto (null sin presupuesto). */
const pctUsado = (gastado, presupuesto) => (presupuesto > 0 ? Math.round((gastado / presupuesto) * 1000) / 10 : null);

module.exports = {
    DIAS_SIN_ASISTENCIA, MESES_RITMO,
    mesesEntre, diasEntre, periodoObra, diasHabilesMes, sueldosEstimados, cantidadesPorMes, arriendoObra,
    arriendoMensualHoy, ritmoYProyeccion, motivoOcioso, pctUsado,
};
