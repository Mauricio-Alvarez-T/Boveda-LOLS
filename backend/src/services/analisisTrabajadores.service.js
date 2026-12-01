/**
 * Análisis de trabajadores — Gestiones → «Análisis» (mig 163). Reglas: docs/reglas/rrhh-trabajadores.md § Análisis.
 * Todas las consultas excluyen lo de prueba y corren una tras otra (pool de 10). Privacidad: el perfil SOLO cuenta (nunca
 * nombres ni RUT) y el `detalle` interno de las bajas no se lee nunca. Montos y horas extra los habilita la ruta.
 * Filtros de empresa/obra/cargo: ficha ACTUAL (dotación, perfil, costos), foto de la baja (rotación, mig 152), obra del
 * registro (asistencia).
 */
const pool = require('../config/db');
const { hoyChile, sumarDias } = require('../utils/fechaChile');
const { sqlCerrados, toYmd } = require('../utils/periodosLaborales');
const { labelCausal } = require('../config/causalesDesvinculacion');
const C = require('../utils/analisisCalculos');

const CATEGORIAS = ['obra', 'operaciones', 'rotativo'];
const DIAS_POR_VENCER = 30;
const MIN_DIAS_RANKING = 10;
// Fila vigente (docs/reglas/asistencia.md): si el mismo trabajador y día tiene filas en dos obras, vale la de id mayor.
const VIGENTE = `AND NOT EXISTS (
    SELECT 1 FROM asistencias a2
     WHERE a2.trabajador_id = a.trabajador_id AND a2.fecha = a.fecha
       AND a2.obra_id <> a.obra_id AND a2.id > a.id)`;
const OBRA_OK = '(o.id IS NULL OR o.es_prueba = 0)';
const AUS = `(ea.es_presente = 0 AND ea.codigo <> 'V')`;
// Mismo criterio que FALTA_DATO de fiscalizacion.service.js (filtro «Falta en la ficha» de la grilla).
const FALTA_CONTRATO = `(t.nacionalidad IS NULL OR t.nacionalidad = '' OR t.estado_civil IS NULL OR t.estado_civil = ''
    OR t.fecha_nacimiento IS NULL OR t.direccion IS NULL OR t.direccion = '' OR t.comuna IS NULL OR t.comuna = '')`;
const FALTA_PAGO = `(COALESCE(t.cuenta_rut, 0) = 0 AND (COALESCE(t.banco, '') = '' OR COALESCE(t.numero_cuenta, '') = ''))`;
const FALTA_TALLAS = `(t.talla_calzado IS NULL OR t.talla_pantalon IS NULL OR COALESCE(t.talla_polera, '') = '')`;
const FALTAS = `${FALTA_CONTRATO} AS falta_contrato, ${FALTA_PAGO} AS falta_pago, ${FALTA_TALLAS} AS falta_tallas`;

const num = (v) => Number(v) || 0;
const si = (v) => Number(v) === 1;
const suma = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
const redondo = (n) => Math.round(n * 10) / 10;
const causal = (c) => labelCausal(c) || c;
const idValido = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const nombreCorto = (x) => [x.nombres, x.apellido_paterno].filter(Boolean).join(' ');
const persona = (x, extra) => ({ trabajador_id: x.trabajador_id, nombre: nombreCorto(x), ...extra });
const q = async (sql, params) => (await pool.query(sql, params))[0];
/** LEFT JOIN de obra, cargo y empresa sobre las columnas dadas (la ficha por defecto). */
const JOINS = (obra = 't.obra_id', cargo = 't.cargo_id', empresa = 't.empresa_id') => `LEFT JOIN obras o ON o.id = ${obra}
           LEFT JOIN cargos c ON c.id = ${cargo}
           LEFT JOIN empresas e ON e.id = ${empresa}`;
const ACTIVOS = (w, extra = '') => `FROM trabajadores t
           ${JOINS()} ${extra}
          WHERE t.activo = 1 AND ${w.sql} AND ${OBRA_OK}`;
/** Asistencia del rango con fila vigente; `habiles` = solo lun–vie, `estados` = join a estados_asistencia. */
const ASIS = (w, { habiles = true, estados = true } = {}) => `FROM asistencias a
           ${estados ? 'JOIN estados_asistencia ea ON ea.id = a.estado_id' : ''}
           JOIN trabajadores t ON t.id = a.trabajador_id
           JOIN obras o ON o.id = a.obra_id
           LEFT JOIN cargos c ON c.id = t.cargo_id
          WHERE a.fecha BETWEEN ? AND ? ${habiles ? 'AND WEEKDAY(a.fecha) < 5' : ''} AND o.es_prueba = 0 AND ${w.sql} ${VIGENTE}`;

