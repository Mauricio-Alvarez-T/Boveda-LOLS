const db = require('../config/db');
const path = require('path');

const UPLOADS_DIR = path.join(__dirname, '../../uploads');

// multipart/form-data manda todo como string: '' significa "el usuario no llenó
// el campo" y debe guardarse como NULL, no como fecha vacía (MySQL la rechaza).
const nullSiVacio = v => (v == null || String(v).trim() === '' ? null : String(v).trim());

// La ruta del archivo en disco no sale nunca al JSON: el frontend descarga por
// endpoint autenticado y solo necesita el nombre (mismo criterio que getDocumentos).
const sinRuta = fila => { if (!fila) return fila; const { ruta_archivo, ...resto } = fila; return resto; };

// Piso para el contador de vencimientos: cualquier fecha anterior es basura de
// importaciones viejas ('0000-00-00' llega como 1899-11-30), no un vencimiento real.
const FECHA_MINIMA = '2000-01-01';

// Introspección de columnas con cache: compartida en utils/schema.js (plan Gestiones B1).
const { existingCols } = require('../utils/schema');
const { celularOError } = require('../utils/telefono');

// Teléfono del conductor (mig 132). Las consultas que lo traen marcan el lugar con /*TEL*/
// (después de `c.nombre AS conductor_nombre`, con `conductores c` en el JOIN). Si la columna aún
// no existe (migración pendiente) se repite sin ella: el vehículo se ve igual, sin teléfono.
const TEL_CONDUCTOR = ', c.telefono AS conductor_telefono';
async function consultaConTelefono(sql, params) {
    const correr = (s) => (params === undefined ? db.query(s) : db.query(s, params));
    try {
        return await correr(sql.replace('/*TEL*/', TEL_CONDUCTOR));
    } catch (e) {
        if (!e || e.code !== 'ER_BAD_FIELD_ERROR') throw e;
        return correr(sql.replace('/*TEL*/', ''));
    }
}

// Construye {fields, params} para un UPDATE filtrando solo columnas que existen.
async function buildUpdate(table, data, allowed) {
    const cols = await existingCols(table);
    const fields = [], params = [];
    allowed.forEach(f => {
        if (data[f] !== undefined && cols.has(f)) {
            fields.push(`${f} = ?`);
            params.push(data[f] ?? null);
        }
    });
    return { fields, params };
}

// Igual para INSERT: filtra columnas que no existen aún.
async function buildInsert(table, obj) {
    const cols = await existingCols(table);
    const keys = Object.keys(obj).filter(k => cols.has(k));
    const vals = keys.map(k => obj[k]);
    return { keys, vals };
}

const error = (mensaje, statusCode) => Object.assign(new Error(mensaje), { statusCode });

// ── Cierre de la venta (mig 165) ──
const { faltantesDeVenta } = require('./ventaCierre');
const CIERRE_COLS = `, vv.comprobante_nombre, vv.seguro_baja, vv.tag_devuelto, vv.tag_comprobante_nombre, vv.gps_baja,
                   vv.cierre_actualizado_at`;
/** Archivos de la venta: columnas de cada uno (el nombre de columna sale de aquí, nunca del request). */
const ARCHIVOS_VENTA = {
    comprobante: { nombre: 'comprobante_nombre', ruta: 'comprobante_ruta' },
    tag: { nombre: 'tag_comprobante_nombre', ruta: 'tag_comprobante_ruta' },
};
/** Agrega `faltantes` (claves) y `completa`; null en los dos si la base aún no tiene el cierre. */
function conCierre(v) {
    if (!('seguro_baja' in v)) return { ...v, faltantes: null, completa: null };
    const faltantes = faltantesDeVenta(v);
    return {
        ...v,
        seguro_baja: Number(v.seguro_baja) === 1,
        tag_devuelto: Number(v.tag_devuelto) === 1,
        gps_baja: Number(v.gps_baja) === 1,
        faltantes,
        completa: faltantes.length === 0,
    };
}

// ── Registros con vencimiento (seguros, revisiones, mantenciones, permisos) ──
// Los cuatro se listan, crean, editan y dan de baja igual; cambia la tabla y qué columnas lleva.
// Regla de cada columna al crear (al editar se guarda lo que venga):
const crudo = v => v;                          // obligatoria: se valida antes
const oNull = v => v || null;                  // vacío → NULL
const nulo = v => v ?? null;                   // solo «no vino» → NULL (0 es un valor)
const porDefecto = d => v => v || d;
// Checkbox "Avisar 30 días antes" (mig 105). Default 1: avisa salvo que se desmarque.
const avisar30 = v => (v === undefined ? 1 : (Number(v) ? 1 : 0));
const ALERTA = { dias_alerta: nulo, email_alerta: oNull, tel_alerta: oNull };
const ALERTA_CON_HORA = { ...ALERTA, hora_alerta: oNull, avisar_30d: avisar30 };
// `campos` va en el orden de las columnas. `conArchivo`: lleva adjunto (la ruta no sale al listar).
// `unoPorTipo`: el nuevo reemplaza al anterior del mismo tipo (vencido no sirve y seguía contando).
const REGISTROS = {
    seguro: {
        tabla: 'vehiculo_seguros', orden: 'fecha_vencimiento',
        falta: d => (!d.fecha_inicio || !d.fecha_vencimiento) && 'fecha_inicio y fecha_vencimiento son obligatorias',
        campos: { tipo: porDefecto('SOAP'), compania: oNull, numero_poliza: oNull, fecha_inicio: crudo, fecha_vencimiento: crudo, monto: oNull, observaciones: oNull, ...ALERTA },
    },
    revision: {
        tabla: 'vehiculo_revisiones', orden: 'fecha_vencimiento', conArchivo: true, unoPorTipo: true,
        falta: d => (!d.tipo || !d.fecha || !d.fecha_vencimiento) && 'tipo, fecha y fecha_vencimiento son obligatorios',
        campos: { tipo: crudo, fecha: crudo, fecha_vencimiento: crudo, resultado: porDefecto('aprobado'), planta: oNull, direccion: oNull, observaciones: oNull, periodicidad_anios: nulo, ...ALERTA_CON_HORA },
    },
    mantencion: {
        tabla: 'vehiculo_mantenciones', orden: 'fecha', conArchivo: true, unoPorTipo: true,
        falta: d => (!d.fecha || !d.tipo || d.km_al_realizar === undefined) && 'fecha, tipo y km_al_realizar son obligatorios',
        campos: { fecha: crudo, tipo: crudo, km_al_realizar: crudo, descripcion: oNull, costo: oNull, taller: oNull, fecha_proxima: oNull, ...ALERTA_CON_HORA },
    },
    permiso: {
        tabla: 'vehiculo_permisos', orden: 'fecha_vencimiento',
        falta: d => !d.fecha_vencimiento && 'fecha_vencimiento es obligatoria',
        campos: { numero_permiso: oNull, fecha_emision: oNull, fecha_vencimiento: crudo, monto: oNull, municipalidad: oNull, observaciones: oNull, ...ALERTA },
    },
};

const filaPorId = async (tabla, id) => (await db.query(`SELECT * FROM ${tabla} WHERE id = ?`, [id]))[0][0];
/** Fila recién creada o editada, sin la ruta interna del archivo (como el listado). */
const filaGuardada = async (r, id) => { const f = await filaPorId(r.tabla, id); return r.conArchivo ? sinRuta(f) : f; };

async function listarRegistros(r, vehiculoId) {
    const [rows] = await db.query(`SELECT * FROM ${r.tabla} WHERE vehiculo_id = ? AND activo = 1 ORDER BY ${r.orden} DESC`, [vehiculoId]);
    return r.conArchivo ? rows.map(sinRuta) : rows;
}

