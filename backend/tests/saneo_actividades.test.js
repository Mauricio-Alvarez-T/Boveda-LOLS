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

    test('si ya hay una lista cerrada con ausentes no hace nada y dice cuál es', async () => {
        const lista = { id: 5, obra_id: 1, obra_nombre: 'Obra Demo Sur', estado: 'realizada', total: '9', asistieron: '7', faltaron: '2' };
        const db = crearDb({ listas: [lista], trabajadores: gente(10, 2) });
        expect(await demo.pendiente(db)).toBe(false);
        expect(await demo.sembrar(db)).toBeNull();
        expect(db.getConnection).not.toHaveBeenCalled();
        expect(await demo.describir(db)).toBe('lista demo de actividades #5 en Obra Demo Sur (7/9)');
    });

    test('una lista cerrada sin ausentes no sirve de ejemplo: siembra en otra obra', async () => {
        const db = crearDb({
            listas: [{ id: 5, obra_id: 1, estado: 'realizada', total: 3, asistieron: 3, faltaron: 0 }],
            trabajadores: [...gente(10, 1), ...gente(6, 2)],
        });
        expect(await demo.sembrar(db)).toMatchObject({ obra: 'Obra 2', total: 6 });
    });

    test('el aviso público no nombra obras ajenas al sembrado y dice si falta gente', async () => {
        const lista = { id: 5, obra_id: 1, obra_nombre: 'Otra', estado: 'realizada', total: 9, asistieron: 7, faltaron: 2 };
        expect(await demo.describir(crearDb({ listas: [lista] }))).toBe('lista demo de actividades #5 (7/9)');
        expect(await demo.describir(crearDb({ trabajadores: gente(3) }))).toMatch(/máx\. 3 trabajadores/);
    });

    test('no usa una obra que ya tiene lista abierta ni trabajadores fuera del bloque ficticio', async () => {
        const db = crearDb({
            listas: [{ id: 5, obra_id: 1, estado: 'citada', faltaron: 0 }],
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