/** Filtros desde la query. Lo inválido se ignora (no 400: es un tablero de lectura). */
function construirFiltros(query = {}, hoy = hoyChile()) {
    return {
        hoy, ...C.rangoMeses(query, hoy),
        empresa_id: idValido(query.empresa_id), obra_id: idValido(query.obra_id), cargo_id: idValido(query.cargo_id),
        categoria: CATEGORIAS.includes(String(query.categoria || '')) ? String(query.categoria) : null,
    };
}
const respuesta = (f, datos) => ({
    filtros: { desde: f.meses[0], hasta: f.meses[f.meses.length - 1], fecha_desde: f.fechaDesde, fecha_hasta: f.fechaHasta,
        empresa_id: f.empresa_id, obra_id: f.obra_id, cargo_id: f.cargo_id, categoria: f.categoria },
    generado_en: new Date().toISOString(), ...datos,
});

/** WHERE sobre la ficha (`t`); `cols` apunta empresa/obra/cargo/categoría a otra expresión y `base` son las condiciones fijas. */
function condFicha(f, cols = {}) {
    const c = { empresa: 't.empresa_id', obra: 't.obra_id', cargo: 't.cargo_id', categoria: 't.categoria_reporte', base: ['t.es_prueba = 0'], ...cols };
    const where = [...c.base];
    const params = [];
    for (const [k, v] of [['empresa', f.empresa_id], ['obra', f.obra_id], ['cargo', f.cargo_id], ['categoria', f.categoria]]) {
        if (v && c[k]) { where.push(`${c[k]} = ?`); params.push(v); }
    }
    return { sql: where.join(' AND '), params };
}

/** Serie de dotación con un mes previo (para la variación del primero). */
async function serieConPrevio(f) {
    const w = condFicha(f);
    const filas = await q(`SELECT t.fecha_ingreso, t.fecha_desvinculacion, ${sqlCerrados('t')} FROM trabajadores t WHERE ${w.sql}`, w.params);
    return C.serieDotacion(filas, [C.sumarMeses(f.meses[0], -1), ...f.meses], f.hoy);
}

async function dotacion(query) {
    const f = construirFiltros(query);
    const w = condFicha(f);
    const activos = await q(
        `SELECT t.obra_id, o.nombre AS obra, COALESCE(o.finalizada, 0) AS finalizada,
                t.empresa_id, e.razon_social AS empresa, t.cargo_id, c.nombre AS cargo, t.categoria_reporte AS categoria, COUNT(*) AS n
           ${ACTIVOS(w)}
          GROUP BY t.obra_id, o.nombre, o.finalizada, t.empresa_id, e.razon_social, t.cargo_id, c.nombre, t.categoria_reporte`, w.params);
    const serie = await serieConPrevio(f);
    const meses = serie.slice(1);
    // Obra finalizada = el trabajador sigue activo pero su obra ya cerró: se muestra aparte.
    const porObra = C.agrupar(activos, 'obra_id', 'obra', (x) => ({ finalizada: si(x.finalizada) }));
    return respuesta(f, {
        activos: suma(activos, x => num(x.n)),
        variacion: { desde: serie[0].dotacion, hasta: meses[meses.length - 1].dotacion },
        serie: meses,
        por_obra: porObra,
        en_obra_finalizada: suma(porObra.filter(o => o.finalizada), o => o.n),
        por_empresa: C.agrupar(activos, 'empresa_id', 'empresa'),
        por_cargo: C.agrupar(activos, 'cargo_id', 'cargo'),
        por_categoria: C.agrupar(activos, 'categoria', 'categoria'),
    });
}

