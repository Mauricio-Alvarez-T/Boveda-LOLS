/**
 * Costo de cada obra desde su inicio — Gestiones → Análisis → Costos (pedido Daphne 2026-12-01).
 * Reglas: docs/reglas/rrhh-trabajadores.md § Análisis → Costo de cada obra. Cálculos en utils/costoObraCalculos.
 *
 *  · Sueldos ESTIMADOS: sueldo del cargo × días pagados de lun. a vie. en la obra ÷ días de lun. a vie. del mes
 *    (fila vigente, `cuenta_dia_trabajado`). Cargo y sueldo ACTUALES (no hay historial por fecha).
 *  · Arriendo (con `inventario.resumen.ver_valores`): ítems de Dedalius no consumibles, a MES COMPLETO con la
 *    cantidad máxima de cada mes reconstruida del kardex (mig 054) y el descuento actual de la obra.
 *  · Otros gastos y presupuesto (con `costos.gestionar`): módulo Costos de obra, sin las categorías de sueldos
 *    ni arriendo de equipos (ya se estiman arriba).
 * Incluye obras finalizadas (nunca las de prueba). Consultas una tras otra (pool de 10), sin N+1.
 */
const pool = require('../config/db');
const { hoyChile } = require('../utils/fechaChile');
const { toYmd } = require('../utils/periodosLaborales');
const K = require('../utils/costoObraCalculos');
const { VIGENTE } = require('./analisisTrabajadores.service');
const { SQL_NETO } = require('./costos.service');

/** Categorías de Costos de obra que ya cubre el cálculo (no se suman dos veces). */
const CATEGORIAS_CUBIERTAS = ['sueldos', 'anticipos', 'sueldos_administracion', 'arriendo_equipos'];
const TOP_ITEMS = 10;

const idValido = (v) => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : null;
};
const redondo = (n) => (n == null ? null : Math.round(n));

async function obrasBase({ obra_id, empresa_id }) {
    const where = ['o.es_prueba = 0', '(o.activa = 1 OR o.finalizada = 1)'];
    const params = [];
    if (obra_id) { where.push('o.id = ?'); params.push(obra_id); }
    if (empresa_id) { where.push('o.empresa_id = ?'); params.push(empresa_id); }
    const [rows] = await pool.query(
        `SELECT o.id, o.nombre, o.empresa_id, o.finalizada, o.fecha_inicio, o.fecha_termino, o.asistencia_desde,
                o.created_at, aa.primera AS primera_asistencia, aa.ultima AS ultima_asistencia
           FROM obras o
           LEFT JOIN (SELECT obra_id, MIN(fecha) AS primera, MAX(fecha) AS ultima FROM asistencias GROUP BY obra_id) aa
                  ON aa.obra_id = o.id
          WHERE ${where.join(' AND ')}
          ORDER BY o.nombre`, params);
    return rows;
}

async function diasPagados(obraIds) {
    const [rows] = await pool.query(
        `SELECT a.obra_id, a.trabajador_id, t.cargo_id, DATE_FORMAT(a.fecha, '%Y-%m') AS mes, COUNT(*) AS dias
           FROM asistencias a
           JOIN estados_asistencia ea ON ea.id = a.estado_id AND ea.cuenta_dia_trabajado = 1
           JOIN trabajadores t ON t.id = a.trabajador_id AND t.es_prueba = 0
          WHERE a.obra_id IN (?) AND WEEKDAY(a.fecha) < 5 ${VIGENTE}
          GROUP BY a.obra_id, a.trabajador_id, t.cargo_id, mes`, [obraIds]);
    return rows;
}

async function sueldosCargo() {
    const [rows] = await pool.query(
        `SELECT c.id, c.nombre, s.sueldo_base + s.bono_colacion + s.bono_movilizacion AS mensual
           FROM cargos c LEFT JOIN cargo_sueldos s ON s.cargo_id = c.id`);
    return new Map(rows.map(r => [r.id, { nombre: r.nombre, mensual: Number(r.mensual) || 0 }]));
}

