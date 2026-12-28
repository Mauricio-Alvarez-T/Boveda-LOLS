const db = require('../config/db');
const logger = require('../utils/logger-structured');
// POST que solo leen (lista en auth.js): misma fuente que el «ver como» de solo lectura.
const { POST_SOLO_LECTURA } = require('./auth');
const {
    EXCLUDED_KEYS,
    LABEL_MAP,
    ENTIDAD_RESOLVERS,
} = require('../config/log-config');

/**
 * Normaliza un valor para comparación justa (null ≈ undefined ≈ "")
 */
const normalize = (v) => {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) return v.toISOString().split('T')[0];
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T|\s|$)/.test(v)) {
        return v.substring(0, 10);
    }
    if (typeof v === 'boolean') return v;
    return v;
};

/**
 * Resuelve IDs de tablas maestras a nombres legibles.
 */
const resolveNames = async (obj) => {
    const tableMap = {
        empresa_id: { table: 'empresas', field: 'razon_social' },
        obra_id: { table: 'obras', field: 'nombre' },
        cargo_id: { table: 'cargos', field: 'nombre' },
        estado_id: { table: 'estados_asistencia', field: 'nombre' },
        tipo_ausencia_id: { table: 'tipos_ausencia', field: 'nombre' },
        rol_id: { table: 'roles', field: 'nombre' },
        tipo_documento_id: { table: 'tipos_documento', field: 'nombre' },
        trabajador_id: { table: 'trabajadores', field: "CONCAT(nombres, ' ', apellido_paterno)" }
    };

    const result = { ...obj };

    for (const [key, config] of Object.entries(tableMap)) {
        if (result[key] !== undefined && result[key] !== null) {
            const val = result[key];

            // Caso 1: Formato { de: X, a: Y } (UPDATE)
            if (typeof val === 'object' && ('de' in val || 'a' in val)) {
                const ids = [val.de, val.a].filter(id => id !== null && !isNaN(id));
                if (ids.length > 0) {
                    try {
                        const [rows] = await db.query(`SELECT id, ${config.field} as label FROM ${config.table} WHERE id IN (?)`, [ids]);
                        const nameMap = Object.fromEntries(rows.map(r => [String(r.id), r.label]));
                        if (val.de !== null) result[key].de = nameMap[String(val.de)] || val.de;
                        if (val.a !== null) result[key].a = nameMap[String(val.a)] || val.a;
                    } catch (err) { logger.error(`Error resolving ${key} (multi)`, { err: err.message }); }
                }
            }
            // Caso 2: Valor plano (CREATE)
            else if (!isNaN(val)) {
                try {
                    const [rows] = await db.query(`SELECT ${config.field} as label FROM ${config.table} WHERE id = ?`, [val]);
                    if (rows.length > 0) result[key] = rows[0].label;
                } catch (err) { logger.error(`Error resolving ${key} (single)`, { err: err.message }); }
            }
        }
    }
    return result;
};

/**
 * Calcula un diff compacto entre dos objetos.
 */
const computeDiff = (antes, nuevo) => {
    const cambios = {};
    const keysToCheck = Object.keys(nuevo);

    for (const key of keysToCheck) {
        if (EXCLUDED_KEYS.has(key)) continue;

        const v1 = normalize(antes[key]);
        const v2 = normalize(nuevo[key]);

        if (JSON.stringify(v1) !== JSON.stringify(v2)) {
            cambios[key] = { de: v1, a: v2 };
        }
    }

    return cambios;
};

/**
 * Genera un resumen legible de los campos cambiados.
 */
const buildResumen = (cambios) => {
    const parts = [];
    for (const [key, { de, a }] of Object.entries(cambios)) {
        const label = LABEL_MAP[key] || key;
        const formatVal = (v) => {
            if (v === null || v === undefined) return '—';
            if (v === true) return 'Sí';
            if (v === false) return 'No';
            return String(v);
        };
        parts.push(`${label}: ${formatVal(de)} → ${formatVal(a)}`);
    }
    return parts.join(' | ');
};

