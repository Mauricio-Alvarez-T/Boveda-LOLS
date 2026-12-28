/**
 * Lista de actividades sugeridas de ejemplo para STAGING (2026-12-28): una lista ya cerrada, con
 * algunos trabajadores que NO fueron, para probar el botón «Enviar asistencia» (WhatsApp) sin armarla
 * a mano. Solo lo llama `scripts/sanear_staging.js --sembrar` (las guardas de base de test viven ahí);
 * el deploy de producción nunca lo corre.
 *
 * Se siembra UNA vez: si alguna obra del sembrado general ya tiene una lista cerrada en esa semana no
 * se hace nada, así lo que se corrija mientras se prueba no se pisa. Usa solo trabajadores del bloque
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
 * Obra demo con más trabajadores ficticios activos que esté libre esa semana, o null si no hay dónde
 * sembrar (ya existe el ejemplo, o ninguna obra tiene gente suficiente).
 */
async function candidata(db) {
    const [listas] = await db.query(
        `SELECT s.obra_id, s.estado FROM actividades_sugeridas s
         JOIN obras o ON o.id = s.obra_id
         WHERE o.nombre IN (?) AND s.semana = ? AND s.estado <> 'cancelada'`,
        [NOMBRES_OBRAS, SEMANA_DEMO]);
    if (listas.some(l => l.estado === 'realizada')) return null;
    const ocupadas = new Set(listas.map(l => l.obra_id));

    // Se deja fuera a quien ya tiene asistencia esa semana en otra lista (una persona, una asistencia).
    const [filas] = await db.query(
        `SELECT w.id, w.rut, w.obra_id, o.nombre AS obra_nombre
         FROM trabajadores w
         JOIN obras o ON o.id = w.obra_id
         WHERE o.nombre IN (?) AND o.activa = 1 AND w.activo = 1
           AND NOT EXISTS (
               SELECT 1 FROM actividades_sugeridas_trabajadores t
               JOIN actividades_sugeridas s ON s.id = t.actividad_id
               WHERE t.trabajador_id = w.id AND t.estado = 'asistio' AND s.semana = ?)
         ORDER BY w.obra_id, w.id`,
        [NOMBRES_OBRAS, SEMANA_DEMO]);

    const porObra = new Map();
    filas.filter(f => esRutFicticio(f.rut) && !ocupadas.has(f.obra_id)).forEach(f => {
        if (!porObra.has(f.obra_id)) porObra.set(f.obra_id, { id: f.obra_id, nombre: f.obra_nombre, trabajadores: [] });
        porObra.get(f.obra_id).trabajadores.push(f.id);
    });
    const [mejor] = [...porObra.values()].sort((a, b) => b.trabajadores.length - a.trabajadores.length);
    return mejor && mejor.trabajadores.length >= MIN_TRABAJADORES ? mejor : null;
}

/** ¿Falta sembrar la lista de ejemplo? */
async function pendiente(db) {
    return (await candidata(db)) !== null;
}

/** Siembra la lista. Devuelve { id, obra, total, asistieron } o null si no había nada que hacer. */
async function sembrar(db) {
    const obra = await candidata(db);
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

module.exports = { SEMANA_DEMO, pendiente, sembrar };
