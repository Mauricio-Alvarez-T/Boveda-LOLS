/**
 * Cierre de la venta de un vehículo (mig 165, dueño 01-dic-2026): comprobante de venta + seguro, TAG y GPS.
 *   · el listado de ventas trae lo que falta (`faltantes`/`completa`) y NUNCA las rutas de archivo;
 *   · sin la mig 165 el listado sale igual, sin cierre (y no hay ventas «sin cerrar» de las que avisar);
 *   · las casillas aceptan solo true/false y quedan con quién/cuándo; los archivos se suben por endpoint con
 *     vehiculos.editar y solo «comprobante» o «tag»;
 *   · ventasSinCerrar: desde el día siguiente a registrar la venta (fecha de Chile), solo las que les falta algo.
 *
 * Mocks de BD, sin conexión real (patrón de vehiculos_archivos.test.js).
 */

jest.mock('../src/config/db', () => ({
    query: jest.fn().mockResolvedValue([[]]),
}));
jest.mock('../src/middleware/logger', () => ({
    logManualActivity: jest.fn().mockResolvedValue(undefined),
    activityLogger: (req, res, next) => next(),
    resolveEntidad: jest.fn(),
}));

const request = require('supertest');
const app = require('../index');
const db = require('../src/config/db');
const svc = require('../src/services/vehiculos.service');
const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET || 'secret';
const token = (permisos) => jwt.sign({ id: 9, email: 'op@lols.cl', rol_id: 1, rv: 1, p: permisos }, SECRET);

const fila = (o = {}) => ({
    id: 5, vehiculo_id: 9, fecha_venta: '2026-11-30', precio_compra: '0.00', precio_venta: '20000000.00', diferencia: '20000000.00',
    comprador: null, observaciones: null, vendido_por: 1, created_at: '2026-11-30 16:00:00',
    comprobante_nombre: null, seguro_baja: 0, tag_devuelto: 0, tag_comprobante_nombre: null, gps_baja: 0, cierre_actualizado_at: null,
    patente: 'TKKH-37', marca: 'RAM', modelo: 'RAMPAGE', anio: 2024, tipo: 'camioneta', empresa_nombre: 'LOLS', empresa_color: '#16a34a',
    ...o,
});

beforeEach(() => {
    jest.clearAllMocks();
    db.query.mockResolvedValue([[]]);
});

describe('listado de ventas con su cierre', () => {
    test('trae faltantes y completa; las casillas como booleanos; sin rutas de archivo', async () => {
        db.query.mockResolvedValueOnce([[fila({ comprobante_nombre: 'venta.pdf', gps_baja: 1 })]]);
        const [v] = await svc.getVentas();
        expect(v).toMatchObject({ faltantes: ['seguro', 'tag'], completa: false, seguro_baja: false, gps_baja: true, comprobante_nombre: 'venta.pdf' });
        expect(JSON.stringify(v)).not.toMatch(/_ruta/);
        expect(String(db.query.mock.calls[0][0])).not.toMatch(/_ruta/);
    });

    test('sin la mig 165 (columna que falta): reintenta sin el cierre y sale con faltantes null', async () => {
        db.query
            .mockRejectedValueOnce(Object.assign(new Error('Unknown column'), { code: 'ER_BAD_FIELD_ERROR' }))
            .mockResolvedValueOnce([[{ id: 5, patente: 'TKKH-37' }]]);
        const [v] = await svc.getVentas();
        expect(v).toMatchObject({ id: 5, faltantes: null, completa: null });
        expect(String(db.query.mock.calls[1][0])).not.toMatch(/seguro_baja/);
    });
});

describe('ventasSinCerrar (aviso diario, campana e Inicio)', () => {
    test('filtra por la fecha de Chile que recibe y deja solo las que les falta algo, la más antigua primero', async () => {
        db.query.mockResolvedValueOnce([[
            fila({ id: 1, patente: 'AAAA-11', dias_registrada: 1 }),
            fila({ id: 2, patente: 'BBBB-22', comprobante_nombre: 'v.pdf', seguro_baja: 1, tag_devuelto: 1, gps_baja: 1, dias_registrada: 4 }),
            fila({ id: 3, patente: 'CCCC-33', comprobante_nombre: 'v.pdf', seguro_baja: 1, tag_devuelto: 1, dias_registrada: 6 }),
        ]]);
        const r = await svc.ventasSinCerrar('2026-12-02');
        const [sql, params] = db.query.mock.calls[0];
        expect(sql).toMatch(/WHERE DATE\(vv\.created_at\) < \?/);
        expect(params).toEqual(['2026-12-02', '2026-12-02']);
        expect(r.map(v => [v.patente, v.faltantes, v.dias])).toEqual([
            ['CCCC-33', ['gps'], 6],
            ['AAAA-11', ['comprobante', 'seguro', 'tag', 'gps'], 1],
        ]);
    });

    test('sin la mig 165: ninguna', async () => {
        db.query
            .mockRejectedValueOnce(Object.assign(new Error('Unknown column'), { code: 'ER_BAD_FIELD_ERROR' }))
            .mockResolvedValueOnce([[{ id: 5, patente: 'TKKH-37', dias_registrada: 3 }]]);
        expect(await svc.ventasSinCerrar('2026-12-02')).toEqual([]);
    });
});

