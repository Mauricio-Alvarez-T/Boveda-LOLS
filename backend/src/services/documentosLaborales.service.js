/**
 * Documentos laborales generados por Bóveda (plan Gestiones B2, mig 110).
 *
 * Orquesta: cargar trabajador + empresa → armar `ctx` → plantilla.requiere → build → persistir vía
 * documentoService.crearGenerado → log manual sin montos. La descarga/impresión pasa SOLO por acá
 * (gate exclusivo documentos.laborales.descargar en la ruta) y marca el documento como descargado.
 *
 * Reglas: docs/reglas/rrhh-trabajadores.md § Documentos laborales generados.
 */
const fs = require('fs');
const db = require('../config/db');
const documentoService = require('./documento.service');
const cargoSueldoService = require('./cargoSueldo.service');
const desvinculacionService = require('./desvinculacion.service');
const { esCargoPracticante } = require('../utils/fechaNacimiento');
const documentosLotesService = require('./documentosLotes.service');
const g = require('./docGenerador.service');
const { getPlantilla, KIT_INGRESO, EMITIBLES, DE_LA_BAJA, PERMISO_CARTAS_AVISO } = require('../plantillas/documentos');
const { logManualActivity } = require('../middleware/logger');
const logger = require('../utils/logger-structured');

const httpError = (msg, statusCode, extra = {}) => Object.assign(new Error(msg), { statusCode, ...extra });
const COL_INEXISTENTE = 1054;

const SELECT_TRABAJADOR_BASE = `
    SELECT t.id, t.rut, t.nombres, t.apellido_paterno, t.apellido_materno, t.fecha_ingreso, t.activo,
           t.nacionalidad, t.estado_civil, t.fecha_nacimiento, t.direccion, t.comuna,
           t.empresa_id, t.cargo_id, t.obra_id,
           c.nombre AS cargo_nombre, o.nombre AS obra_nombre,
           e.rut AS empresa_rut, e.razon_social AS empresa_razon_social, e.direccion AS empresa_direccion
           __REP__
      FROM trabajadores t
      LEFT JOIN cargos c ON c.id = t.cargo_id
      LEFT JOIN obras o ON o.id = t.obra_id
      LEFT JOIN empresas e ON e.id = t.empresa_id
     WHERE t.id = ?`;

const SELECT_SOLICITUD = `
    SELECT s.*, c.nombre AS cargo_nombre, o.nombre AS obra_nombre, e.razon_social AS empresa_nombre, e.rut AS empresa_rut,
           us.nombre AS solicitante_nombre, ur.nombre AS resuelto_por_nombre
      FROM solicitudes_ingreso s
      LEFT JOIN cargos c ON c.id = s.cargo_id
      LEFT JOIN obras o ON o.id = s.obra_id
      LEFT JOIN empresas e ON e.id = s.empresa_id
      LEFT JOIN usuarios us ON us.id = s.solicitante_id
      LEFT JOIN usuarios ur ON ur.id = s.resuelto_por
     WHERE s.id = ?`;

// Un Date de mysql2 (DATE → medianoche LOCAL) se formatea en hora local: toISOString() lo pasaría a UTC
// y en un servidor con offset ≥ 0 retrocedería un día (mismo criterio que docGenerador._parse).
const toYmd = (v) => (v == null ? null : (v instanceof Date ? g.hoyYmd(v) : String(v).slice(0, 10)));
const nombreCompleto = (t) => [t.nombres, t.apellido_paterno, t.apellido_materno].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

/**
 * Datos de la PERSONA que imprime la Ficha de Solicitud y que la oficina puede corregir después en la ficha
 * del trabajador (pedido Daphne/Paula 2026-12-14: «que se pueda modificar una solicitud de ingreso», tras dos
 * fechas de nacimiento con el año en curso). Lo de contratación (empresa, obra, cargo, fecha de ingreso) NO
 * entra: es la foto del ingreso y el trabajador cambia de obra o de cargo con el tiempo.
 */
const CAMPOS_SOLICITUD_PERSONALES = [
    ['nombres', 'Nombres'], ['apellido_paterno', 'Apellido paterno'], ['apellido_materno', 'Apellido materno'],
    ['fecha_nacimiento', 'Fecha de nacimiento'], ['nacionalidad', 'Nacionalidad'], ['estado_civil', 'Estado civil'],
    ['direccion', 'Dirección'], ['comuna', 'Comuna'], ['telefono', 'Teléfono'], ['afp', 'AFP'], ['salud', 'Salud'],
    ['cargas_familiares', 'Cargas familiares'], ['talla_calzado', 'Calzado'], ['talla_pantalon', 'Pantalón'], ['talla_polera', 'Polera'],
    ['cuenta_rut', 'Cuenta RUT'], ['banco', 'Banco'], ['tipo_cuenta', 'Tipo de cuenta'], ['numero_cuenta', 'N° de cuenta'],
];
const FECHAS_SOLICITUD = new Set(['fecha_nacimiento']);
const BOOLEANOS_SOLICITUD = new Set(['cuenta_rut']);

