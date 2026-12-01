/**
 * Costo de cada obra desde su inicio — Análisis → Costos (reglas: docs/reglas/rrhh-trabajadores.md § Costo de cada obra).
 * Sueldos ESTIMADOS (cargo y sueldo actuales); arriendo con `inventario.resumen.ver_valores` (kardex, mes completo, sin
 * consumibles ni ítems LOLS); otros gastos y presupuesto con `costos.gestionar`. Incluye finalizadas, nunca las de prueba.
 */
const pool = require('../config/db');
const { hoyChile } = require('../utils/fechaChile');
const { toYmd } = require('../utils/periodosLaborales');
const K = require('../utils/costoObraCalculos');
const { grupos } = require('../utils/analisisCalculos');
const { VIGENTE, idValido } = require('./analisisTrabajadores.service');
const { SQL_NETO } = require('./costos.service');

/** Categorías de Costos de obra que ya cubre el cálculo (no se suman dos veces). */
const CATEGORIAS_CUBIERTAS = ['sueldos', 'anticipos', 'sueldos_administracion', 'arriendo_equipos'];
const redondo = (n) => (n == null ? null : Math.round(n));
const q = async (sql, params) => (await pool.query(sql, params))[0];
const porObra = (filas) => { const m = new Map(); for (const x of filas) m.set(x.obra_id, [...(m.get(x.obra_id) || []), x]); return m; };

async function leer({ obra_id, empresa_id }, { verArriendo, verCostos }) {
    const where = ['o.es_prueba = 0', '(o.activa = 1 OR o.finalizada = 1)'];
    const params = [];
    if (obra_id) { where.push('o.id = ?'); params.push(obra_id); }
    if (empresa_id) { where.push('o.empresa_id = ?'); params.push(empresa_id); }
    const obras = await q(
        `SELECT o.id, o.nombre, o.empresa_id, o.finalizada, o.fecha_inicio, o.fecha_termino, o.asistencia_desde,
                o.created_at, aa.primera AS primera_asistencia, aa.ultima AS ultima_asistencia
           FROM obras o
           LEFT JOIN (SELECT obra_id, MIN(fecha) AS primera, MAX(fecha) AS ultima FROM asistencias GROUP BY obra_id) aa ON aa.obra_id = o.id
          WHERE ${where.join(' AND ')}
          ORDER BY o.nombre`, params);
    if (!obras.length) return { obras };
    const ids = [obras.map(o => o.id)];
    const dias = await q(
        `SELECT a.obra_id, a.trabajador_id, t.cargo_id, DATE_FORMAT(a.fecha, '%Y-%m') AS mes, COUNT(*) AS dias
           FROM asistencias a
           JOIN estados_asistencia ea ON ea.id = a.estado_id AND ea.cuenta_dia_trabajado = 1
           JOIN trabajadores t ON t.id = a.trabajador_id AND t.es_prueba = 0
          WHERE a.obra_id IN (?) AND WEEKDAY(a.fecha) < 5 ${VIGENTE}
          GROUP BY a.obra_id, a.trabajador_id, t.cargo_id, mes`, ids);
    const cargos = new Map((await q(
        `SELECT c.id, c.nombre, s.sueldo_base + s.bono_colacion + s.bono_movilizacion AS mensual
           FROM cargos c LEFT JOIN cargo_sueldos s ON s.cargo_id = c.id`)).map(r => [r.id, { nombre: r.nombre, mensual: Number(r.mensual) || 0 }]));
    const d = { obras, cargos, sueldos: porObra(K.sueldosEstimados(dias, id => cargos.get(id)?.mensual || null)) };
    if (verArriendo) {
        const items = await q(
            `SELECT i.id, i.descripcion, i.valor_arriendo, i.m2, c.nombre AS categoria
               FROM items_inventario i LEFT JOIN categorias_inventario c ON c.id = i.categoria_id
              WHERE i.es_consumible = 0 AND i.propietario = 'dedalius'`);
        d.items = new Map(items.map(i => [i.id, i]));
        d.stock = porObra(await q('SELECT obra_id, item_id, cantidad, valor_arriendo_override FROM ubicaciones_stock WHERE obra_id IN (?)', ids));
        d.movs = porObra(await q(
            `SELECT obra_id, item_id, DATE(created_at) AS fecha, (cantidad_nueva - cantidad_anterior) AS delta
               FROM stock_movimientos WHERE obra_id IN (?) ORDER BY created_at, id`, ids));
        const [desde] = await q('SELECT MIN(created_at) AS desde FROM stock_movimientos');
        d.kardexDesde = desde?.desde ? toYmd(desde.desde) : null;
        d.descuentos = new Map((await q('SELECT obra_id, porcentaje FROM descuentos_obra WHERE obra_id IN (?)', ids)).map(x => [x.obra_id, Number(x.porcentaje) || 0]));
    }
    if (verCostos) {
        d.gastos = porObra(await q(
            `SELECT g.obra_id, DATE_FORMAT(g.fecha, '%Y-%m') AS mes, SUM(${SQL_NETO}) AS neto
               FROM costo_gastos g
              WHERE g.obra_id IN (?) AND g.tipo_documento <> 'planilla'
                AND (g.categoria IS NULL OR g.categoria NOT IN (?))
              GROUP BY g.obra_id, mes`, [ids[0], CATEGORIAS_CUBIERTAS]));
        const pres = await q(
            `SELECT p.obra_id, p.gg_pct, p.imprevistos_pct, COALESCE(SUM(ROUND(pa.cantidad * pa.precio_unitario)), 0) AS cd,
                    COUNT(pa.id) AS partidas
               FROM costo_presupuestos p LEFT JOIN costo_partidas pa ON pa.presupuesto_id = p.id
              WHERE p.obra_id IN (?)
              GROUP BY p.id`, ids);
        // Igual que costosService.listarObras: costo directo + GG + imprevistos.
        d.presupuestos = new Map(pres.filter(p => Number(p.cd) && Number(p.partidas)).map(p => {
            const cd = Number(p.cd);
            return [p.obra_id, cd + Math.round(cd * (Number(p.gg_pct) || 0) / 100) + Math.round(cd * (Number(p.imprevistos_pct) || 0) / 100)];
        }));
    }
    return d;
}

