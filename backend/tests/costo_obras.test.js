/**
 * Costo de cada obra (Gestiones → Análisis → Costos, pedido Daphne 2026-12-01): cálculos puros y rutas.
 */
const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../src/config/db', () => ({
    query: jest.fn().mockResolvedValue([[]]),
    getConnection: jest.fn().mockResolvedValue({
        beginTransaction: jest.fn(), query: jest.fn().mockResolvedValue([[]]),
        commit: jest.fn(), rollback: jest.fn(), release: jest.fn(),
    }),
}));
jest.mock('../src/utils/fechaChile', () => ({
    ...jest.requireActual('../src/utils/fechaChile'),
    hoyChile: () => '2026-12-01',
}));

const pool = require('../src/config/db');
const app = require('../index');
const K = require('../src/utils/costoObraCalculos');

const token = (p) => jwt.sign({ id: 1, email: 'test@lols.cl', rol_id: 2, rv: 1, p }, process.env.JWT_SECRET || 'secret');
const BASE = ['trabajadores.analisis.ver', 'cargos.sueldo.ver'];

describe('cálculos puros', () => {
    test('periodoObra: fecha manual, fallbacks y finalizada sin término', () => {
        expect(K.periodoObra({ fecha_inicio: '2026-03-10', finalizada: 0 }, '2026-12-01'))
            .toMatchObject({ inicio: '2026-03-10', fin: '2026-12-01', en_curso: true });
        const p = K.periodoObra({ asistencia_desde: '2026-05-01', created_at: '2026-01-01 10:00:00', finalizada: 1, ultima_asistencia: '2026-08-20' }, '2026-12-01');
        expect(p).toMatchObject({ inicio: '2026-05-01', fin: '2026-08-20', en_curso: false });
        expect(p.meses).toEqual(['2026-05', '2026-06', '2026-07', '2026-08']);
        expect(K.periodoObra({ created_at: '2026-11-15 08:00:00' }, '2026-12-01').inicio).toBe('2026-11-15');
        // Fecha de término futura no pasa de hoy.
        expect(K.periodoObra({ fecha_inicio: '2026-01-01', finalizada: 1, fecha_termino: '2027-01-01' }, '2026-12-01').fin).toBe('2026-12-01');
    });

    test('diasHabilesMes: lunes a viernes del mes', () => {
        expect(K.diasHabilesMes('2026-11')).toBe(21);
        expect(K.diasHabilesMes('2026-02')).toBe(20);
    });

    test('sueldosEstimados: mes completo = 1 sueldo, faltas descuentan, dos obras reparten, cargo sin sueldo', () => {
        const sueldo = (c) => ({ 1: 900000, 2: null }[c] ?? null);
        const r = K.sueldosEstimados([
            { obra_id: 10, trabajador_id: 1, cargo_id: 1, mes: '2026-11', dias: 21 },
            { obra_id: 10, trabajador_id: 2, cargo_id: 1, mes: '2026-11', dias: 14 },
            { obra_id: 11, trabajador_id: 2, cargo_id: 1, mes: '2026-11', dias: 7 },
            { obra_id: 10, trabajador_id: 3, cargo_id: 1, mes: '2026-11', dias: 18 },
            { obra_id: 10, trabajador_id: 4, cargo_id: 2, mes: '2026-11', dias: 21 },
        ], sueldo);
        expect(r[0].monto).toBe(900000);
        expect(r[1].monto + r[2].monto).toBeCloseTo(900000);
        expect(r[3].monto).toBeCloseTo(900000 * 18 / 21);
        expect(r[4]).toMatchObject({ monto: 0, sin_sueldo: true });
        // Datos raros (más días que hábiles): nunca más de un sueldo.
        const raro = K.sueldosEstimados([
            { obra_id: 10, trabajador_id: 5, cargo_id: 1, mes: '2026-11', dias: 21 },
            { obra_id: 11, trabajador_id: 5, cargo_id: 1, mes: '2026-11', dias: 21 },
        ], sueldo);
        expect(raro[0].monto + raro[1].monto).toBeCloseTo(900000);
    });

    test('cantidadesPorMes: reconstruye hacia atrás y cobra el máximo de cada mes', () => {
        // Hoy hay 5; llegaron 10 el 15-sep, se devolvieron 5 el 20-oct.
        const movs = [{ fecha: '2026-09-15', delta: 10 }, { fecha: '2026-10-20', delta: -5 }];
        expect(K.cantidadesPorMes(5, movs, ['2026-08', '2026-09', '2026-10', '2026-11'], '2026-01-01'))
            .toEqual({ '2026-09': 10, '2026-10': 10, '2026-11': 5 });
        // Sin registro antes del kardex: no cobra esos meses aunque hubiera stock.
        expect(K.cantidadesPorMes(4, [], ['2026-05', '2026-06', '2026-07'], '2026-06-10'))
            .toEqual({ '2026-06': 4, '2026-07': 4 });
        // Todo devuelto: el mes de la devolución cobra, el siguiente no.
        expect(K.cantidadesPorMes(0, [{ fecha: '2026-10-03', delta: -3 }], ['2026-09', '2026-10', '2026-11'], '2026-01-01'))
            .toEqual({ '2026-09': 3, '2026-10': 3 });
    });

    test('arriendoObra: precio × m2, mes completo y descuento de la obra', () => {
        const items = [
            { item_id: 1, precio: 1000, m2: null, stock: 2, movs: [{ fecha: '2026-10-25', delta: 2 }] },
            { item_id: 2, precio: 500, m2: 3, stock: 1, movs: [] },
            { item_id: 3, precio: 0, m2: null, stock: 50, movs: [] },
        ];
        const r = K.arriendoObra(items, ['2026-10', '2026-11'], '2026-01-01', 10);
        // ítem 1: oct 2 + nov 2 → 4 × 1000 × 0,9; ítem 2: 2 meses × 1 × 1500 × 0,9
        expect(r.total).toBeCloseTo(4 * 900 + 2 * 1350);
        expect(r.porMes['2026-10']).toBeCloseTo(2 * 900 + 1350);
        expect(r.porItem.map(p => p.item_id)).toEqual([1, 2]);
        expect(K.arriendoMensualHoy(items, 10)).toBeCloseTo(2 * 900 + 1350);
    });

    test('ritmoYProyeccion: últimos 3 meses completos, agota presupuesto y total al término', () => {
        const serie = [
            { mes: '2026-08', total: 100 }, { mes: '2026-09', total: 200 }, { mes: '2026-10', total: 300 },
            { mes: '2026-11', total: 400 }, { mes: '2026-12', total: 10 },
        ];
        const p = K.ritmoYProyeccion(serie, { gastado: 1010, presupuesto: 1910, fechaTermino: '2027-03-15', finalizada: false, hoy: '2026-12-01' });
        expect(p.ritmo_mensual).toBe(300);
        expect(p.meses_para_agotar).toBe(3);
        expect(p.mes_agota).toBe('2027-03');
        expect(p.total_al_termino).toBe(1010 + 300 * 3);
        expect(K.ritmoYProyeccion(serie, { gastado: 1010, presupuesto: 500, finalizada: false, hoy: '2026-12-01' }).meses_para_agotar).toBeNull();
        expect(K.ritmoYProyeccion(serie, { gastado: 1010, presupuesto: 1910, finalizada: true, hoy: '2026-12-01' }).mes_agota).toBeNull();
    });

    test('motivoOcioso: finalizada, sin asistencia hace +30 días, o nunca tomó asistencia', () => {
        expect(K.motivoOcioso({ finalizada: 1 }, '2026-12-01')).toMatchObject({ motivo: 'finalizada' });
        expect(K.motivoOcioso({ finalizada: 0, ultima_asistencia: '2026-10-01' }, '2026-12-01')).toEqual({ motivo: 'sin_asistencia', dias: 61 });
        expect(K.motivoOcioso({ finalizada: 0, ultima_asistencia: '2026-11-20' }, '2026-12-01')).toBeNull();
        expect(K.motivoOcioso({ finalizada: 0, ultima_asistencia: null }, '2026-12-01')).toBeNull();
    });
});