/** Valor comparable: mayúsculas, sin tildes ni espacios de más (pasar «Pérez» a «PÉREZ» no es una corrección). */
function _comparable(campo, v) {
    if (v == null || v === '') return null;
    if (FECHAS_SOLICITUD.has(campo)) return toYmd(v);
    if (BOOLEANOS_SOLICITUD.has(campo)) return v === true || v === 1 || v === '1' ? 'SI' : 'NO';
    const t = String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
    return t || null;
}

/** Cómo se lee el valor en la nota de corrección y en la pantalla. */
function _legible(campo, v) {
    if (v == null || v === '') return '—';
    if (FECHAS_SOLICITUD.has(campo)) return g.fechaCorta(toYmd(v));
    if (BOOLEANOS_SOLICITUD.has(campo)) return v === true || v === 1 || v === '1' ? 'Sí' : 'No';
    return String(v).trim();
}

/**
 * Qué corrigió la oficina en la ficha del trabajador DESPUÉS de aprobar la solicitud. Un dato que la ficha
 * no tiene (null/'') nunca borra el de la solicitud: editar la ficha con Cuenta RUT deja el N° de cuenta en
 * null y eso no es una corrección.
 * @returns {{ campo: string, etiqueta: string, de: string, a: string, valor: any }[]}
 */
function _diferenciasSolicitud(sol, trab) {
    const out = [];
    for (const [campo, etiqueta] of CAMPOS_SOLICITUD_PERSONALES) {
        const nuevo = _comparable(campo, trab[campo]);
        if (nuevo == null || nuevo === _comparable(campo, sol[campo])) continue;
        const valor = FECHAS_SOLICITUD.has(campo) ? toYmd(trab[campo])
            : BOOLEANOS_SOLICITUD.has(campo) ? (nuevo === 'SI' ? 1 : 0)
            : trab[campo];
        out.push({ campo, etiqueta, de: _legible(campo, sol[campo]), a: _legible(campo, trab[campo]), valor });
    }
    return out;
}

const _metadataDe = (raw) => {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw) || {}; } catch { return {}; }
};

/** Trabajador + empresa (con representante si la mig 110 ya corrió; si no, degrada sin las columnas). */
async function _cargarTrabajador(trabajadorId, conn = db) {
    const id = Number(trabajadorId);
    if (!Number.isInteger(id) || id <= 0) throw httpError('Trabajador inválido', 400);
    let rows;
    try {
        [rows] = await conn.query(SELECT_TRABAJADOR_BASE.replace('__REP__', ', e.representante_nombre, e.representante_rut'), [id]);
    } catch (err) {
        if (err.errno !== COL_INEXISTENTE) throw err;
        logger.warn('empresas.representante_* no existe (mig 110 pendiente): contrato/finiquito no podrán emitirse');
        [rows] = await conn.query(SELECT_TRABAJADOR_BASE.replace('__REP__', ''), [id]);
    }
    if (!rows.length) throw httpError('Trabajador no encontrado', 404);
    const r = rows[0];
    return {
        row: r,
        trabajador: {
            id: r.id, rut: r.rut, nombres: r.nombres, apellido_paterno: r.apellido_paterno, apellido_materno: r.apellido_materno,
            nombre: nombreCompleto(r), activo: !!r.activo,
            nacionalidad: r.nacionalidad, estado_civil: r.estado_civil, fecha_nacimiento: toYmd(r.fecha_nacimiento),
            direccion: r.direccion, comuna: r.comuna, fecha_ingreso: toYmd(r.fecha_ingreso),
            cargo_id: r.cargo_id, cargo_nombre: r.cargo_nombre, obra_nombre: r.obra_nombre,
        },
        empresa: r.empresa_id ? {
            id: r.empresa_id, rut: r.empresa_rut, razon_social: r.empresa_razon_social, direccion: r.empresa_direccion,
            representante_nombre: r.representante_nombre ?? null, representante_rut: r.representante_rut ?? null,
        } : null,
    };
}

/**
 * ctx completo para una plantilla. Cada consulta extra se hace SOLO para la plantilla que la imprime
 * (remuneración → contrato; baja vigente → finiquito): así el resto del kit no paga queries de más.
 */
