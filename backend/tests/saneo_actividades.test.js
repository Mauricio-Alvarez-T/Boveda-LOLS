/**
 * Lista de actividades sugeridas de ejemplo en staging (saneoActividades.service).
 * `db` se inyecta como parámetro → mock directo.
 */
const demo = require('../src/services/saneoActividades.service');
const { rutFicticio } = require('../src/services/saneoStaging.service');
const { esLunesIso } = require('../src/utils/semana');

const gente = (n, obraId = 1, rut = rutFicticio) => Array.from({ length: n }, (_, i) => (
    { id: obraId * 100 + i, rut: rut(obraId * 100 + i), obra_id: obraId, obra_nombre: `Obra ${obraId}` }));

function crearDb({ listas = [], trabajadores = [] } = {}) {
    const conn = {
        beginTransaction: jest.fn(), commit: jest.fn(), rollback: jest.fn(), release: jest.fn(),
        query: jest.fn(async sql => (/INSERT INTO actividades_sugeridas /.test(sql) ? [{ insertId: 77 }] : [{}])),
    };
    return {
        conn,
        getConnection: jest.fn(async () => conn),
        query: jest.fn(async (sql) => {
            if (/FROM usuarios/.test(sql)) return [[{ id: 9 }]];
            if (/FROM trabajadores/.test(sql)) return [trabajadores];
            return [listas];
        }),
    };
}

describe('saneoActividades', () => {
    test('la semana de ejemplo es un lunes', () => {
        expect(esLunesIso(demo.SEMANA_DEMO)).toBe(true);
    });

    test('siembra una lista cerrada con asistentes y ausentes en la obra con más gente', async () => {
        const db = crearDb({ trabajadores: [...gente(6, 1), ...gente(10, 2)] });
        expect(await demo.pendiente(db)).toBe(true);
        expect(await demo.sembrar(db)).toEqual({ id: 77, obra: 'Obra 2', total: 10, asistieron: 7 });

        const [, [filas]] = db.conn.query.mock.calls[1];
        const ausentes = filas.filter(f => f[3] === 0);
        expect(ausentes).toHaveLength(3);
        ausentes.forEach(f => expect(f[4]).toBe('no_asistio'));
        filas.filter(f => f[3] === 1).forEach(f => expect(f[4]).toBe('asistio'));
        expect(db.conn.commit).toHaveBeenCalled();
    });

    test('si ya hay una lista cerrada esa semana no hace nada', async () => {
        const db = crearDb({ listas: [{ obra_id: 1, estado: 'realizada' }], trabajadores: gente(10, 2) });
        expect(await demo.pendiente(db)).toBe(false);
        expect(await demo.sembrar(db)).toBeNull();
        expect(db.getConnection).not.toHaveBeenCalled();
    });

    test('no usa una obra que ya tiene lista abierta ni trabajadores fuera del bloque ficticio', async () => {
        const db = crearDb({
            listas: [{ obra_id: 1, estado: 'citada' }],
            trabajadores: [...gente(10, 1), ...gente(10, 2, () => '12.345.678-5')],
        });
        expect(await demo.pendiente(db)).toBe(false);
    });

    test('si falla a medias, deshace todo', async () => {
        const db = crearDb({ trabajadores: gente(8) });
        db.conn.query.mockRejectedValueOnce(new Error('se cayó'));
        await expect(demo.sembrar(db)).rejects.toThrow('se cayó');
        expect(db.conn.rollback).toHaveBeenCalled();
        expect(db.conn.release).toHaveBeenCalled();
    });
});
