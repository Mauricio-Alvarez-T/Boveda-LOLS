import { useCallback, useEffect, useState } from 'react';
import api from '../../../services/api';
import { codigoError } from '../sitioWebConfig';
import type { MedioSitio } from '../tipos';

/**
 * Las fotos del sitio (bloque 3a, mig 169): todas las filas de `sitio_medios`, de todos los lugares. Sin la migración
 * la lista queda vacía (el sitio sigue con sus imágenes de muestra) y `sinMigrar` lo dice.
 */
export function useMediosSitio() {
    const [medios, setMedios] = useState<MedioSitio[]>([]);
    const [sinMigrar, setSinMigrar] = useState(false);
    const [version, setVersion] = useState(0);
    const recargar = useCallback(async () => {
        try {
            const r = await api.get<{ data: MedioSitio[] }>('/sitio-web/medios');
            setMedios(r.data.data);
            setSinMigrar(false);
        } catch (e) {
            if (codigoError(e) === 'SITIO_WEB_SIN_MIGRAR') setSinMigrar(true);
        } finally {
            setVersion(v => v + 1);
        }
    }, []);
    useEffect(() => { void recargar(); }, [recargar]);
    /** Las de un lugar, la más nueva primero (así llegan del servidor). */
    const de = useCallback((documento: string, campo: string) => medios.filter(m => m.documento === documento && m.campo === campo), [medios]);
    return { medios, de, recargar, sinMigrar, version };
}
export type MediosSitio = ReturnType<typeof useMediosSitio>;
