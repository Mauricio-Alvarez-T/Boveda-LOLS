/**
 * Imprimir un documento de Bóveda sin la fecha, el título, el link ni el n° de página del navegador
 * (Marcos 2026-12-02: «no puede aparecer en un documento de estos»).
 */
import { CSS_SIN_ENCABEZADO_NAVEGADOR, sinEncabezadoNavegador } from './printHtml';

describe('imprimir sin encabezado ni pie del navegador', () => {
    test('declara vacías las 10 cajas del margen de la hoja (así Chrome/Edge no ponen los suyos)', () => {
        for (const caja of ['top-left-corner', 'top-left', 'top-center', 'top-right', 'top-right-corner',
            'bottom-left-corner', 'bottom-left', 'bottom-center', 'bottom-right', 'bottom-right-corner']) {
            expect(CSS_SIN_ENCABEZADO_NAVEGADOR).toContain(`@${caja} { content: ""; }`);
        }
        // No toca los márgenes del documento (los pone su propio @page).
        expect(CSS_SIN_ENCABEZADO_NAVEGADOR).not.toMatch(/margin/);
    });

    test('va al final del <head>, después del CSS del documento', () => {
        const html = '<!DOCTYPE html><html><head><style>@page { size: A4; margin: 2.5cm; }</style></head><body>Carta</body></html>';
        const r = sinEncabezadoNavegador(html);
        expect(r.indexOf(CSS_SIN_ENCABEZADO_NAVEGADOR)).toBeGreaterThan(r.indexOf('margin: 2.5cm'));
        expect(r.indexOf(CSS_SIN_ENCABEZADO_NAVEGADOR)).toBeLessThan(r.indexOf('</head>'));
        expect(r.replace(`<style>${CSS_SIN_ENCABEZADO_NAVEGADOR}</style>`, '')).toBe(html);
    });

    test('sin <head>, igual se agrega', () => {
        expect(sinEncabezadoNavegador('<p>x</p>')).toBe(`<style>${CSS_SIN_ENCABEZADO_NAVEGADOR}</style><p>x</p>`);
    });
});