/** Ítems arrendables (Dedalius, no consumibles) por obra: stock de hoy + kardex. */
async function inventarioDe(obraIds) {
    const [items] = await pool.query(
        `SELECT i.id, i.descripcion, i.valor_arriendo, i.m2, c.nombre AS categoria
           FROM items_inventario i LEFT JOIN categorias_inventario c ON c.id = i.categoria_id
          WHERE i.es_consumible = 0 AND i.propietario = 'dedalius'`);
    const [stock] = await pool.query(
        `SELECT obra_id, item_id, cantidad, valor_arriendo_override FROM ubicaciones_stock WHERE obra_id IN (?)`, [obraIds]);
    const [movs] = await pool.query(
        `SELECT obra_id, item_id, DATE(created_at) AS fecha, (cantidad_nueva - cantidad_anterior) AS delta
           FROM stock_movimientos WHERE obra_id IN (?) ORDER BY created_at, id`, [obraIds]);
    const [[desde]] = await pool.query('SELECT MIN(created_at) AS desde FROM stock_movimientos');
    const [desc] = await pool.query('SELECT obra_id, porcentaje FROM descuentos_obra WHERE obra_id IN (?)', [obraIds]);
    return {
        items: new Map(items.map(i => [i.id, i])),
        stock, movs,
        kardexDesde: desde?.desde ? toYmd(desde.desde) : null,
        descuentos: new Map(desc.map(d => [d.obra_id, Number(d.porcentaje) || 0])),
    };
}

/** Ítems de una obra en el formato de `arriendoObra`. */
function itemsDeObra(obraId, inv) {
    const porItem = new Map();
    const de = (itemId) => {
        if (!porItem.has(itemId)) {
            const it = inv.items.get(itemId);
            porItem.set(itemId, { item_id: itemId, precio: Number(it.valor_arriendo) || 0, m2: it.m2, stock: 0, movs: [] });
        }
        return porItem.get(itemId);
    };
    for (const s of inv.stock) {
        if (s.obra_id !== obraId || !inv.items.has(s.item_id)) continue;
        const x = de(s.item_id);
        x.stock = Number(s.cantidad) || 0;
        if (s.valor_arriendo_override != null) x.precio = Number(s.valor_arriendo_override) || 0;
    }
    for (const m of inv.movs) {
        if (m.obra_id !== obraId || !inv.items.has(m.item_id)) continue;
        de(m.item_id).movs.push(m);
    }
    return [...porItem.values()];
}

async function gastosYPresupuesto(obraIds) {
    const [gastos] = await pool.query(
        `SELECT g.obra_id, DATE_FORMAT(g.fecha, '%Y-%m') AS mes, SUM(${SQL_NETO}) AS neto
           FROM costo_gastos g
          WHERE g.obra_id IN (?) AND g.tipo_documento <> 'planilla'
            AND (g.categoria IS NULL OR g.categoria NOT IN (?))
          GROUP BY g.obra_id, mes`, [obraIds, CATEGORIAS_CUBIERTAS]);
    const [pres] = await pool.query(
        `SELECT p.obra_id, p.gg_pct, p.imprevistos_pct, COALESCE(SUM(ROUND(pa.cantidad * pa.precio_unitario)), 0) AS cd,
                COUNT(pa.id) AS partidas
           FROM costo_presupuestos p LEFT JOIN costo_partidas pa ON pa.presupuesto_id = p.id
          WHERE p.obra_id IN (?)
          GROUP BY p.id`, [obraIds]);
    const presupuestos = new Map();
    for (const p of pres) {
        const cd = Number(p.cd) || 0;
        if (!cd || !Number(p.partidas)) continue;
        // Igual que costosService.listarObras: costo directo + GG + imprevistos.
        const costo = cd + Math.round(cd * (Number(p.gg_pct) || 0) / 100) + Math.round(cd * (Number(p.imprevistos_pct) || 0) / 100);
        presupuestos.set(p.obra_id, costo);
    }
    return { gastos, presupuestos };
}

/**
 * Calcula todo para las obras dadas. `detalle` agrega series y repartos (solo para una obra).
 */
