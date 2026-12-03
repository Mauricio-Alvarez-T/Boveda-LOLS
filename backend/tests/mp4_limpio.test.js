/**
 * Videos del sitio (bloque 6): utils/mp4Limpio.js revisa y limpia un MP4 sin ffmpeg. Los MP4 de
 * tests/fixtures/sitio-web/videos los generó ffmpeg (testsrc2 + tono, 1280×720, 1,5 s):
 *   con-audio-gps  H.264 + AAC, con GPS, título y fecha (moov al final, como sale de un teléfono)
 *   faststart      lo mismo con el moov adelante
 *   chico          640×360, sin audio
 *   hevc           H.265 (lo que graba un iPhone en «Alta eficiencia»)
 *   fragmentado    MP4 fragmentado (moof), como el de una grabación de pantalla
 *   vertical       chico.mp4 con giro de 90° en la matriz (así guarda el teléfono un video de pie)
 *   girado-45      chico.mp4 con un giro de 45° (no se acepta)
 * La comprobación con ffmpeg (que el limpio decodifica y sus cuadros son idénticos) se hizo a mano al escribirlo.
 */
const fs = require('fs');
const path = require('path');
const mp4 = require('../src/utils/mp4Limpio');

const V = (f) => fs.readFileSync(path.join(__dirname, 'fixtures/sitio-web/videos', `${f}.mp4`));

describe('analizar', () => {
    test('H.264 con audio: medidas y duración', () => {
        expect(mp4.analizar(V('con-audio-gps'))).toEqual({ ancho: 1280, alto: 720, duracionMs: 1500, codec: 'avc1' });
        expect(mp4.analizar(V('chico'))).toMatchObject({ ancho: 640, alto: 360, duracionMs: 1000 });
    });
    test.each([
        ['hevc', 'SITIO_WEB_VIDEO_HEVC'],
        ['fragmentado', 'SITIO_WEB_VIDEO_FRAGMENTADO'],
    ])('%s → %s', (f, code) => {
        expect(() => mp4.analizar(V(f))).toThrow(expect.objectContaining({ code, status: 400 }));
    });
    test('video de pie: medidas como se ve (giro de 90° en tkhd), y limpiar conserva el giro', () => {
        expect(mp4.analizar(V('vertical'))).toMatchObject({ ancho: 360, alto: 640 });
        expect(mp4.analizar(mp4.limpiar(V('vertical')))).toMatchObject({ ancho: 360, alto: 640 });
        expect(() => mp4.analizar(V('girado-45'))).toThrow(expect.objectContaining({ code: 'SITIO_WEB_VIDEO_GIRO' }));
    });
    test('lo que no es MP4 o viene cortado', () => {
        expect(() => mp4.analizar(Buffer.from('no soy un video, soy un texto largo'))).toThrow(expect.objectContaining({ code: 'SITIO_WEB_VIDEO_NO_MP4' }));
        const b = V('con-audio-gps');
        expect(() => mp4.analizar(b.subarray(0, b.length - 5000))).toThrow(expect.objectContaining({ code: 'SITIO_WEB_VIDEO_ROTO' }));
        expect(() => mp4.analizar(Buffer.alloc(4))).toThrow(expect.objectContaining({ code: 'SITIO_WEB_VIDEO_NO_MP4' }));
    });
});

describe('limpiar', () => {
    test.each(['con-audio-gps', 'faststart'])('%s: queda solo la imagen, sin udta/meta, moov adelante', (f) => {
        const orig = V(f);
        expect(mp4.inventario(orig).pistas).toEqual(['vide', 'soun']);
        expect(mp4.inventario(orig).metas).toContain('/moov/udta');
        const l = mp4.limpiar(orig);
        expect(mp4.inventario(l)).toEqual({ superiores: ['ftyp', 'moov', 'mdat'], pistas: ['vide'], metas: [] });
        expect(mp4.analizar(l)).toEqual(mp4.analizar(orig));
        const texto = l.toString('latin1');
        for (const rastro of ['+33.4489-070.6693', 'Faena Gorbea', 'Lavf', 'SoundHandler']) expect(texto).not.toContain(rastro);
    });

    test('los bytes del audio quedan en cero y los de la imagen intactos (en su nueva posición)', () => {
        const orig = V('con-audio-gps');
        const l = mp4.limpiar(orig);
        const { cajas } = mp4._h;
        const mdatO = cajas(orig).find(c => c.tipo === 'mdat');
        const mdatL = cajas(l).find(c => c.tipo === 'mdat');
        const dO = orig.subarray(mdatO.ini + mdatO.cab, mdatO.fin);
        const dL = l.subarray(mdatL.ini + mdatL.cab, mdatL.fin);
        expect(dL.length).toBe(dO.length);
        const audio = mp4._h.rangosPorPista(orig).soun;
        const enAudio = new Uint8Array(dO.length);
        let bytesAudio = 0;
        for (const [a, b] of audio) {
            enAudio.fill(1, a - (mdatO.ini + mdatO.cab), b - (mdatO.ini + mdatO.cab));
            bytesAudio += b - a;
        }
        expect(bytesAudio).toBeGreaterThan(1000);
        let distintos = 0;
        for (let i = 0; i < dO.length; i++) {
            if (enAudio[i]) expect(dL[i]).toBe(0);
            else if (dL[i] !== dO[i]) distintos++;
        }
        expect(distintos).toBe(0);
    });

    test('limpiar dos veces da lo mismo (el hash nombra el archivo publicado)', () => {
        const l = mp4.limpiar(V('con-audio-gps'));
        expect(mp4.limpiar(l).equals(l)).toBe(true);
    });

    test('fechas de creación en cero', () => {
        const l = mp4.limpiar(V('con-audio-gps'));
        const { cajas } = mp4._h;
        const moov = cajas(l).find(c => c.tipo === 'moov');
        const mvhd = cajas(l, moov.ini + moov.cab, moov.fin).find(c => c.tipo === 'mvhd');
        expect(l.readUInt32BE(mvhd.ini + mvhd.cab + 4)).toBe(0);
        expect(l.readUInt32BE(mvhd.ini + mvhd.cab + 8)).toBe(0);
    });
});
