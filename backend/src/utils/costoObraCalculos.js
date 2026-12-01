/** Costo de cada obra (Análisis → Costos): cálculos puros. Reglas: docs/reglas/rrhh-trabajadores.md § Costo de cada obra. */
const { toYmd } = require('./periodosLaborales');
const { sumarMeses, mesDe, mesesEntre, diasEntre, porcentaje, utc } = require('./analisisCalculos');

const DIAS_SIN_ASISTENCIA = 30;
const MESES_RITMO = 3;

/** Inicio: fecha_inicio → asistencia_desde → primera asistencia → creación. Fin: (finalizada) término → última asistencia; si no, hoy. */
function periodoObra(o, hoy) {
    let inicio = toYmd(o.fecha_inicio) || toYmd(o.asistencia_desde) || toYmd(o.primera_asistencia) || toYmd(o.created_at) || hoy;
    let fin = o.finalizada ? (toYmd(o.fecha_termino) || toYmd(o.ultima_asistencia) || hoy) : hoy;
    if (fin > hoy) fin = hoy;
    if (inicio > fin) inicio = fin;
    return { inicio, fin, meses: mesesEntre(inicio, fin), en_curso: !o.finalizada };
}

/** Días de lunes a viernes del mes (los feriados cuentan: la asistencia los marca como pagados). */
function diasHabilesMes(mes) {
    let n = 0;
    for (let d = utc(`${mes}-01`); mesDe(d.toISOString()) === mes; d.setUTCDate(d.getUTCDate() + 1)) n += d.getUTCDay() % 6 ? 1 : 0;
    return n;
}

/**
 * Sueldo ESTIMADO por fila (obra, trabajador, mes): sueldo del cargo × días pagados lun–vie en la obra ÷ días lun–vie
 * del mes. Nunca más de un sueldo por persona y mes. `sueldoDe(cargo_id)` → monto o null (sin sueldo: se cuenta aparte).
 */
function sueldosEstimados(filas, sueldoDe) {
    const totalMes = new Map();
    for (const f of filas) totalMes.set(`${f.trabajador_id}|${f.mes}`, (totalMes.get(`${f.trabajador_id}|${f.mes}`) || 0) + Number(f.dias || 0));
    return filas.map((f) => {
        const dias = Number(f.dias || 0);
        const habiles = diasHabilesMes(f.mes);
        const total = totalMes.get(`${f.trabajador_id}|${f.mes}`) || dias;
        const sueldo = sueldoDe(f.cargo_id);
        return { obra_id: f.obra_id, trabajador_id: f.trabajador_id, cargo_id: f.cargo_id ?? null, mes: f.mes, dias,
            monto: sueldo ? sueldo * Math.min(total > habiles ? dias / total : dias / habiles, 1) : 0, sin_sueldo: !sueldo };
    });
}

/** Cantidad MÁXIMA de un ítem en cada mes, reconstruida hacia atrás desde el stock de hoy con el kardex. Solo desde `kardexDesde`. */
function cantidadesPorMes(stockHoy, movimientos, meses, kardexDesde) {
    const movs = movimientos.map(m => ({ fecha: toYmd(m.fecha), delta: Number(m.delta) || 0 })).sort((a, b) => a.fecha.localeCompare(b.fecha));
    let q = (Number(stockHoy) || 0) - movs.reduce((s, m) => s + m.delta, 0);
    const mesKardex = kardexDesde ? mesDe(toYmd(kardexDesde)) : null;
    const out = {};
    let i = 0;
    for (const mes of meses) {
        while (i < movs.length && mesDe(movs[i].fecha) < mes) q += movs[i++].delta;
        let max = q;
        while (i < movs.length && mesDe(movs[i].fecha) === mes) { q += movs[i++].delta; max = Math.max(max, q); }
        if ((!mesKardex || mes >= mesKardex) && max > 0) out[mes] = max;
    }
    return out;
}

/** Precio mensual de un ítem con m2 y descuento de la obra. */
const precio = (it, descuentoPct) => (Number(it.precio) || 0) * (Number(it.m2) || 1) * (1 - (Number(descuentoPct) || 0) / 100);

/** Arriendo a MES COMPLETO: por ítem y mes, cantidad máxima × precio. `items` = [{ item_id, precio, m2, stock, movs }]. */
function arriendoObra(items, meses, kardexDesde, descuentoPct = 0) {
    const porMes = {};
    const porItem = [];
    for (const it of items) {
        const unit = precio(it, descuentoPct);
        if (!unit) continue;
        const cant = Object.entries(cantidadesPorMes(it.stock, it.movs || [], meses, kardexDesde));
        for (const [mes, q] of cant) porMes[mes] = (porMes[mes] || 0) + q * unit;
        const total = cant.reduce((s, [, q]) => s + q * unit, 0);
        if (total > 0) porItem.push({ item_id: it.item_id, monto: total, meses: cant.length, cantidad_hoy: Number(it.stock) || 0 });
    }
    return { porMes, porItem, total: porItem.reduce((s, x) => s + x.monto, 0) };
}

/** Arriendo mensual de lo que hay HOY en la obra (con descuento). */
const arriendoMensualHoy = (items, descuentoPct = 0) => items.reduce((s, it) => s + Math.max(Number(it.stock) || 0, 0) * precio(it, descuentoPct), 0);

/**
 * Ritmo = promedio de los últimos 3 meses completos. Con presupuesto: en cuántos meses se agota; con término futuro: total
 * proyectado. Una obra finalizada no proyecta. `serie` = [{ mes, total }] en orden.
 */
function ritmoYProyeccion(serie, { gastado, presupuesto, fechaTermino, finalizada, hoy }) {
    const ultimos = serie.filter(s => s.mes < mesDe(hoy)).slice(-MESES_RITMO);
    const ritmo = ultimos.length ? ultimos.reduce((s, x) => s + x.total, 0) / ultimos.length : null;
    const out = { ritmo_mensual: ritmo, meses_para_agotar: null, mes_agota: null, total_al_termino: null, fecha_termino: null };
    if (finalizada || !ritmo) return out;
    if (presupuesto && presupuesto > gastado) {
        out.meses_para_agotar = (presupuesto - gastado) / ritmo;
        out.mes_agota = sumarMeses(mesDe(hoy), Math.ceil(out.meses_para_agotar));
    }
    const fin = toYmd(fechaTermino);
    if (fin && fin > hoy) Object.assign(out, { total_al_termino: gastado + ritmo * Math.max(mesesEntre(hoy, fin).length - 1, 0), fecha_termino: fin });
    return out;
}

/** Arriendo sin uso: obra finalizada, o en curso sin asistencia hace más de 30 días (solo si alguna vez la tomó). */
function motivoOcioso(o, hoy) {
    if (o.finalizada) return { motivo: 'finalizada', dias: null };
    const ult = toYmd(o.ultima_asistencia);
    const dias = ult ? diasEntre(ult, hoy) : 0;
    return dias > DIAS_SIN_ASISTENCIA ? { motivo: 'sin_asistencia', dias } : null;
}

module.exports = {
    DIAS_SIN_ASISTENCIA, MESES_RITMO, mesesEntre, diasEntre, periodoObra, diasHabilesMes, sueldosEstimados, cantidadesPorMes,
    arriendoObra, arriendoMensualHoy, ritmoYProyeccion, motivoOcioso, pctUsado: porcentaje,
};