/** Ítems arrendables de una obra en el formato de `arriendoObra` (stock de hoy + kardex). */
function itemsDeObra(obraId, d) {
    const porItem = new Map();
    const de = (id) => porItem.get(id) || porItem.set(id, { item_id: id, precio: Number(d.items.get(id).valor_arriendo) || 0, m2: d.items.get(id).m2, stock: 0, movs: [] }).get(id);
    for (const s of d.stock.get(obraId) || []) {
        if (!d.items.has(s.item_id)) continue;
        const x = de(s.item_id);
        x.stock = Number(s.cantidad) || 0;
        if (s.valor_arriendo_override != null) x.precio = Number(s.valor_arriendo_override) || 0;
    }
    for (const m of d.movs.get(obraId) || []) if (d.items.has(m.item_id)) de(m.item_id).movs.push(m);
    return [...porItem.values()];
}

/** Costo de una obra; `detalle` agrega por cargo, arriendo por categoría y top ítems. */
function costoDe(o, d, { verArriendo, verCostos }, detalle, hoy) {
    const periodo = K.periodoObra(o, hoy);
    const serie = new Map();
    const fila = (mes) => serie.get(mes) || serie.set(mes, { mes, sueldos: 0, arriendo: verArriendo ? 0 : null, otros: verCostos ? 0 : null }).get(mes);
    periodo.meses.forEach(fila);

    const sueldos = d.sueldos.get(o.id) || [];
    for (const s of sueldos) fila(s.mes).sueldos += s.monto;
    const diasPersona = sueldos.reduce((a, s) => a + s.dias, 0);
    const diasSinSueldo = sueldos.reduce((a, s) => a + (s.sin_sueldo ? s.dias : 0), 0);

    let arriendo = null, mensualHoy = null, r = null;
    if (verArriendo) {
        const items = itemsDeObra(o.id, d);
        const desc = d.descuentos.get(o.id) || 0;
        r = K.arriendoObra(items, periodo.meses, d.kardexDesde, desc);
        for (const [mes, monto] of Object.entries(r.porMes)) fila(mes).arriendo += monto;
        arriendo = r.total;
        mensualHoy = K.arriendoMensualHoy(items, desc);
    }
    let otros = null;
    const presupuesto = verCostos ? d.presupuestos.get(o.id) ?? null : null;
    if (verCostos) {
        otros = 0;
        for (const g of d.gastos.get(o.id) || []) { fila(g.mes).otros += Number(g.neto) || 0; otros += Number(g.neto) || 0; }
    }

    const sueldosTotal = [...serie.values()].reduce((a, x) => a + x.sueldos, 0);
    const total = sueldosTotal + (arriendo || 0) + (otros || 0);
    const meses = [...serie.values()].sort((a, b) => (a.mes < b.mes ? -1 : 1)).map(x => ({ ...x, total: x.sueldos + (x.arriendo || 0) + (x.otros || 0) }));
    const proy = K.ritmoYProyeccion(meses, { gastado: total, presupuesto, fechaTermino: o.fecha_termino, finalizada: !!o.finalizada, hoy });
    const ocioso = verArriendo && mensualHoy > 0 ? K.motivoOcioso(o, hoy) : null;
    const conSueldo = diasPersona - diasSinSueldo;
    let acumulado = 0;
    const base = {
        obra_id: o.id, nombre: o.nombre, empresa_id: o.empresa_id, finalizada: !!o.finalizada,
        inicio: periodo.inicio, fin: periodo.fin, meses: periodo.meses.length,
        sueldos: redondo(sueldosTotal), dias_persona: diasPersona, dias_sin_sueldo: diasSinSueldo,
        arriendo: redondo(arriendo), arriendo_mensual_hoy: redondo(mensualHoy),
        arriendo_desde: d.kardexDesde && d.kardexDesde > periodo.inicio ? d.kardexDesde : null,
        otros: redondo(otros), total: redondo(total),
        presupuesto: redondo(presupuesto), pct_presupuesto: presupuesto == null ? null : K.pctUsado(total, presupuesto),
        costo_mes: periodo.meses.length ? redondo(total / periodo.meses.length) : null,
        // Solo los días con sueldo cargado: un cargo sin sueldo no puede abaratar el día.
        costo_persona_dia: conSueldo > 0 ? redondo(total / conSueldo) : null,
        ritmo_mensual: redondo(proy.ritmo_mensual),
        meses_para_agotar: proy.meses_para_agotar == null ? null : Math.round(proy.meses_para_agotar * 10) / 10,
        mes_agota: proy.mes_agota, total_al_termino: redondo(proy.total_al_termino), fecha_termino_prevista: proy.fecha_termino,
        ocioso: ocioso ? { ...ocioso, arriendo_mensual: redondo(mensualHoy) } : null,
        serie: meses.map(x => ({
            mes: x.mes, sueldos: redondo(x.sueldos), arriendo: redondo(x.arriendo), otros: redondo(x.otros),
            total: redondo(x.total), acumulado: redondo(acumulado += x.total),
        })),
    };
    if (!detalle) return base;
    const item = (id) => d.items.get(id);
    return {
        ...base,
        por_cargo: grupos(sueldos, s => s.cargo_id ?? 0,
            s => ({ id: s.cargo_id, etiqueta: d.cargos.get(s.cargo_id)?.nombre || 'Sin cargo', dias: 0, monto: 0, sin_sueldo: s.sin_sueldo }),
            (c, s) => { c.dias += s.dias; c.monto += s.monto; })
            .map(c => ({ ...c, monto: redondo(c.monto) })).sort((a, b) => b.monto - a.monto || b.dias - a.dias),
        arriendo_por_categoria: r && grupos(r.porItem, p => item(p.item_id).categoria || 'Sin categoría',
            p => ({ etiqueta: item(p.item_id).categoria || 'Sin categoría', monto: 0 }), (c, p) => { c.monto += p.monto; })
            .map(c => ({ ...c, monto: redondo(c.monto) })).sort((a, b) => b.monto - a.monto),
        top_items: r && [...r.porItem].sort((a, b) => b.monto - a.monto).slice(0, 10).map(p => ({
            item_id: p.item_id, etiqueta: item(p.item_id).descripcion, categoria: item(p.item_id).categoria,
            meses: p.meses, cantidad_hoy: p.cantidad_hoy, monto: redondo(p.monto),
        })),
    };
}