async function calcular(filtro, { verArriendo, verCostos }, { detalle = false } = {}) {
    const hoy = hoyChile();
    const obras = await obrasBase(filtro);
    if (!obras.length) return { hoy, filas: [] };
    const ids = obras.map(o => o.id);

    const cargos = await sueldosCargo();
    const sueldos = K.sueldosEstimados(await diasPagados(ids), (cargoId) => cargos.get(cargoId)?.mensual || null);
    const inv = verArriendo ? await inventarioDe(ids) : null;
    const gp = verCostos ? await gastosYPresupuesto(ids) : null;

    const filas = obras.map((o) => {
        const periodo = K.periodoObra(o, hoy);
        const serie = new Map(periodo.meses.map(m => [m, { mes: m, sueldos: 0, arriendo: verArriendo ? 0 : null, otros: verCostos ? 0 : null }]));
        const fila = (mes) => {
            if (!serie.has(mes)) serie.set(mes, { mes, sueldos: 0, arriendo: verArriendo ? 0 : null, otros: verCostos ? 0 : null });
            return serie.get(mes);
        };

        // Sueldos
        let diasPersona = 0;
        let diasSinSueldo = 0;
        const porCargo = new Map();
        for (const s of sueldos) {
            if (s.obra_id !== o.id) continue;
            fila(s.mes).sueldos += s.monto;
            diasPersona += s.dias;
            if (s.sin_sueldo) diasSinSueldo += s.dias;
            if (detalle) {
                const k = s.cargo_id ?? 0;
                const c = porCargo.get(k) || { id: s.cargo_id, etiqueta: cargos.get(s.cargo_id)?.nombre || 'Sin cargo', dias: 0, monto: 0, sin_sueldo: s.sin_sueldo };
                c.dias += s.dias; c.monto += s.monto;
                porCargo.set(k, c);
            }
        }

        // Arriendo
        let arriendo = null;
        let mensualHoy = null;
        let topItems = null;
        let porCategoria = null;
        if (inv) {
            const items = itemsDeObra(o.id, inv);
            const desc = inv.descuentos.get(o.id) || 0;
            const r = K.arriendoObra(items, periodo.meses, inv.kardexDesde, desc);
            for (const [mes, monto] of Object.entries(r.porMes)) fila(mes).arriendo += monto;
            arriendo = r.total;
            mensualHoy = K.arriendoMensualHoy(items, desc);
            if (detalle) {
                const cat = new Map();
                for (const p of r.porItem) {
                    const it = inv.items.get(p.item_id);
                    const k = it.categoria || 'Sin categoría';
                    cat.set(k, (cat.get(k) || 0) + p.monto);
                }
                porCategoria = [...cat].map(([etiqueta, monto]) => ({ etiqueta, monto: redondo(monto) })).sort((a, b) => b.monto - a.monto);
                topItems = [...r.porItem].sort((a, b) => b.monto - a.monto).slice(0, TOP_ITEMS).map(p => ({
                    item_id: p.item_id, etiqueta: inv.items.get(p.item_id).descripcion, categoria: inv.items.get(p.item_id).categoria,
                    meses: p.meses, cantidad_hoy: p.cantidad_hoy, monto: redondo(p.monto),
                }));
            }
        }

        // Otros gastos y presupuesto
        let otros = null;
        let presupuesto = null;
        if (gp) {
            otros = 0;
            for (const g of gp.gastos) {
                if (g.obra_id !== o.id) continue;
                const n = Number(g.neto) || 0;
                fila(g.mes).otros += n;
                otros += n;
            }
            presupuesto = gp.presupuestos.get(o.id) ?? null;
        }

        const sueldosTotal = [...serie.values()].reduce((s, x) => s + x.sueldos, 0);
        const total = sueldosTotal + (arriendo || 0) + (otros || 0);
        const serieOrdenada = [...serie.values()].sort((a, b) => (a.mes < b.mes ? -1 : 1))
            .map(x => ({ ...x, total: x.sueldos + (x.arriendo || 0) + (x.otros || 0) }));
        const proy = K.ritmoYProyeccion(serieOrdenada, {
            gastado: total, presupuesto, fechaTermino: o.fecha_termino, finalizada: !!o.finalizada, hoy,
        });
        const ocioso = inv && mensualHoy > 0 ? K.motivoOcioso(o, hoy) : null;

        const base = {
            obra_id: o.id,
            nombre: o.nombre,
            empresa_id: o.empresa_id,
            finalizada: !!o.finalizada,
            inicio: periodo.inicio,
            fin: periodo.fin,
            meses: periodo.meses.length,
            sueldos: redondo(sueldosTotal),
            dias_persona: diasPersona,
            dias_sin_sueldo: diasSinSueldo,
            arriendo: redondo(arriendo),
            arriendo_mensual_hoy: redondo(mensualHoy),
            arriendo_desde: inv?.kardexDesde && inv.kardexDesde > periodo.inicio ? inv.kardexDesde : null,
            otros: redondo(otros),
            total: redondo(total),
            presupuesto: presupuesto == null ? null : redondo(presupuesto),
            pct_presupuesto: presupuesto == null ? null : K.pctUsado(total, presupuesto),
            costo_mes: periodo.meses.length ? redondo(total / periodo.meses.length) : null,
            // Solo los días con sueldo cargado: un cargo sin sueldo no puede abaratar el día.
            costo_persona_dia: diasPersona - diasSinSueldo > 0 ? redondo(total / (diasPersona - diasSinSueldo)) : null,
            ritmo_mensual: redondo(proy.ritmo_mensual),
            meses_para_agotar: proy.meses_para_agotar == null ? null : Math.round(proy.meses_para_agotar * 10) / 10,
            mes_agota: proy.mes_agota,
            total_al_termino: redondo(proy.total_al_termino),
            fecha_termino_prevista: proy.fecha_termino,
            ocioso: ocioso ? { ...ocioso, arriendo_mensual: redondo(mensualHoy) } : null,
        };
        let acumulado = 0;
        base.serie = serieOrdenada.map(x => {
            acumulado += x.total;
            return {
                mes: x.mes, sueldos: redondo(x.sueldos), arriendo: redondo(x.arriendo), otros: redondo(x.otros),
                total: redondo(x.total), acumulado: redondo(acumulado),
            };
        });
        if (!detalle) return base;
        return {
            ...base,
            por_cargo: [...porCargo.values()].map(c => ({ ...c, monto: redondo(c.monto) })).sort((a, b) => b.monto - a.monto || b.dias - a.dias),
            arriendo_por_categoria: porCategoria,
            top_items: topItems,
        };
    });
    return { hoy, filas };
}

