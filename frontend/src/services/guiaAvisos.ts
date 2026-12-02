/**
 * Guía paso a paso para permitir los avisos de Bóveda, según el equipo de cada persona (Marcos 2026-12-02: «estamos
 * utilizando celulares iPhone y Android, computadoras Mac y Windows, y Safari y Chrome… en base a lo que cada uno
 * utilice le haga una guía paso a paso por si esto vuelve a suceder»). Caso que lo originó: Daphne usa Bóveda
 * INSTALADA como app en su Mac; la franja le decía «haga clic en el ícono a la izquierda de la dirección», y en la
 * ventana de la app no hay dirección.
 *
 * Lógica pura (jest en node): `detectarEquipo` reconoce el equipo con datos que se le pasan (navegador, toques,
 * instalada) y `guiaDe` da los pasos. Los textos son DATO: si un menú cambia de nombre, se corrige acá.
 * Los nombres de menú van con su alternativa común («Configuración (o Ajustes)») porque cambian con la versión.
 *
 * Después de desbloquear, Bóveda queda «sin activar» (permiso sí, suscripción no): al recargar, la franja cambia a
 * «Activar avisos» y hay que apretarlo. Por eso todas las guías terminan ahí.
 */

export type SistemaEquipo = 'iphone' | 'android' | 'mac' | 'windows' | 'otro';
export type NavegadorEquipo = 'safari' | 'chrome' | 'edge' | 'otro';

export interface Equipo {
    sistema: SistemaEquipo;
    navegador: NavegadorEquipo;
    /** Bóveda abierta como app instalada (ícono propio / ventana sin dirección), no en una pestaña. */
    app: boolean;
}

export type ClaveGuia =
    | 'iphone_app' | 'iphone_instalar'
    | 'android_app' | 'android_chrome'
    | 'mac_chrome' | 'mac_chrome_app' | 'mac_safari' | 'mac_safari_app'
    | 'windows_chrome' | 'windows_chrome_app'
    | 'otro';

export interface Guia {
    clave: ClaveGuia;
    /** Cómo se llama el equipo en pantalla («Mac · app de Chrome»). */
    equipo: string;
    pasos: string[];
    /** Si después de los pasos igual no llegan: el permiso del sistema (celular o computador). */
    siAunNo?: string;
}

/** Lo que el navegador dice de sí mismo. `maxTouchPoints` distingue un iPad (que se presenta como Mac). */
export function detectarEquipo(o: { ua: string; maxTouchPoints?: number; instalada: boolean }): Equipo {
    const ua = o.ua || '';
    const toques = o.maxTouchPoints ?? 0;
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && toques > 1);
    const sistema: SistemaEquipo = ios ? 'iphone'
        : /Android/.test(ua) ? 'android'
            : /Windows/.test(ua) ? 'windows'
                : /Macintosh|Mac OS X/.test(ua) ? 'mac'
                    : 'otro';
    const navegador: NavegadorEquipo = /Edg(e|A|iOS)?\//.test(ua) ? 'edge'
        : /CriOS|Chrome\/|Chromium/.test(ua) && !/SamsungBrowser|OPR\//.test(ua) ? 'chrome'
            : /Safari\//.test(ua) && /Version\//.test(ua) && !/FxiOS|Firefox|SamsungBrowser/.test(ua) ? 'safari'
                : 'otro';
    return { sistema, navegador, app: o.instalada };
}

/** Qué guía le toca a ese equipo. */
export function claveGuia(e: Equipo): ClaveGuia {
    switch (e.sistema) {
        // En el iPhone los avisos web solo existen con Bóveda en la pantalla de inicio (da igual el navegador).
        case 'iphone': return e.app ? 'iphone_app' : 'iphone_instalar';
        case 'android':
            if (e.app) return 'android_app';
            return e.navegador === 'otro' ? 'otro' : 'android_chrome';
        case 'mac':
            if (e.navegador === 'safari') return e.app ? 'mac_safari_app' : 'mac_safari';
            if (e.navegador === 'otro') return 'otro';
            return e.app ? 'mac_chrome_app' : 'mac_chrome';
        case 'windows':
            if (e.navegador === 'otro') return 'otro';
            return e.app ? 'windows_chrome_app' : 'windows_chrome';
        default: return 'otro';
    }
}

const RECARGAR_Y_ACTIVAR = 'Vuelva a cargar Bóveda y, en la franja amarilla de arriba, apriete «Activar avisos» → «Permitir».';

/** Nombre del navegador tipo Chrome para los textos (Edge tiene los mismos pasos con otro nombre). */
const nombreNavegador = (n: NavegadorEquipo) => (n === 'edge' ? 'Microsoft Edge' : 'Google Chrome');

