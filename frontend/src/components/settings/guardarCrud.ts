import { toast } from 'sonner';
import api from '../../services/api';

/**
 * Guarda una entidad de un catálogo: PUT a `endpoint/id` si ya existe, POST a `endpoint` si es nueva. Avisa con un
 * toast y, si sale bien, llama `onSuccess`. `textos` = [actualizado, creado, error por defecto] (el error del
 * backend manda si viene). Devuelve true si se guardó.
 */
export async function guardarCrud(
    endpoint: string, existente: { id: number | string } | null | undefined, payload: unknown,
    textos: [actualizado: string, creado: string, error: string], onSuccess?: () => void,
): Promise<boolean> {
    try {
        if (existente) await api.put(`${endpoint}/${existente.id}`, payload);
        else await api.post(endpoint, payload);
        toast.success(textos[existente ? 0 : 1]);
        onSuccess?.();
        return true;
    } catch (err) {
        toast.error((err as { response?: { data?: { error?: string } } }).response?.data?.error || textos[2]);
        return false;
    }
}