/**
 * Genera un resumen legible para una creación (top 4 campos más informativos).
 */
const buildCreateResumen = (body) => {
    const priorityKeys = ['rut', 'nombres', 'apellido_paterno', 'trabajador_id', 'tipo_documento_id', 'razon_social', 'nombre', 'email', 'asunto'];
    const parts = [];
    for (const key of priorityKeys) {
        if (body[key] && parts.length < 4) {
            const label = LABEL_MAP[key] || key;
            parts.push(`${label}: ${body[key]}`);
        }
    }
    if (parts.length) return parts.join(' | ');

    // Fallback para creaciones "bulk" sin campos prioritarios (ej. solicitudes con
    // arreglos de ítems): describir por conteo en vez de caer a "Nuevo registro".
    const countLabels = { items: 'ítems', item_ids: 'ítems', trabajador_ids: 'trabajadores', trabajadores: 'trabajadores', registros: 'registros', detalles: 'ítems' };
    for (const key of Object.keys(countLabels)) {
        if (Array.isArray(body[key]) && body[key].length) {
            return `${body[key].length} ${countLabels[key]}`;
        }
    }
    return 'Nuevo registro';
};

/** snake_case / kebab → «Texto legible» (etiqueta de campos sin entrada en LABEL_MAP). */
const prettifyKey = (key) => {
    const s = String(key).replace(/[_-]+/g, ' ').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : String(key);
};

/**
 * Sub-acción de la ruta (`/api/transferencias/318/recibir` → «Recepción»). Sin esto un PUT de
 * aprobar, recibir o anular quedaba en el historial como «Nuevo registro». Sustantivos (no
 * participios) para que calcen con cualquier módulo sin pelear con el género.
 */
const SUBACCIONES_RUTA = {
    aprobar: 'Aprobación', rechazar: 'Rechazo', anular: 'Anulación', cancelar: 'Cancelación',
    recibir: 'Recepción', recepcion: 'Recepción', 'rechazar-recepcion': 'Recepción rechazada',
    'confirmar-retiro': 'Retiro confirmado', prorrogar: 'Prórroga', predeterminar: 'Marcado como predeterminado',
    reactivar: 'Reactivación', desvincular: 'Desvinculación', resolver: 'Resolución',
    lista: 'Lista actualizada', asistencia: 'Asistencia actualizada', incluir: 'Inclusión',
};
const subaccionDeRuta = (url) => {
    const parts = String(url || '').split('?')[0].split('/');
    // ['', 'api', '<modulo>', '<id>', '<subaccion>', ...] — solo cuando hay id numérico antes.
    const sub = parts[4];
    if (!sub || !/^\d+$/.test(parts[3] || '') || /^\d+$/.test(sub)) return null;
    return SUBACCIONES_RUTA[sub] || prettifyKey(sub);
};

/**
 * Resumen de un UPDATE sin estado previo (no hay diff): la sub-acción de la ruta + lo que trae el
 * body, o qué campos llegaron. Nunca «Nuevo registro» (eso es de una creación).
 */
const buildUpdateResumen = (body, subaccion) => {
    const base = buildCreateResumen(body || {});
    let detalle = base;
    if (base === 'Nuevo registro' && subaccion) {
        detalle = '';   // la sub-acción ya dice qué pasó («Recepción»); listar campos del body sería ruido
    } else if (base === 'Nuevo registro') {
        const campos = Object.keys(body || {}).filter(k => !EXCLUDED_KEYS.has(k)).slice(0, 4);
        // «Datos enviados», no «Cambió»: sin estado previo no se sabe si el valor era otro.
        detalle = campos.length ? `Datos enviados: ${campos.map(k => LABEL_MAP[k] || prettifyKey(k)).join(', ')}` : '';
    }
    return [subaccion, detalle].filter(Boolean).join(' · ') || 'Actualización';
};