async function _armarCtx(codigo, cargado, datos) {
    const ctx = { hoy: g.hoyYmd(), empresa: cargado.empresa, trabajador: cargado.trabajador, datos: datos || {}, remuneracion: null };
    if (codigo === 'CONTRATO' && cargado.trabajador.cargo_id) {
        const s = await cargoSueldoService.getPorCargo(cargado.trabajador.cargo_id);
        if (s && Number(s.sueldo_base) > 0) ctx.remuneracion = { sueldo_base: Number(s.sueldo_base), fuente: 'cargo_sueldos' };
    }
    // Carta de aviso con el trabajador activo: sin baja (la de un período anterior, ya cerrada, no cuenta).
    if (DE_LA_BAJA.includes(codigo) && !(codigo === 'CARTA_AVISO' && cargado.trabajador.activo)) {
        // Fila ABIERTA (no la última): una baja ya cerrada por reactivación no admite finiquito ni carta de aviso.
        try {
            ctx.desvinculacion = await desvinculacionService.desvinculacionAbierta(cargado.trabajador.id, { estricta: true });
        } catch (err) {
            // Sin la mig 112 el 409 debe decir "migración", no "desvincula primero" (que respondería YA_DESVINCULADO).
            if (!desvinculacionService.esErrorEsquema(err)) throw err;
            throw httpError(`${getPlantilla(codigo).titulo} requiere la migración 112 (trabajador_desvinculaciones). Avisa a TI.`, 409, { code: 'MIGRACION_PENDIENTE' });
        }
    }
    return ctx;
}

function _validar(plantilla, ctx) {
    const faltan = plantilla.requiere(ctx);
    if (!faltan.length) return;
    const details = { faltan, codigo: plantilla.codigo };
    // Hook opcional: qué columnas de `trabajadores` faltan. El modal de emisión las pide ahí mismo
    // en vez de mandar al usuario a editar la ficha (plan Gestiones B2b).
    const campos = typeof plantilla.camposTrabajadorFaltantes === 'function' ? plantilla.camposTrabajadorFaltantes(ctx) : [];
    if (campos.length) details.campos_trabajador = campos;
    throw httpError(`No se puede emitir ${plantilla.titulo}: falta ${faltan.join('; ')}.`, 409, { code: 'DATOS_FALTANTES', details });
}

