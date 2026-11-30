/**
 * Saldo de vacaciones (mig 164): cálculos puros, gates y consultas.
 */
const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../src/config/db', () => ({
    query: jest.fn().mockResolvedValue([[]]),
    getConnection: jest.fn(),
}));
jest.mock('../src/utils/fechaChile', () => ({
    ...jest.requireActual('../src/utils/fechaChile'),
    hoyChile: () => '2026-11-30',
}));

const pool = require('../src/config/db');
const app = require('../index');
const C = require('../src/utils/vacacionesCalculos');
const service = require('../src/services/vacaciones.service');

const token = (p) => jwt.sign({ id: 1, email: 'test@lols.cl', rol_id: 2, rv: 1, p }, process.env.JWT_SECRET || 'secret');
const AJUSTAR = 'vacaciones.ajustar';

/** Responde según la tabla que toca la query. `tablas` = { clave: filas }. */
function mockTablas(tablas = {}) {
    pool.query.mockImplementation(async (sql) => {
        const s = String(sql);
        if (s.includes('FROM cargo_sueldos')) return [tablas.sueldo || []];
        if (s.includes('FROM vacaciones_movimientos')) return [tablas.movs || []];
        if (s.includes("e.codigo = 'V'")) return [tablas.v || []];
        if (s.includes('MIN(fecha)')) return [tablas.primera || []];
        if (s.includes('FROM feriados')) return [tablas.feriados || []];
        if (s.includes('FROM trabajadores t')) return [tablas.trab || []];
        if (s.startsWith('INSERT INTO vacaciones_movimientos')) return [{ insertId: 99 }];
        return [[]];
    });
}

const conn = () => ({
    beginTransaction: jest.fn(), commit: jest.fn(), rollback: jest.fn(), release: jest.fn(),
    query: jest.fn().mockResolvedValue([{ insertId: 1 }]),
});

beforeEach(() => {
    pool.query.mockReset();
    pool.query.mockResolvedValue([[]]);
    pool.getConnection.mockReset();
});

describe('cálculos puros', () => {
    test('ganado: 1,25 por mes completo, 15 al año, días sueltos a 1,25/30', () => {
        expect(C.ganado('2026-01-01', '2026-01-31')).toBe(1.25);
        expect(C.ganado('2026-01-15', '2026-02-14')).toBe(1.25);
        expect(C.ganado('2026-01-01', '2026-12-31')).toBe(15);
        expect(C.ganado('2026-01-01', '2026-01-10')).toBe(0.42);
        expect(C.ganado('2026-01-31', '2026-02-27')).toBe(1.25); // fin de mes corto
        expect(C.ganado('2026-03-01', '2026-02-01')).toBe(0);
    });

    test('días hábiles: sin sábados, domingos ni feriados', () => {
        expect(C.diasHabilesEntre('2026-11-30', '2026-12-06')).toBe(5);
        expect(C.diasHabilesEntre('2026-12-07', '2026-12-13', new Set(['2026-12-08']))).toBe(4);
    });

    test('hábiles → corridos (DT): fin de semana y feriado en medio, fracción al final', () => {
        expect(C.habilesACorridos(5, '2026-11-27')).toBe(7);    // sáb, dom + lun–vie
        expect(C.habilesACorridos(5.5, '2026-11-27')).toBe(7.5);
        expect(C.habilesACorridos(5, '2026-12-04', new Set(['2026-12-08']))).toBe(10);
        expect(C.habilesACorridos(0, '2026-12-04')).toBe(0);
        expect(C.habilesACorridos(-3, '2026-12-04')).toBe(0);
    });

    test('saldo desde el ingreso: tomados solo hábiles, programados aparte, derecho al año', () => {
        const semana = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'];
        const s = C.saldoDe({
            ingreso: '2025-11-30', hoy: '2026-11-29',
            fechasV: [...semana, '2026-12-07', '2026-12-08'],
            feriados: new Set(['2026-12-08']),
            primeraAsistencia: '2025-12-01',
        });
        expect(s.ganado).toBe(15);
        expect(s.tomados).toBe(5);
        expect(s.programados).toBe(1);
        expect(s.disponible).toBe(10);
        expect(s.despues_programado).toBe(9);
        expect(s.derecho_desde).toBe('2026-11-30');
        expect(s.acumula).toBe(false);
        expect(s.sin_saldo_inicial).toBe(false);
    });

    test('saldo inicial al corte: cuenta desde el día siguiente; ajustes previos al saldo no suman', () => {
        const s = C.saldoDe({
            ingreso: '2020-01-01', hoy: '2026-07-30',
            inicial: { id: 5, fecha: '2026-06-30', dias: 20 },
            ajustes: [{ id: 3, fecha: '2026-05-01', dias: 5 }, { id: 7, fecha: '2026-07-01', dias: 2 }],
            fechasV: ['2026-06-15'],
        });
        expect(s.inicio_conteo).toBe('2026-07-01');
        expect(s.ganado).toBe(1.25);
        expect(s.tomados).toBe(0);
        expect(s.ajustes).toBe(2);
        expect(s.disponible).toBe(23.25);
        expect(s.derecho_desde).toBe(null);
    });

    test('reingreso: un saldo inicial del período anterior no vale y se marca «sin saldo»', () => {
        const s = C.saldoDe({
            ingreso: '2026-05-01', hoy: '2026-11-30',
            inicial: { id: 1, fecha: '2026-01-31', dias: 12 },
            primeraAsistencia: '2026-08-01',
        });
        expect(s.saldo_inicial).toBe(null);
        expect(s.inicio_conteo).toBe('2026-05-01');
        expect(s.sin_saldo_inicial).toBe(true); // ingresó 92 días antes de su primera asistencia
    });

    test('acumulación: más de 30 días hábiles disponibles', () => {
        const s = C.saldoDe({ ingreso: '2020-01-01', hoy: '2026-11-30', inicial: { id: 1, fecha: '2026-11-29', dias: 30 } });
        expect(s.disponible).toBeGreaterThan(30);
        expect(s.acumula).toBe(true);
    });
});