/** «Eliminado: JUAN PÉREZ (#7)» — antes «Eliminado recurso ID: 7», que no decía qué se borró. */
const resumenBorrado = (label, item_id) => {
    const ref = (item_id !== null && item_id !== undefined && item_id !== '') ? `#${item_id}` : '';
    if (label) return ref ? `Eliminado: ${label} (${ref})` : `Eliminado: ${label}`;
    return ref ? `Eliminado el registro ${ref}` : 'Eliminado';
};

/**
 * Resuelve `entidad_tipo` y `entidad_label` para un log.
 *
 * Estrategia:
 *   1. El módulo viene del path (`/api/<modulo>/...`).
 *   2. Si el módulo está en `ENTIDAD_RESOLVERS`:
 *      a. Si hay item_id → SELECT label FROM tabla WHERE id = item_id.
 *      b. Si no hay (CREATE) → derivar label desde campos del body según
 *         `bodyKeys` (en orden, primer match gana).
 *   3. Si no se puede resolver, devuelve `{ tipo, label: null }` para
 *      que la columna `entidad_tipo` quede igual y la UI muestre item_id
 *      como fallback.
 *
 * Cualquier excepción de DB se atrapa silenciosamente; el log no debe
 * fallar el request.
 */
async function resolveEntidad(modulo, item_id, body) {
    const cfg = ENTIDAD_RESOLVERS[modulo];
    if (!cfg) return { tipo: null, label: null };

    // Caso 1: tenemos item_id → buscar en tabla
    if (item_id !== null && item_id !== undefined && item_id !== '') {
        try {
            const [rows] = await db.query(
                `SELECT ${cfg.labelExpr} AS label FROM ${cfg.tabla} WHERE id = ?`,
                [item_id]
            );
            if (rows.length > 0 && rows[0].label) {
                return { tipo: cfg.tipo, label: String(rows[0].label).slice(0, 160) };
            }
        } catch (err) {
            // Tabla no existe en este entorno o columna alias falló — silencio.
            // El log se guarda con label NULL y la UI muestra item_id.
        }
    }

    // Caso 2: derivar desde body (típicamente CREATE)
    if (body && typeof body === 'object') {
        for (const k of cfg.bodyKeys || []) {
            let candidate;
            if (typeof k === 'function') {
                try { candidate = k(body); } catch (e) { candidate = null; }
            } else if (typeof body[k] === 'string' && body[k].trim()) {
                candidate = body[k].trim();
            }
            if (candidate) {
                return { tipo: cfg.tipo, label: String(candidate).slice(0, 160) };
            }
        }
    }

    return { tipo: cfg.tipo, label: null };
}

/**
 * Middleware para registrar actividad en la tabla logs_actividad.
 * Solo registra acciones que modifican datos (POST, PUT, DELETE).
 */
