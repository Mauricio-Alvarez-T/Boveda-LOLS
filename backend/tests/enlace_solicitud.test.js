/** Enlace corto del WhatsApp de solicitudes: trae la tarjeta, lleva a la app y no revela nada. */
jest.mock('../src/config/db', () => ({ query: jest.fn().mockResolvedValue([[]]), getConnection: jest.fn() }));

const request = require('supertest');
const app = require('../index');
const db = require('../src/config/db');

describe('GET /api/s/:id', () => {
    test('trae la tarjeta y lleva a la solicitud, sin sesión y sin consultar la base', async () => {
        db.query.mockClear();
        const res = await request(app).get('/api/s/77').set('Host', 'test.boveda.lols.cl');
        expect(res.status).toBe(200);
        expect(res.text).toContain('<meta property="og:title" content="Abrir en Bóveda">');
        expect(res.text).toContain('content="https://test.boveda.lols.cl/enlace-solicitud.png"');
        expect(res.text).toContain('content="0;url=/inventario?tab=transferencias&amp;id=77&amp;enlace=1"');
        expect(db.query).not.toHaveBeenCalled();
    });

    test('a WhatsApp le da la tarjeta sin la redirección', async () => {
        const res = await request(app).get('/api/s/77').set('User-Agent', 'WhatsApp/2.26.1 A');
        expect(res.text).toContain('og:title');
        expect(res.text).not.toContain('http-equiv="refresh"');
    });

    test('un número mal escrito: 404 y nada de lo escrito en la página', async () => {
        for (const id of ['0', 'abc', '77x', '%3Cscript%3E', '12345678901']) {
            const res = await request(app).get(`/api/s/${id}`);
            expect(res.status).toBe(404);
            expect(res.text).not.toContain('script');
            expect(res.text).not.toContain('inventario');
        }
    });
});