describe('GET /api/vacaciones/trabajador/:id', () => {
    const trab = { id: 7, rut: '11.111.111-1', nombres: 'Ana', apellido_paterno: 'Prueba', activo: 1, ingreso: '2026-01-01', egreso: null, cargo_id: 3 };

    test('403 sin trabajadores.ver ni asistencia.periodo.crear', async () => {
        const res = await request(app).get('/api/vacaciones/trabajador/7').set('Authorization', `Bearer ${token(['asistencia.ver'])}`);
        expect(res.status).toBe(403);
    });

    test('saldo con movimientos; un ajuste anterior al saldo inicial vigente no cuenta', async () => {
        mockTablas({
            trab: [trab],
            movs: [
                { id: 1, trabajador_id: 7, tipo: 'ajuste', fecha: '2026-02-01', dias: '3.00', motivo: 'x' },
                { id: 2, trabajador_id: 7, tipo: 'saldo_inicial', fecha: '2026-10-31', dias: '8.50', motivo: null },
            ],
            v: [{ trabajador_id: 7, f: '2026-11-10' }],
            primera: [{ trabajador_id: 7, f: '2026-01-05' }],
        });
        const res = await request(app).get('/api/vacaciones/trabajador/7').set('Authorization', `Bearer ${token(['trabajadores.ver'])}`);
        expect(res.status).toBe(200);
        const { saldo, movimientos } = res.body.data;
        expect(saldo.saldo_inicial).toEqual({ fecha: '2026-10-31', dias: 8.5 });
        expect(saldo.tomados).toBe(1);
        expect(saldo.disponible).toBe(8.75); // 8,5 + 1,25 (nov) − 1
        expect(movimientos.find(m => m.id === 2).cuenta).toBe(true);
        expect(movimientos.find(m => m.id === 1).cuenta).toBe(false);
    });

    test('404 si no existe', async () => {
        mockTablas({ trab: [] });
        const res = await request(app).get('/api/vacaciones/trabajador/99').set('Authorization', `Bearer ${token(['trabajadores.ver'])}`);
        expect(res.status).toBe(404);
    });

    test('sin la mig 164 el saldo sale igual (calculado desde el ingreso)', async () => {
        pool.query.mockImplementation(async (sql) => {
            const s = String(sql);
            if (s.includes('FROM vacaciones_movimientos')) throw Object.assign(new Error('no table'), { errno: 1146 });
            if (s.includes('FROM trabajadores t')) return [[trab]];
            return [[]];
        });
        const res = await request(app).get('/api/vacaciones/trabajador/7').set('Authorization', `Bearer ${token(['trabajadores.ver'])}`);
        expect(res.status).toBe(200);
        expect(res.body.data.saldo.ganado).toBe(13.75); // ene–nov completos (11) + 0 sueltos
    });
});

