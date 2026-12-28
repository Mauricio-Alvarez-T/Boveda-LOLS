/**
 * Enlace corto del Excel de asistencia (mig 176): se crea con sesión, se abre sin ella, y la página trae la tarjeta.
 */
jest.mock('../src/config/db', () => ({ query: jest.fn().mockResolvedValue([[]]), getConnection: jest.fn() }));
jest.mock('../src/middleware/logger', () => ({
    logManualActivity: jest.fn(),
    activityLogger: (req, res, next) => next(),
}));

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../index');
const db = require('../src/config/db');
const asistenciaService = require('../src/services/asistencia.service');

const token = (p) => jwt.sign({ id: 1, email: 'a@lols.cl', rol_id: 1, rv: 1, p }, process.env.JWT_SECRET || 'secret');
const REPORTE = { obra_id: 7, fecha_inicio: '2026-12-01', fecha_fin: '2026-12-31' };
let filas; // tabla enlaces_reporte simulada: hash → { parametros, vencido }

beforeEach(() => {
    filas = new Map();
    db.query.mockImplementation(async (sql, params) => {
        if (/^INSERT INTO enlaces_reporte/.test(sql)) filas.set(params[0], { parametros: params[1], vencido: false });
        if (/FROM enlaces_reporte WHERE codigo_hash/.test(sql)) {
            const fila = filas.get(params[0]);
            return [fila && !fila.vencido ? [fila] : []];
        }
        return [[]];
    });
});

const crear = (body = REPORTE, permisos = ['asistencia.ver']) => request(app)
    .post('/api/asistencias/enlace-reporte').set('Authorization', `Bearer ${token(permisos)}`).send(body);

describe('POST /api/asistencias/enlace-reporte', () => {
    test('devuelve un código corto y guarda solo su hash y los campos del reporte', async () => {
        const res = await crear({ ...REPORTE, rol_id: 1 });
        expect(res.status).toBe(201);
        const { codigo } = res.body.data;
        expect(codigo).toMatch(/^[A-Za-z0-9]{10}$/);
        const [[hash, fila]] = [...filas];
        expect(hash).not.toContain(codigo);
        expect(JSON.parse(fila.parametros)).toEqual(REPORTE);
    });

    test('exige sesión, permiso y obra', async () => {
        expect((await request(app).post('/api/asistencias/enlace-reporte').send(REPORTE)).status).toBe(401);
        expect((await crear(REPORTE, ['dashboard.view'])).status).toBe(403);
        expect((await crear({ ...REPORTE, obra_id: undefined })).status).toBe(400);
    });
});

describe('GET /api/r/:codigo', () => {
    const codigoNuevo = async () => (await crear()).body.data.codigo;

    test('trae la tarjeta y descarga sola', async () => {
        const codigo = await codigoNuevo();
        const res = await request(app).get(`/api/r/${codigo}`).set('Host', 'test.boveda.lols.cl');
        expect(res.status).toBe(200);
        expect(res.text).toContain('<meta property="og:title" content="Descargar Excel de asistencia">');
        expect(res.text).toContain('content="https://test.boveda.lols.cl/enlace-excel.png"');
        expect(res.text).toContain(`content="1;url=/api/r/${codigo}/excel"`);
        expect(res.headers['cache-control']).toBe('no-store');
    });

    test('a WhatsApp le da la tarjeta sin la descarga automática', async () => {
        const res = await request(app).get(`/api/r/${await codigoNuevo()}`).set('User-Agent', 'WhatsApp/2.26.1 A');
        expect(res.text).toContain('og:title');
        expect(res.text).not.toContain('http-equiv="refresh"');
    });

    test('el Excel sale SIN horas extra', async () => {
        const spy = jest.spyOn(asistenciaService, 'generarExcel').mockResolvedValue(Buffer.from('xlsx'));
        const res = await request(app).get(`/api/r/${await codigoNuevo()}/excel`);
        expect(res.status).toBe(200);
        expect(res.headers['content-disposition']).toContain('asistencia_2026-12.xlsx');
        expect(spy).toHaveBeenCalledWith(REPORTE, { incluirHorasExtra: false });
        spy.mockRestore();
    });

    test('vencido, inexistente o mal escrito: 410 y ningún Excel', async () => {
        const spy = jest.spyOn(asistenciaService, 'generarExcel').mockResolvedValue(Buffer.from('xlsx'));
        const codigo = await codigoNuevo();
        for (const fila of filas.values()) fila.vencido = true;
        for (const c of [codigo, 'AAAAAAAAAA', 'corto', '%3Cscript%3E']) {
            const res = await request(app).get(`/api/r/${c}`);
            expect(res.status).toBe(410);
            expect(res.text).not.toContain('script');
            expect((await request(app).get(`/api/r/${c}/excel`)).status).toBe(410);
        }
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });
});