async function rotacion(query) {
    const f = construirFiltros(query);
    // Salidas con la foto de la baja (mig 152): la obra/cargo/empresa donde estaba al irse.
    const [ob, ca, em] = ['obra_id', 'cargo_id', 'empresa_id'].map(k => `COALESCE(d.${k}, t.${k})`);
    const w = condFicha(f, { empresa: em, obra: ob, cargo: ca });
    const salidas = await q(
        `SELECT d.fecha_desvinculacion, d.fecha_ingreso_periodo, d.causal_codigo, d.no_recontratar, (d.reactivado_en IS NOT NULL) AS volvio,
                ${ob} AS obra_id, o.nombre AS obra, ${ca} AS cargo_id, c.nombre AS cargo, ${em} AS empresa_id, e.razon_social AS empresa
           FROM trabajador_desvinculaciones d
           JOIN trabajadores t ON t.id = d.trabajador_id
           ${JOINS(ob, ca, em)}
          WHERE d.fecha_desvinculacion BETWEEN ? AND ? AND ${w.sql} AND ${OBRA_OK}`, [f.fechaDesde, f.fechaHasta, ...w.params]);
    const serie = await serieConPrevio(f);
    const porMes = C.contar(salidas, s => C.mesDe(toYmd(s.fecha_desvinculacion)));
    const meses = serie.slice(1).map((m, i) => {
        const sal = porMes.find(x => x.etiqueta === m.mes)?.n || 0;
        return { mes: m.mes, ingresos: m.ingresos, reingresos: m.reingresos, salidas: sal, dotacion: m.dotacion,
            tasa: C.porcentaje(sal, (serie[i].dotacion + m.dotacion) / 2), parcial: m.parcial }; // promedio del cierre anterior y este
    });
    const dias = salidas.map(s => (s.fecha_ingreso_periodo ? C.diasEntre(toYmd(s.fecha_ingreso_periodo), toYmd(s.fecha_desvinculacion)) : null))
        .filter(d => d != null && d >= 0);
    return respuesta(f, {
        ingresos: suma(meses, m => m.ingresos),
        reingresos: suma(meses, m => m.reingresos),
        salidas: salidas.length,
        tasa_rango: C.porcentaje(salidas.length, suma(meses, m => m.dotacion) / (meses.length || 1)),
        serie: meses,
        permanencia: { promedio_dias: dias.length ? Math.round(suma(dias, d => d) / dias.length) : null, mediana_dias: C.mediana(dias), con_dato: dias.length },
        salidas_antes_30: dias.filter(d => d < 30).length,
        salidas_antes_90: dias.filter(d => d < 90).length,
        no_recontratar: salidas.filter(s => si(s.no_recontratar)).length,
        volvieron: salidas.filter(s => si(s.volvio)).length,
        causales: C.contar(salidas, s => causal(s.causal_codigo)),
        por_obra: C.agrupar(salidas, 'obra_id', 'obra'),
        por_cargo: C.agrupar(salidas, 'cargo_id', 'cargo'),
        por_empresa: C.agrupar(salidas, 'empresa_id', 'empresa'),
    });
}

/** Personas con más de algo (rankings, top 10). */
const top = (sel, desde, cola, params) => q(
    `SELECT t.id AS trabajador_id, t.nombres, t.apellido_paterno, ${sel}
         ${desde}
          GROUP BY t.id, t.nombres, t.apellido_paterno
         ${cola}
          LIMIT 10`, params);
/** Suma un día (o `n`) de un estado a un mes y a la cuenta por estado. */
function sumarEstado(m, estados, x, n = 1) {
    const presente = si(x.es_presente);
    if (m) {
        m.registros += n;
        if (!presente && x.codigo !== 'V') m.ausencias += n;
        if (x.codigo === 'F') m.faltas += n;
    }
    const e = estados.get(x.codigo) || { codigo: x.codigo, nombre: x.nombre, presente, n: 0 };
    e.n += n;
    estados.set(x.codigo, e);
}
const ordenEstados = (estados) => [...estados.values()].sort((a, b) => b.n - a.n);

