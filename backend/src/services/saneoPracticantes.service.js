/**
 * Dos practicantes de ejemplo para STAGING (2026-12-28), para probar «Fin de práctica» en Gestiones: el
 * sembrado general no trae ese cargo. Solo lo llama `scripts/sanear_staging.js --sembrar` (las guardas de
 * base de test viven ahí); el deploy de producción nunca lo corre.
 *
 * Se siembran una sola vez, por RUT del bloque ficticio: si al probar quedan con la práctica terminada, no
 * se reponen (para repetir la prueba se reingresan desde Gestiones).
 *
 * `db` se inyecta como parámetro → testeable sin base real.
 */
const { rutFicticio } = require('./saneoStaging.service');
const { _interno: { EMPRESAS, OBRAS } } = require('./saneoSiembra.service');

/** Mismo nombre que en producción: la regla de practicante va por el nombre del cargo. */
const CARGO = 'PRACTICANTES';
/** Índices lejos de los 40 del sembrado general (0-39). */
const PRACTICANTES = [
    { rut: rutFicticio(500), nombres: 'PABLO', apellido_paterno: 'PRACTICANTE', apellido_materno: 'DEMO' },
    { rut: rutFicticio(501), nombres: 'PAULA', apellido_paterno: 'PRACTICANTE', apellido_materno: 'DEMO' },
];

/** Empresa y obra del sembrado general donde van, o null si todavía no existen. */
async function destino(db) {
    const [[empresa]] = await db.query('SELECT id FROM empresas WHERE rut = ?', [EMPRESAS[0].rut]);
    const [[obra]] = await db.query('SELECT id FROM obras WHERE activa = 1 AND nombre IN (?) ORDER BY id LIMIT 1', [OBRAS.map(o => o.nombre)]);
    return empresa && obra ? { empresaId: empresa.id, obraId: obra.id } : null;
}

async function faltantes(db) {
    const [filas] = await db.query('SELECT rut FROM trabajadores WHERE rut IN (?)', [PRACTICANTES.map(p => p.rut)]);
    const hay = new Set(filas.map(f => f.rut));
    return PRACTICANTES.filter(p => !hay.has(p.rut));
}

/** ¿Falta alguno y hay dónde ponerlo? */
async function pendiente(db) {
    return (await faltantes(db)).length > 0 && (await destino(db)) !== null;
}

/** Siembra los que faltan. Devuelve cuántos creó. */
async function sembrar(db) {
    const lista = await faltantes(db);
    const donde = lista.length ? await destino(db) : null;
    if (!donde) return 0;
    await db.query('INSERT IGNORE INTO cargos (nombre, activo) VALUES (?, 1)', [CARGO]);
    const [[cargo]] = await db.query('SELECT id FROM cargos WHERE nombre = ?', [CARGO]);
    let creados = 0;
    for (const p of lista) {
        const [r] = await db.query(
            `INSERT IGNORE INTO trabajadores
                (rut, nombres, apellido_paterno, apellido_materno, empresa_id, obra_id, cargo_id,
                 fecha_ingreso, categoria_reporte, activo, es_prueba)
             VALUES (?, ?, ?, ?, ?, ?, ?, DATE_SUB(CURDATE(), INTERVAL 60 DAY), 'obra', 1, 0)`,
            [p.rut, p.nombres, p.apellido_paterno, p.apellido_materno, donde.empresaId, donde.obraId, cargo.id]);
        creados += r.affectedRows || 0;
    }
    return creados;
}

module.exports = { CARGO, PRACTICANTES, pendiente, sembrar };
