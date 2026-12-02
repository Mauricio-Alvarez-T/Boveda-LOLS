/**
 * Orden estable cuando hay empates (2026-12-02).
 *
 * Dos listas cambiaban de orden entre una carga y otra, sin que cambiara ningún dato:
 *  - Inventario (Resumen, Obra/Bodega): se ordenaba por categoría y descripción; dos ítems con la MISMA descripción
 *    (hay dos «OFICINA PLANTA LIBRE», N.º 2 y N.º 7) quedaban en el orden que MySQL quisiera esa vez.
 *  - Inicio (ranking de obras del detalle de Asistencia): se ordenaba por % de asistencia; obras empatadas salían
 *    en el orden en que llegaban de la consulta, que tampoco tenía desempate.
 */
jest.mock('../src/config/db', () => ({
    query: jest.fn().mockResolvedValue([[]]),
    getConnection: jest.fn(),
}));

const fs = require('fs');
const path = require('path');
const pool = require('../src/config/db');
const dashboardService = require('../src/services/dashboard.service');

const PERMISOS = ['trabajadores.ver'];
const obra = (id, nombre, total) => ({ id, nombre, total_trabajadores: total, trabajadores_docs_ok: 0 });
const esRanking = (sql) => /total_trabajadores/.test(sql) && /FROM obras o/.test(sql);

/** Respuesta de la base: las filas dadas para el ranking; un conteo en cero para los `SELECT COUNT(...)` sueltos
 *  (el resumen lee `rows[0].count`); vacío para todo lo demás. */
const baseCon = (filas) => async (sql) => {
    const q = String(sql);
    if (esRanking(q)) return [filas];
    return [/^\s*SELECT\s+COUNT\(/i.test(q) ? [{ count: 0 }] : []];
};

/** Corre getSummary y devuelve los nombres del ranking, en orden. */
async function rankingCon(filas) {
    pool.query.mockImplementation(baseCon(filas));
    const res = await dashboardService.getSummary(null, PERMISOS, 'Prueba');
    return res.obraRanking.map(o => o.nombre);
}

describe('ranking de obras del Inicio: mismo orden con las mismas obras', () => {
    beforeEach(() => jest.clearAllMocks());

    const NORTE = obra(1, 'Obra Demo Norte', 10);
    const CENTRO = obra(2, 'Obra Demo Centro', 10);
    const SUR = obra(3, 'Obra Demo Sur', 10);
    const PONIENTE = obra(4, 'Obra Demo Poniente', 10);
    const GRANDE = obra(5, 'Edificio Grande', 20);

    test('obras empatadas salen igual sin importar en qué orden las devuelva la base', async () => {
        // Los dos órdenes que staging devolvió en llamadas seguidas el 2026-12-01.
        const a = await rankingCon([NORTE, CENTRO, SUR, PONIENTE]);
        const b = await rankingCon([CENTRO, SUR, PONIENTE, NORTE]);
        expect(b).toEqual(a);
        expect(a).toEqual(['Obra Demo Centro', 'Obra Demo Norte', 'Obra Demo Poniente', 'Obra Demo Sur']);
    });

    test('con el mismo % de asistencia va primero la obra con más gente; después, por nombre', async () => {
        expect(await rankingCon([SUR, GRANDE, CENTRO])).toEqual(['Edificio Grande', 'Obra Demo Centro', 'Obra Demo Sur']);
    });

    test('dos obras con el mismo nombre: desempata el id', async () => {
        const gemelas = [obra(9, 'Obra Gemela', 5), obra(8, 'Obra Gemela', 5)];
        pool.query.mockImplementation(baseCon(gemelas));
        const res = await dashboardService.getSummary(null, PERMISOS, 'Prueba');
        expect(res.obraRanking.map(o => o.id)).toEqual([8, 9]);
    });

    test('la consulta también trae desempate (más gente, nombre, id)', async () => {
        await rankingCon([NORTE]);
        const sql = pool.query.mock.calls.map(c => String(c[0])).find(esRanking);
        expect(sql.replace(/\s+/g, ' ')).toContain('ORDER BY total_trabajadores DESC, o.nombre ASC, o.id ASC');
    });
});

describe('ítems de inventario: dos con la misma descripción no se intercambian', () => {
    const fuente = fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'inventario.service.js'), 'utf8').replace(/\s+/g, ' ');
    const ESTABLE = 'ORDER BY c.orden ASC, i.descripcion ASC, i.nro_item ASC, i.id ASC';

    test('Resumen, stock por obra y stock por bodega ordenan con desempate por N.º de ítem e id', () => {
        expect(fuente.split(ESTABLE).length - 1).toBe(3);
    });

    test('no queda ninguna consulta ordenada solo por categoría y descripción', () => {
        expect(fuente.replace(new RegExp(ESTABLE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '')).not.toContain('ORDER BY c.orden ASC, i.descripcion ASC');
    });
});
