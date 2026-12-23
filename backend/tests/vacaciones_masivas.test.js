/**
 * Vacaciones masivas (mig 175): permiso, validación, a quién se bloquea y que nunca se reemplace un período existente.
 */
const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../src/config/db', () => ({ query: jest.fn().mockResolvedValue([[]]), getConnection: jest.fn() }));

const pool = require('../src/config/db');
const app = require('../index');
const asistencia = require('../src/services/asistencia.service');

const RUTA = '/api/asistencias/periodos/vacaciones-masivas';
const token = (p) => jwt.sign({ id: 1, email: 'test@lols.cl', rol_id: 2, rv: 1, p }, process.env.JWT_SECRET || 'secret');
const post = (ruta, body, permisos = ['asistencia.vacaciones_masivas']) =>
    request(app).post(ruta).set('Authorization', `Bearer ${token(permisos)}`).send(body);
const rango = { fecha_inicio: '2026-12-24', fecha_fin: '2027-01-03' };

const trab = (id, extra = {}) => ({
    id, nombres: `N${id}`, apellido_paterno: `P${id}`, apellido_materno: null, activo: 1, obra_id: 7, obra: 'DOMEYKO',
    fecha_ingreso: '2025-01-01', fecha_desvinculacion: null, periodos_cerrados: null, ingreso: '2025-01-01', egreso: null, ...extra,
});

function mockTablas({ trabs = [], periodos = [], marcados = [] } = {}) {
    pool.query.mockImplementation(async (sql, params) => {
        const s = String(sql);
        if (s.includes('FROM periodos_ausencia p')) return [periodos];
        if (s.includes("ea.codigo <> 'V'")) return [marcados];
        if (s.includes("WHERE codigo = 'V'")) return [[{ id: 5 }]];
        if (s.includes('FROM trabajadores t')) return [trabs.filter(t => params[0].includes(t.id))];
        return [[]];
    });
}

let crearPeriodo;
beforeEach(() => {
    pool.query.mockReset();
    mockTablas();
    crearPeriodo = jest.spyOn(asistencia, 'crearPeriodo').mockImplementation(async d => ({ id: 100 + d.trabajador_id }));
});
afterEach(() => crearPeriodo.mockRestore());

describe('permiso y validación', () => {
    test('sin el permiso propio: 403, aunque pueda asignar períodos de a uno', async () => {
        for (const ruta of [RUTA, `${RUTA}/revisar`]) {
            expect((await post(ruta, { trabajador_ids: [1], ...rango }, ['asistencia.periodo.crear'])).status).toBe(403);
        }
        expect(crearPeriodo).not.toHaveBeenCalled();
    });

    test('fechas al revés, rango enorme, ids malos y tandas grandes: 400 sin crear nada', async () => {
        const casos = [
            { trabajador_ids: [1], fecha_inicio: '2026-12-24', fecha_fin: '2026-12-20' },
            { trabajador_ids: [1], fecha_inicio: '2026-12-24', fecha_fin: '2027-12-24' },
            { trabajador_ids: ['x'], ...rango },
            { trabajador_ids: [], ...rango },
            { trabajador_ids: Array.from({ length: 51 }, (_, i) => i + 1), ...rango },
        ];
        for (const c of casos) expect((await post(RUTA, c)).status).toBe(400);
        expect(crearPeriodo).not.toHaveBeenCalled();
    });
});

describe('revisar', () => {
    test('bloquea a quien tiene período, está finiquitado, sin obra o contratado después; el resto pasa', async () => {
        mockTablas({
            trabs: [trab(1), trab(2), trab(3, { activo: 0 }), trab(4, { obra_id: null }), trab(5, { fecha_ingreso: '2026-12-28' })],
            periodos: [{ trabajador_id: 2, estado: 'Licencia Médica', desde: '2026-12-20', hasta: '2026-12-27' }],
            marcados: [{ trabajador_id: 1, n: 2 }],
        });
        const res = await post(`${RUTA}/revisar`, { trabajador_ids: [1, 2, 3, 4, 5, 5], ...rango });
        expect(res.status).toBe(200);
        const porId = Object.fromEntries(res.body.data.map(r => [r.trabajador_id, r]));
        expect(porId[1]).toMatchObject({ bloqueo: null, dias_marcados: 2, habiles: 7 });
        expect(porId[2].bloqueo).toBe('Ya tiene Licencia Médica del 20/12/2026 al 27/12/2026');
        expect(porId[3].bloqueo).toMatch(/Ya no trabaja/);
        expect(porId[4].bloqueo).toMatch(/obra/);
        expect(porId[5].bloqueo).toMatch(/contratación/);
        expect(crearPeriodo).not.toHaveBeenCalled();
    });
});

describe('crear', () => {
    test('usa el estado V y la obra de cada uno; no toca a los bloqueados', async () => {
        mockTablas({
            trabs: [trab(1), trab(2, { obra_id: 9 }), trab(3)],
            periodos: [{ trabajador_id: 3, estado: 'Vacaciones', desde: '2026-12-16', hasta: '2026-12-27' }],
        });
        const res = await post(RUTA, { trabajador_ids: [1, 2, 3], ...rango });
        expect(res.status).toBe(201);
        expect(res.body.data.creados.map(c => c.trabajador_id)).toEqual([1, 2]);
        expect(res.body.data.omitidos).toEqual([expect.objectContaining({ trabajador_id: 3, motivo: expect.stringContaining('Ya tiene Vacaciones') })]);
        expect(crearPeriodo.mock.calls.map(([d]) => [d.trabajador_id, d.obra_id, d.estado_id])).toEqual([[1, 7, 5], [2, 9, 5]]);
    });

    test('si uno falla, los demás se guardan y no se muestra el error técnico', async () => {
        mockTablas({ trabs: [trab(1), trab(2)] });
        crearPeriodo.mockRejectedValueOnce(new Error('ER_LOCK_DEADLOCK'));
        const res = await post(RUTA, { trabajador_ids: [1, 2], ...rango });
        expect(res.body.data.creados.map(c => c.trabajador_id)).toEqual([2]);
        expect(res.body.data.omitidos[0].motivo).toBe('No se pudo guardar. Inténtalo de nuevo');
    });
});

describe('migración 175', () => {
    const fs = require('fs');
    const path = require('path');
    const lista = fs.readFileSync(path.resolve(__dirname, '../db/migrations/175_permiso_vacaciones_masivas.sql'), 'utf8')
        .split(/\r?\n/).filter(l => !l.trim().startsWith('--')).join('\n').split(';').map(s => s.trim()).filter(Boolean);

    test('catálogo igual al del código; re-login antes de darlo y solo si falta; solo rol 1 y RR.HH', () => {
        const [clave, modulo, nombre, descripcion, orden] = require('../src/config/permisos.config').find(p => p[0] === 'asistencia.vacaciones_masivas');
        expect(lista).toHaveLength(3);
        expect(lista[0]).toContain(`('${clave}', '${modulo}', '${nombre}',`);
        expect(lista[0]).toContain(`'${descripcion}', ${orden})`);
        expect(lista[1]).toMatch(/^UPDATE roles r[\s\S]*r\.nombre = 'RR\.HH'[\s\S]*r\.id <> 1[\s\S]*NOT EXISTS/);
        expect(lista[2]).toMatch(/WHERE r\.id = 1 OR r\.nombre = 'RR\.HH'$/);
    });
});