/** Días hábiles registrados (lun–vie, fila vigente). Ausentismo = no presentes salvo vacaciones ÷ registrados. */
async function asistencia(query, { verHorasExtra = false } = {}) {
    const f = construirFiltros(query);
    const w = condFicha(f, { obra: 'a.obra_id' });
    const params = [f.fechaDesde, f.fechaHasta, ...w.params];
    const porMesEstado = await q(
        `SELECT DATE_FORMAT(a.fecha, '%Y-%m') AS mes, ea.codigo, ea.nombre, ea.es_presente, COUNT(*) AS n
         ${ASIS(w)}
          GROUP BY mes, ea.codigo, ea.nombre, ea.es_presente`, params);
    const grupo = (id, nombre) => q(
        `SELECT ${id} AS gid, ${nombre} AS gnombre, COUNT(*) AS registros, SUM(${AUS}) AS ausencias, SUM(ea.codigo = 'F') AS faltas
         ${ASIS(w)}
          GROUP BY ${id}, ${nombre}`, params);
    const porObra = await grupo('a.obra_id', 'o.nombre');
    const porCargo = await grupo('t.cargo_id', 'c.nombre');
    const topFaltas = await top('COUNT(*) AS faltas', `${ASIS(w)} AND ea.codigo = 'F'`, 'ORDER BY faltas DESC, t.apellido_paterno ASC', params);
    // Mín. 10 días (con 2 días, 1 falta ya es 50 %). HAVING/ORDER BY con las funciones: MariaDB no acepta un alias de
    // agregado dentro de una expresión (error 1247).
    const topAusentismo = await top(`COUNT(*) AS registros, SUM(${AUS}) AS ausencias`, ASIS(w),
        `HAVING COUNT(*) >= ? AND SUM(${AUS}) > 0
          ORDER BY SUM(${AUS}) / COUNT(*) DESC, SUM(${AUS}) DESC, t.apellido_paterno ASC`, [...params, MIN_DIAS_RANKING]);

    let horasExtra = null;
    if (verHorasExtra) {
        // Horas extra: todos los días (también fines de semana), sin estados.
        const wh = { sql: `a.horas_extra > 0 AND ${w.sql}` };
        const hx = await q(`SELECT DATE_FORMAT(a.fecha, '%Y-%m') AS mes, a.obra_id, o.nombre AS obra, SUM(a.horas_extra) AS horas
            ${ASIS(wh, { habiles: false, estados: false })} GROUP BY mes, a.obra_id, o.nombre`, params);
        const topHx = await top('SUM(a.horas_extra) AS horas', ASIS(wh, { habiles: false, estados: false }), 'ORDER BY horas DESC, t.apellido_paterno ASC', params);
        const serieHx = f.meses.map(mes => ({ mes, horas: redondo(suma(hx.filter(x => x.mes === mes), x => num(x.horas))) }));
        horasExtra = {
            top: topHx.map(x => persona(x, { horas: redondo(num(x.horas)) })),
            total: redondo(suma(hx.filter(x => f.meses.includes(x.mes)), x => num(x.horas))),
            serie: serieHx,
            por_obra: C.grupos(hx, x => x.obra_id, x => ({ id: x.obra_id, etiqueta: x.obra, n: 0 }), (g, x) => { g.n += num(x.horas); })
                .map(o => ({ ...o, n: redondo(o.n) })).sort((a, b) => b.n - a.n),
        };
    }

    const meses = new Map(f.meses.map(m => [m, { mes: m, registros: 0, ausencias: 0, faltas: 0 }]));
    const estados = new Map();
    for (const x of porMesEstado) {
        const m = meses.get(x.mes);
        sumarEstado(m, estados, x, num(x.n));
        if (m) m[x.codigo] = (m[x.codigo] || 0) + num(x.n);
    }
    const serie = [...meses.values()].map(m => ({ ...m, ausentismo: C.porcentaje(m.ausencias, m.registros) }));
    const registros = suma(serie, m => m.registros);
    const ausencias = suma(serie, m => m.ausencias);
    const ranking = (filas) => filas.map(x => ({
        id: x.gid ?? null, etiqueta: x.gnombre || 'Sin dato', registros: num(x.registros), ausencias: num(x.ausencias), faltas: num(x.faltas),
        ausentismo: C.porcentaje(num(x.ausencias), num(x.registros)),
    })).sort((a, b) => (b.ausentismo ?? 0) - (a.ausentismo ?? 0) || b.registros - a.registros);
    return respuesta(f, {
        registros, ausencias,
        faltas: suma(serie, m => m.faltas),
        ausentismo: C.porcentaje(ausencias, registros),
        serie,
        estados: ordenEstados(estados),
        por_obra: ranking(porObra),
        por_cargo: ranking(porCargo),
        top_faltas: topFaltas.map(x => persona(x, { faltas: num(x.faltas) })),
        top_ausentismo: topAusentismo.map(x => persona(x, {
            registros: num(x.registros), ausencias: num(x.ausencias), ausentismo: C.porcentaje(num(x.ausencias), num(x.registros)),
        })),
        min_dias_ranking: MIN_DIAS_RANKING,
        horas_extra: horasExtra,
    });
}

const capitalizar = (v) => { const s = String(v ?? '').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : ''; };
const CARGADOS = (cond) => `(SELECT COUNT(DISTINCT d.tipo_documento_id)
                       FROM documentos d
                       JOIN tipos_documento td ON td.id = d.tipo_documento_id AND td.obligatorio = 1 AND td.activo = 1
                      WHERE ${cond} AND d.activo = 1)`;