/** Lista de obras con su costo desde el inicio + totales + arriendo ocioso. */
async function listar(query = {}, permisos = {}) {
    const filtro = { obra_id: idValido(query.obra_id), empresa_id: idValido(query.empresa_id) };
    const { hoy, filas } = await calcular(filtro, permisos);
    const enCurso = filas.filter(f => !f.finalizada);
    const conDias = filas.filter(f => f.dias_persona - f.dias_sin_sueldo > 0);
    const ociosas = filas.filter(f => f.ocioso).map(f => ({
        obra_id: f.obra_id, nombre: f.nombre, ...f.ocioso,
    })).sort((a, b) => b.arriendo_mensual - a.arriendo_mensual);
    return {
        generado_en: new Date().toISOString(),
        hoy,
        ver_arriendo: !!permisos.verArriendo,
        ver_costos: !!permisos.verCostos,
        totales: {
            gastado_en_curso: enCurso.reduce((s, f) => s + f.total, 0),
            obras_en_curso: enCurso.length,
            obras_finalizadas: filas.length - enCurso.length,
            arriendo_ocioso_mensual: permisos.verArriendo ? ociosas.reduce((s, o) => s + o.arriendo_mensual, 0) : null,
            obras_sobre_90: permisos.verCostos ? filas.filter(f => !f.finalizada && f.pct_presupuesto != null && f.pct_presupuesto >= 90).length : null,
            costo_persona_dia: conDias.length
                ? Math.round(conDias.reduce((s, f) => s + f.total, 0) / conDias.reduce((s, f) => s + f.dias_persona - f.dias_sin_sueldo, 0))
                : null,
            dias_sin_sueldo: filas.reduce((s, f) => s + f.dias_sin_sueldo, 0),
        },
        obras: filas.sort((a, b) => (a.finalizada - b.finalizada) || (b.total - a.total)),
        ociosas: permisos.verArriendo ? ociosas : null,
    };
}

/** Detalle de una obra (serie mensual, por cargo, arriendo por categoría, top ítems). null si no existe. */
async function detalle(id, permisos = {}) {
    const obraId = idValido(id);
    if (!obraId) return null;
    const { filas } = await calcular({ obra_id: obraId }, permisos, { detalle: true });
    return filas[0] || null;
}

module.exports = { listar, detalle, CATEGORIAS_CUBIERTAS };
