/**
 * Lista de actividades sugeridas de ejemplo para STAGING (2026-12-28): una lista ya cerrada, con
 * algunos trabajadores que NO fueron, para probar el botón «Enviar asistencia» (WhatsApp) sin armarla
 * a mano. Solo lo llama `scripts/sanear_staging.js --sembrar` (las guardas de base de test viven ahí);
 * el deploy de producción nunca lo corre.
 *
 * Si alguna obra ya tiene en esa semana una lista cerrada con ausentes, esa sirve de ejemplo y no se hace
 * nada: lo que se corrija mientras se prueba no se pisa. Usa solo trabajadores del bloque
 * de RUT ficticio.
 *
 * `db` se inyecta como parámetro → testeable sin base real.
 */
const { esRutFicticio } = require('./saneoStaging.service');
const { _interno: { OBRAS } } = require('./saneoSiembra.service');

/** Lunes de la semana de ejemplo (las listas van por semana, lunes a viernes). */
const SEMANA_DEMO = '2026-12-21';
const NOMBRES_OBRAS = OBRAS.map(o => o.nombre);
const MIN_TRABAJADORES = 5;
const MAX_TRABAJADORES = 12;
/** Posición en la lista → observación del que faltó (null = sin observación). */
const FALTARON = { 1: 'Avisó que estaba enfermo', 3: null, 4: 'No contestó el teléfono' };

/**
 * Cómo está el ejemplo esa semana:
 *   - `lista`: la lista cerrada que ya tiene ausentes (sirve de ejemplo), o null.
 *   - `obra`: dónde sembrar si no hay lista: la obra libre con más trabajadores ficticios activos (las
 *     del sembrado general primero), o null si ninguna llega al mínimo.
 *   - `maximo`: cuántos trabajadores tiene la obra libre con más gente (para el aviso).
 */
async function estado(db) {
    const [listas] = await db.query(
        `SELECT s.id, s.obra_id, s.estado, o.nombre AS obra_nombre,
                COUNT(t.id) AS total, COALESCE(SUM(t.estado = 'asistio'), 0) AS asistieron,
                COALESCE(SUM(t.estado = 'no_asistio'), 0) AS faltaron
         FROM actividades_sugeridas s
         JOIN obras o ON o.id = s.obra_id
         LEFT JOIN actividades_sugeridas_trabajadores t ON t.actividad_id = s.id
         WHERE s.semana = ? AND s.estado <> 'cancelada'
         GROUP BY s.id, s.obra_id, s.estado, o.nombre
         ORDER BY s.id`,
        [SEMANA_DEMO]);
    const hecha = listas.find(l => l.estado === 'realizada' && Number(l.faltaron) > 0);
    if (hecha) {
        return {
            lista: {
                id: hecha.id, obra: hecha.obra_nombre, total: Number(hecha.total), asistieron: Number(hecha.asistieron),
            },
            obra: null, maximo: 0,
        };
    }
    const ocupadas = new Set(listas.map(l => l.obra_id));

    // Se deja fuera a quien ya tiene asistencia esa semana en otra lista (una persona, una asistencia).
    const [filas] = await db.query(
        `SELECT w.id, w.rut, w.obra_id, o.nombre AS obra_nombre
         FROM trabajadores w
         JOIN obras o ON o.id = w.obra_id
         WHERE o.activa = 1 AND w.activo = 1
           AND NOT EXISTS (
               SELECT 1 FROM actividades_sugeridas_trabajadores t
               JOIN actividades_sugeridas s ON s.id = t.actividad_id
               WHERE t.trabajador_id = w.id AND t.estado = 'asistio' AND s.semana = ?)
         ORDER BY w.obra_id, w.id`,
        [SEMANA_DEMO]);

    const porObra = new Map();
    filas.filter(f => esRutFicticio(f.rut) && !ocupadas.has(f.obra_id)).forEach(f => {
        if (!porObra.has(f.obra_id)) porObra.set(f.obra_id, { id: f.obra_id, nombre: f.obra_nombre, trabajadores: [] });
        porObra.get(f.obra_id).trabajadores.push(f.id);
    });
    const obras = [...porObra.values()].sort((a, b) => b.trabajadores.length - a.trabajadores.length);
    const conGente = obras.filter(o => o.trabajadores.length >= MIN_TRABAJADORES);
    return {
        lista: null,
        obra: conGente.find(o => NOMBRES_OBRAS.includes(o.nombre)) || conGente[0] || null,
        maximo: obras[0]?.trabajadores.length || 0,
    };
}

/** ¿Falta sembrar la lista de ejemplo (y hay dónde)? */
async function pendiente(db) {
    return (await estado(db)).obra !== null;
}

/**
 * Una línea para `datos-status.txt`: dónde está el ejemplo, o por qué no se pudo sembrar. Ese archivo es
 * público, así que solo nombra las obras del sembrado general; de las demás va el número de la lista.
 */
async function describir(db) {
    const { lista, obra, maximo } = await estado(db);
    if (lista) return describirLista(lista);
    return obra ? 'lista demo de actividades pendiente' : `sin lista demo de actividades (máx. ${maximo} trabajadores por obra)`;
}

function describirLista({ id, obra, asistieron, total }) {
    return `lista demo de actividades #${id}${NOMBRES_OBRAS.includes(obra) ? ` en ${obra}` : ''} (${asistieron}/${total})`;
}

/** Siembra la lista. Devuelve { id, obra, total, asistieron } o null si no había nada que hacer. */
async function sembrar(db) {
    const { obra } = await estado(db);
    if (!obra) return null;
    const [[usuario]] = await db.query('SELECT id FROM usuarios ORDER BY (rol_id = 1) DESC, id ASC LIMIT 1');
    if (!usuario) return null;

    const citados = obra.trabajadores.slice(0, MAX_TRABAJADORES);
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const [cab] = await conn.query(
            `INSERT INTO actividades_sugeridas (obra_id, semana, estado, creado_por, actualizado_por)
             VALUES (?, ?, 'realizada', ?, ?)`,
            [obra.id, SEMANA_DEMO, usuario.id, usuario.id]);
        const filas = citados.map((trabajadorId, i) => {
            const falto = i in FALTARON;
            return [cab.insertId, trabajadorId, 1, falto ? 0 : 1, falto ? 'no_asistio' : 'asistio',
                falto ? FALTARON[i] : null, usuario.id];
        });
        await conn.query(
            `INSERT INTO actividades_sugeridas_trabajadores
                (actividad_id, trabajador_id, citado, asistio, estado, observacion, actualizado_por)
             VALUES ?`,
            [filas]);
        await conn.commit();
        return {
            id: cab.insertId,
            obra: obra.nombre,
            total: citados.length,
            asistieron: filas.filter(f => f[3] === 1).length,
        };
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
}

module.exports = { SEMANA_DEMO, pendiente, sembrar, describir, describirLista };