/** Los pasos de una guía. `navegador` solo cambia el nombre en las guías de Chrome (Chrome o Edge). */
export function guiaDe(clave: ClaveGuia, navegador: NavegadorEquipo = 'chrome', sitio = 'boveda.lols.cl'): Guia {
    const nav = nombreNavegador(navegador);
    const corto = navegador === 'edge' ? 'Edge' : 'Chrome';
    switch (clave) {
        case 'iphone_app': return {
            clave, equipo: 'iPhone · Bóveda en la pantalla de inicio',
            pasos: [
                'Abra la app «Ajustes» (Configuración) del iPhone: el ícono gris con engranajes.',
                'Toque «Notificaciones».',
                'Busque «Bóveda LOLS» en la lista y tóquela.',
                'Active «Permitir notificaciones».',
                'Cierre Bóveda (deslice hacia arriba desde abajo) y ábrala otra vez desde su ícono.',
                'Si aparece la franja amarilla, toque «Activar avisos» → «Permitir».',
            ],
            siAunNo: 'Si «Bóveda LOLS» no aparece en Notificaciones: abra Bóveda desde su ícono de la pantalla de inicio (no desde Safari) y toque «Activar avisos». Se necesita iOS 16.4 o más nuevo (Ajustes → General → Información).',
        };
        case 'iphone_instalar': return {
            clave, equipo: 'iPhone · Bóveda abierta en el navegador',
            pasos: [
                'En el iPhone, los avisos solo llegan si Bóveda está en la pantalla de inicio. Abra ' + sitio + ' en Safari (o en Chrome).',
                'Toque el botón «Compartir»: el cuadro con una flecha hacia arriba (en Safari, abajo; en Chrome, arriba a la derecha, junto a la dirección).',
                'Baje y toque «Agregar a inicio» (o «Agregar a pantalla de inicio») y después «Agregar».',
                'Cierre el navegador y abra Bóveda desde el nuevo ícono de la pantalla de inicio. Entre con su usuario.',
                'Toque «Activar avisos» en la franja amarilla → «Permitir».',
            ],
            siAunNo: 'Si no aparece «Agregar a inicio», actualice el iPhone (Ajustes → General → Actualización de software): se necesita iOS 16.4 o más nuevo.',
        };
        case 'android_app': return {
            clave, equipo: 'Android · Bóveda instalada (ícono propio)',
            pasos: [
                'En la pantalla de inicio, mantenga presionado el ícono de Bóveda hasta que salga un menú.',
                'Toque «Información de la app» (o la «i» dentro de un círculo).',
                'Toque «Notificaciones».',
                'Active «Permitir notificaciones» (o «Mostrar notificaciones»).',
                'Abra Bóveda de nuevo. ' + RECARGAR_Y_ACTIVAR,
            ],
            siAunNo: 'Ajustes del teléfono → Aplicaciones → Chrome → Notificaciones → actívelas. Revise también que el modo «No molestar» esté apagado.',
        };
        case 'android_chrome': return {
            clave, equipo: `Android · ${corto}`,
            pasos: [
                `En ${corto}, con ${sitio} abierto, toque el ícono que está a la izquierda de la dirección (un candado o unos ajustes).`,
                'Toque «Permisos» y después «Notificaciones» (en algunos teléfonos aparece «Notificaciones» directo).',
                'Elija «Permitir».',
                RECARGAR_Y_ACTIVAR,
            ],
            siAunNo: `Ajustes del teléfono → Aplicaciones → ${corto} → Notificaciones → actívelas. Revise también que «No molestar» esté apagado.`,
        };
        case 'mac_chrome': return {
            clave, equipo: `Mac · ${nav}`,
            pasos: [
                `En ${corto}, haga clic en el ícono que está a la izquierda de la dirección ${sitio} (un candado o unos ajustes).`,
                'En «Notificaciones», elija «Permitir» (si no aparece, entre a «Configuración del sitio» y cámbielo ahí).',
                `${RECARGAR_Y_ACTIVAR.replace('Vuelva a cargar Bóveda', 'Vuelva a cargar Bóveda (Cmd + R)')}`,
            ],
            siAunNo: `Puede ser el Mac: menú de la manzana (arriba a la izquierda) → «Configuración del Sistema» (o «Preferencias del Sistema») → «Notificaciones» → «${nav}» → active «Permitir notificaciones». Revise también que «No molestar» o «Concentración» esté apagado.`,
        };
        case 'mac_chrome_app': return {
            clave, equipo: `Mac · Bóveda instalada como app de ${corto}`,
            pasos: [
                `La ventana de la app no tiene dirección, así que se hace desde ${corto}: abra ${nav} normal (no la app de Bóveda) y entre a ${sitio}.`,
                'Haga clic en el ícono que está a la izquierda de la dirección (un candado o unos ajustes).',
                'En «Notificaciones», elija «Permitir». La app de Bóveda usa el mismo permiso.',
                `Vuelva a la app de Bóveda y recárguela (Cmd + R). En la franja amarilla, apriete «Activar avisos» → «Permitir».`,
            ],
            siAunNo: `Puede ser el Mac: menú de la manzana (arriba a la izquierda) → «Configuración del Sistema» (o «Preferencias del Sistema») → «Notificaciones» → active «Permitir notificaciones» en «${nav}» y, si aparece en la lista, también en «Bóveda LOLS». Revise que «No molestar» o «Concentración» esté apagado.`,
        };
        case 'mac_safari': return {
            clave, equipo: 'Mac · Safari',
            pasos: [
                'En el menú de arriba, haga clic en «Safari» → «Configuración…» (o «Ajustes…» / «Preferencias…»).',
                'Entre a la pestaña «Sitios web» y, en la lista de la izquierda, elija «Notificaciones».',
                `Busque ${sitio} y cámbielo a «Permitir».`,
                RECARGAR_Y_ACTIVAR.replace('Vuelva a cargar Bóveda', 'Cierre esa ventana, vuelva a cargar Bóveda (Cmd + R)'),
            ],
            siAunNo: 'Puede ser el Mac: menú de la manzana (arriba a la izquierda) → «Configuración del Sistema» → «Notificaciones» → «Safari» → active «Permitir notificaciones». Revise que «No molestar» o «Concentración» esté apagado.',
        };
        case 'mac_safari_app': return {
            clave, equipo: 'Mac · Bóveda en el Dock (app de Safari)',
            pasos: [
                'Haga clic en el menú de la manzana (arriba a la izquierda) → «Configuración del Sistema».',
                'Entre a «Notificaciones».',
                'Busque «Bóveda LOLS» en la lista y active «Permitir notificaciones».',
                'Cierre la app de Bóveda (Cmd + Q) y ábrala otra vez desde el Dock. Si aparece la franja amarilla, apriete «Activar avisos» → «Permitir».',
            ],
            siAunNo: 'Revise también que «No molestar» o «Concentración» esté apagado.',
        };
        case 'windows_chrome': return {
            clave, equipo: `Windows · ${nav}`,
            pasos: [
                `En ${corto}, haga clic en el ícono que está a la izquierda de la dirección ${sitio} (un candado o unos ajustes).`,
                'En «Notificaciones», elija «Permitir» (si no aparece, entre a «Configuración del sitio» o «Permisos de este sitio» y cámbielo ahí).',
                RECARGAR_Y_ACTIVAR.replace('Vuelva a cargar Bóveda', 'Vuelva a cargar Bóveda (F5)'),
            ],
            siAunNo: `Puede ser Windows: botón Inicio → «Configuración» → «Sistema» → «Notificaciones» → active «${nav}». Revise también que «No molestar» (o «Asistente de concentración») esté apagado.`,
        };
        case 'windows_chrome_app': return {
            clave, equipo: `Windows · Bóveda instalada como app de ${corto}`,
            pasos: [
                `La ventana de la app no tiene dirección, así que se hace desde ${corto}: abra ${nav} normal (no la app de Bóveda) y entre a ${sitio}.`,
                'Haga clic en el ícono que está a la izquierda de la dirección (un candado o unos ajustes).',
                'En «Notificaciones», elija «Permitir». La app de Bóveda usa el mismo permiso.',
                'Vuelva a la app de Bóveda y recárguela (F5). En la franja amarilla, apriete «Activar avisos» → «Permitir».',
            ],
            siAunNo: `Puede ser Windows: Inicio → «Configuración» → «Sistema» → «Notificaciones» → active «${nav}» y, si aparece, «Bóveda LOLS». Revise que «No molestar» esté apagado.`,
        };
        default: return {
            clave: 'otro', equipo: 'Otro navegador',
            pasos: [
                'Los avisos de Bóveda funcionan con Google Chrome (computador y Android) y con Safari (Mac y iPhone). Abra ' + sitio + ' en uno de ellos.',
                'Busque los permisos del sitio (normalmente, el ícono a la izquierda de la dirección) → «Notificaciones» → «Permitir».',
                RECARGAR_Y_ACTIVAR,
            ],
        };
    }
}

