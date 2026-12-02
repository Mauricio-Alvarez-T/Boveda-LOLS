/**
 * Guía para permitir los avisos según el equipo (Marcos 2026-12-02). Caso de origen: Daphne con Bóveda instalada como
 * app en el Mac, y la franja le pedía el candado de la dirección, que en la ventana de la app no existe.
 */
import { GUIAS_A_ELEGIR, claveGuia, detectarEquipo, guiaDe, type ClaveGuia } from './guiaAvisos';

const UA = {
    macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36',
    macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
    androidChrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    androidSamsung: 'Mozilla/5.0 (Linux; Android 13; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
    winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36',
    winEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    winFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
};
const guiaPara = (ua: string, instalada = false, maxTouchPoints = 0): ClaveGuia => claveGuia(detectarEquipo({ ua, instalada, maxTouchPoints }));

describe('qué equipo es', () => {
    test('Mac: Chrome, app de Chrome (el caso de Daphne), Safari y app de Safari en el Dock', () => {
        expect(detectarEquipo({ ua: UA.macChrome, instalada: false })).toEqual({ sistema: 'mac', navegador: 'chrome', app: false });
        expect(guiaPara(UA.macChrome)).toBe('mac_chrome');
        expect(guiaPara(UA.macChrome, true)).toBe('mac_chrome_app');
        expect(guiaPara(UA.macSafari)).toBe('mac_safari');
        expect(guiaPara(UA.macSafari, true)).toBe('mac_safari_app');
    });

    test('iPhone (Safari o Chrome) y iPad que se presenta como Mac', () => {
        expect(guiaPara(UA.iphoneSafari)).toBe('iphone_instalar');
        expect(guiaPara(UA.iphoneChrome)).toBe('iphone_instalar');
        expect(guiaPara(UA.iphoneSafari, true)).toBe('iphone_app');
        expect(detectarEquipo({ ua: UA.iphoneChrome, instalada: false }).navegador).toBe('chrome');
        // iPad con iPadOS: dice «Macintosh», pero tiene pantalla táctil.
        expect(guiaPara(UA.macSafari, false, 5)).toBe('iphone_instalar');
    });

    test('Android: Chrome o Bóveda instalada; otro navegador → guía general', () => {
        expect(guiaPara(UA.androidChrome)).toBe('android_chrome');
        expect(guiaPara(UA.androidChrome, true)).toBe('android_app');
        expect(guiaPara(UA.androidSamsung)).toBe('otro');
    });

    test('Windows: Chrome, app de Chrome, Edge (mismos pasos con su nombre); Firefox → guía general', () => {
        expect(guiaPara(UA.winChrome)).toBe('windows_chrome');
        expect(guiaPara(UA.winChrome, true)).toBe('windows_chrome_app');
        expect(detectarEquipo({ ua: UA.winEdge, instalada: false }).navegador).toBe('edge');
        expect(guiaPara(UA.winEdge)).toBe('windows_chrome');
        expect(guiaDe('windows_chrome', 'edge').equipo).toBe('Windows · Microsoft Edge');
        expect(guiaPara(UA.winFirefox)).toBe('otro');
    });
});

describe('los pasos', () => {
    const todas: ClaveGuia[] = [...GUIAS_A_ELEGIR.map(g => g.clave), 'otro'];

    test('todas las guías tienen pasos y terminan apretando «Activar avisos» (desbloquear no basta)', () => {
        for (const c of todas) {
            const g = guiaDe(c);
            expect(g.pasos.length).toBeGreaterThanOrEqual(3);
            expect(g.pasos[g.pasos.length - 1]).toMatch(/«Activar avisos»/);
        }
    });

    test('con Bóveda instalada nunca se pide el candado de la dirección DENTRO de la app (lo que le pasó a Daphne)', () => {
        for (const c of ['iphone_app', 'android_app', 'mac_safari_app'] as ClaveGuia[]) {
            expect(guiaDe(c).pasos.join(' ')).not.toMatch(/dirección/);
        }
        for (const c of ['mac_chrome_app', 'windows_chrome_app'] as ClaveGuia[]) {
            // Se hace desde el navegador normal, que sí tiene dirección; la app comparte el permiso.
            expect(guiaDe(c).pasos[0]).toMatch(/normal \(no la app de Bóveda\)/);
        }
    });

    test('los computadores y celulares dicen dónde está el permiso del sistema por si igual no llegan', () => {
        expect(guiaDe('mac_chrome_app').siAunNo).toMatch(/Configuración del Sistema.*Notificaciones.*Bóveda LOLS/);
        expect(guiaDe('windows_chrome').siAunNo).toMatch(/Sistema.*Notificaciones.*Google Chrome/);
        expect(guiaDe('android_app').siAunNo).toMatch(/Aplicaciones/);
        expect(guiaDe('iphone_app').pasos.join(' ')).toMatch(/Ajustes.*Notificaciones.*Bóveda LOLS/);
    });

    test('sin el símbolo de la manzana (en Windows y Android sale como un cuadrado)', () => {
        for (const c of todas) {
            const g = guiaDe(c);
            expect([...g.pasos, g.siAunNo ?? ''].join(' ')).not.toMatch(//);
        }
    });
});
