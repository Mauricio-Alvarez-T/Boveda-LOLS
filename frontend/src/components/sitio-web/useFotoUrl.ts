import { useEffect, useState } from 'react';
import api from '../../services/api';

/**
 * La imagen de una foto del sitio para mostrarla en la Bóveda: `GET /sitio-web/fotos/:id/archivo?ancho=` es una
 * descarga autenticada (la ruta sale de la BD), así que se baja como blob y se muestra con una URL local.
 *
 * Caché por foto y ancho, compartida por toda la pantalla: los bytes de una foto nunca cambian (una subida nueva es
 * otra fila), así que la miniatura de la lista, la portada y la vista previa no la bajan dos veces. Se guardan las
 * últimas 60; las más viejas se liberan. `activo = false` (la tarjeta todavía no se ve) no pide nada.
 */

/** `video`: el MP4 limpio de un video del sitio (bloque 6). */
export type AnchoFoto = 800 | 1600 | 'maestra' | 'video';
/** De dónde sale la foto: la portada de una obra (`fotos`) o una foto del sitio (`medios`, bloque 3a). */
export type RecursoFoto = 'fotos' | 'medios';

const MAX = 60;
const cache = new Map<string, Promise<string>>();

/**
 * Los bytes de la foto (descarga autenticada). Sin caché propia: la usan `pedir` (que guarda la URL local) y el editor
 * visual, que se los pasa al puente del sitio como ArrayBuffer transferido (`foto`, docs/editor-visual.md).
 */
export function pedirBlob(id: number, ancho: AnchoFoto, recurso: RecursoFoto = 'fotos'): Promise<Blob> {
    return api.get<Blob>(`/sitio-web/${recurso}/${id}/archivo`, { params: { ancho }, responseType: 'blob' }).then(res => res.data);
}

function pedir(id: number, ancho: AnchoFoto, recurso: RecursoFoto): Promise<string> {
    const clave = `${recurso}:${id}:${ancho}`;
    const hay = cache.get(clave);
    if (hay) {
        // Recién usada: al final de la cola.
        cache.delete(clave);
        cache.set(clave, hay);
        return hay;
    }
    const p = pedirBlob(id, ancho, recurso).then(blob => URL.createObjectURL(blob));
    p.catch(() => cache.delete(clave));
    cache.set(clave, p);
    while (cache.size > MAX) {
        const [vieja, url] = cache.entries().next().value as [string, Promise<string>];
        cache.delete(vieja);
        url.then(u => URL.revokeObjectURL(u), () => { /* nunca llegó */ });
    }
    return p;
}

export function useFotoUrl(id: number | null, ancho: AnchoFoto, activo = true, recurso: RecursoFoto = 'fotos') {
    const [estado, setEstado] = useState<{ clave: string; url: string | null; error: boolean }>({ clave: '', url: null, error: false });
    const clave = id ? `${recurso}:${id}:${ancho}` : '';

    useEffect(() => {
        if (!id || !activo) return;
        let vivo = true;
        const c = `${recurso}:${id}:${ancho}`;
        pedir(id, ancho, recurso)
            .then(url => { if (vivo) setEstado({ clave: c, url, error: false }); })
            .catch(() => { if (vivo) setEstado({ clave: c, url: null, error: true }); });
        return () => { vivo = false; };
    }, [id, ancho, activo, recurso]);

    // Lo de otra foto (cambió el id) no se muestra mientras llega la nueva.
    const propio = estado.clave === clave;
    return { url: propio ? estado.url : null, error: propio && estado.error, cargando: !!id && activo && !propio };
}
