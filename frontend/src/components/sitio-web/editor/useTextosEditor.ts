import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../../services/api';
import { codigoError, mensajeError } from '../sitioWebConfig';
import { campoDePuntero, camposDe, cambiosEntre, escribir, paraPuente, type CampoTexto, type EsquemaJson, type Valor } from '../textos/reglasTextos';
import type { TextoParaPuente } from './protocolo';

type Documento = { clave: string; titulo: string; borrador: Record<string, unknown>; updated_at: string | null };
type Respuesta = { esquema: { documentos: Record<string, EsquemaJson> } | null; documentos: Documento[] };

/**
 * Los textos del sitio dentro del editor visual (etapa B, mig 166): lo guardado (GET /documentos), el borrador que se
 * escribe en el sitio o en el panel, lo que el puente necesita para editarlos en el lugar y Guardar (PUT por documento,
 * solo los campos cambiados). No entran al deshacer de las obras: en el sitio, cada campo tiene el suyo.
 */
export function useTextosEditor({ editar, administrar }: { editar: boolean; administrar: boolean }) {
    const [datos, setDatos] = useState<Respuesta | null>(null);
    const [borradores, setBorradores] = useState<Record<string, Record<string, unknown>>>({});
    // Sube cada vez que el borrador vuelve a lo guardado (cargar, descartar): el editor se lo manda al sitio.
    const [version, setVersion] = useState(0);
    const borradoresRef = useRef(borradores);
    borradoresRef.current = borradores;

    const cargar = useCallback(async () => {
        try {
            const r = await api.get<{ data: Respuesta }>('/sitio-web/documentos');
            setDatos(r.data.data);
            setBorradores(Object.fromEntries(r.data.data.documentos.map(d => [d.clave, d.borrador])));
            setVersion(v => v + 1);
        } catch (e) {
            // Sin la mig 166 o sin textos importados, el editor sigue con las obras.
            if (codigoError(e) !== 'SITIO_WEB_SIN_MIGRAR') setDatos({ esquema: null, documentos: [] });
        }
    }, []);
    useEffect(() => { void cargar(); }, [cargar]);

    const campos = useMemo(() => {
        const m: Record<string, CampoTexto[]> = {};
        for (const d of datos?.documentos ?? []) {
            const s = datos?.esquema?.documentos[d.clave];
            if (s) m[d.clave] = camposDe(s);
        }
        return m;
    }, [datos]);

    const cambiosDe = useCallback((clave: string, b = borradoresRef.current) => {
        const d = datos?.documentos.find(x => x.clave === clave);
        return d && campos[clave] ? cambiosEntre(d.borrador, b[clave], campos[clave]) : [];
    }, [datos, campos]);
    const pendientes = Object.keys(campos).reduce((n, k) => n + cambiosDe(k, borradores).length, 0);

    /** Lo que se le manda al puente (`msgTextos`). */
    const paraElPuente = useCallback((): Record<string, TextoParaPuente> => Object.fromEntries(
        Object.entries(campos).map(([k, c]) => [k, paraPuente(c, borradoresRef.current[k] ?? {}, { editar, administrar })]),
    ), [campos, editar, administrar]);

    /** Un campo, desde el sitio o el panel. Solo campos que el contrato declara y que esta persona puede cambiar. */
    const cambiar = useCallback((clave: string, puntero: string, valor: Valor): boolean => {
        // El campo mismo o un ítem de una lista (`…/items/2`, lo que escribe el sitio en el lugar).
        const c = campoDePuntero(campos[clave] ?? [], puntero)?.campo;
        if (!c || !editar || (c.admin && !administrar)) return false;
        setBorradores(b => ({ ...b, [clave]: escribir(b[clave] ?? {}, puntero, valor) }));
        return true;
    }, [campos, editar, administrar]);

    const descartar = useCallback(() => {
        setBorradores(Object.fromEntries((datos?.documentos ?? []).map(d => [d.clave, d.borrador])));
        setVersion(v => v + 1);
    }, [datos]);

    /** Guarda cada documento con cambios. Devuelve los errores (texto), vacío si todo salió bien. */
    const guardar = useCallback(async (): Promise<string[]> => {
        const errores: string[] = [];
        for (const d of datos?.documentos ?? []) {
            const cambios = cambiosDe(d.clave);
            if (!cambios.length) continue;
            try {
                await api.put(`/sitio-web/documentos/${d.clave}`, { updated_at: d.updated_at, cambios });
            } catch (e) {
                errores.push(`«${d.titulo}»: ${mensajeError(e, 'no se pudo guardar.')}`);
            }
        }
        await cargar();
        return errores;
    }, [datos, cambiosDe, cargar]);

    const titulo = (clave: string) => datos?.documentos.find(d => d.clave === clave)?.titulo ?? clave;
    return { listo: !!datos, version, campos, borradores, pendientes, paraElPuente, cambiar, descartar, guardar, cargar, titulo, cambiosDe };
}

export type TextosEditor = ReturnType<typeof useTextosEditor>;
