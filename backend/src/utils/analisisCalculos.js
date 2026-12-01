/** Cálculos puros del Análisis de trabajadores (reglas: docs/reglas/rrhh-trabajadores.md § Análisis). Fechas 'YYYY-MM-DD', meses 'YYYY-MM'. */
const { periodosDe, parseCerrados, toYmd } = require('./periodosLaborales');

const RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const mesDe = (ymd) => String(ymd).slice(0, 7);
function sumarMeses(mes, n) {
    const [y, m] = mes.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
const ultimoDia = (mes) => `${mes}-${String(new Date(...mes.split('-').map(Number), 0).getDate()).padStart(2, '0')}`;
/** Meses entre dos fechas o meses (inclusive), con tope. */
function mesesEntre(desde, hasta, max = 240) {
    const out = [];
    for (let m = mesDe(desde); m <= mesDe(hasta) && out.length < max; m = sumarMeses(m, 1)) out.push(m);
    return out;
}
const utc = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const diasEntre = (desde, hasta) => Math.round((utc(hasta) - utc(desde)) / 86400000);
/** 0 = lunes … 6 = domingo. */
const diaSemana = (ymd) => (utc(ymd).getUTCDay() + 6) % 7;
const porcentaje = (n, total) => (total > 0 ? Math.round((n / total) * 1000) / 10 : null);

/** Rango del análisis: 12 meses por defecto terminando en el actual, máx. 24, `hasta` nunca pasa de hoy. */
function rangoMeses(query = {}, hoy) {
    const mesHoy = mesDe(hoy);
    let hasta = RE_MES.test(String(query.hasta || '')) ? String(query.hasta) : mesHoy;
    if (hasta > mesHoy) hasta = mesHoy;
    let desde = RE_MES.test(String(query.desde || '')) ? String(query.desde) : sumarMeses(hasta, -11);
    if (desde > hasta) desde = hasta;
    const meses = mesesEntre(desde, hasta, 120).slice(-24);
    const fin = ultimoDia(meses[meses.length - 1]);
    return { meses, fechaDesde: `${meses[0]}-01`, fechaHasta: fin > hoy ? hoy : fin };
}

const periodosFila = (t) => periodosDe(
    { fecha_ingreso: toYmd(t.fecha_ingreso), fecha_desvinculacion: toYmd(t.fecha_desvinculacion) }, parseCerrados(t.periodos_cerrados));

/**
 * Por mes: dotación al cierre (algún período cubre el último día, o hoy) e ingresos (períodos que empiezan en el mes;
 * un reingreso cuenta, un período repetido por el flujo viejo de reactivar no se cuenta dos veces).
 */
function serieDotacion(trabajadores, meses, hoy) {
    const filas = trabajadores.map(t => {
        const ps = periodosFila(t);
        return { ps, inicios: [...new Set(ps.map(p => p.desde).filter(Boolean))].sort() };
    });
    return meses.map(mes => {
        const corte = ultimoDia(mes) > hoy ? hoy : ultimoDia(mes);
        let dotacion = 0, ingresos = 0, reingresos = 0;
        for (const f of filas) {
            if (f.ps.some(p => (!p.desde || p.desde <= corte) && (!p.hasta || p.hasta >= corte))) dotacion += 1;
            f.inicios.forEach((d, i) => { if (mesDe(d) === mes) { ingresos += 1; if (i > 0) reingresos += 1; } });
        }
        return { mes, dotacion, ingresos, reingresos, parcial: mes === mesDe(hoy) };
    });
}

/** Etiqueta del tramo: el primer corte que `v` no alcanza (o el último). */
const tramo = (v, cortes, etiquetas) => etiquetas[cortes.findIndex(c => v < c)] ?? etiquetas[etiquetas.length - 1];
const TRAMOS_EDAD = ['Menos de 25', '25 a 34', '35 a 44', '45 a 54', '55 a 64', '65 o más'];
function tramoEdad(fechaNacimiento, hoy) {
    const f = toYmd(fechaNacimiento);
    if (!f) return 'Sin dato';
    const [y1, m1, d1] = f.split('-').map(Number);
    const [y2, m2, d2] = hoy.split('-').map(Number);
    const e = y2 - y1 - ((m2 < m1 || (m2 === m1 && d2 < d1)) ? 1 : 0);
    return e < 14 || e > 100 ? 'Sin dato' : tramo(e, [25, 35, 45, 55, 65], TRAMOS_EDAD);
}
const TRAMOS_ANTIGUEDAD = ['Menos de 3 meses', '3 a 6 meses', '6 a 12 meses', '1 a 2 años', '2 a 5 años', '5 años o más'];
/** Antigüedad del período actual (desde fecha_ingreso). */
function tramoAntiguedad(fechaIngreso, hoy) {
    const f = toYmd(fechaIngreso);
    return !f || f > hoy ? 'Sin dato' : tramo(diasEntre(f, hoy), [91, 183, 365, 730, 1826], TRAMOS_ANTIGUEDAD);
}

/** Agrupa por clave: `nuevo(fila)` crea el grupo la primera vez y `sumar(grupo, fila)` acumula. */
function grupos(lista, clave, nuevo, sumar) {
    const m = new Map();
    for (const x of lista) {
        const k = String(clave(x) ?? 'null');
        if (!m.has(k)) m.set(k, nuevo(x));
        sumar(m.get(k), x);
    }
    return [...m.values()];
}

/** Cuenta por etiqueta → [{ etiqueta, n }] de mayor a menor (o por `orden`). Vacíos → 'Sin dato'; `top` junta el resto en 'Otros'. */
function contar(lista, fn, { orden = null, top = null } = {}) {
    const etiqueta = (x) => { const v = fn(x); return v == null || String(v).trim() === '' ? 'Sin dato' : String(v).trim(); };
    let res = grupos(lista, etiqueta, x => ({ etiqueta: etiqueta(x), n: 0 }), g => { g.n += 1; });
    const idx = (e) => { const i = orden.indexOf(e); return i === -1 ? orden.length + (e === 'Sin dato' ? 1 : 0) : i; };
    res.sort(orden ? (a, b) => idx(a.etiqueta) - idx(b.etiqueta) : (a, b) => b.n - a.n || a.etiqueta.localeCompare(b.etiqueta));
    if (top && res.length > top) res = [...res.slice(0, top), { etiqueta: 'Otros', n: res.slice(top).reduce((s, x) => s + x.n, 0) }];
    return res;
}

/** Agrupa filas por id y nombre → [{ id, etiqueta, n }] de mayor a menor. Sin id → 'Sin dato'. `extra(fila)` agrega campos. */
const agrupar = (lista, idKey, labelKey, extra = null) => grupos(lista, x => x[idKey],
    x => ({ id: x[idKey] ?? null, etiqueta: x[idKey] == null ? 'Sin dato' : (x[labelKey] || `#${x[idKey]}`), n: 0, ...(extra ? extra(x) : {}) }),
    (g, x) => { g.n += Number(x.n ?? 1) || 0; })
    .sort((a, b) => b.n - a.n || String(a.etiqueta).localeCompare(String(b.etiqueta), 'es'));

function mediana(nums) {
    const v = nums.filter(n => Number.isFinite(n)).sort((a, b) => a - b);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

/** Día hábil siguiente (lun–vie; los feriados no se saltan). */
function siguienteHabil(ymd) {
    const dt = utc(ymd);
    do { dt.setUTCDate(dt.getUTCDate() + 1); } while (dt.getUTCDay() === 0 || dt.getUTCDay() === 6);
    return dt.toISOString().slice(0, 10);
}

/** Racha más larga de faltas en días hábiles seguidos (el fin de semana no corta) → { dias, desde, hasta } o null. */
function rachaMaxima(fechas) {
    const fs = [...new Set((fechas || []).map(toYmd).filter(Boolean))].sort();
    if (!fs.length) return null;
    let mejor = { dias: 1, desde: fs[0], hasta: fs[0] };
    let actual = mejor;
    for (let i = 1; i < fs.length; i++) {
        actual = siguienteHabil(fs[i - 1]) === fs[i] ? { ...actual, dias: actual.dias + 1, hasta: fs[i] } : { dias: 1, desde: fs[i], hasta: fs[i] };
        if (actual.dias > mejor.dias) mejor = actual;
    }
    return mejor;
}

/** Faltas por día de la semana (lun–vie) → [{ etiqueta, n }]. */
function faltasPorDiaSemana(fechas) {
    const n = [0, 0, 0, 0, 0];
    for (const f of new Set((fechas || []).map(toYmd).filter(Boolean))) if (diaSemana(f) < 5) n[diaSemana(f)] += 1;
    return ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'].map((etiqueta, i) => ({ etiqueta, n: n[i] }));
}

/** Días trabajados sumando períodos (los solapados se unen; uno abierto llega hasta hoy; sin inicio se ignora). */
function antiguedadTotal(periodos, hoy) {
    const tramos = (periodos || []).filter(p => p && p.desde && p.desde <= hoy)
        .map(p => ({ desde: p.desde, hasta: !p.hasta || p.hasta > hoy ? hoy : p.hasta }))
        .filter(p => p.hasta >= p.desde).sort((a, b) => a.desde.localeCompare(b.desde));
    let total = 0, cur = null;
    for (const t of tramos) {
        if (cur && t.desde <= cur.hasta) { if (t.hasta > cur.hasta) cur.hasta = t.hasta; continue; }
        if (cur) total += diasEntre(cur.desde, cur.hasta);
        cur = { ...t };
    }
    return cur ? total + diasEntre(cur.desde, cur.hasta) : total;
}

module.exports = {
    rangoMeses, serieDotacion, agrupar, grupos, tramoEdad, tramoAntiguedad, contar, mediana, porcentaje, diasEntre,
    TRAMOS_EDAD, TRAMOS_ANTIGUEDAD, sumarMeses, ultimoDia, mesDe, mesesEntre, utc, diaSemana,
    rachaMaxima, faltasPorDiaSemana, antiguedadTotal, periodosFila,
};