describe('casillas y archivos', () => {
    test('actualizarCierreVenta: solo las casillas que vienen, con quién y cuándo', async () => {
        db.query.mockResolvedValueOnce([{ affectedRows: 1 }]).mockResolvedValueOnce([[fila({ gps_baja: 1 })]]);
        const v = await svc.actualizarCierreVenta(5, { gps_baja: true, otra: 'x' }, 9);
        const [sql, params] = db.query.mock.calls[0];
        expect(sql).toMatch(/SET gps_baja = \?, cierre_actualizado_por = \?, cierre_actualizado_at = NOW\(\) WHERE id = \?/);
        expect(params).toEqual([1, 9, 5]);
        expect(v.gps_baja).toBe(true);
    });

    test('sin casillas: 400; venta que no existe: 404', async () => {
        await expect(svc.actualizarCierreVenta(5, {}, 9)).rejects.toMatchObject({ statusCode: 400 });
        db.query.mockResolvedValueOnce([{ affectedRows: 0 }]);
        await expect(svc.actualizarCierreVenta(99, { seguro_baja: true }, 9)).rejects.toMatchObject({ statusCode: 404 });
    });

    test('subirArchivoVenta: el TAG guarda en sus columnas; un tipo inventado se rechaza', async () => {
        db.query.mockResolvedValueOnce([{ affectedRows: 1 }]).mockResolvedValueOnce([[fila({ tag_comprobante_nombre: 'tag.jpg' })]]);
        const path = require('path');
        const file = { originalname: 'tag.jpg', path: path.join(__dirname, '../uploads/vehiculos/ventas/5/123.jpg') };
        await svc.subirArchivoVenta(5, 'tag', file, 9);
        const [sql, params] = db.query.mock.calls[0];
        expect(sql).toMatch(/SET tag_comprobante_nombre = \?, tag_comprobante_ruta = \?/);
        expect(params[0]).toBe('tag.jpg');
        expect(params[1].replace(/\\/g, '/')).toBe('vehiculos/ventas/5/123.jpg');
        await expect(svc.subirArchivoVenta(5, 'otro', file, 9)).rejects.toMatchObject({ statusCode: 400 });
    });
});

describe('rutas', () => {
    test('marcar el cierre pide vehiculos.editar y solo acepta true/false', async () => {
        const sin = await request(app).put('/api/vehiculos/ventas/5/cierre').set('Authorization', `Bearer ${token(['vehiculos.ver'])}`).send({ gps_baja: true });
        expect(sin.status).toBe(403);
        const malo = await request(app).put('/api/vehiculos/ventas/5/cierre').set('Authorization', `Bearer ${token(['vehiculos.editar'])}`).send({ gps_baja: 'si' });
        expect(malo.status).toBe(400);
        expect(db.query.mock.calls.some(([s]) => String(s).startsWith('UPDATE vehiculo_ventas'))).toBe(false);
    });

    test('subir archivo: vehiculos.editar, y «cual» solo comprobante o tag (antes de guardar nada)', async () => {
        const sin = await request(app).put('/api/vehiculos/ventas/5/archivo/comprobante').set('Authorization', `Bearer ${token(['vehiculos.ver'])}`);
        expect(sin.status).toBe(403);
        const otro = await request(app).put('/api/vehiculos/ventas/5/archivo/padron').set('Authorization', `Bearer ${token(['vehiculos.editar'])}`);
        expect(otro.status).toBe(400);
        const vacio = await request(app).put('/api/vehiculos/ventas/5/archivo/comprobante').set('Authorization', `Bearer ${token(['vehiculos.editar'])}`);
        expect(vacio.status).toBe(400);
        expect(db.query).not.toHaveBeenCalledWith(expect.stringMatching(/^UPDATE vehiculo_ventas/), expect.anything());
    });

    test('ver archivo: vehiculos.ver; sin archivo, 404', async () => {
        const r = await request(app).get('/api/vehiculos/ventas/5/archivo/comprobante').set('Authorization', `Bearer ${token(['vehiculos.ver'])}`);
        expect(r.status).toBe(404);
    });
});
