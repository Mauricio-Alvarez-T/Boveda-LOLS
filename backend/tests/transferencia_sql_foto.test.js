/**
 * Foto del SQL de las lecturas de transferencias que tocan quién despachó (getById, inicioPerfil,
 * getDiscrepancias, resumenInicio). Se sacó ANTES de retirar «Despachar» (2026-12-02): al quitar la
 * columna transportista_id el diff de la foto debe mostrar solo esas líneas, nada más.
 */
jest.mock('../src/config/db', () => ({
    query: jest.fn(),
    getConnection: jest.fn(),
}));

const db = require('../src/config/db');
const transferenciaService = require('../src/services/transferencia.service');

const limpio = (sql) => String(sql).replace(/\s+/g, ' ').trim();
const consultas = () => db.query.mock.calls.map(([sql, params]) => ({ sql: limpio(sql), params }));

describe('foto SQL de transferencias (quién despachó)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        db.query.mockImplementation(async (sql) => {
            if (/WHERE t\.id = \?/.test(sql)) return [[{ id: 1, estado: 'recibida' }]];
            if (/COUNT\(/.test(sql)) return [[{ n: 0, dias: null, total: 0 }]];
            return [[]];
        });
    });

    test('getById', async () => {
        await transferenciaService.getById(1).catch(() => {});
        expect(consultas()).toMatchSnapshot();
    });

    test('inicioPerfil (todo el perfil)', async () => {
        await transferenciaService.inicioPerfil({
            id: 7,
            p: ['inventario.ver', 'inventario.transferencias.ver_todas', 'inventario.transferencias.aprobar',
                'inventario.transferencias.recibir', 'inventario.transferencias.diferencias_ver'],
        }).catch(() => {});
        expect(consultas()).toMatchSnapshot();
    });

    test('getDiscrepancias', async () => {
        await transferenciaService.getDiscrepancias({ estado: 'pendiente' }).catch(() => {});
        expect(consultas()).toMatchSnapshot();
    });

    test('resumenInicio (recibir con alcance de bodega)', async () => {
        await transferenciaService.resumenInicio({
            id: 9, bodega_id: 2, p: ['inventario.ver', 'inventario.transferencias.aprobar', 'inventario.transferencias.recibir'],
        });
        expect(consultas()).toMatchSnapshot();
    });
});
