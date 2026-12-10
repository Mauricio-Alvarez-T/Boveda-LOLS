import { fmtDuracion, mismaForma, problemaVideo, tiempoPortada, VIDEO_MAX_BYTES } from './reglasVideo';

describe('reglasVideo — lo que se revisa antes de subir un video del sitio (bloque 6)', () => {
    const ok = { bytes: 3 * 1024 * 1024, duracion: 12, ancho: 1920, alto: 1080 };
    test('un video normal pasa', () => expect(problemaVideo(ok, 1280)).toBeNull());
    test.each([
        ['pesado', { ...ok, bytes: VIDEO_MAX_BYTES + 1 }, /5 MB/],
        ['muy corto', { ...ok, duracion: 1.5 }, /al menos 2 segundos/],
        ['muy largo', { ...ok, duracion: 61 }, /máximo es 60/],
        ['angosto (de pie)', { ...ok, ancho: 1080, alto: 1920 }, /1280 px/],
        ['sin duración', { ...ok, duracion: Number.NaN }, /muy poco/],
    ])('%s', (_, m, re) => expect(problemaVideo(m, 1280)).toMatch(re));
    test('portada lejos del primer cuadro y dentro del video', () => {
        expect(tiempoPortada(12)).toBe(3);
        expect(tiempoPortada(2)).toBe(0.5);
        expect(tiempoPortada(0.3)).toBeLessThanOrEqual(0.3);
    });
    test('fmtDuracion y mismaForma', () => {
        expect(fmtDuracion(7.4)).toBe('0:07');
        expect(fmtDuracion(60)).toBe('1:00');
        expect(fmtDuracion(2.5)).toBe('0:02');
        expect(mismaForma({ ancho: 1280, alto: 720 }, { ancho: 1600, alto: 900 })).toBe(true);
        expect(mismaForma({ ancho: 1280, alto: 720 }, { ancho: 1200, alto: 1200 })).toBe(false);
    });
});