/** Las guías que se pueden elegir a mano («¿Es otro equipo?»), en este orden. */
export const GUIAS_A_ELEGIR: { clave: ClaveGuia; corto: string }[] = [
    { clave: 'iphone_app', corto: 'iPhone (ícono en inicio)' },
    { clave: 'iphone_instalar', corto: 'iPhone (en el navegador)' },
    { clave: 'android_app', corto: 'Android (ícono propio)' },
    { clave: 'android_chrome', corto: 'Android · Chrome' },
    { clave: 'mac_chrome', corto: 'Mac · Chrome' },
    { clave: 'mac_chrome_app', corto: 'Mac · app de Chrome' },
    { clave: 'mac_safari', corto: 'Mac · Safari' },
    { clave: 'mac_safari_app', corto: 'Mac · app en el Dock' },
    { clave: 'windows_chrome', corto: 'Windows · Chrome' },
    { clave: 'windows_chrome_app', corto: 'Windows · app de Chrome' },
];

/** El equipo desde el que se está mirando (navegador real). */
export function equipoActual(): Equipo {
    const instalada = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches
        || window.matchMedia?.('(display-mode: window-controls-overlay)').matches
        || (navigator as Navigator & { standalone?: boolean }).standalone === true);
    return detectarEquipo({
        ua: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
        instalada: !!instalada,
    });
}
