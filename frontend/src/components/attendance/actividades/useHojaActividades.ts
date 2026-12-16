import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { alAbrir, alEntrar, leerPasos, PARAMS_HOJA, vistaDeParams, type PasosHoja, type VistaHoja } from './pasosHoja';

export interface NavegacionHoja {
    vista: VistaHoja;
    abrir: () => void;
    /** Vuelve a pasar lista desde cualquier pantalla de la hoja. */
    cerrar: () => void;
    /** De una lista (o lista nueva) a las listas del mes. */
    volverAListas: () => void;
    abrirLista: (id: number) => void;
    abrirNueva: () => void;
    /** Tras crear una lista: la abre en el lugar de «lista nueva» (Atrás va a las listas, no al formulario vacío). */
    verCreada: (id: number) => void;
}

/** Navegación de la hoja de Actividades del celular; las reglas están en `pasosHoja.ts`. */
export function useHojaActividades(): NavegacionHoja {
    const [params, setParams] = useSearchParams();
    const location = useLocation();
    const navigate = useNavigate();
    const vista = useMemo(() => vistaDeParams(params), [params]);
    const pasos = useMemo(() => leerPasos(location.state), [location.state]);

    const ir = useCallback((extra: Record<string, string>, estado: PasosHoja | null, replace: boolean) => {
        const next = new URLSearchParams(params);
        PARAMS_HOJA.forEach(p => next.delete(p));
        Object.entries(extra).forEach(([k, v]) => next.set(k, v));
        setParams(next, { replace, state: estado ? { hoja: estado } : null });
    }, [params, setParams]);

    return useMemo(() => ({
        vista,
        abrir: () => {
            // Doble toque en «Actividades»: la dirección ya cambió aunque la pantalla todavía no. Abrirla dos veces
            // obligaría a tocar la flecha dos veces para volver.
            if (new URLSearchParams(window.location.search).get('tab') === 'actividades') return;
            ir({ tab: 'actividades' }, alAbrir(), false);
        },
        cerrar: () => {
            if (pasos.aPasarLista) navigate(-pasos.aPasarLista);
            else ir({ tab: 'diaria' }, null, true);
        },
        volverAListas: () => {
            if (pasos.aListas) navigate(-1);
            else ir({ tab: 'actividades' }, pasos, true);
        },
        abrirLista: id => ir({ tab: 'actividades', actividadId: String(id) }, alEntrar(pasos), false),
        abrirNueva: () => ir({ tab: 'actividades', nueva: '1' }, alEntrar(pasos), false),
        verCreada: id => ir({ tab: 'actividades', actividadId: String(id) }, pasos, true),
    }), [vista, pasos, ir, navigate]);
}