async function calcular(filtro, permisos, detalle = false) {
    const hoy = hoyChile();
    const d = await leer(filtro, permisos);
    return { hoy, filas: d.obras.map(o => costoDe(o, d, permisos, detalle, hoy)) };
}

/** Lista de obras con su costo desde el inicio + totales + arriendo ocioso. */
async function listar(query = {}, permisos = {}) {
    const { hoy, filas } = await calcular({ obra_id: idValido(query.obra_id), empresa_id: idValido(query.empresa_id) }, permisos);
    const enCurso = filas.filter(f => !f.finalizada);
    const conDias = filas.filter(f => f.dias_persona - f.dias_sin_sueldo > 0);
    const sum = (xs, fn) => xs.reduce((s, x) => s + fn(x), 0);
    const ociosas = filas.filter(f => f.ocioso).map(f => ({ obra_id: f.obra_id, nombre: f.nombre, ...f.ocioso }))
        .sort((a, b) => b.arriendo_mensual - a.arriendo_mensual);
    return {
        generado_en: new Date().toISOString(),
        hoy,
        ver_arriendo: !!permisos.verArriendo,
        ver_costos: !!permisos.verCostos,
        totales: {
            gastado_en_curso: sum(enCurso, f => f.total),
            obras_en_curso: enCurso.length,
            obras_finalizadas: filas.length - enCurso.length,
            arriendo_ocioso_mensual: permisos.verArriendo ? sum(ociosas, o => o.arriendo_mensual) : null,
            obras_sobre_90: permisos.verCostos ? filas.filter(f => !f.finalizada && f.pct_presupuesto != null && f.pct_presupuesto >= 90).length : null,
            costo_persona_dia: conDias.length ? Math.round(sum(conDias, f => f.total) / sum(conDias, f => f.dias_persona - f.dias_sin_sueldo)) : null,
            dias_sin_sueldo: sum(filas, f => f.dias_sin_sueldo),
        },
        obras: filas.sort((a, b) => (a.finalizada - b.finalizada) || (b.total - a.total)),
        ociosas: permisos.verArriendo ? ociosas : null,
    };
}

/** Detalle de una obra (con por cargo, arriendo por categoría y top ítems). null si no existe. */
async function detalle(id, permisos = {}) {
    const obraId = idValido(id);
    return obraId ? (await calcular({ obra_id: obraId }, permisos, true)).filas[0] || null : null;
}

module.exports = { listar, detalle, CATEGORIAS_CUBIERTAS };