describe('simular un período V', () => {
    test('403 solo con trabajadores.ver; 400 con fechas malas', async () => {
        const r1 = await request(app).get('/api/vacaciones/trabajador/7/simular?desde=2026-12-01&hasta=2026-12-05').set('Authorization', `Bearer ${token(['trabajadores.ver'])}`);
        expect(r1.status).toBe(403);
        const r2 = await request(app).get('/api/vacaciones/trabajador/7/simular?desde=2026-12-05&hasta=2026-12-01').set('Authorization', `Bearer ${token(['asistencia.periodo.crear'])}`);
        expect(r2.status).toBe(400);
    });

    test('lun a dom = 5 hábiles de 7; los días que ya son V no se descuentan dos veces', async () => {
        mockTablas({
            trab: [{ id: 7, nombres: 'Ana', activo: 1, ingreso: '2026-01-01', egreso: null }],
            v: [{ trabajador_id: 7, f: '2026-12-07' }],
        });
        const res = await request(app).get('/api/vacaciones/trabajador/7/simular?desde=2026-12-07&hasta=2026-12-13').set('Authorization', `Bearer ${token(['asistencia.periodo.crear'])}`);
        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({ habiles: 5, corridos: 7, nuevos: 4 });
        // 13,75 ganado; 1 programado (07-12) → después de lo programado 12,75; menos 4 nuevos.
        expect(res.body.data.queda).toBe(8.75);
    });
});

describe('feriado proporcional', () => {
    const desvinculado = { id: 8, nombres: 'Beto', activo: 0, ingreso: '2026-01-01', egreso: '2026-06-30', cargo_id: 3 };

    test('sin cargos.sueldo.ver: días sí, monto null y no lee sueldos', async () => {
        mockTablas({ trab: [desvinculado], sueldo: [{ id: 1, cargo_id: 3, sueldo_base: 600000 }] });
        const res = await request(app).get('/api/vacaciones/trabajador/8/proporcional').set('Authorization', `Bearer ${token(['documentos.laborales.emitir'])}`);
        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({ fecha: '2026-06-30', dias_habiles: 7.5, dias_corridos: 9.5, monto: null });
        expect(pool.query.mock.calls.some(([sql]) => String(sql).includes('cargo_sueldos'))).toBe(false);
    });

    test('con cargos.sueldo.ver: sueldo base / 30 × días corridos', async () => {
        mockTablas({ trab: [desvinculado], sueldo: [{ id: 1, cargo_id: 3, sueldo_base: 600000 }] });
        const res = await request(app).get('/api/vacaciones/trabajador/8/proporcional')
            .set('Authorization', `Bearer ${token(['documentos.laborales.emitir', 'cargos.sueldo.ver'])}`);
        expect(res.body.data.monto).toBe(190000);
    });

    test('403 sin documentos.laborales.emitir', async () => {
        const res = await request(app).get('/api/vacaciones/trabajador/8/proporcional').set('Authorization', `Bearer ${token(['trabajadores.ver'])}`);
        expect(res.status).toBe(403);
    });
});