async function crearRegistro(r, vehiculoId, data) {
    const falta = r.falta(data);
    if (falta) throw error(falta, 400);
    const obj = { vehiculo_id: vehiculoId };
    for (const [col, regla] of Object.entries(r.campos)) obj[col] = regla(data[col]);
    const { keys, vals } = await buildInsert(r.tabla, obj);
    const [res] = await db.query(`INSERT INTO ${r.tabla} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, vals);
    if (r.unoPorTipo) await vehiculosService._reemplazarAnteriores(r.tabla, 'tipo', vehiculoId, data.tipo, res.insertId);
    return filaGuardada(r, res.insertId);
}

async function editarRegistro(r, id, data) {
    const { fields, params } = await buildUpdate(r.tabla, data, Object.keys(r.campos));
    if (!fields.length) throw error('Sin campos para actualizar', 400);
    params.push(id);
    await db.query(`UPDATE ${r.tabla} SET ${fields.join(', ')} WHERE id = ?`, params);
    return filaGuardada(r, id);
}

/** Baja lógica (`activo = 0`): nada se borra en duro. */
async function darDeBaja(tabla, vehiculoId, id) {
    await db.query(`UPDATE ${tabla} SET activo = 0 WHERE id = ? AND vehiculo_id = ?`, [id, vehiculoId]);
    return { id, activo: false };
}

// ── Consultas de vencimientos ──────────────────────────────────────────
const columnaFalta = e => e && e.code === 'ER_BAD_FIELD_ERROR';

/**
 * Corre una consulta que usa una columna de una migración reciente (donde está `marca`); si la columna aún no existe,
 * la repite sin ese dato: el comportamiento previo queda intacto.
 */
async function conColumnaNueva(sql, marca, conDato, params) {
    try {
        return (await db.query(sql.replace(marca, conDato), params))[0];
    } catch (e) {
        if (!columnaFalta(e)) throw e;
        return (await db.query(sql.replace(marca, ''), params))[0];
    }
}
/** Igual, para una fuente que puede faltar entera (leasing sin la mig 103): queda vacía. */
async function conColumnaNuevaOVacio(sql, marca, conDato, params) {
    try {
        return await conColumnaNueva(sql, marca, conDato, params);
    } catch (e) {
        if (!columnaFalta(e)) throw e;
        return [];
    }
}

/**
 * Lo que vence de una tabla, para el contador del menú. Todas devuelven la misma forma, para concatenarlas sin
 * adaptar. Params: [FECHA_MINIMA, días]. `a`: alias de la tabla; `col`: su columna de vencimiento; `marca`: lugar
 * del filtro "avisar" (lo pone `conColumnaNueva`).
 */
const sqlVencen = ({ categoria, tabla, a = 'x', subtipo, col = 'fecha_vencimiento', marca = '', cola = '' }) => `
    SELECT '${categoria}' AS categoria, ${a}.id, ${a}.vehiculo_id, ${subtipo} AS subtipo,
           v.patente, v.marca, v.modelo, ${a}.${col}${col === 'fecha_vencimiento' ? '' : ' AS fecha_vencimiento'},
           DATEDIFF(${a}.${col}, CURDATE()) AS dias_restantes
    FROM ${tabla} ${a}
    JOIN vehiculos v ON v.id = ${a}.vehiculo_id
    WHERE ${a}.activo = 1 AND v.activo = 1 AND ${a}.${col} IS NOT NULL
      ${marca}
      AND ${a}.${col} >= ?
      AND ${a}.${col} <= DATE_ADD(CURDATE(), INTERVAL ? DAY)${cola}`;

// Fichas de papeles: sin ventana de fechas (hacen falta también los papeles al día). El piso FECHA_MINIMA deja en
// NULL las fechas basura de importaciones viejas (cuentan como «sin fecha»). Params: [FECHA_MINIMA, FECHA_MINIMA].
const fechaCon = (col) => `
           IF(${col} >= ?, DATE_FORMAT(${col}, '%Y-%m-%d'), NULL) AS fecha_vencimiento,
           IF(${col} >= ?, DATEDIFF(${col}, CURDATE()), NULL) AS dias_restantes`;
const sqlPapeles = ({ tabla, a = 'x', subtipo, col = 'fecha_vencimiento', marca = '' }) => `
    SELECT ${a}.id, ${a}.vehiculo_id, ${subtipo} AS subtipo,${fechaCon(`${a}.${col}`)}
           ${marca}
    FROM ${tabla} ${a}
    JOIN vehiculos v ON v.id = ${a}.vehiculo_id
    WHERE ${a}.activo = 1 AND v.activo = 1
    ORDER BY ${a}.id DESC`;

// ── Papeles por vehículo (fichas «Vehículos» del Inicio) ───────────────
// Helpers de getPapeles. Son funciones puras: reciben filas ya leídas y no tocan la BD.

// Los 5 papeles del semáforo de cada ficha, en este orden. Lo demás que vence
// (seguro a terceros, revisión mecánica, fin de leasing, inscripciones) va a `otros`.
const PAPELES = ['permiso', 'poliza', 'tecnica', 'gases', 'mantencion'];

// A qué papel del semáforo va cada fuente. null = no es uno de los 5 (lista `otros`).
// Las tablas antiguas (vehiculo_permisos, vehiculo_seguros) caen en el mismo papel que
// su documento nuevo: así el registro más reciente de cualquiera de las dos manda.
const papelDe = (categoria, subtipo) => {
    if (categoria === 'permiso') return 'permiso';
    if (categoria === 'seguro') return 'poliza';
    if (categoria === 'mantencion') return 'mantencion';
    if (categoria === 'documento') return subtipo === 'permiso_circulacion' ? 'permiso' : subtipo === 'poliza' ? 'poliza' : null;
    if (categoria === 'revision') return subtipo === 'tecnica' ? 'tecnica' : subtipo === 'gases' ? 'gases' : null;
    return null;
};

// Nombre legible de lo que va en `otros` (la ficha lo muestra tal cual).
const NOMBRES_OTROS = {
    seguro_terceros: 'Seguro a terceros',
    mecanica: 'Revisión mecánica',
    fin_leasing: 'Fin de leasing',
    primera_inscripcion: 'Primera inscripción',
    certificado_primera_inscripcion: 'Certificado de primera inscripción',
};
const nombreOtro = (categoria, subtipo) => {
    if (NOMBRES_OTROS[subtipo]) return NOMBRES_OTROS[subtipo];
    const texto = String(subtipo || '').replace(/_/g, ' ').trim();
    if (categoria === 'revision') return texto ? `Revisión ${texto}` : 'Revisión';
    return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : 'Documento';
};

// Ventana de «por vencer»: entero ≥ 0. Cualquier otra cosa (texto, negativo, vacío) → 30.
const diasVentana = (dias) => {
    if (typeof dias === 'number') return Number.isInteger(dias) && dias >= 0 ? dias : 30;
    const texto = String(dias ?? '').trim();
    return /^\d+$/.test(texto) ? Number(texto) : 30;
};

// Checkbox «Avisar 30 días antes» y compañía: avisa salvo que esté apagado (0).
// Columna ausente (migración pendiente) llega undefined y cuenta como encendida.
const avisaSegun = (valor) => valor == null || Number(valor) !== 0;

/**
 * Fila de cualquier fuente → registro con una sola forma. Las consultas ya formatean la
 * fecha y aplican el piso, pero se vuelve a mirar acá: una fecha anterior a FECHA_MINIMA
 * o sin días calculables cuenta como «sin fecha», nunca como vencida.
 * OJO con el null: Number(null) es 0 y se vería como «vence hoy», por eso va aparte.
 */
const aRegistro = (fila, categoria, subtipo, avisa) => {
    const fecha = fila.fecha_vencimiento == null ? null : String(fila.fecha_vencimiento).slice(0, 10);
    const dias = fila.dias_restantes == null ? null : Number(fila.dias_restantes);
    const conFecha = fecha != null && /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha >= FECHA_MINIMA && Number.isFinite(dias);
    return {
        vehiculo_id: Number(fila.vehiculo_id),
        categoria, subtipo: subtipo ?? null,
        registro_id: fila.id ?? null,
        fecha_vencimiento: conFecha ? fecha : null,
        dias_restantes: conFecha ? dias : null,
        avisa,
    };
};

// Entre dos registros del mismo papel gana el de fecha más reciente (Marcos no quiere limpiar
// los duplicados viejos: el permiso vencido del año pasado no debe pintar rojo si ya está el
// nuevo). Con fechas iguales o sin fecha se queda el primero: las consultas van por id DESC.
const masReciente = (actual, nuevo) => {
    if (!actual) return nuevo;
    if (nuevo.fecha_vencimiento && (!actual.fecha_vencimiento || nuevo.fecha_vencimiento > actual.fecha_vencimiento)) return nuevo;
    return actual;
};

// Mismo corte que la ficha del vehículo: < 0 vencido, 0..dias por vencer, > dias vigente.
const estadoPapel = (reg, dias) => {
    if (!reg) return 'sin_registro';
    if (reg.dias_restantes == null) return 'sin_fecha';
    if (reg.dias_restantes < 0) return 'vencido';
    return reg.dias_restantes <= dias ? 'por_vencer' : 'vigente';
};

// Lo que suma en «requiere acción»: vencido o por vencer, y con el aviso encendido.
const requiereAccion = (p) => p.avisa && (p.estado === 'vencido' || p.estado === 'por_vencer');

const vehiculosService = {

    // ── Vehículos ──────────────────────────────────────────────────────

    async getAll(query = {}) {
        const { q, activo = 'true', tipo, empresa_id } = query;
        const where = [];
        const params = [];

        if (activo !== 'all') {
            where.push('v.activo = ?');
            params.push(activo === 'false' || activo === false ? 0 : 1);
        }
        if (tipo) { where.push('v.tipo = ?'); params.push(tipo); }
        // Filtro por empresa de flota. 'null'/'' → vehículos sin empresa asignada.
        if (empresa_id !== undefined) {
            if (empresa_id === 'null' || empresa_id === '' || empresa_id === null) {
                where.push('v.empresa_id IS NULL');
            } else {
                where.push('v.empresa_id = ?'); params.push(empresa_id);
            }
        }
        if (q) {
            where.push('(v.patente LIKE ? OR v.marca LIKE ? OR v.modelo LIKE ?)');
            params.push(`%${q}%`, `%${q}%`, `%${q}%`);
        }

        const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

        const [rows] = await consultaConTelefono(`
            SELECT v.*,
                c.nombre AS conductor_nombre/*TEL*/,
                ev.nombre AS empresa_nombre,
                ev.color  AS empresa_color,
                -- Último seguro activo y su vencimiento
                (SELECT tipo FROM vehiculo_seguros WHERE vehiculo_id = v.id AND activo = 1
                    ORDER BY fecha_vencimiento DESC LIMIT 1) AS seguro_tipo,
                (SELECT fecha_vencimiento FROM vehiculo_seguros WHERE vehiculo_id = v.id AND activo = 1
                    ORDER BY fecha_vencimiento DESC LIMIT 1) AS seguro_vencimiento,
                -- Última revisión técnica activa
                (SELECT fecha_vencimiento FROM vehiculo_revisiones
                    WHERE vehiculo_id = v.id AND tipo = 'tecnica' AND activo = 1
                    ORDER BY fecha_vencimiento DESC LIMIT 1) AS revision_tecnica_vencimiento,
                -- Última revisión de gases
                (SELECT fecha_vencimiento FROM vehiculo_revisiones
                    WHERE vehiculo_id = v.id AND tipo = 'gases' AND activo = 1
                    ORDER BY fecha_vencimiento DESC LIMIT 1) AS revision_gases_vencimiento
            FROM vehiculos v
            LEFT JOIN conductores c ON c.id = v.conductor_id
            LEFT JOIN empresas_vehiculos ev ON ev.id = v.empresa_id
            ${whereClause}
            ORDER BY v.patente ASC
        `, params);

        return rows;
    },

    async getById(id) {
        const [rows] = await consultaConTelefono(
            `SELECT v.*, c.nombre AS conductor_nombre/*TEL*/,
                    ev.nombre AS empresa_nombre, ev.color AS empresa_color
             FROM vehiculos v
             LEFT JOIN conductores c ON c.id = v.conductor_id
             LEFT JOIN empresas_vehiculos ev ON ev.id = v.empresa_id
             WHERE v.id = ? AND v.activo = 1`, [id]
        );
        if (!rows.length) throw error('Vehículo no encontrado', 404);
        const veh = rows[0];
        veh.cuotas = await this.getCuotas(veh.id);
        return veh;
    },

    // ── Cuotas de leasing ──────────────────────────────────────────────
    // Resiliente a la migración 095 pendiente: si la tabla aún no existe en el
    // entorno (deploy antes de correr `migrate`), degrada a [] en vez de romper
    // getById — que se usa en TODO el módulo de vehículos (listado, detalle, editar).
    async getCuotas(vehiculoId) {
        try {
            const [rows] = await db.query(
                `SELECT id, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, pagada
                 FROM vehiculo_leasing_cuotas WHERE vehiculo_id = ? ORDER BY fecha ASC`,
                [vehiculoId]
            );
            return rows;
        } catch (e) {
            if (e && e.code === 'ER_NO_SUCH_TABLE') return [];
            throw e;
        }
    },

    // Reemplazo completo (bulk replace) de las cuotas de un vehículo.
    async _replaceCuotas(vehiculoId, cuotas) {
        try {
            await db.query('DELETE FROM vehiculo_leasing_cuotas WHERE vehiculo_id = ?', [vehiculoId]);
            const list = Array.isArray(cuotas) ? cuotas.filter(c => c && c.fecha) : [];
            if (list.length) {
                const values = list.map(c => [vehiculoId, c.fecha, c.pagada ? 1 : 0]);
                await db.query('INSERT INTO vehiculo_leasing_cuotas (vehiculo_id, fecha, pagada) VALUES ?', [values]);
            }
        } catch (e) {
            // Migración 095 pendiente: no bloquear el guardado del vehículo.
            if (e && e.code === 'ER_NO_SUCH_TABLE') return;
            throw e;
        }
    },

    /**
     * Resuelve el nombre de un conductor a su id en el catálogo: si ya existe
     * (case-insensitive) devuelve su id; si es un nombre nuevo, lo crea y devuelve
     * el id. Nombre vacío/nulo → null (sin conductor). Permite que el formulario de
     * vehículo "agregue" conductores al catálogo escribiendo el nombre.
     */
    async resolveConductorId(nombre) {
        const n = (nombre || '').trim();
        if (!n) return null;
        const [found] = await db.query(
            'SELECT id FROM conductores WHERE LOWER(nombre) = LOWER(?) AND activo = 1 LIMIT 1', [n]
        );
        if (found.length) return found[0].id;
        const [r] = await db.query('INSERT INTO conductores (nombre) VALUES (?)', [n]);
        return r.insertId;
    },

    /**
     * «Teléfono del conductor» del formulario del vehículo (mig 132). `undefined` = no vino: no se
     * toca. Vacío → null (lo borra). Inválido → 400 ANTES de escribir nada (por eso se llama antes
     * de resolver el conductor). Lo llena quien edita vehículos aunque no tenga conductores.editar
     * (Leonardo): el teléfono es de la persona, así que vale para todos los vehículos que conduce.
     */
    _telefonoConductorDe(data) {
        if (data.conductor_telefono === undefined) return undefined;
        return celularOError(data.conductor_telefono, 'El teléfono del conductor');
    },

    /** Un teléfono sin conductor no tiene dónde guardarse: 400 (vacío/null se ignora). */
    _exigirConductorParaTelefono(conductorId, telefono) {
        if (telefono && !conductorId) {
            throw Object.assign(new Error('Escribe el nombre del conductor para guardar su teléfono.'), {
                statusCode: 400, code: 'TELEFONO_SIN_CONDUCTOR',
            });
        }
    },

    /** Guarda el teléfono en el catálogo. Sin la mig 132 no hay columna: se omite sin romper el guardado. */
    async _guardarTelefonoConductor(conductorId, telefono) {
        if (telefono === undefined || !conductorId) return;
        try {
            await db.query('UPDATE conductores SET telefono = ? WHERE id = ?', [telefono, conductorId]);
        } catch (e) {
            if (!e || e.code !== 'ER_BAD_FIELD_ERROR') throw e;
        }
    },

    async create(data) {
        const { patente, marca, modelo, anio, tipo = 'camioneta', kilometraje_actual = 0, color, observaciones, empresa_id, conductor_id, valor = 0, precio_compra = 0, es_leasing = false } = data;
        if (!patente || !marca || !modelo || !anio) {
            throw error('patente, marca, modelo y anio son obligatorios', 400);
        }
        const telefono = this._telefonoConductorDe(data);
        // El form manda conductor_nombre (texto): se resuelve/crea en el catálogo.
        // (Sin nombre no se escribe nada: el 400 de abajo sale antes de cualquier INSERT.)
        const resolvedConductorId = data.conductor_nombre !== undefined
            ? await this.resolveConductorId(data.conductor_nombre)
            : (conductor_id || null);
        this._exigirConductorParaTelefono(resolvedConductorId, telefono);
        const [result] = await db.query(
            `INSERT INTO vehiculos (patente, marca, modelo, anio, tipo, kilometraje_actual, color, observaciones, empresa_id, conductor_id, valor, precio_compra, es_leasing)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [patente.toUpperCase().trim(), marca, modelo, anio, tipo, kilometraje_actual, color || null, observaciones || null, empresa_id || null, resolvedConductorId, valor || 0, precio_compra || 0, es_leasing ? 1 : 0]
        );
        await this._guardarTelefonoConductor(resolvedConductorId, telefono);
        if (data.cuotas !== undefined) await this._replaceCuotas(result.insertId, data.cuotas);
        // Campos de mig 103 (fechas de leasing, avisar seguro): van por update(),
        // que filtra columnas existentes — así crear no rompe si falta la migración.
        const extras = {};
        for (const k of ['leasing_fecha_inicio', 'leasing_fecha_termino', 'avisar_alerta_seguro', 'leasing_terminado', 'leasing_traspaso_a', 'avisar_leasing_30d']) {
            if (data[k] !== undefined) extras[k] = data[k];
        }
        if (Object.keys(extras).length) {
            try { await this.update(result.insertId, extras); }
            catch (e) { /* mig 103 pendiente: el resto del vehículo ya quedó creado */ }
        }
        return this.getById(result.insertId);
    },

    async update(id, data) {
        // Teléfono del conductor (mig 132): se valida antes de escribir nada.
        const telefono = this._telefonoConductorDe(data);
        // El form manda conductor_nombre (texto): se resuelve/crea en el catálogo
        // y se vuelca a conductor_id para que el whitelist de abajo lo persista.
        if (data.conductor_nombre !== undefined) {
            data.conductor_id = await this.resolveConductorId(data.conductor_nombre);
        }
        // El teléfono es del conductor que queda en el vehículo: el que viene o, si no viene, el actual.
        let conductorDelTelefono = null;
        if (telefono !== undefined) {
            if (data.conductor_id !== undefined) conductorDelTelefono = data.conductor_id || null;
            else {
                const [[actual] = []] = await db.query('SELECT conductor_id FROM vehiculos WHERE id = ?', [id]);
                conductorDelTelefono = actual?.conductor_id ?? null;
            }
            this._exigirConductorParaTelefono(conductorDelTelefono, telefono);
        }
        // Los últimos son de migs 103/104/106: si la columna aún no existe en
        // este entorno, se omiten en silencio (mismo criterio que buildUpdate) en
        // vez de reventar TODO el guardado del vehículo con "Unknown column".
        let allowed = ['patente', 'marca', 'modelo', 'anio', 'tipo', 'kilometraje_actual', 'color', 'observaciones', 'activo', 'empresa_id', 'conductor_id', 'valor', 'precio_compra', 'es_leasing',
            'leasing_fecha_inicio', 'leasing_fecha_termino', 'avisar_alerta_seguro', 'leasing_terminado', 'leasing_traspaso_a', 'avisar_leasing_30d'];
        try {
            const cols = await existingCols('vehiculos');
            allowed = allowed.filter(f => cols.has(f));
        } catch (e) { /* information_schema no disponible: se intenta con todo */ }
        const fields = [];
        const params = [];
        allowed.forEach(f => {
            if (data[f] !== undefined) {
                fields.push(`${f} = ?`);
                params.push(f === 'patente' ? data[f].toUpperCase().trim() : data[f]);
            }
        });
        if (!fields.length && data.cuotas === undefined && telefono === undefined) throw error('Sin campos para actualizar', 400);
        if (fields.length) {
            params.push(id);
            await db.query(`UPDATE vehiculos SET ${fields.join(', ')} WHERE id = ?`, params);
        }
        await this._guardarTelefonoConductor(conductorDelTelefono, telefono);
        if (data.cuotas !== undefined) await this._replaceCuotas(id, data.cuotas);
        return this.getById(id);
    },

    async remove(id) {
        await db.query('UPDATE vehiculos SET activo = 0 WHERE id = ?', [id]);
        return { id, activo: false };
    },

    // ── Ventas (historial de vehículos vendidos) ────────────────────────
    // Vender = dar de baja por venta. Se guarda el detalle en vehiculo_ventas
    // (con snapshot del precio de compra) y el vehículo sale de la flota activa
    // (activo = 0). La diferencia venta − compra se calcula al leer el historial.

    async venderVehiculo(id, data = {}, userId = null) {
        // getById exige activo = 1 → no se puede vender un vehículo ya dado de baja/vendido.
        const veh = await this.getById(id);

        if (!data.fecha_venta) {
            throw error('La fecha de venta es obligatoria', 400);
        }
        const precioVenta = Number(data.precio_venta);
        if (data.precio_venta == null || data.precio_venta === '' || Number.isNaN(precioVenta)) {
            throw error('El precio de venta es obligatorio', 400);
        }
        // Precio de compra: el que venga del formulario; si no, el del propio vehículo.
        const precioCompra = (data.precio_compra != null && data.precio_compra !== '')
            ? Number(data.precio_compra)
            : Number(veh.precio_compra || 0);

        const [result] = await db.query(
            `INSERT INTO vehiculo_ventas
                (vehiculo_id, fecha_venta, precio_compra, precio_venta, comprador, observaciones, vendido_por)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                id, data.fecha_venta, precioCompra || 0, precioVenta,
                (data.comprador || '').trim() || null,
                (data.observaciones || '').trim() || null,
                userId,
            ]
        );
        // Baja por venta: el vehículo sale de la flota activa.
        await db.query('UPDATE vehiculos SET activo = 0 WHERE id = ?', [id]);
        return this.getVentaById(result.insertId);
    },

    // SELECT compartido por getVentas / getVentaById: enriquece con datos del
    // vehículo (aunque esté inactivo) y calcula la diferencia venta − compra.
    // Cierre de la venta (mig 165): si la migración aún no corre, las ventas salen sin él (`faltantes: null`).
    async _ventaSelect(whereClause = '', params = [], extra = '') {
        const rows = await conColumnaNueva(`
            SELECT vv.id, vv.vehiculo_id, vv.fecha_venta, vv.precio_compra, vv.precio_venta,
                   (vv.precio_venta - vv.precio_compra) AS diferencia,
                   vv.comprador, vv.observaciones, vv.vendido_por, vv.created_at${extra}/*CIERRE*/,
                   v.patente, v.marca, v.modelo, v.anio, v.tipo,
                   ev.nombre AS empresa_nombre, ev.color AS empresa_color
            FROM vehiculo_ventas vv
            JOIN vehiculos v ON v.id = vv.vehiculo_id
            LEFT JOIN empresas_vehiculos ev ON ev.id = v.empresa_id
            ${whereClause}
            ORDER BY vv.fecha_venta DESC, vv.id DESC
        `, '/*CIERRE*/', CIERRE_COLS, params);
        return rows.map(conCierre);
    },

    getVentas() {
        return this._ventaSelect();
    },

    async getVentaById(ventaId) {
        const rows = await this._ventaSelect('WHERE vv.id = ?', [ventaId]);
        return rows[0] || null;
    },

    /** Marca o desmarca las casillas del cierre (seguro, TAG, GPS). Solo cambia las que vienen. */
    async actualizarCierreVenta(ventaId, data = {}, userId = null) {
        const sets = [];
        const params = [];
        for (const campo of ['seguro_baja', 'tag_devuelto', 'gps_baja']) {
            if (typeof data[campo] === 'boolean') { sets.push(`${campo} = ?`); params.push(data[campo] ? 1 : 0); }
        }
        if (!sets.length) throw error('No hay cambios en el cierre de la venta', 400);
        const [r] = await db.query(
            `UPDATE vehiculo_ventas SET ${sets.join(', ')}, cierre_actualizado_por = ?, cierre_actualizado_at = NOW() WHERE id = ?`,
            [...params, userId, ventaId]
        );
        if (!r.affectedRows) throw error('Venta no encontrada', 404);
        return this.getVentaById(ventaId);
    },

    /** Sube (o cambia) el comprobante de venta o el del TAG. El archivo anterior queda en disco. */
    async subirArchivoVenta(ventaId, cual, file, userId = null) {
        const cols = ARCHIVOS_VENTA[cual];
        if (!cols) throw error('Archivo de venta inválido', 400);
        if (!file) throw error('No se recibió archivo', 400);
        const [r] = await db.query(
            `UPDATE vehiculo_ventas SET ${cols.nombre} = ?, ${cols.ruta} = ?, cierre_actualizado_por = ?, cierre_actualizado_at = NOW()
             WHERE id = ?`,
            [file.originalname, path.relative(UPLOADS_DIR, file.path), userId, ventaId]
        );
        if (!r.affectedRows) throw error('Venta no encontrada', 404);
        return this.getVentaById(ventaId);
    },

    async getArchivoVenta(ventaId, cual) {
        const cols = ARCHIVOS_VENTA[cual];
        if (!cols) throw error('Archivo de venta inválido', 400);
        const [rows] = await db.query(`SELECT ${cols.nombre} AS nombre, ${cols.ruta} AS ruta FROM vehiculo_ventas WHERE id = ?`, [ventaId]);
        if (!rows.length || !rows[0].ruta) throw error('Archivo no encontrado', 404);
        return { fullPath: path.join(UPLOADS_DIR, rows[0].ruta), fileName: rows[0].nombre };
    },

    /**
     * Ventas sin cerrar desde el día siguiente a registrarlas (`hoy` = fecha de Chile, YYYY-MM-DD): para el aviso
     * diario, la campana y el Inicio. Sin la mig 165, ninguna (no se avisa de algo que no se puede completar).
     * Cada una: { id, vehiculo_id, patente, marca, modelo, fecha_venta, faltantes, dias } — `dias` desde la venta.
     */
    async ventasSinCerrar(hoy) {
        // `dias`: desde el día en que se registró la venta (el mismo reloj que el filtro).
        const ventas = await this._ventaSelect('WHERE DATE(vv.created_at) < ?', [hoy, hoy],
            ', GREATEST(DATEDIFF(?, DATE(vv.created_at)), 0) AS dias_registrada');
        return ventas
            .filter(v => Array.isArray(v.faltantes) && v.faltantes.length > 0)
            .map(v => ({
                id: v.id, vehiculo_id: v.vehiculo_id, patente: v.patente, marca: v.marca, modelo: v.modelo,
                fecha_venta: v.fecha_venta, faltantes: v.faltantes, dias: Number(v.dias_registrada) || 0,
            }))
            .sort((a, b) => b.dias - a.dias);
    },

    // ── Seguros, revisiones, mantenciones y permisos de circulación (REGISTROS, arriba) ──

    getSeguros(vehiculoId) { return listarRegistros(REGISTROS.seguro, vehiculoId); },
    createSeguro(vehiculoId, data) { return crearRegistro(REGISTROS.seguro, vehiculoId, data); },
    updateSeguro(seguroId, data) { return editarRegistro(REGISTROS.seguro, seguroId, data); },
    removeSeguro(vehiculoId, seguroId) { return darDeBaja('vehiculo_seguros', vehiculoId, seguroId); },

    getRevisiones(vehiculoId) { return listarRegistros(REGISTROS.revision, vehiculoId); },
    createRevision(vehiculoId, data) { return crearRegistro(REGISTROS.revision, vehiculoId, data); },
    updateRevision(revisionId, data) { return editarRegistro(REGISTROS.revision, revisionId, data); },
    removeRevision(vehiculoId, revisionId) { return darDeBaja('vehiculo_revisiones', vehiculoId, revisionId); },

    getMantenciones(vehiculoId) { return listarRegistros(REGISTROS.mantencion, vehiculoId); },
    createMantencion(vehiculoId, data) { return crearRegistro(REGISTROS.mantencion, vehiculoId, data); },
    updateMantencion(mantencionId, data) { return editarRegistro(REGISTROS.mantencion, mantencionId, data); },
    removeMantencion(vehiculoId, mantencionId) { return darDeBaja('vehiculo_mantenciones', vehiculoId, mantencionId); },

    getPermisos(vehiculoId) { return listarRegistros(REGISTROS.permiso, vehiculoId); },
    createPermiso(vehiculoId, data) { return crearRegistro(REGISTROS.permiso, vehiculoId, data); },
    updatePermiso(permisoId, data) { return editarRegistro(REGISTROS.permiso, permisoId, data); },
    removePermiso(vehiculoId, permisoId) { return darDeBaja('vehiculo_permisos', vehiculoId, permisoId); },

    /**
     * Un vehículo tiene UN registro vigente por tipo (Marcos 2026-10-21: «si ya está vencido no nos sirve, que
     * se sobrescriba»): al guardar uno nuevo, los anteriores del mismo tipo se dan de baja (`activo = 0`, nada se
     * borra en duro). Sin esto el permiso del año pasado seguía en la ficha y en el contador como «vencido»
     * aunque ya se hubiera subido el nuevo. Se hace DESPUÉS del INSERT: si el alta falla, el anterior sigue.
     * `tabla` y `columna` salen de este código, nunca del request.
     */
    async _reemplazarAnteriores(tabla, columna, vehiculoId, valor, nuevoId) {
        const tablas = { vehiculo_documentos: 'categoria', vehiculo_revisiones: 'tipo', vehiculo_mantenciones: 'tipo' };
        if (tablas[tabla] !== columna) throw new Error('Tabla o columna inválida');
        if (valor === undefined || valor === null || valor === '') return 0;
        const [r] = await db.query(
            `UPDATE ${tabla} SET activo = 0 WHERE vehiculo_id = ? AND ${columna} = ? AND activo = 1 AND id <> ?`,
            [vehiculoId, valor, nuevoId]
        );
        return r?.affectedRows ?? 0;
    },

    // ── Documentos / Antecedentes de Circulación ──────────────────────────

    async getDocumentos(vehiculoId) {
        // SELECT * + sinRuta: expone avisar_30d cuando la columna exista sin
        // acoplar la consulta a la migración; la ruta en disco jamás sale al JSON.
        const [rows] = await db.query(
            `SELECT * FROM vehiculo_documentos WHERE vehiculo_id = ? AND activo = 1
             ORDER BY created_at DESC`, [vehiculoId]
        );
        return rows.map(sinRuta);
    },

    /**
     * Alta de documento. `fecha`, `fecha_vencimiento` y `observaciones` son
     * OPCIONALES: lo único obligatorio sigue siendo el archivo (hay documentos que
     * no vencen, como el padrón). El vencimiento, si viene, alimenta el contador
     * de vencimientos del menú — no hay alerta por email para estos documentos.
     */
    async createDocumento(vehiculoId, { categoria, file, userId, fecha, fecha_vencimiento, observaciones, avisar_30d }) {
        if (!file) throw error('No se recibió archivo', 400);
        if (!categoria) throw error('La categoría es obligatoria', 400);
        const rutaRelativa = path.relative(UPLOADS_DIR, file.path);
        const [r] = await db.query(
            `INSERT INTO vehiculo_documentos
                (vehiculo_id, categoria, nombre_archivo, ruta_archivo, subido_por, fecha, fecha_vencimiento, observaciones)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [vehiculoId, categoria, file.originalname, rutaRelativa, userId || null,
             nullSiVacio(fecha), nullSiVacio(fecha_vencimiento), nullSiVacio(observaciones)]
        );
        // Un documento vigente por categoría: el nuevo reemplaza al anterior (2026-10-21).
        await this._reemplazarAnteriores('vehiculo_documentos', 'categoria', vehiculoId, categoria, r.insertId);
        await this._setAvisar30dDocumento(r.insertId, avisar_30d);
        const [rows] = await db.query('SELECT * FROM vehiculo_documentos WHERE id = ?', [r.insertId]);
        return sinRuta(rows[0]);
    },

    /**
     * Setea el checkbox "Avisar 30 días antes" de un documento (mig 105) en un
     * UPDATE aparte y best-effort: el INSERT/UPDATE base queda idéntico, así el
     * alta de documentos sigue funcionando aunque la migración no haya corrido
     * (pre-mig el flag simplemente no persiste y todo avisa, como siempre).
     */
    async _setAvisar30dDocumento(docId, avisar) {
        if (avisar === undefined || avisar === null || avisar === '') return;
        try {
            await db.query('UPDATE vehiculo_documentos SET avisar_30d = ? WHERE id = ?',
                [Number(avisar) ? 1 : 0, docId]);
        } catch (e) {
            if (e && e.code !== 'ER_BAD_FIELD_ERROR') throw e;
        }
    },

    /** Edita los datos del documento (fecha/vencimiento/observaciones/aviso). El archivo se cambia aparte (`reemplazarArchivoDocumento`). */
    async updateDocumento(vehiculoId, docId, { fecha, fecha_vencimiento, observaciones, avisar_30d }) {
        const [r] = await db.query(
            `UPDATE vehiculo_documentos SET fecha = ?, fecha_vencimiento = ?, observaciones = ?
             WHERE id = ? AND vehiculo_id = ? AND activo = 1`,
            [nullSiVacio(fecha), nullSiVacio(fecha_vencimiento), nullSiVacio(observaciones), docId, vehiculoId]
        );
        if (!r.affectedRows) throw error('Documento no encontrado', 404);
        await this._setAvisar30dDocumento(docId, avisar_30d);
        const [rows] = await db.query('SELECT * FROM vehiculo_documentos WHERE id = ?', [docId]);
        return sinRuta(rows[0]);
    },

    async getDocumentoFilePath(vehiculoId, docId) {
        const [rows] = await db.query(
            'SELECT nombre_archivo, ruta_archivo FROM vehiculo_documentos WHERE id = ? AND vehiculo_id = ? AND activo = 1',
            [docId, vehiculoId]
        );
        if (!rows.length) throw error('Documento no encontrado', 404);
        return { fullPath: path.join(UPLOADS_DIR, rows[0].ruta_archivo), fileName: rows[0].nombre_archivo };
    },

    /**
     * Cambia el archivo de un documento ya cargado (al editarlo: se subió la póliza renovada, una foto mejor).
     * El archivo anterior queda en disco —nada se borra en duro—; el documento apunta al nuevo.
     */
    async reemplazarArchivoDocumento(vehiculoId, docId, file) {
        if (!file) throw error('No se recibió archivo', 400);
        const rutaRelativa = path.relative(UPLOADS_DIR, file.path);
        const [r] = await db.query(
            `UPDATE vehiculo_documentos SET nombre_archivo = ?, ruta_archivo = ?
             WHERE id = ? AND vehiculo_id = ? AND activo = 1`,
            [file.originalname, rutaRelativa, docId, vehiculoId]
        );
        if (!r.affectedRows) throw error('Documento no encontrado', 404);
        const [rows] = await db.query('SELECT * FROM vehiculo_documentos WHERE id = ?', [docId]);
        return sinRuta(rows[0]);
    },

    removeDocumento(vehiculoId, docId) { return darDeBaja('vehiculo_documentos', vehiculoId, docId); },

    // ── Archivo adjunto de revisiones y mantenciones (mig 102) ────────

    // Un registro de revisión/mantención puede llevar su certificado o boleta.
    // Se guarda en la MISMA carpeta que los documentos del vehículo y se sirve
    // por descarga autenticada: son papeles del vehículo, no archivos públicos.
    _tablaRegistro(tipo) {
        const tablas = { revisiones: 'vehiculo_revisiones', mantenciones: 'vehiculo_mantenciones' };
        const tabla = tablas[tipo];
        // Blindaje: el nombre de tabla se interpola en el SQL, así que sale de
        // este mapa y nunca del request.
        if (!tabla) throw error('Tipo de registro inválido', 400);
        return tabla;
    },

    async adjuntarArchivo(tipo, vehiculoId, registroId, file) {
        const tabla = this._tablaRegistro(tipo);
        if (!file) throw error('No se recibió archivo', 400);
        const rutaRelativa = path.relative(UPLOADS_DIR, file.path);
        const [r] = await db.query(
            `UPDATE ${tabla} SET nombre_archivo = ?, ruta_archivo = ? WHERE id = ? AND vehiculo_id = ? AND activo = 1`,
            [file.originalname, rutaRelativa, registroId, vehiculoId]
        );
        if (!r.affectedRows) throw error('Registro no encontrado', 404);
        const [rows] = await db.query(`SELECT * FROM ${tabla} WHERE id = ?`, [registroId]);
        return sinRuta(rows[0]);
    },

    async getArchivoRegistroPath(tipo, vehiculoId, registroId) {
        const tabla = this._tablaRegistro(tipo);
        const [rows] = await db.query(
            `SELECT nombre_archivo, ruta_archivo FROM ${tabla} WHERE id = ? AND vehiculo_id = ? AND activo = 1`,
            [registroId, vehiculoId]
        );
        if (!rows.length || !rows[0].ruta_archivo) {
            throw error('El registro no tiene archivo adjunto', 404);
        }
        return { fullPath: path.join(UPLOADS_DIR, rows[0].ruta_archivo), fileName: rows[0].nombre_archivo };
    },

    // ── Contador de vencimientos (badge del menú) ─────────────────────

    /**
     * Lo que vence en el módulo, en una sola lista: documentos del vehículo,
     * revisiones, mantenciones, seguros y permisos de circulación. Alimenta el
     * número del menú lateral y el panel que se abre al hacer clic.
     *
     * ⚠️ NO incluye las licencias de conducir de los trabajadores (decisión
     * usuario 2026-08-24): el aviso es de los papeles del VEHÍCULO. Además la
     * columna `trabajadores.licencia_vencimiento` viene de una importación vieja
     * y tiene fechas basura (1899-11-30), que inflaban el contador a 85 con
     * "venció hace 46.288 días". El vencimiento de licencias sigue disponible en
     * `getAlertas`/`getVencidas` para el correo, que es donde se usaba.
     *
     * Criterio: cuenta lo YA VENCIDO + lo que vence dentro de `dias` (default 30)
     * — el mismo umbral que los estados de la ficha. Lo vencido no desaparece
     * hasta que se renueva: si saliera del conteo, dejaría de avisar justo cuando
     * más importa.
     *
     * `dias_restantes` es negativo si ya venció (−3 = venció hace 3 días).
     */
    async getVencimientos(dias = 30) {
        const limite = Number.isFinite(Number(dias)) ? Math.max(0, Math.trunc(Number(dias))) : 30;

        // FECHA_MINIMA descarta fechas imposibles de importaciones viejas (1899-11-30, '0000-00-00'): sin este piso
        // aparecían avisos de "venció hace 46.288 días" que no significan nada.
        const P = [FECHA_MINIMA, limite];
        // Cada registro tiene su checkbox "Avisar 30 días antes" (mig 105, default 1).
        const conAvisar = (fuente) => conColumnaNueva(sqlVencen({ ...fuente, marca: '/*AVISAR*/' }), '/*AVISAR*/', 'AND x.avisar_30d = 1', P);

        const documentos = await conAvisar({ categoria: 'documento', tabla: 'vehiculo_documentos', subtipo: 'x.categoria' });
        const revisiones = await conAvisar({ categoria: 'revision', tabla: 'vehiculo_revisiones', subtipo: 'x.tipo' });
        const mantenciones = await conAvisar({ categoria: 'mantencion', tabla: 'vehiculo_mantenciones', subtipo: 'x.tipo', col: 'fecha_proxima' });

        // Seguros: respetan el checkbox "Avisar alerta de seguro" del vehículo (mig 103, default 1).
        const seguros = await conColumnaNueva(
            sqlVencen({ categoria: 'seguro', tabla: 'vehiculo_seguros', a: 's', subtipo: 's.tipo', cola: '/*SEGURO*/' }),
            '/*SEGURO*/', '\n AND v.avisar_alerta_seguro = 1', P);

        const [permisos] = await db.query(
            sqlVencen({ categoria: 'permiso', tabla: 'vehiculo_permisos', a: 'p', subtipo: "'permiso_circulacion'" }), P);

        // Fin de leasing (mig 103): pedido de jefatura — avisar 30 días antes del
        // término del contrato. Su checkbox "Avisar 30 días antes" es
        // avisar_leasing_30d (mig 106, default 1); leasing_terminado es OTRA cosa
        // (el contrato ya finalizó) y por eso se filtran por separado.
        // Pre-migración de la 106 se reintenta sin ese filtro; si falta la 103
        // entera (no existe leasing_fecha_termino), la fuente queda vacía.
        const leasing = await conColumnaNuevaOVacio(`
                SELECT 'leasing' AS categoria, v.id, v.id AS vehiculo_id, 'fin_leasing' AS subtipo,
                       v.patente, v.marca, v.modelo, v.leasing_fecha_termino AS fecha_vencimiento,
                       DATEDIFF(v.leasing_fecha_termino, CURDATE()) AS dias_restantes
                FROM vehiculos v
                WHERE v.activo = 1 AND v.es_leasing = 1 AND v.leasing_fecha_termino IS NOT NULL
                  AND v.leasing_terminado = 0
                  /*AVISAR_LEASING*/
                  AND v.leasing_fecha_termino >= ?
                  AND v.leasing_fecha_termino <= DATE_ADD(CURDATE(), INTERVAL ? DAY)
            `, '/*AVISAR_LEASING*/', 'AND v.avisar_leasing_30d = 1', P);

        const items = [...documentos, ...revisiones, ...mantenciones, ...seguros, ...permisos, ...leasing]
            // Cinturón por si igual entra una fecha corrupta: sin días calculables
            // la fila se mostraría como "Vence hoy", que sería mentira.
            // OJO con el null: Number(null) es 0 y pasa el isFinite, por eso va aparte.
            .filter(i => i.dias_restantes != null && Number.isFinite(Number(i.dias_restantes)))
            // Lo más urgente primero: primero lo más vencido, después lo que vence antes.
            .sort((a, b) => Number(a.dias_restantes) - Number(b.dias_restantes));

        const vencidos = items.filter(i => Number(i.dias_restantes) < 0).length;
        return { items, total: items.length, vencidos, por_vencer: items.length - vencidos, dias: limite };
    },

    // ── Papeles por vehículo (fichas «Vehículos» del Inicio) ──────────

    /**
     * Una ficha por vehículo con sus 5 papeles (permiso, póliza, técnica, gases y mantención)
     * y lo demás que requiere acción (`otros`: seguro a terceros, revisión mecánica, fin de
     * leasing, inscripciones). Es aparte de getVencimientos a propósito: ese alimenta el
     * número del menú y sus consultas no se tocan.
     *
     * Diferencias con el contador del menú:
     *   · por vehículo y papel manda el registro con la fecha MÁS RECIENTE, así un duplicado
     *     viejo vencido (o un permiso/seguro de las tablas antiguas) no pinta rojo si ya está
     *     el nuevo. Por eso la ficha puede contar menos que el menú, que suma todas las filas;
     *   · trae también lo que está al día, lo que no tiene fecha y lo que no tiene registro;
     *   · el semáforo pinta según la fecha real aunque el aviso esté apagado, pero
     *     requiere_accion, vencidos, peor_dias y `otros` solo cuentan lo que avisa.
     *
     * `dias`: ventana de «por vencer» (default 30). `todos`: sin él solo vienen los vehículos
     * que requieren acción, del más urgente al menos; con él, toda la flota activa.
     * `total_vehiculos` es siempre la flota activa completa («2 de 12 requieren acción»).
     *
     * Consultas en secuencia y no con Promise.all: el hosting tiene 10 conexiones.
     */
    async getPapeles(dias = 30, { todos = false } = {}) {
        const limite = diasVentana(dias);
        const incluirTodos = todos === true || todos === 1 || todos === '1' || todos === 'true';

        // v.* trae avisar_alerta_seguro (mig 103) solo si la columna existe: sin acoplar la consulta.
        const [vehiculos] = await consultaConTelefono(`
            SELECT v.*, c.nombre AS conductor_nombre/*TEL*/, ev.nombre AS empresa_nombre
            FROM vehiculos v
            LEFT JOIN conductores c ON c.id = v.conductor_id
            LEFT JOIN empresas_vehiculos ev ON ev.id = v.empresa_id
            WHERE v.activo = 1
            ORDER BY v.patente ASC
        `);

        const PISO = [FECHA_MINIMA, FECHA_MINIMA];
        // avisar_30d (mig 105) se LEE en vez de filtrar: el semáforo necesita también lo que no avisa.
        const conAvisar = (fuente) => conColumnaNueva(sqlPapeles({ ...fuente, marca: '/*AVISAR*/' }), '/*AVISAR*/', ', x.avisar_30d', PISO);

        const documentos = await conAvisar({ tabla: 'vehiculo_documentos', subtipo: 'x.categoria' });
        const revisiones = await conAvisar({ tabla: 'vehiculo_revisiones', subtipo: 'x.tipo' });
        const mantenciones = await conAvisar({ tabla: 'vehiculo_mantenciones', subtipo: 'x.tipo', col: 'fecha_proxima' });

        // Tablas antiguas: ninguna pantalla las escribe ya, pero pueden tener filas vivas.
        // El aviso del seguro es el del vehículo (avisar_alerta_seguro); el permiso avisa siempre.
        const [seguros] = await db.query(sqlPapeles({ tabla: 'vehiculo_seguros', a: 's', subtipo: 's.tipo' }), PISO);
        const [permisos] = await db.query(sqlPapeles({ tabla: 'vehiculo_permisos', a: 'p', subtipo: "'permiso_circulacion'" }), PISO);

        // Fin de leasing: mismas condiciones que el contador (contrato vigente, no terminado).
        // Sin la 106 se lee sin avisar_leasing_30d (avisa); sin la 103 no hay leasing que mirar.
        const leasing = await conColumnaNuevaOVacio(`
            SELECT v.id AS vehiculo_id,${fechaCon('v.leasing_fecha_termino')}
                   /*AVISAR_LEASING*/
            FROM vehiculos v
            WHERE v.activo = 1 AND v.es_leasing = 1 AND v.leasing_terminado = 0
              AND v.leasing_fecha_termino IS NOT NULL
        `, '/*AVISAR_LEASING*/', ', v.avisar_leasing_30d', PISO);

        // Agrupar por vehículo: un registro por papel y uno por cada tipo de `otros`.
        const fichas = new Map(vehiculos.map(v => [Number(v.id), { v, papeles: {}, otros: {} }]));
        const sumar = (reg) => {
            const ficha = fichas.get(reg.vehiculo_id);
            if (!ficha) return;
            const papel = papelDe(reg.categoria, reg.subtipo);
            if (papel) ficha.papeles[papel] = masReciente(ficha.papeles[papel], reg);
            else {
                const clave = `${reg.categoria}:${reg.subtipo}`;
                ficha.otros[clave] = masReciente(ficha.otros[clave], reg);
            }
        };
        documentos.forEach(f => sumar(aRegistro(f, 'documento', f.subtipo, avisaSegun(f.avisar_30d))));
        revisiones.forEach(f => sumar(aRegistro(f, 'revision', f.subtipo, avisaSegun(f.avisar_30d))));
        mantenciones.forEach(f => sumar(aRegistro(f, 'mantencion', f.subtipo, avisaSegun(f.avisar_30d))));
        seguros.forEach(f => sumar(aRegistro(f, 'seguro', f.subtipo,
            avisaSegun(fichas.get(Number(f.vehiculo_id))?.v.avisar_alerta_seguro))));
        permisos.forEach(f => sumar(aRegistro(f, 'permiso', 'permiso_circulacion', true)));
        // El leasing no tiene registro propio: es la fila del vehículo (registro_id null).
        leasing.forEach(f => sumar(aRegistro({ ...f, id: null }, 'leasing', 'fin_leasing', avisaSegun(f.avisar_leasing_30d))));

        const salida = [];
        for (const { v, papeles, otros } of fichas.values()) {
            const lista = PAPELES.map(clave => {
                const reg = papeles[clave];
                return {
                    clave,
                    estado: estadoPapel(reg, limite),
                    categoria: reg ? reg.categoria : null,
                    subtipo: reg ? reg.subtipo : null,
                    registro_id: reg ? reg.registro_id : null,
                    fecha_vencimiento: reg ? reg.fecha_vencimiento : null,
                    dias_restantes: reg ? reg.dias_restantes : null,
                    // Sin registro no hay checkbox que mirar: vale el default de uno nuevo (avisa).
                    avisa: reg ? reg.avisa : true,
                };
            });
            const pendientes = Object.values(otros)
                .map(reg => ({ ...reg, estado: estadoPapel(reg, limite) }))
                .filter(requiereAccion)
                .sort((a, b) => a.dias_restantes - b.dias_restantes)
                .map(reg => ({
                    categoria: reg.categoria,
                    subtipo: reg.subtipo,
                    nombre: nombreOtro(reg.categoria, reg.subtipo),
                    registro_id: reg.registro_id,
                    fecha_vencimiento: reg.fecha_vencimiento,
                    dias_restantes: reg.dias_restantes,
                    estado: reg.estado,
                }));
            const urgentes = [...lista.filter(requiereAccion), ...pendientes];
            const requiere = urgentes.length;
            if (!requiere && !incluirTodos) continue;
            salida.push({
                vehiculo_id: Number(v.id),
                patente: v.patente,
                marca: v.marca,
                modelo: v.modelo ?? null,
                tipo: v.tipo ?? null,
                empresa_id: v.empresa_id ?? null,
                empresa_nombre: v.empresa_nombre ?? null,
                conductor_id: v.conductor_id ?? null,
                conductor_nombre: v.conductor_nombre ?? null,
                // mig 132: «Avisar a {conductor}» abre el chat de ese número (null → WhatsApp sin número).
                conductor_telefono: v.conductor_telefono ?? null,
                papeles: lista,
                otros: pendientes,
                requiere_accion: requiere,
                vencidos: urgentes.filter(p => p.estado === 'vencido').length,
                peor_dias: requiere ? Math.min(...urgentes.map(p => p.dias_restantes)) : null,
            });
        }

        // Lo más urgente primero (lo más vencido); los que están al día (peor_dias null) al final.
        salida.sort((a, b) => {
            if (a.peor_dias !== b.peor_dias) {
                if (a.peor_dias == null) return 1;
                if (b.peor_dias == null) return -1;
                return a.peor_dias - b.peor_dias;
            }
            return String(a.patente).localeCompare(String(b.patente), 'es');
        });

        return { dias: limite, total_vehiculos: vehiculos.length, vehiculos: salida };
    },

    // ── Alertas de vencimiento ────────────────────────────────────────

    /**
     * Retorna seguros, revisiones y licencias que vencen en los próximos
     * `dias` días (default 30). Usado tanto para el badge en la app como
     * para el envío de emails automáticos.
     */
    async getAlertas(dias = 30) {
        const [seguros] = await db.query(`
            SELECT v.patente, v.marca, v.modelo,
                   s.tipo AS elemento, s.fecha_vencimiento,
                   DATEDIFF(s.fecha_vencimiento, CURDATE()) AS dias_restantes,
                   'seguro' AS categoria
            FROM vehiculo_seguros s
            JOIN vehiculos v ON v.id = s.vehiculo_id
            WHERE s.activo = 1 AND v.activo = 1
              AND s.fecha_vencimiento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL ? DAY)
            ORDER BY s.fecha_vencimiento ASC
        `, [dias]);

        const [revisiones] = await db.query(`
            SELECT v.patente, v.marca, v.modelo,
                   r.tipo AS elemento, r.fecha_vencimiento,
                   DATEDIFF(r.fecha_vencimiento, CURDATE()) AS dias_restantes,
                   'revision' AS categoria
            FROM vehiculo_revisiones r
            JOIN vehiculos v ON v.id = r.vehiculo_id
            WHERE r.activo = 1 AND v.activo = 1
              AND r.fecha_vencimiento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL ? DAY)
            ORDER BY r.fecha_vencimiento ASC
        `, [dias]);

        const [licencias] = await db.query(`
            SELECT CONCAT(t.nombres, ' ', t.apellido_paterno) AS nombre,
                   t.rut, t.licencia_conducir, t.licencia_vencimiento AS fecha_vencimiento,
                   DATEDIFF(t.licencia_vencimiento, CURDATE()) AS dias_restantes,
                   'licencia' AS categoria
            FROM trabajadores t
            WHERE t.activo = 1 AND t.licencia_vencimiento IS NOT NULL
              AND t.licencia_vencimiento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL ? DAY)
            ORDER BY t.licencia_vencimiento ASC
        `, [dias]);

        return {
            seguros,
            revisiones,
            licencias,
            total: seguros.length + revisiones.length + licencias.length,
        };
    },

    // Alertas vencidas (fecha_vencimiento < hoy)
    async getVencidas() {
        const [seguros] = await db.query(`
            SELECT v.patente, v.marca, v.modelo, s.tipo AS elemento,
                   s.fecha_vencimiento, DATEDIFF(CURDATE(), s.fecha_vencimiento) AS dias_vencida,
                   'seguro' AS categoria
            FROM vehiculo_seguros s JOIN vehiculos v ON v.id = s.vehiculo_id
            WHERE s.activo = 1 AND v.activo = 1 AND s.fecha_vencimiento < CURDATE()
        `);
        const [revisiones] = await db.query(`
            SELECT v.patente, v.marca, v.modelo, r.tipo AS elemento,
                   r.fecha_vencimiento, DATEDIFF(CURDATE(), r.fecha_vencimiento) AS dias_vencida,
                   'revision' AS categoria
            FROM vehiculo_revisiones r JOIN vehiculos v ON v.id = r.vehiculo_id
            WHERE r.activo = 1 AND v.activo = 1 AND r.fecha_vencimiento < CURDATE()
        `);
        const [licencias] = await db.query(`
            SELECT CONCAT(t.nombres, ' ', t.apellido_paterno) AS nombre,
                   t.rut, t.licencia_conducir, t.licencia_vencimiento AS fecha_vencimiento,
                   DATEDIFF(CURDATE(), t.licencia_vencimiento) AS dias_vencida,
                   'licencia' AS categoria
            FROM trabajadores t
            WHERE t.activo = 1 AND t.licencia_vencimiento IS NOT NULL
              AND t.licencia_vencimiento < CURDATE()
        `);
        return { seguros, revisiones, licencias, total: seguros.length + revisiones.length + licencias.length };
    },
};

module.exports = vehiculosService;
