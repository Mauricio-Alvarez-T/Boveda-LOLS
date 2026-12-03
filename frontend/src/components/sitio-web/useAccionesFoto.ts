import { useState } from 'react';
import { toast } from 'sonner';
import api from '../../services/api';
import { recargarPendientesSitioWeb } from '../../hooks/useSitioWebPendientes';
import { mensajeError } from './sitioWebConfig';
import type { RecursoFoto } from './useFotoUrl';
import type { FotoSitio } from './tipos';
import type { Accion } from './FotoPortada';

/** Aprobar, rechazar, borrar y confirmar una foto: los mismos pasos para `fotos` (portadas) y `medios` (bloque 3a). */
export function useAccionesFoto(recurso: RecursoFoto, onCambio: () => void, textoAprobada = 'Foto aprobada: es la portada desde la próxima publicación.') {
    const [accion, setAccion] = useState<Accion>(null);
    const [trabajando, setTrabajando] = useState(false);

    const despues = () => { setAccion(null); onCambio(); recargarPendientesSitioWeb(); };
    const ejecutar = async (fn: () => Promise<unknown>, ok: string, falla: string) => {
        setTrabajando(true);
        try {
            await fn();
            toast.success(ok);
            despues();
        } catch (e) {
            toast.error(mensajeError(e, falla));
        } finally {
            setTrabajando(false);
        }
    };
    const base = `/sitio-web/${recurso}`;
    return {
        accion, setAccion, trabajando, despues,
        aprobar: (f: FotoSitio) => ejecutar(() => api.post(`${base}/${f.id}/aprobar`), textoAprobada, f.tipo === 'video' ? 'No se pudo aprobar el video.' : 'No se pudo aprobar la foto.'),
        rechazar: (f: FotoSitio) => ejecutar(() => api.post(`${base}/${f.id}/rechazar`),
            f.tipo === 'video'
                ? (f.vigente ? 'Video rechazado: la próxima publicación lo saca del sitio.' : 'Video rechazado: no va a salir al sitio.')
                : (f.vigente ? 'Foto rechazada: la próxima publicación la saca del sitio.' : 'Foto rechazada: no va a salir al sitio.'),
            f.tipo === 'video' ? 'No se pudo rechazar el video.' : 'No se pudo rechazar la foto.'),
        borrar: (f: FotoSitio) => ejecutar(() => api.delete(`${base}/${f.id}`), f.tipo === 'video' ? 'Video borrado.' : 'Foto borrada.',
            f.tipo === 'video' ? 'No se pudo borrar el video.' : 'No se pudo borrar la foto.'),
        cambiarConfirmacion: (f: FotoSitio, v: boolean) => ejecutar(() => api.put(`${base}/${f.id}`, { sin_personas_confirmado: v }),
            v ? 'Confirmación guardada.' : 'Confirmación quitada: la foto tiene que volver a aprobarse.', 'No se pudo cambiar la confirmación.'),
    };
}
export type AccionesFoto = ReturnType<typeof useAccionesFoto>;