describe('carga y ajustes (vacaciones.ajustar)', () => {
    test('403 sin el permiso', async () => {
        const res = await request(app).post('/api/vacaciones/saldos-iniciales').set('Authorization', `Bearer ${token(['trabajadores.ver'])}`)
            .send({ fecha_corte: '2026-11-30', filas: [{ rut: '1-9', dias: 5 }] });
        expect(res.status).toBe(403);
    });

    test('todo o nada: un RUT desconocido → 400 con problemas y no se abre transacción', async () => {
        mockTablas({ trab: [{ id: 7, rut: '11.111.111-1', ingreso: '2026-01-01' }] });
        const res = await request(app).post('/api/vacaciones/saldos-iniciales').set('Authorization', `Bearer ${token([AJUSTAR])}`)
            .send({ fecha_corte: '2026-11-30', filas: [{ rut: '11111111-1', dias: 5 }, { rut: '2.222.222-2', dias: 3 }] });
        expect(res.status).toBe(400);
        expect(res.body.problemas).toEqual([expect.objectContaining({ fila: 2, error: 'RUT no encontrado en Bóveda' })]);
        expect(pool.getConnection).not.toHaveBeenCalled();
    });

    test('corte anterior al ingreso y RUT repetido se informan', async () => {
        mockTablas({ trab: [{ id: 7, rut: '11.111.111-1', ingreso: '2026-12-01' }] });
        const res = await request(app).post('/api/vacaciones/saldos-iniciales').set('Authorization', `Bearer ${token([AJUSTAR])}`)
            .send({ fecha_corte: '2026-11-30', filas: [{ rut: '11.111.111-1', dias: 5 }, { rut: '111111111', dias: 2 }] });
        expect(res.status).toBe(400);
        expect(res.body.problemas.map(p => p.error)).toEqual([
            'La fecha de corte es anterior a su ingreso (2026-12-01)', 'RUT repetido en el archivo']);
    });

    test('carga OK: RUT con o sin puntos, un INSERT por fila en una transacción', async () => {
        mockTablas({ trab: [{ id: 7, rut: '11.111.111-1', ingreso: '2026-01-01' }, { id: 8, rut: '22.222.222-K', ingreso: '2026-01-01' }] });
        const c = conn();
        pool.getConnection.mockResolvedValue(c);
        const res = await request(app).post('/api/vacaciones/saldos-iniciales').set('Authorization', `Bearer ${token([AJUSTAR])}`)
            .send({ fecha_corte: '2026-11-30', filas: [{ rut: '11111111-1', dias: 5.555 }, { rut: '22.222.222-k', dias: 0 }] });
        expect(res.status).toBe(201);
        expect(res.body.data).toEqual({ cargados: 2, reemplazados: 0 });
        const inserts = c.query.mock.calls.filter(([sql]) => String(sql).includes('INSERT INTO vacaciones_movimientos'));
        expect(inserts).toHaveLength(2);
        expect(inserts[0][1]).toEqual([7, '2026-11-30', 5.56, 'Carga masiva desde Excel', 1]);
        expect(c.commit).toHaveBeenCalled();
    });

    test('falla a mitad → rollback', async () => {
        mockTablas({ trab: [{ id: 7, rut: '1-9', ingreso: '2026-01-01' }] });
        const c = conn();
        c.query.mockRejectedValue(new Error('boom'));
        pool.getConnection.mockResolvedValue(c);
        const res = await request(app).post('/api/vacaciones/saldos-iniciales').set('Authorization', `Bearer ${token([AJUSTAR])}`)
            .send({ fecha_corte: '2026-11-30', filas: [{ rut: '1-9', dias: 5 }] });
        expect(res.status).toBe(500);
        expect(c.rollback).toHaveBeenCalled();
        expect(c.commit).not.toHaveBeenCalled();
    });

    test('más de 500 filas → 400; corte futuro → 400', async () => {
        mockTablas({});
        const filas = Array.from({ length: 501 }, (_, i) => ({ rut: `${i}-1`, dias: 1 }));
        const r1 = await request(app).post('/api/vacaciones/saldos-iniciales').set('Authorization', `Bearer ${token([AJUSTAR])}`).send({ fecha_corte: '2026-11-30', filas });
        expect(r1.status).toBe(400);
        const r2 = await request(app).post('/api/vacaciones/saldos-iniciales').set('Authorization', `Bearer ${token([AJUSTAR])}`).send({ fecha_corte: '2026-12-01', filas: [{ rut: '1-9', dias: 1 }] });
        expect(r2.status).toBe(400);
    });

    test('ajuste sin motivo → 400; con motivo → 201', async () => {
        mockTablas({ trab: [{ id: 7, nombres: 'Ana', ingreso: '2026-01-01' }] });
        const r1 = await request(app).post('/api/vacaciones/trabajador/7/movimientos').set('Authorization', `Bearer ${token([AJUSTAR])}`)
            .send({ tipo: 'ajuste', dias: 2 });
        expect(r1.status).toBe(400);
        const r2 = await request(app).post('/api/vacaciones/trabajador/7/movimientos').set('Authorization', `Bearer ${token([AJUSTAR])}`)
            .send({ tipo: 'ajuste', dias: 2, motivo: 'Feriado progresivo' });
        expect(r2.status).toBe(201);
        expect(r2.body.data).toEqual({ id: 99 });
    });

    test('anular: 404 si ya estaba anulado', async () => {
        pool.query.mockResolvedValue([{ affectedRows: 0 }]);
        const res = await request(app).delete('/api/vacaciones/movimientos/3').set('Authorization', `Bearer ${token([AJUSTAR])}`);
        expect(res.status).toBe(404);
    });
});

describe('pendientes (Inicio de RR.HH.)', () => {
    test('separa quien acumula y quien no tiene saldo; consulta sin trabajadores de prueba', async () => {
        mockTablas({
            trab: [
                { id: 1, nombres: 'Acu', ingreso: '2020-01-01', activo: 1 },
                { id: 2, nombres: 'Nuevo', ingreso: '2026-11-01', activo: 1 },
            ],
            movs: [{ id: 1, trabajador_id: 1, tipo: 'saldo_inicial', fecha: '2026-10-31', dias: '35' }],
            primera: [{ trabajador_id: 2, f: '2026-11-02' }],
        });
        const r = await service.pendientes();
        expect(r.acumulan.map(x => x.id)).toEqual([1]);
        expect(r.sin_saldo).toEqual([]);
        const sqlTrab = pool.query.mock.calls.map(([s]) => String(s)).find(s => s.includes('FROM trabajadores t'));
        expect(sqlTrab).toMatch(/es_prueba, 0\) = 0/);
    });
});