async function _persistir(plantilla, ctx, trabajadorId, userId, req) {
    const html = g.wrapHtml(plantilla.titulo, plantilla.build(ctx), plantilla.pagina);
    const doc = await documentoService.crearGenerado({
        trabajadorId,
        tipoCodigo: plantilla.codigo,
        html,
        userId,
        metadata: plantilla.metadata(ctx),
        plantillaVersion: plantilla.version,
        nombreBase: plantilla.nombreBase(ctx),
    });
    await logManualActivity(
        userId, 'documentos', 'CREATE', String(doc.id),
        JSON.stringify({ evento: 'documento_emitido', tipo: plantilla.codigo, trabajador_id: Number(trabajadorId), plantilla_version: plantilla.version,
            resumen: `${plantilla.titulo} emitido para ${ctx.trabajador?.nombre || `trabajador #${trabajadorId}`}` }),
        req
    );
    return { documento_id: doc.id, nombre_archivo: doc.nombre_archivo, tipo_codigo: plantilla.codigo, tipo_nombre: doc.tipo_nombre, estado: 'generado' };
}

const documentosLaboralesService = {
    KIT_INGRESO,
    EMITIBLES,

    /** Catálogo para el modal: qué documentos existen y cuál es el kit. */
    catalogo() {
        return {
            kit: KIT_INGRESO.map(c => { const p = getPlantilla(c); return { codigo: c, titulo: p.titulo, version: p.version }; }),
            emitibles: EMITIBLES.map(c => { const p = getPlantilla(c); return { codigo: c, titulo: p.titulo, version: p.version }; }),
            epp_default: getPlantilla('EPP_RECEPCION').EPP_DEFAULT,
            amonestacion_motivos: getPlantilla('AMONESTACION').MOTIVOS,
            carta_aviso_causales: getPlantilla('CARTA_AVISO').CAUSALES_CARTA,
        };
    },

    /**
     * Emite UN documento para el trabajador. 400 código desconocido; 404 sin trabajador;
     * 409 desvinculado (o activo, si es finiquito), datos faltantes o tipo del sistema no configurado (mig 110).
     */
    async emitir(trabajadorId, codigo, datos, userId, req) {
        const plantilla = getPlantilla(codigo);
        if (!plantilla || !EMITIBLES.includes(codigo)) throw httpError(`Documento desconocido: ${codigo}`, 400);
        const cargado = await _cargarTrabajador(trabajadorId);
        // El finiquito es de un trabajador desvinculado; la carta de aviso, de uno desvinculado o ACTIVO (el aviso
        // antes de desvincular; Marcos 2026-12-02, pedido de Matías); el resto exige que esté activo.
        if (codigo === 'FINIQUITO') {
            if (cargado.trabajador.activo) {
                throw httpError('El trabajador está activo: el finiquito se emite después de desvincularlo (Gestiones → Desvincular).', 409, { code: 'TRABAJADOR_ACTIVO' });
            }
            // Un practicante termina con «Fin de práctica»: sin contrato de trabajo no hay finiquito.
            if (esCargoPracticante(cargado.trabajador.cargo_nombre)) {
                throw httpError('Es practicante: el fin de práctica no lleva finiquito. Si tenía contrato de trabajo, corrige su cargo en la ficha.', 409, { code: 'ES_PRACTICANTE' });
            }
        } else if (codigo !== 'CARTA_AVISO' && !cargado.trabajador.activo) {
            throw httpError('El trabajador está desvinculado: no se emiten documentos de ingreso ni amonestaciones.', 409);
        }
        const ctx = await _armarCtx(codigo, cargado, datos);
        _validar(plantilla, ctx);
        const doc = await _persistir(plantilla, ctx, cargado.trabajador.id, userId, req);
        if (codigo === 'FINIQUITO') {
            // El documento YA existe: si el enlace falla (mig 112 pendiente, fila borrada) se avisa y no se
            // responde error — un 500 acá haría reemitir un finiquito que sí quedó en la ficha.
            let enlazado = false;
            try {
                enlazado = await desvinculacionService.vincularFiniquito(ctx.desvinculacion.id, doc.documento_id);
            } catch (err) {
                logger.warn('vincularFiniquito falló', { err: err.message, documento_id: doc.documento_id });
            }
            if (!enlazado) logger.warn('Finiquito emitido sin enlazar a trabajador_desvinculaciones', { documento_id: doc.documento_id, desvinculacion_id: ctx.desvinculacion.id });
            return { ...doc, desvinculacion_id: ctx.desvinculacion.id, enlazado };
        }
        return doc;
    },

    /**
     * Kit de ingreso: emite los documentos marcados (subconjunto de KIT_INGRESO) en orden. Valida TODOS
     * antes de escribir el primero (un contrato sin sueldo no deja un kit a medias).
     */
    async emitirKit(trabajadorId, body, userId, req) {
        const codigos = KIT_INGRESO.filter(c => (body.documentos || []).includes(c));
        if (!codigos.length) throw httpError(`Marca al menos un documento del kit (${KIT_INGRESO.join(', ')})`, 400);
        const cargado = await _cargarTrabajador(trabajadorId);
        if (!cargado.trabajador.activo) throw httpError('El trabajador está desvinculado: el kit de ingreso no aplica.', 409);

        const pendientes = [];
        for (const codigo of codigos) {
            const plantilla = getPlantilla(codigo);
            const ctx = await _armarCtx(codigo, cargado, body);
            _validar(plantilla, ctx);
            pendientes.push({ plantilla, ctx });
        }
        const emitidos = [];
        for (const { plantilla, ctx } of pendientes) {
            emitidos.push(await _persistir(plantilla, ctx, cargado.trabajador.id, userId, req));
        }
        return { trabajador_id: cargado.trabajador.id, emitidos };
    },

    /**
     * Ficha de solicitud en Word. Aprobada → se persiste en la ficha del trabajador creado (una sola vez;
     * si ya existe se reutiliza). Pendiente/rechazada → HTML al vuelo sin persistir.
     * @returns {{ persistido: boolean, documento_id?: number, nombre_archivo: string, html?: string }}
     */
    async solicitudDoc(solicitudId, userId, req, { emitirSiFalta = true } = {}) {
        const sid = Number(solicitudId);
        if (!Number.isInteger(sid) || sid <= 0) throw httpError('Solicitud inválida', 400);
        const [rows] = await db.query(SELECT_SOLICITUD, [sid]);
        if (!rows.length) throw httpError('Solicitud no encontrada', 404);
        const s = rows[0];
        const plantilla = getPlantilla('SOLICITUD_INGRESO');
        const ctx = { hoy: g.hoyYmd(), solicitud: s, datos: {} };
        const nombreBase = plantilla.nombreBase(ctx);

        if (s.estado === 'aprobada' && s.trabajador_id) {
            // Por solicitud y no solo por trabajador: un reingreso tiene su propia ficha (la del período
            // anterior no sirve para esta solicitud).
            const existente = await documentoService.buscarGenerado(s.trabajador_id, 'SOLICITUD_INGRESO', { solicitudId: sid });
            if (existente) return { persistido: true, documento_id: existente.id, nombre_archivo: existente.nombre_archivo, trabajador_id: s.trabajador_id };
            if (!emitirSiFalta) throw httpError('La ficha de esta solicitud aún no fue emitida', 409);
            const html = g.wrapHtml(plantilla.titulo, plantilla.build(ctx), plantilla.pagina);
            const doc = await documentoService.crearGenerado({
                trabajadorId: s.trabajador_id, tipoCodigo: 'SOLICITUD_INGRESO', html, userId,
                metadata: plantilla.metadata(ctx), plantillaVersion: plantilla.version, nombreBase,
            });
            await logManualActivity(userId, 'documentos', 'CREATE', String(doc.id),
                JSON.stringify({ evento: 'documento_emitido', tipo: 'SOLICITUD_INGRESO', trabajador_id: s.trabajador_id, solicitud_id: sid, plantilla_version: plantilla.version,
                    resumen: `Ficha de solicitud #${sid} guardada en el trabajador #${s.trabajador_id}` }), req);
            return { persistido: true, documento_id: doc.id, nombre_archivo: doc.nombre_archivo, trabajador_id: s.trabajador_id };
        }
        // Al vuelo (pendiente / rechazada): no queda en ninguna ficha.
        const html = g.wrapHtml(plantilla.titulo, plantilla.build(ctx), plantilla.pagina);
        await logManualActivity(userId, 'solicitudes_ingreso', 'UPDATE', String(sid),
            JSON.stringify({ evento: 'solicitud_descargada', estado: s.estado, resumen: `Ficha de la solicitud #${sid} (${s.estado}) descargada` }), req);
        return { persistido: false, nombre_archivo: `${nombreBase}_${g.stamp()}.doc`, html };
    },

    /**
     * Documentos generados de un trabajador (sin metadata), con su custodia vigente (lote/portador, B6).
     * `conCambiosSolicitud` (solo quien puede emitir): marca la Ficha de Solicitud desactualizada; los valores
     * de antes y después (dirección, teléfono, cuenta…) no viajan a quien solo ve documentos.
     */
    async listar(trabajadorId, { conCambiosSolicitud = false } = {}) {
        const rows = await documentoService.getByTrabajador(trabajadorId, { origen: 'generado' });
        const decorados = await documentosLotesService.decorarCustodia(rows);
        return conCambiosSolicitud ? documentosLaboralesService._marcarSolicitudesDesactualizadas(trabajadorId, decorados) : decorados;
    },

    /**
     * Agrega `solicitud_cambios` ([{ etiqueta, de, a }]) a la Ficha de Solicitud cuya ficha del trabajador se
     * corrigió después: la lista muestra el aviso y el botón «Actualizar». Best-effort: si algo falla, la
     * lista sale igual, sin el aviso.
     */
    async _marcarSolicitudesDesactualizadas(trabajadorId, rows) {
        if (!Array.isArray(rows)) return rows;
        const fichas = rows.filter(r => r.tipo_codigo === 'SOLICITUD_INGRESO');
        if (!fichas.length) return rows;
        try {
            const [meta] = await db.query(
                `SELECT id, JSON_VALUE(metadata, '$.solicitud.id') AS solicitud_id FROM documentos WHERE id IN (${fichas.map(() => '?').join(', ')})`,
                fichas.map(f => f.id)
            );
            const porDoc = new Map((meta || []).map(m => [Number(m.id), Number(m.solicitud_id) || null]));
            const sids = [...new Set([...porDoc.values()].filter(Boolean))];
            if (!sids.length) return rows;
            const [sols] = await db.query(`SELECT * FROM solicitudes_ingreso WHERE id IN (${sids.map(() => '?').join(', ')})`, sids);
            const [trabs] = await db.query(
                `SELECT ${CAMPOS_SOLICITUD_PERSONALES.map(([c]) => c).join(', ')} FROM trabajadores WHERE id = ?`,
                [Number(trabajadorId)]
            );
            const trab = trabs && trabs[0];
            if (!trab) return rows;
            const solPorId = new Map((sols || []).map(x => [Number(x.id), x]));
            return rows.map(r => {
                if (r.tipo_codigo !== 'SOLICITUD_INGRESO') return r;
                const sol = solPorId.get(porDoc.get(Number(r.id)));
                if (!sol || sol.estado !== 'aprobada' || Number(sol.trabajador_id) !== Number(trabajadorId)) return r;
                const cambios = _diferenciasSolicitud(sol, trab).map(({ etiqueta, de, a }) => ({ etiqueta, de, a }));
                return cambios.length ? { ...r, solicitud_cambios: cambios } : r;
            });
        } catch (err) {
            logger.warn('No se pudo comparar la Ficha de Solicitud con la ficha del trabajador', { trabajadorId, err: err.message });
            return rows;
        }
    },

    /**
     * POST /:id/actualizar-solicitud — rehace la Ficha de Solicitud con los datos personales corregidos en la
     * ficha del trabajador. La fila de la solicitud se actualiza con esos datos, la ficha anterior queda
     * eliminada (borrado lógico) y la nueva lleva al pie qué se corrigió, cuándo y quién (también lo que se
     * había corregido antes). 404 sin documento; 400 si no es una Ficha de Solicitud; 409 sin cambios, en un
     * lote de custodia en curso o sin la solicitud aprobada de ese trabajador.
     */
    async actualizarSolicitud(id, userId, req) {
        const docId = Number(id);
        if (!Number.isInteger(docId) || docId <= 0) throw httpError('Documento inválido', 400);
        const [docs] = await db.query(
            `SELECT d.id, d.trabajador_id, d.lote_id, d.metadata, td.codigo AS tipo_codigo, l.estado AS lote_estado
               FROM documentos d
               JOIN tipos_documento td ON td.id = d.tipo_documento_id
               LEFT JOIN documentos_lotes l ON l.id = d.lote_id
              WHERE d.id = ? AND d.activo = TRUE AND d.origen = 'generado'`,
            [docId]
        );
        const anterior = docs && docs[0];
        if (!anterior) throw httpError('Documento no encontrado', 404);
        if (anterior.tipo_codigo !== 'SOLICITUD_INGRESO') throw httpError('Solo la Ficha de Solicitud de Ingreso se actualiza con la ficha del trabajador.', 400);
        if (anterior.lote_id && anterior.lote_estado && anterior.lote_estado !== 'cerrado') {
            throw httpError('Esta ficha está en un lote de custodia en curso: ciérralo o resuélvelo en Documentos físicos antes de actualizarla.', 409, { code: 'EN_LOTE' });
        }
        const metaAnterior = _metadataDe(anterior.metadata);
        const sid = Number(metaAnterior?.solicitud?.id);
        if (!Number.isInteger(sid) || sid <= 0) throw httpError('No se sabe de qué solicitud es esta ficha: no se puede actualizar.', 409);

        const [sols] = await db.query(SELECT_SOLICITUD, [sid]);
        const sol = sols && sols[0];
        if (!sol || sol.estado !== 'aprobada' || Number(sol.trabajador_id) !== Number(anterior.trabajador_id)) {
            throw httpError('La solicitud de esta ficha no está aprobada para este trabajador.', 409);
        }
        const [trabs] = await db.query(
            `SELECT ${CAMPOS_SOLICITUD_PERSONALES.map(([c]) => c).join(', ')} FROM trabajadores WHERE id = ?`,
            [anterior.trabajador_id]
        );
        if (!trabs || !trabs[0]) throw httpError('Trabajador no encontrado', 404);
        const cambios = _diferenciasSolicitud(sol, trabs[0]);
        if (!cambios.length) throw httpError('La Ficha de Solicitud ya coincide con la ficha del trabajador.', 409, { code: 'SIN_CAMBIOS' });

        const [usuarios] = await db.query('SELECT nombre FROM usuarios WHERE id = ?', [userId]);
        const hoy = g.hoyYmd();
        const correcciones = [
            ...(Array.isArray(metaAnterior.correcciones) ? metaAnterior.correcciones : []),
            { fecha: hoy, por: (usuarios && usuarios[0]?.nombre) || null, cambios: cambios.map(({ etiqueta, de, a }) => ({ etiqueta, de, a })) },
        ];
        const solNueva = { ...sol };
        for (const c of cambios) solNueva[c.campo] = c.valor;

        const plantilla = getPlantilla('SOLICITUD_INGRESO');
        const ctx = { hoy, solicitud: solNueva, correcciones, datos: {} };
        const html = g.wrapHtml(plantilla.titulo, plantilla.build(ctx), plantilla.pagina);
        // Primero la ficha nueva y después se apaga la anterior: si algo falla a mitad, quedan dos fichas
        // (se borra una a mano) y nunca ninguna.
        const doc = await documentoService.crearGenerado({
            trabajadorId: anterior.trabajador_id, tipoCodigo: 'SOLICITUD_INGRESO', html, userId,
            metadata: plantilla.metadata(ctx), plantillaVersion: plantilla.version, nombreBase: plantilla.nombreBase(ctx),
        });

        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            await conn.query(
                `UPDATE solicitudes_ingreso SET ${cambios.map(c => `${c.campo} = ?`).join(', ')} WHERE id = ?`,
                [...cambios.map(c => c.valor), sid]
            );
            await conn.query('UPDATE documentos SET activo = FALSE WHERE id = ?', [docId]);
            await conn.commit();
        } catch (err) {
            await conn.rollback().catch(() => {});
            await db.query('UPDATE documentos SET activo = FALSE WHERE id = ?', [doc.id]).catch(() => {});
            throw err;
        } finally {
            conn.release();
        }

        const resumenCambios = cambios.map(c => `${c.etiqueta}: ${c.de} → ${c.a}`).join(' | ');
        await logManualActivity(userId, 'documentos', 'UPDATE', String(doc.id),
            JSON.stringify({ evento: 'solicitud_actualizada', tipo: 'SOLICITUD_INGRESO', trabajador_id: Number(anterior.trabajador_id), solicitud_id: sid,
                reemplaza_documento_id: docId, cambios: cambios.map(({ campo, de, a }) => ({ campo, de, a })),
                resumen: `Ficha de Solicitud #${sid} actualizada con la ficha del trabajador — ${resumenCambios}` }), req);
        return { documento_id: doc.id, nombre_archivo: doc.nombre_archivo, reemplaza_documento_id: docId, cambios: cambios.map(({ etiqueta, de, a }) => ({ etiqueta, de, a })) };
    },

    /**
     * Descarga (o lectura para imprimir) de un documento — CUALQUIER documento activo, restringido o no
     * (el gate de la ruta ya exigió documentos.laborales.descargar). Marca la primera descarga y loguea.
     */
    /**
     * Días de falta (estado F) del trabajador en los 60 días antes de su baja vigente, para la carta de aviso por no
     * concurrencia (art. 160 N° 3): el modal los ofrece marcados y quien emite quita o agrega. Sin baja (trabajador
     * activo) → los últimos 60 días hasta hoy.
     */
    async inasistenciasParaCarta(trabajadorId) {
        const id = Number(trabajadorId);
        if (!Number.isInteger(id) || id <= 0) throw httpError('Trabajador inválido', 400);
        let baja = null;
        try { baja = await desvinculacionService.desvinculacionAbierta(id); } catch (err) {
            if (!desvinculacionService.esErrorEsquema(err)) throw err;
        }
        const hasta = toYmd(baja?.fecha_desvinculacion) || g.hoyYmd();
        const [y, m, d] = hasta.split('-').map(Number);
        const desde = g.hoyYmd(new Date(y, m - 1, d - 60));
        const [rows] = await db.query(
            `SELECT DATE_FORMAT(a.fecha, '%Y-%m-%d') AS fecha, o.nombre AS obra
               FROM asistencias a
               JOIN estados_asistencia ea ON ea.id = a.estado_id AND ea.codigo = 'F'
               LEFT JOIN obras o ON o.id = a.obra_id
              WHERE a.trabajador_id = ? AND a.fecha BETWEEN ? AND ?
              ORDER BY a.fecha`,
            [id, desde, hasta]
        );
        return { desde, hasta, dias: rows.map(r => ({ fecha: String(r.fecha).slice(0, 10), obra: r.obra || null })) };
    },

    async abrir(id, userId, req, { modo = 'download' } = {}) {
        // «Ver como» (soporte, token con `imp`): el Super Administrador mira el documento sin marcarlo como
        // descargado por el usuario mirado (es un GET con escritura). El log queda a nombre de quien mira
        // (logManualActivity → atribuirVerComo).
        const marcar = req?.user?.imp == null
            ? () => documentoService.marcarDescargado(id)
            : async () => {};
        const info = await documentoService.getFilePath(id);
        // Cartas de aviso (mig 160): solo con su permiso propio; lo demás, con el de documentos laborales (la ruta
        // deja pasar con cualquiera de los dos). Se mira el token cuando lo hay.
        const p = Array.isArray(req?.user?.p) ? req.user.p : null;
        if (p) {
            const esCarta = info.tipo_codigo === 'CARTA_AVISO';
            if (esCarta ? !p.includes(PERMISO_CARTAS_AVISO) : !p.includes('documentos.laborales.descargar')) {
                throw httpError(esCarta ? 'Las cartas de aviso solo las descarga e imprime quien tiene «Cartas de aviso de término».'
                    : 'No tienes permisos para esta acción', 403);
            }
        }
        if (!fs.existsSync(info.fullPath)) throw httpError('El archivo no está en el servidor', 404);
        if (modo === 'html') {
            // Solo los .doc que ESTE motor generó son HTML: un Word binario (o un PDF) subido a la ficha
            // también queda con extensión .doc/.pdf y se enviaría como texto corrupto. El 409 va ANTES
            // de marcar/loguear: no hay impresión que registrar.
            if (info.origen !== 'generado') {
                throw httpError('Solo los documentos generados por Bóveda se pueden imprimir desde acá; descarga el archivo.', 409, { code: 'NO_IMPRIMIBLE' });
            }
            const html = g.sinBom(fs.readFileSync(info.fullPath, 'utf8'));
            if (!/^\s*<(!doctype|html)/i.test(html)) {
                throw httpError('El archivo no tiene el formato que genera Bóveda; descárgalo en vez de imprimirlo.', 409, { code: 'NO_IMPRIMIBLE' });
            }
            await marcar();
            await logManualActivity(userId, 'documentos', 'UPDATE', String(id),
                JSON.stringify({ evento: 'documento_impreso', tipo: info.tipo_codigo || null, trabajador_id: info.trabajador_id || null,
                    resumen: `Impresión de ${info.tipo_nombre || info.fileName}` }), req);
            return { html, titulo: info.tipo_nombre || info.fileName, nombre_archivo: info.fileName };
        }
        await marcar();
        await logManualActivity(userId, 'documentos', 'UPDATE', String(id),
            JSON.stringify({ evento: 'documento_descargado', tipo: info.tipo_codigo || null, trabajador_id: info.trabajador_id || null,
                resumen: `Descarga de ${info.tipo_nombre || info.fileName}` }), req);
        return info;
    },

    /**
     * Elimina (borrado lógico: activo = FALSE; el archivo queda en el servidor) un documento GENERADO por
     * Bóveda. 404 si no existe, ya está eliminado o no es generado (lo subido se borra por /documentos/:id).
     * 409 si está en un lote de custodia en curso (pendiente de retiro o en terreno): el papel anda en
     * manos de alguien y el lote lo seguiría mostrando. Si era el finiquito de una baja, la baja queda sin
     * finiquito (vuelve a ofrecer «Finiquito» en vez de «Reemitir»). Log manual (este prefijo no pasa por
     * el activityLogger).
     */
    async eliminar(id, userId, req) {
        const docId = Number(id);
        if (!Number.isInteger(docId) || docId <= 0) throw httpError('Documento inválido', 400);
        const conn = await db.getConnection();
        let doc;
        try {
            await conn.beginTransaction();
            const [rows] = await conn.query(
                `SELECT d.id, d.trabajador_id, d.estado, d.lote_id, d.nombre_archivo, td.codigo AS tipo_codigo, td.nombre AS tipo_nombre,
                        l.estado AS lote_estado
                   FROM documentos d
                   LEFT JOIN tipos_documento td ON td.id = d.tipo_documento_id
                   LEFT JOIN documentos_lotes l ON l.id = d.lote_id
                  WHERE d.id = ? AND d.activo = TRUE AND d.origen = 'generado'
                  FOR UPDATE`,
                [docId]
            );
            doc = rows[0];
            if (!doc) throw httpError('Documento no encontrado', 404);
            if (doc.lote_id && doc.lote_estado && doc.lote_estado !== 'cerrado') {
                throw httpError('Este documento está en un lote de custodia en curso: ciérralo o resuélvelo en Documentos físicos antes de eliminarlo.', 409, { code: 'EN_LOTE' });
            }
            await conn.query('UPDATE documentos SET activo = FALSE WHERE id = ?', [docId]);
            await conn.query('UPDATE trabajador_desvinculaciones SET finiquito_documento_id = NULL WHERE finiquito_documento_id = ?', [docId]);
            await conn.commit();
        } catch (err) {
            await conn.rollback().catch(() => {});
            throw err;
        } finally {
            conn.release();
        }
        await logManualActivity(userId, 'documentos', 'DELETE', String(docId),
            JSON.stringify({ evento: 'documento_eliminado', tipo: doc.tipo_codigo || null, trabajador_id: doc.trabajador_id || null, estado: doc.estado || null,
                resumen: `Eliminado ${doc.tipo_nombre || doc.nombre_archivo} (estaba ${doc.estado || 'generado'})` }), req);
        return { id: docId, trabajador_id: doc.trabajador_id, tipo_codigo: doc.tipo_codigo || null };
    },
};

module.exports = documentosLaboralesService;
