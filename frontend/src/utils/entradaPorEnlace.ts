/**
 * Entrada por el enlace de un WhatsApp (`…&enlace=1`, ver enlace-solicitud.routes.js). Si la sesión venció, el inicio de
 * sesión llevaba siempre al Inicio y se perdía la solicitud: aquí se recuerda a dónde iba, y Login vuelve ahí.
 * Solo con esa marca y por 15 minutos: entrar de la forma normal sigue llevando al Inicio.
 */
const CLAVE = 'sgdl_entrada_enlace';
const VIGENCIA_MS = 15 * 60 * 1000;

/** Al cargar la app: guarda el destino y quita la marca de la dirección (con F5 no se vuelve a guardar). */
export function recordarEntrada(): void {
    const url = new URL(window.location.href);
    if (url.searchParams.get('enlace') !== '1') return;
    url.searchParams.delete('enlace');
    const ruta = url.pathname + url.search;
    window.history.replaceState(window.history.state, '', ruta);
    try { sessionStorage.setItem(CLAVE, JSON.stringify({ ruta, ts: Date.now() })); } catch { /* sin sessionStorage: al Inicio */ }
}

/** Destino pendiente, una sola vez. Solo rutas de Inventario de esta misma app. */
export function tomarEntrada(ahora = Date.now()): string | null {
    try {
        const guardado = sessionStorage.getItem(CLAVE);
        sessionStorage.removeItem(CLAVE);
        const { ruta, ts } = JSON.parse(guardado || '{}');
        return typeof ruta === 'string' && ruta.startsWith('/inventario?') && ahora - ts < VIGENCIA_MS ? ruta : null;
    } catch { return null; }
}
