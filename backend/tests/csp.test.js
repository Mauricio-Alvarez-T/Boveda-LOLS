const { directivasCsp } = require('../src/config/csp');

describe('directivasCsp', () => {
    test('frame-src deja entrar al sitio público por defecto (editor visual)', () => {
        const d = directivasCsp({});
        expect(d['frame-src']).toEqual(["'self'", 'blob:', 'data:', 'https://nuevo.lols.cl']);
    });

    test('con SITIO_WEB_URL usa solo su origen, sin ruta', () => {
        const d = directivasCsp({ SITIO_WEB_URL: 'https://lols.cl/' });
        expect(d['frame-src']).toContain('https://lols.cl');
        expect(d['frame-src'].some((s) => s.includes('lols.cl/'))).toBe(false);
    });

    test('una SITIO_WEB_URL que no es https cae al sitio de siempre', () => {
        expect(directivasCsp({ SITIO_WEB_URL: 'http://malo.example' })['frame-src']).toContain('https://nuevo.lols.cl');
        expect(directivasCsp({ SITIO_WEB_URL: 'javascript:alert(1)' })['frame-src']).not.toContain('javascript:');
    });

    test('se mantienen las directivas de siempre', () => {
        const d = directivasCsp({});
        expect(d['img-src']).toEqual(["'self'", 'data:', 'blob:']);
        expect(d['object-src']).toEqual(["'self'", 'blob:', 'data:']);
        // Bloque 6: vista previa y portada de un video del sitio (URL.createObjectURL de un MP4).
        expect(d['media-src']).toEqual(["'self'", 'blob:']);
        expect(d['script-src']).toEqual(["'self'"]);
        expect(d['frame-ancestors']).toEqual(["'self'"]);
    });
});
