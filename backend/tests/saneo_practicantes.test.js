/**
 * Practicantes de ejemplo en staging (saneoPracticantes.service). `db` inyectada → mock directo.
 */
const demo = require('../src/services/saneoPracticantes.service');
const { esRutFicticio } = require('../src/services/saneoStaging.service');
const { fichaFicticia, N_TRABAJADORES } = require('../src/services/saneoSiembra.service');
const { esCargoPracticante } = require('../src/utils/fechaNacimiento');

const crearDb = ({ existentes = [], obra = { id: 4 } } = {}) => ({
    query: jest.fn(async (sql) => {
        if (/SELECT rut FROM trabajadores/.test(sql)) return [existentes.map(rut => ({ rut }))];
        if (/FROM empresas/.test(sql)) return [[{ id: 2 }]];
        if (/FROM obras/.test(sql)) return [obra ? [obra] : []];
        if (/SELECT id FROM cargos/.test(sql)) return [[{ id: 9 }]];
        return [{ affectedRows: 1 }];
    }),
});
const inserts = db => db.query.mock.calls.filter(([sql]) => /INTO trabajadores/.test(sql));

describe('saneoPracticantes', () => {
    test('RUT ficticios que no chocan con el sembrado general, y un cargo que la regla reconoce', () => {
        const generales = Array.from({ length: N_TRABAJADORES }, (_, i) => fichaFicticia(i).rut);
        demo.PRACTICANTES.forEach(p => {
            expect(esRutFicticio(p.rut)).toBe(true);
            expect(generales).not.toContain(p.rut);
        });
        expect(esCargoPracticante(demo.CARGO)).toBe(true);
    });

    test('siembra los dos con empresa, obra y cargo', async () => {
        const db = crearDb();
        expect(await demo.pendiente(db)).toBe(true);
        expect(await demo.sembrar(db)).toBe(2);
        expect(inserts(db)[0][1].slice(4)).toEqual([2, 4, 9]);
    });

    test('si ya están (activos o con la práctica terminada) no los repone', async () => {
        const db = crearDb({ existentes: demo.PRACTICANTES.map(p => p.rut) });
        expect(await demo.pendiente(db)).toBe(false);
        expect(await demo.sembrar(db)).toBe(0);
        expect(inserts(db)).toHaveLength(0);
    });

    test('sin obra demo no hay dónde: no queda pendiente para siempre ni falla', async () => {
        const db = crearDb({ obra: null });
        expect(await demo.pendiente(db)).toBe(false);
        expect(await demo.sembrar(db)).toBe(0);
    });
});
