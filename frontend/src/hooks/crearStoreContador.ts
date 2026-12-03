import api from '../services/api';

/**
 * Store de módulo para un contador del menú (Ideas, Errores de Soporte): UNA request compartida entre todos los que lo
 * muestran, refresco cada 5 minutos mientras haya alguien montado, y `cargar` para pedirlo de nuevo al cambiar algo.
 * Se usa con `useSyncExternalStore(store.subscribe, store.get)` y `useEffect(() => store.montar(), [])`.
 */

export const REFRESCO_MS = 5 * 60 * 1000;

export interface StoreContador<T> {
    get: () => T;
    subscribe: (cb: () => void) => () => void;
    cargar: () => Promise<void>;
    montar: () => () => void;
}

/** `leer` recibe `res.data.data` (o `undefined` si la respuesta no lo trae) y arma el estado. */
export function crearStore<T>(inicial: T, url: string, leer: (data: unknown) => T): StoreContador<T> {
    let estado = inicial;
    let enVuelo: Promise<void> | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let montados = 0;
    const subs = new Set<() => void>();
    const emitir = (n: T) => { estado = n; subs.forEach(fn => fn()); };

    const cargar = () => {
        if (enVuelo) return enVuelo;
        enVuelo = api.get<{ data: unknown }>(url)
            .then(res => emitir(leer(res.data?.data)))
            // Silencioso: un contador no es lugar para un toast.
            .catch(() => { /* se queda con el último valor */ })
            .finally(() => { enVuelo = null; });
        return enVuelo;
    };

    return {
        get: () => estado,
        subscribe: cb => { subs.add(cb); return () => { subs.delete(cb); }; },
        cargar,
        montar: () => {
            montados++;
            if (montados === 1) {
                cargar();
                timer = setInterval(cargar, REFRESCO_MS);
            }
            return () => {
                montados--;
                if (montados === 0 && timer !== null) { clearInterval(timer); timer = null; }
            };
        },
    };
}