const activityLogger = async (req, res, next) => {
    const methods = {
        'POST': 'CREATE',
        'PUT': 'UPDATE',
        'DELETE': 'DELETE'
    };

    const accion = methods[req.method];
    let originalData = null;
    let extractedId = req.params.id;

    // Si params.id no está disponible (middleware global), extraer de URL
    if (!extractedId && (req.method === 'PUT' || req.method === 'DELETE')) {
        const parts = req.originalUrl.split('?')[0].split('/');
        if (parts.length >= 4) {
            extractedId = parts[3];
        }
    }

    // DELETE: el nombre se resuelve ANTES de borrar. En `finish` la fila ya no existe si el borrado es
    // físico, y el historial quedaba «Eliminado recurso ID: 7» sin decir qué se borró.
    let entidadPrevia = null;
    if (accion === 'DELETE' && extractedId) {
        try {
            entidadPrevia = await resolveEntidad(req.originalUrl.split('/')[2], extractedId, null);
        } catch (err) { /* resolveEntidad ya es silencioso; el log sigue con el id */ }
    }

    // Capturar estado anterior para UPDATEs
    if (accion === 'UPDATE' && extractedId) {
        try {
            const modulo = req.originalUrl.split('/')[2];
            const validModulos = ['empresas', 'obras', 'cargos', 'trabajadores', 'usuarios', 'tipos-ausencia', 'estados-asistencia'];
            if (validModulos.includes(modulo)) {
                const table = modulo.replace(/-/g, '_');
                const [rows] = await db.query(`SELECT * FROM ${table} WHERE id = ?`, [extractedId]);
                if (rows.length > 0) {
                    originalData = { ...rows[0] };
                }
            }
        } catch (err) {
            logger.error('Error al capturar estado anterior para log', { err: err.message });
        }
    }

    res.on('finish', async () => {
        // PREVENT DOUBLE LOGGING (Idempotency flag for streams/multer)
        if (res._activityLogged) return;
        res._activityLogged = true;

        if (res.statusCode >= 200 && res.statusCode < 300) {
            if (!accion) return;

            const modulo = req.originalUrl.split('/')[2] || 'sistema';
            if (['health', 'logs', 'auth'].includes(modulo)) return;

            // Excluir rutas bulk de asistencias (se loguean manualmente desde el servicio)
            if (req.originalUrl.includes('/asistencias/bulk')) return;
            // Enlace corto del WhatsApp diario (mig 176): no cambia datos del negocio.
            if (req.originalUrl.split('?')[0] === '/api/asistencias/enlace-reporte') return;
            // Vacaciones masivas (mig 175): `crearPeriodo` ya deja una línea por trabajador, con su nombre.
            if (/^\/api\/asistencias\/periodos\/vacaciones-masivas(\/|$)/.test(req.originalUrl.split('?')[0])) return;

            // Facturas: el PUT de edición y el de anular se loguean manualmente desde
            // el service (diff con estado previo + resumen legible); el log genérico
            // aquí solo duplicaría un UPDATE sin diff. El POST (CREATE) sigue global.
            // También manual: subir la foto/PDF (mig 157). «Leer factura» no cambia nada.
            if (req.method === 'PUT' && /^\/api\/facturas-inventario\/\d+(\/anular)?$/.test(req.originalUrl.split('?')[0])) return;
            // Marca de color y nombre de colores (mig 158): no son modificaciones de la factura. Sin esta
            // exclusión el log global quedaría como UPDATE de la factura y la dejaría «MODIFICADA».
            if (req.method === 'PUT' && /^\/api\/facturas-inventario\/(\d+\/marca|colores\/\w+)$/.test(req.originalUrl.split('?')[0])) return;
            if (req.method === 'POST' && /^\/api\/facturas-inventario\/(\d+\/archivo|leer)$/.test(req.originalUrl.split('?')[0])) return;

            // Excluir queries de solo lectura que usan POST (ej. KPIs con arreglos grandes)
            if (req.originalUrl.match(/\/(kpi|exportar|enviar|download)/i)) return;
            // POST de solo lectura (POST_SOLO_LECTURA en auth.js, hoy la consulta de stock por ítems): son POST solo
            // porque la lista de ids va en el body. Se guardaban como «Crear · Inventario · N ítems» cada vez que
            // alguien abría Inventario. Las filas viejas las oculta FILAS_OCULTAS_SQL (log-config.js).
            if (req.method === 'POST' && POST_SOLO_LECTURA.some(re => re.test(req.originalUrl.split('?')[0]))) return;
            // Progreso del Centro de ayuda (qué tutorial vio cada uno): no cambia datos del negocio y llegaba
            // como «Editar · Tutoriales progreso · Nuevo registro».
            if (/^\/api\/tutoriales-progreso(\/|$)/.test(req.originalUrl.split('?')[0])) return;

            // Errores de Soporte (mig 141): los avisos los manda la app sola cuando a alguien le sale un error, y la
            // foto viaja en el body (≤ 200 KB en base64): loguearlos llenaría el historial con ruido y fotos.
            if (/^\/api\/soporte\/errores(\/|$)/.test(req.originalUrl.split('?')[0])) return;
            // Avisos al celular (mig 143): el body trae las claves de la suscripción del navegador.
            if (/^\/api\/avisos-celular(\/|$)/.test(req.originalUrl.split('?')[0])) return;

            // Sueldos por cargo (mig 111): el body trae montos y este módulo no está en validModulos
            // (se volcaría el body completo al detalle). El service registra un log manual sin cifras.
            if (/^\/api\/cargo-sueldos(\/|$)/.test(req.originalUrl.split('?')[0])) return;

            // Desvincular / reactivar (mig 112): el service registra un log manual con causal y sin
            // `detalle` (antecedente interno). El log global solo duplicaría un UPDATE sin diff.
            if (/^\/api\/trabajadores\/\d+\/(desvincular|reactivar)$/.test(req.originalUrl.split('?')[0])) return;

            // Documentos laborales generados (mig 110): el body puede traer datos de la carta y la
            // respuesta ids; el service registra documento_emitido / documento_descargado sin montos.
            if (/^\/api\/documentos-laborales(\/|$)/.test(req.originalUrl.split('?')[0])) return;
            if (/^\/api\/solicitudes-ingreso\/\d+\/doc$/.test(req.originalUrl.split('?')[0])) return;
            // Custodia de documentos físicos (mig 114): el service loguea lote_creado / lote_retirado /
            // lote_recepcion / lote_anulado con conteos; el log global solo duplicaría listas de ids.
            if (/^\/api\/documentos-lotes(\/|$)/.test(req.originalUrl.split('?')[0])) return;
            // Diferencias de transferencias (2026-10-21): rehacer (POST) y resolver (PUT) quedaban como CREATE/UPDATE
            // genérico (item_id 'discrepancias' o vacío, sin TRF ni ajustes), y la simulación (?simular=1) que no
            // escribe nada también. La ruta loguea manualmente solo lo REAL, con la TRF, el ítem y los ajustes.
            if (/^\/api\/transferencias\/discrepancias\/[^/]+\/(rehacer|resolver)$/.test(req.originalUrl.split('?')[0])) return;
            // Borrado definitivo de una lista de actividades sugeridas (2026-10-26): la ruta loguea qué se borró
            // (semana, obra, conteos); el genérico ya no podría resolver la entidad borrada.
            if (/^\/api\/actividades-sugeridas\/\d+\/definitivo$/.test(req.originalUrl.split('?')[0])) return;
            // Soporte · usuarios: el «ver como» (POST) lo registra el service («<Super Admin> vio como <usuario>»);
            // el genérico solo duplicaría un CREATE vacío.
            if (/^\/api\/soporte(\/|$)/.test(req.originalUrl.split('?')[0])) return;
            // Sitio web (mig 147): las rutas registran a mano crear, borrar, incluir/quitar y aprobar/rechazar fotos
            // (con el nombre de la obra), y el service deja el detalle en sitio_web_historial. La subida es multipart
            // y una edición trae textos largos: el log genérico solo sumaría ruido.
            if (/^\/api\/sitio-web(\/|$)/.test(req.originalUrl.split('?')[0])) return;

            try {
                // «Ver como» (token con `imp`) es solo lectura y auth.js corta antes todo POST/PUT/DELETE; si
                // algo llegara igual, queda a nombre de quien mira, nunca del usuario mirado.
                const usuario_id = req.user ? (req.user.imp ?? req.user.id) : null;
                const ip = req.ip || req.connection.remoteAddress;
                const item_id = extractedId || null;

                let detalle = '';

                // DELETE: la entidad capturada antes de borrar (si no se pudo, se intenta ahora).
                let entidadBorrada = null;
                if (req.method === 'DELETE') {
                    entidadBorrada = (entidadPrevia && entidadPrevia.label)
                        ? entidadPrevia
                        : await resolveEntidad(modulo, item_id, null);
                    detalle = JSON.stringify({ resumen: resumenBorrado(entidadBorrada.label, item_id) });
                } else if (req.body) {
                    const bodyClone = { ...req.body };
                    // Limpiar campos sensibles
                    for (const k of EXCLUDED_KEYS) delete bodyClone[k];
                    // El celular del conductor (mig 132) tampoco; 'telefono' de trabajadores/empresas sí va.
                    if (modulo === 'conductores') delete bodyClone.telefono;

                    if (accion === 'UPDATE' && originalData) {
                        let cambios = computeDiff(originalData, bodyClone);

                        if (Object.keys(cambios).length === 0) {
                            // No hubo cambios reales, no registrar
                            return;
                        }

                        // Resolver IDs a nombres para que el log sea legible
                        cambios = await resolveNames(cambios);

                        detalle = JSON.stringify({
                            cambios,
                            resumen: buildResumen(cambios)
                        });
                    } else {
                        // CREATE (o UPDATE sin estado previo: sub-acciones como /:id/aprobar o módulos
                        // fuera de validModulos): resumen compacto y datos completos.
                        const resolvedBody = await resolveNames(bodyClone);
                        detalle = JSON.stringify({
                            datos: resolvedBody,
                            resumen: accion === 'UPDATE'
                                ? buildUpdateResumen(resolvedBody, subaccionDeRuta(req.originalUrl))
                                : buildCreateResumen(resolvedBody)
                        });
                    }
                }

                // Resolver entidad para que la UI muestre "Editó trabajador →
                // Juan Pérez" sin abrir el detalle JSON.
                const { tipo: entidad_tipo, label: entidad_label } = entidadBorrada
                    || await resolveEntidad(modulo, item_id, req.body);

                await db.query(
                    'INSERT INTO logs_actividad (usuario_id, modulo, accion, item_id, entidad_tipo, entidad_label, detalle, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [usuario_id, modulo, accion, item_id, entidad_tipo, entidad_label, detalle, ip, req.get('User-Agent')]
                );
            } catch (err) {
                logger.error('Error al guardar log de actividad', { err: err.message });
            }
        }
    });

    next();
};