async function perfil(query) {
    const f = construirFiltros(query);
    const w = condFicha(f);
    const hoy = f.hoy;
    const porVencer = sumarDias(hoy, DIAS_POR_VENCER);
    // SOLO columnas para contar: ni nombre, ni RUT, ni dirección, ni cuenta.
    const activos = await q(
        `SELECT t.fecha_nacimiento, t.fecha_ingreso, t.nacionalidad, t.comuna, t.afp, t.salud, t.estado_civil,
                t.cargas_familiares, t.fecha_termino_contrato, ${FALTAS}
           ${ACTIVOS(w)}`, w.params);
    const [docs] = await q(
        `SELECT SUM(d.fecha_vencimiento < ?) AS vencidos, SUM(d.fecha_vencimiento BETWEEN ? AND ?) AS por_vencer
           FROM documentos d
           JOIN trabajadores t ON t.id = d.trabajador_id
           LEFT JOIN obras o ON o.id = t.obra_id
          WHERE d.activo = 1 AND t.activo = 1 AND ${w.sql} AND ${OBRA_OK}`, [hoy, hoy, porVencer, ...w.params]);
    const [obl] = await q('SELECT COUNT(*) AS obligatorios FROM tipos_documento WHERE obligatorio = 1 AND activo = 1');
    const obligatorios = num(obl?.obligatorios);
    // Completos = trabajadores con TODOS los tipos obligatorios activos.
    const docsObra = await q(
        `SELECT t.obra_id, o.nombre AS obra, COUNT(*) AS trabajadores, SUM(${CARGADOS('d.trabajador_id = t.id')} >= ?) AS completos
           ${ACTIVOS(w)}
          GROUP BY t.obra_id, o.nombre`, [obligatorios, ...w.params]);
    // Solicitudes de ingreso del rango (la obra/cargo/empresa de la solicitud).
    const ws = condFicha(f, { empresa: 's.empresa_id', obra: 's.obra_id', cargo: 's.cargo_id', categoria: null, base: [OBRA_OK] });
    const solicitudes = await q(
        `SELECT s.estado, s.tipo, COUNT(*) AS n,
                AVG(CASE WHEN s.estado = 'aprobada' AND s.fecha_resolucion IS NOT NULL
                         THEN TIMESTAMPDIFF(HOUR, s.fecha_solicitud, s.fecha_resolucion) END) AS horas_aprobacion
           FROM solicitudes_ingreso s
           LEFT JOIN obras o ON o.id = s.obra_id
          WHERE DATE(s.fecha_solicitud) BETWEEN ? AND ? AND ${ws.sql}
          GROUP BY s.estado, s.tipo`, [f.fechaDesde, f.fechaHasta, ...ws.params]);

    const sol = { pendiente: 0, aprobada: 0, rechazada: 0, reingreso: 0 };
    let horas = 0, conHoras = 0;
    for (const s of solicitudes) {
        const n = num(s.n);
        if (s.estado in sol) sol[s.estado] += n;
        if (s.tipo === 'reingreso') sol.reingreso += n;
        if (s.horas_aprobacion != null && s.estado === 'aprobada') { horas += Number(s.horas_aprobacion) * n; conHoras += n; }
    }
    const cuenta = (campo, opts) => C.contar(activos, x => capitalizar(x[campo]), opts);
    return respuesta(f, {
        activos: activos.length,
        edad: C.contar(activos, x => C.tramoEdad(x.fecha_nacimiento, hoy), { orden: C.TRAMOS_EDAD }),
        antiguedad: C.contar(activos, x => C.tramoAntiguedad(x.fecha_ingreso, hoy), { orden: C.TRAMOS_ANTIGUEDAD }),
        nacionalidad: cuenta('nacionalidad', { top: 8 }),
        comunas: cuenta('comuna', { top: 10 }),
        afp: cuenta('afp', { top: 10 }),
        salud: cuenta('salud', { top: 10 }),
        estado_civil: cuenta('estado_civil'),
        cargas: C.contar(activos, x => (x.cargas_familiares == null ? 'Sin dato' : Number(x.cargas_familiares) >= 3 ? '3 o más' : String(Number(x.cargas_familiares))),
            { orden: ['0', '1', '2', '3 o más'] }),
        fichas_incompletas: Object.fromEntries(['contrato', 'pago', 'tallas'].map(k => [k, activos.filter(x => si(x[`falta_${k}`])).length])),
        documentos: {
            vencidos: num(docs?.vencidos), por_vencer: num(docs?.por_vencer), dias_por_vencer: DIAS_POR_VENCER, obligatorios,
            por_obra: docsObra.map(x => ({
                id: x.obra_id ?? null, etiqueta: x.obra || 'Sin obra', trabajadores: num(x.trabajadores), completos: num(x.completos),
                porcentaje: C.porcentaje(num(x.completos), num(x.trabajadores)),
            })).sort((a, b) => (a.porcentaje ?? 0) - (b.porcentaje ?? 0)),
        },
        contratos_vencen: activos.filter(x => { const t = toYmd(x.fecha_termino_contrato); return t && t >= hoy && t <= porVencer; }).length,
        solicitudes: { ...sol, total: sol.pendiente + sol.aprobada + sol.rechazada, horas_aprobacion: conHoras ? Math.round(horas / conHoras) : null },
    });
}

