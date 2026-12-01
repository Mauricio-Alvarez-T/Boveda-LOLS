/** Carga con caché por URL+params, sin carreras (solo vale la última respuesta) y mensaje de error por estado HTTP. */
import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../../services/api';

const MENSAJES: Record<number, string> = { 403: 'Tu sesión no tiene este permiso. Si te lo acaban de dar, cierra sesión y vuelve a entrar.' };

export function useCarga<T>(url: string | null, params: Record<string, string | undefined> = {}, opts: { onOk?: (d: T) => void; onError?: () => void; mensajes?: Record<number, string> } = {}) {
    const clave = url ? `${url}?${JSON.stringify(params)}` : null;
    const [cache, setCache] = useState<Record<string, T>>({});
    const [falla, setFalla] = useState<{ clave: string; msg: string } | null>(null);
    const [intento, setIntento] = useState(0);
    const pedido = useRef(0);
    const pedidas = useRef(new Set<string>());
    const opciones = useRef(opts);
    useEffect(() => { opciones.current = opts; });
    useEffect(() => {
        if (!url || !clave || pedidas.current.has(clave)) return;
        pedidas.current.add(clave);
        const id = ++pedido.current;
        api.get<{ data: T }>(url, { params: JSON.parse(clave.slice(url.length + 1)) }).then(r => {
            setCache(c => ({ ...c, [clave]: r.data.data }));
            if (id === pedido.current) opciones.current.onOk?.(r.data.data);
        }, (e: { response?: { status?: number } }) => {
            pedidas.current.delete(clave);
            if (id !== pedido.current) return;
            opciones.current.onError?.();
            setFalla({ clave, msg: { ...MENSAJES, ...opciones.current.mensajes }[e?.response?.status ?? 0] ?? 'No se pudo cargar. Revisa tu conexión e inténtalo otra vez.' });
        });
    }, [url, clave, intento]);
    const reintentar = useCallback(() => { setFalla(null); setIntento(i => i + 1); }, []);
    const data = clave ? cache[clave] : undefined;
    const error = falla && falla.clave === clave ? falla.msg : null;
    return { data, error, cargando: !!clave && data === undefined && !error, reintentar };
}