/**
 * «Ver como» (soporte, token con `imp`): lo que se registre durante la sesión prestada (p. ej. abrir un documento
 * laboral, que es un GET con log) queda a nombre del Super Administrador que mira y marcado como «viendo como»,
 * nunca a nombre del usuario mirado como si lo hubiera hecho él. Devuelve [usuario_id, detalle].
 */
function atribuirVerComo(usuario_id, detalle, req) {
    const imp = req && req.user ? req.user.imp : undefined;
    if (imp === undefined || imp === null) return [usuario_id, detalle];
    const mirado = req.user.id;
    const nota = `viendo como usuario #${mirado}`;
    try {
        const obj = typeof detalle === 'string' ? JSON.parse(detalle) : null;
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            obj.ver_como_usuario_id = mirado;
            obj.resumen = obj.resumen ? `${obj.resumen} (${nota})` : `(${nota})`;
            return [imp, JSON.stringify(obj)];
        }
    } catch { /* detalle de texto plano */ }
    return [imp, detalle ? `${detalle} (${nota})` : `(${nota})`];
}

const logManualActivity = async (
    usuario_id, modulo, accion, item_id, detalle, req,
    extras = {}
) => {
    try {
        [usuario_id, detalle] = atribuirVerComo(usuario_id, detalle, req);
        const ip = req ? (req.ip || req.connection.remoteAddress) : null;
        const user_agent = req ? req.get('User-Agent') : null;

        // Permite al caller pasar entidad_tipo/label explícitos o resolverlos
        // automáticamente desde el módulo + item_id (típico para LOGIN/UPLOAD/EMAIL).
        let { entidad_tipo, entidad_label } = extras;
        if (entidad_tipo === undefined && entidad_label === undefined) {
            const resolved = await resolveEntidad(modulo, item_id, null);
            entidad_tipo = resolved.tipo;
            entidad_label = resolved.label;
        }

        await db.query(
            'INSERT INTO logs_actividad (usuario_id, modulo, accion, item_id, entidad_tipo, entidad_label, detalle, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [usuario_id, modulo, accion, item_id, entidad_tipo || null, entidad_label || null, detalle, ip, user_agent]
        );
    } catch (err) {
        logger.error('Error al guardar log manual', { err: err.message });
    }
};

module.exports = {
    activityLogger, logManualActivity, resolveEntidad, atribuirVerComo,
    // Exportados para tests.
    buildUpdateResumen, subaccionDeRuta, resumenBorrado,
};