/** Sueldo mensual del cargo (base + colación + movilización); 0 = sin sueldo cargado. */
const mensual = (s) => num(s?.sueldo_base) + num(s?.bono_colacion) + num(s?.bono_movilizacion);

/** Costo mensual ESTIMADO de la dotación actual: sueldo del cargo × activos (no la liquidación: sin horas extra, bonos ni leyes sociales). */
async function costos(query) {
    const f = construirFiltros(query);
    const w = condFicha(f);
    const filas = await q(
        `SELECT t.cargo_id, c.nombre AS cargo, t.obra_id, o.nombre AS obra, t.empresa_id, e.razon_social AS empresa,
                s.sueldo_base, s.bono_colacion, s.bono_movilizacion, COUNT(*) AS n
           ${ACTIVOS(w, 'LEFT JOIN cargo_sueldos s ON s.cargo_id = t.cargo_id')}
          GROUP BY t.cargo_id, c.nombre, t.obra_id, o.nombre, t.empresa_id, e.razon_social, s.sueldo_base, s.bono_colacion, s.bono_movilizacion`, w.params);
    const sinSueldo = filas.filter(x => x.sueldo_base == null || mensual(x) === 0);
    const conSueldo = filas.filter(x => !sinSueldo.includes(x)).map(x => ({ ...x, n: num(x.n), monto: mensual(x) * num(x.n), base: num(x.sueldo_base) * num(x.n) }));
    const sumarPor = (idKey, labelKey) => C.grupos(conSueldo, x => x[idKey],
        x => ({ id: x[idKey] ?? null, etiqueta: x[labelKey] || 'Sin dato', trabajadores: 0, monto: 0 }),
        (g, x) => { g.trabajadores += x.n; g.monto += x.monto; }).sort((a, b) => b.monto - a.monto);
    const total = suma(conSueldo, x => x.monto);
    const trabajadores = suma(conSueldo, x => x.n);
    return respuesta(f, {
        estimado: true,
        total_mensual: total,
        sueldo_base_total: suma(conSueldo, x => x.base),
        trabajadores_con_sueldo: trabajadores,
        promedio_por_trabajador: trabajadores ? Math.round(total / trabajadores) : null,
        sin_dato: suma(sinSueldo, x => num(x.n)),
        cargos_sin_dato: C.grupos(sinSueldo, x => x.cargo_id, x => ({ id: x.cargo_id ?? null, etiqueta: x.cargo || 'Sin cargo', n: 0 }),
            (g, x) => { g.n += num(x.n); }).sort((a, b) => b.n - a.n),
        por_cargo: sumarPor('cargo_id', 'cargo'),
        por_obra: sumarPor('obra_id', 'obra'),
        por_empresa: sumarPor('empresa_id', 'empresa'),
    });
}

/** Lista liviana para el buscador «Por trabajador»: activos y desvinculados, sin prueba ni datos personales. */
async function personas() {
    const filas = await q(
        `SELECT t.id, t.rut, t.nombres, t.apellido_paterno, t.apellido_materno, t.activo,
                c.nombre AS cargo, o.nombre AS obra, e.razon_social AS empresa
           FROM trabajadores t
           ${JOINS()}
          WHERE t.es_prueba = 0
          ORDER BY t.activo DESC, t.apellido_paterno ASC, t.nombres ASC`);
    return filas.map(x => ({
        id: x.id, rut: x.rut, nombres: x.nombres, apellido_paterno: x.apellido_paterno, apellido_materno: x.apellido_materno,
        activo: si(x.activo), cargo: x.cargo || null, obra: x.obra || null, empresa: x.empresa || null,
    }));
}

/** Ausentismo de un grupo (obra o cargo) en el rango, con el criterio de la pestaña Asistencia. */
async function ausentismoGrupo(f, col, id) {
    if (id == null) return null;
    const [x] = await q(
        `SELECT COUNT(*) AS registros, SUM(ea.es_presente = 0 AND ea.codigo <> 'V') AS ausencias
         ${ASIS({ sql: `t.es_prueba = 0 AND ${col} = ?` })}`, [f.fechaDesde, f.fechaHasta, id]);
    return C.porcentaje(num(x?.ausencias), num(x?.registros));
}

/**
 * Todas las métricas de UNA persona en el rango («Por trabajador»). null = no existe o es de prueba (404). Solo datos de
 * gestión. Asistencia lun–vie + fila vigente, como el resto del Análisis (puede diferir de la ficha).
 */