describe('rutas /api/analisis-trabajadores/costos/obras', () => {
    const OBRA = {
        id: 7, nombre: 'Obra A', empresa_id: 1, finalizada: 1, fecha_inicio: '2026-10-01', fecha_termino: '2026-11-30',
        asistencia_desde: null, created_at: '2026-09-01', primera_asistencia: '2026-10-01', ultima_asistencia: '2026-11-30',
    };
    beforeEach(() => {
        pool.query.mockReset();
        pool.query.mockImplementation(async (sql) => {
            const s = String(sql);
            if (s.includes('FROM obras o')) return [[OBRA]];
            if (s.includes('FROM asistencias a') && s.includes('cuenta_dia_trabajado')) {
                return [[{ obra_id: 7, trabajador_id: 1, cargo_id: 3, mes: '2026-11', dias: 21 }]];
            }
            if (s.includes('FROM cargos c')) return [[{ id: 3, nombre: 'Jornal', mensual: 630000 }]];
            if (s.includes('FROM items_inventario')) return [[{ id: 9, descripcion: 'Andamio', valor_arriendo: 1000, m2: null, categoria: 'ANDAMIOS' }]];
            if (s.includes('FROM ubicaciones_stock')) return [[{ obra_id: 7, item_id: 9, cantidad: 3, valor_arriendo_override: null }]];
            if (s.includes('MIN(created_at)')) return [[{ desde: '2026-01-01' }]];
            if (s.includes('FROM costo_gastos')) return [[{ obra_id: 7, mes: '2026-11', neto: 50000 }]];
            if (s.includes('FROM costo_presupuestos')) return [[{ obra_id: 7, gg_pct: 0, imprevistos_pct: 0, cd: 1000000, partidas: 2 }]];
            return [[]];
        });
    });

    test('403 sin cargos.sueldo.ver', async () => {
        const res = await request(app).get('/api/analisis-trabajadores/costos/obras')
            .set('Authorization', `Bearer ${token(['trabajadores.analisis.ver'])}`);
        expect(res.status).toBe(403);
    });

    test('solo sueldos: arriendo y presupuesto llegan null y no se consultan', async () => {
        const res = await request(app).get('/api/analisis-trabajadores/costos/obras')
            .set('Authorization', `Bearer ${token(BASE)}`);
        expect(res.status).toBe(200);
        const o = res.body.data.obras[0];
        expect(o).toMatchObject({ sueldos: 630000, arriendo: null, otros: null, presupuesto: null, total: 630000, dias_persona: 21 });
        expect(res.body.data.ociosas).toBeNull();
        const sqls = pool.query.mock.calls.map(([s]) => String(s));
        expect(sqls.some(s => s.includes('ubicaciones_stock'))).toBe(false);
        expect(sqls.some(s => s.includes('costo_gastos'))).toBe(false);
    });

    test('con inventario y costos: arriendo a mes completo, otros gastos, % del presupuesto y ociosa', async () => {
        const res = await request(app).get('/api/analisis-trabajadores/costos/obras')
            .set('Authorization', `Bearer ${token([...BASE, 'inventario.resumen.ver_valores', 'costos.gestionar'])}`);
        expect(res.status).toBe(200);
        const o = res.body.data.obras[0];
        // 3 andamios × 1000 × 2 meses (oct y nov)
        expect(o.arriendo).toBe(6000);
        expect(o.otros).toBe(50000);
        expect(o.total).toBe(630000 + 6000 + 50000);
        expect(o.presupuesto).toBe(1000000);
        expect(o.pct_presupuesto).toBeCloseTo(68.6);
        expect(o.ocioso).toMatchObject({ motivo: 'finalizada', arriendo_mensual: 3000 });
        expect(o.costo_persona_dia).toBe(Math.round(686000 / 21));
        expect(res.body.data.totales.arriendo_ocioso_mensual).toBe(3000);
        const gastoSql = pool.query.mock.calls.find(([s]) => String(s).includes('FROM costo_gastos'));
        expect(gastoSql[1][1]).toEqual(expect.arrayContaining(['sueldos', 'arriendo_equipos']));
    });

    test('detalle: serie, por cargo, arriendo por categoría y 404', async () => {
        const res = await request(app).get('/api/analisis-trabajadores/costos/obras/7')
            .set('Authorization', `Bearer ${token([...BASE, 'inventario.resumen.ver_valores'])}`);
        expect(res.status).toBe(200);
        expect(res.body.data.serie.map(s => s.mes)).toEqual(['2026-10', '2026-11']);
        expect(res.body.data.serie[1]).toMatchObject({ sueldos: 630000, arriendo: 3000, acumulado: 636000 });
        expect(res.body.data.por_cargo[0]).toMatchObject({ etiqueta: 'Jornal', dias: 21, monto: 630000 });
        expect(res.body.data.arriendo_por_categoria[0]).toEqual({ etiqueta: 'ANDAMIOS', monto: 6000 });
        pool.query.mockImplementation(async () => [[]]);
        const no = await request(app).get('/api/analisis-trabajadores/costos/obras/999')
            .set('Authorization', `Bearer ${token(BASE)}`);
        expect(no.status).toBe(404);
    });
});