async function trabajador(id, query, { verHorasExtra = false, verCostos = false } = {}) {
    const f = construirFiltros(query);
    const tid = idValido(id);
    if (!tid) return null;
    const [t] = await q(
        `SELECT t.id, t.rut, t.nombres, t.apellido_paterno, t.apellido_materno, t.activo, t.es_prueba,
                t.fecha_ingreso, t.fecha_desvinculacion, t.fecha_termino_contrato, t.no_recontratar,
                t.categoria_reporte AS categoria, t.causal_desvinculacion,
                t.cargo_id, c.nombre AS cargo, t.obra_id, o.nombre AS obra, COALESCE(o.finalizada, 0) AS obra_finalizada,
                t.empresa_id, e.razon_social AS empresa, ${FALTAS}, ${sqlCerrados('t')}
           FROM trabajadores t
           ${JOINS()}
          WHERE t.id = ?`, [tid]);
    if (!t || si(t.es_prueba)) return null;
    const hoy = f.hoy;
    const activo = si(t.activo);

    // Historial: bajas registradas (sin `detalle`) + el período en curso; la baja vigente cierra el último.
    const bajas = await q(
        `SELECT d.fecha_ingreso_periodo, d.fecha_desvinculacion, d.causal_codigo, d.no_recontratar, (d.reactivado_en IS NOT NULL) AS volvio,
                o.nombre AS obra, c.nombre AS cargo, e.razon_social AS empresa
           FROM trabajador_desvinculaciones d
           ${JOINS('d.obra_id', 'd.cargo_id', 'd.empresa_id')}
          WHERE d.trabajador_id = ?
          ORDER BY d.fecha_desvinculacion ASC`, [tid]);
    const periodo = (x, extra) => ({ obra: x.obra || null, cargo: x.cargo || null, empresa: x.empresa || null, ...extra });
    const periodos = bajas.map(b => periodo(b, { desde: toYmd(b.fecha_ingreso_periodo), hasta: toYmd(b.fecha_desvinculacion),
        causal: causal(b.causal_codigo), no_recontratar: si(b.no_recontratar), volvio: si(b.volvio), actual: false }));
    if (activo) periodos.push(periodo(t, { desde: toYmd(t.fecha_ingreso), hasta: null, causal: null, no_recontratar: false, volvio: false, actual: true }));
    else if (periodos.length) periodos[periodos.length - 1].actual = true;
    const ingreso = toYmd(t.fecha_ingreso);
    const egreso = toYmd(t.fecha_desvinculacion);

    const dias = await q(
        `SELECT a.fecha, ea.codigo, ea.nombre, ea.es_presente, a.horas_extra
           FROM asistencias a
           JOIN estados_asistencia ea ON ea.id = a.estado_id
           JOIN obras o ON o.id = a.obra_id
          WHERE a.trabajador_id = ? AND a.fecha BETWEEN ? AND ? AND WEEKDAY(a.fecha) < 5 AND o.es_prueba = 0 ${VIGENTE}
          ORDER BY a.fecha ASC`, [tid, f.fechaDesde, f.fechaHasta]);
    const meses = new Map(f.meses.map(m => [m, { mes: m, registros: 0, ausencias: 0, faltas: 0, licencias: 0, vacaciones: 0, otras: 0, hx: 0 }]));
    const estados = new Map();
    const fechasFalta = [];
    for (const d of dias) {
        const fecha = toYmd(d.fecha);
        const m = meses.get(C.mesDe(fecha));
        sumarEstado(m, estados, d);
        if (m) {
            if (d.codigo === 'LM') m.licencias += 1;
            else if (d.codigo === 'V') m.vacaciones += 1;
            else if (d.codigo !== 'F' && !si(d.es_presente)) m.otras += 1;
            m.hx += num(d.horas_extra);
        }
        if (d.codigo === 'F') fechasFalta.push(fecha);
    }
    const serie = [...meses.values()].map(({ hx, ...m }) => ({
        ...m, ausentismo: C.porcentaje(m.ausencias, m.registros), ...(verHorasExtra ? { horas_extra: redondo(hx) } : {}),
    }));
    const total = (k) => suma(serie, m => m[k]);
    const ausObra = await ausentismoGrupo(f, 'a.obra_id', t.obra_id);
    const ausCargo = await ausentismoGrupo(f, 't.cargo_id', t.cargo_id);

    const porVencer = sumarDias(hoy, DIAS_POR_VENCER);
    const [obl] = await q(
        `SELECT (SELECT COUNT(*) FROM tipos_documento WHERE obligatorio = 1 AND activo = 1) AS total,
                ${CARGADOS('d.trabajador_id = ?')} AS cargados,
                (SELECT COUNT(*) FROM documentos d WHERE d.trabajador_id = ? AND d.activo = 1 AND d.fecha_vencimiento < ?) AS vencidos,
                (SELECT COUNT(*) FROM documentos d WHERE d.trabajador_id = ? AND d.activo = 1 AND d.fecha_vencimiento BETWEEN ? AND ?) AS por_vencer`,
        [tid, tid, hoy, tid, hoy, porVencer]);
    const emitidos = (await q(
        `SELECT td.codigo, td.nombre, COUNT(*) AS total, SUM(d.estado = 'firmado' OR d.fecha_firmado IS NOT NULL) AS firmados,
                SUM(DATE(d.created_at) BETWEEN ? AND ?) AS en_rango, MAX(DATE(d.created_at)) AS ultimo
           FROM documentos d
           JOIN tipos_documento td ON td.id = d.tipo_documento_id
          WHERE d.trabajador_id = ? AND d.activo = 1 AND d.origen = 'generado'
          GROUP BY td.codigo, td.nombre
          ORDER BY total DESC, td.nombre ASC`, [f.fechaDesde, f.fechaHasta, tid]))
        .map(x => ({ codigo: x.codigo || null, nombre: x.nombre, total: num(x.total), firmados: num(x.firmados), en_rango: num(x.en_rango), ultimo: toYmd(x.ultimo) }));
    const amon = emitidos.find(x => x.codigo === 'AMONESTACION');

    let costo = null;
    if (verCostos) {
        const [cs] = t.cargo_id ? await q('SELECT sueldo_base, bono_colacion, bono_movilizacion FROM cargo_sueldos WHERE cargo_id = ?', [t.cargo_id]) : [];
        costo = { estimado: true, sueldo_base: num(cs?.sueldo_base), bono_colacion: num(cs?.bono_colacion), bono_movilizacion: num(cs?.bono_movilizacion),
            total_mensual: mensual(cs), sin_dato: mensual(cs) === 0 };
    }

    return respuesta(f, {
        trabajador: {
            id: t.id, rut: t.rut, nombres: t.nombres, apellido_paterno: t.apellido_paterno, apellido_materno: t.apellido_materno,
            activo, cargo_id: t.cargo_id, cargo: t.cargo || null, obra_id: t.obra_id, obra: t.obra || null,
            obra_finalizada: si(t.obra_finalizada), empresa_id: t.empresa_id, empresa: t.empresa || null,
            categoria: t.categoria || null, fecha_ingreso: ingreso, fecha_desvinculacion: egreso,
            fecha_termino_contrato: toYmd(t.fecha_termino_contrato), no_recontratar: si(t.no_recontratar),
            causal_actual: !activo && t.causal_desvinculacion ? causal(t.causal_desvinculacion) : null,
        },
        historial: {
            periodos,
            antiguedad_actual_dias: ingreso ? Math.max(C.diasEntre(ingreso, activo || !egreso ? hoy : egreso), 0) : null,
            antiguedad_total_dias: C.antiguedadTotal(C.periodosFila(t), hoy),
            reingresos: bajas.filter(b => si(b.volvio)).length,
            salidas: bajas.length,
        },
        asistencia: {
            registros: total('registros'), ausencias: total('ausencias'), faltas: total('faltas'), licencias: total('licencias'),
            vacaciones: total('vacaciones'), otras: total('otras'),
            ausentismo: C.porcentaje(total('ausencias'), total('registros')),
            ausentismo_obra: ausObra, ausentismo_cargo: ausCargo,
            serie,
            estados: ordenEstados(estados),
            faltas_por_dia: C.faltasPorDiaSemana(fechasFalta),
            racha_faltas: C.rachaMaxima(fechasFalta),
            ultima_falta: fechasFalta.length ? fechasFalta[fechasFalta.length - 1] : null,
            horas_extra: verHorasExtra ? redondo(suma(dias, d => num(d.horas_extra))) : null,
        },
        papeles: {
            obligatorios: num(obl?.total), obligatorios_cargados: num(obl?.cargados), vencidos: num(obl?.vencidos),
            por_vencer: num(obl?.por_vencer), dias_por_vencer: DIAS_POR_VENCER,
            ficha_incompleta: { contrato: si(t.falta_contrato), pago: si(t.falta_pago), tallas: si(t.falta_tallas) },
            emitidos,
            amonestaciones: amon ? amon.total : 0,
            amonestaciones_rango: amon ? amon.en_rango : 0,
        },
        costo,
    });
}

module.exports = { dotacion, rotacion, asistencia, perfil, costos, personas, trabajador, construirFiltros, condFicha, VIGENTE, idValido };
