/**
 * Por dónde se entra y se sale de la hoja de Actividades del celular (opción 4, Marcos 2026-12-16). Cada pantalla
 * (listas → una lista o lista nueva) es una entrada del historial, para que el «Atrás» del teléfono haga lo mismo que la
 * flecha. La flecha retrocede en el historial si sabe que se llegó desde ahí; si se entró directo por un enlace,
 * reemplaza la dirección. Lógica pura (con test): la navegación la hace `useHojaActividades`.
 */
export type VistaHoja =
    | { tipo: 'listas' }
    | { tipo: 'nueva' }
    | { tipo: 'lista'; id: number };

/** Va en el `state` de la entrada del historial. */
export interface PasosHoja {
    /** Cuántas entradas atrás está «pasar lista»; null = no se llegó desde ahí. */
    aPasarLista: number | null;
    /** La entrada anterior son las listas del mes. */
    aListas: boolean;
}

const SIN_PASOS: PasosHoja = { aPasarLista: null, aListas: false };

/** Los parámetros propios de la hoja: se van al volver a pasar lista. */
export const PARAMS_HOJA = ['actividadId', 'nueva'];

export function vistaDeParams(params: URLSearchParams): VistaHoja {
    const id = Number(params.get('actividadId'));
    if (Number.isInteger(id) && id > 0) return { tipo: 'lista', id };
    return params.get('nueva') === '1' ? { tipo: 'nueva' } : { tipo: 'listas' };
}

export const claveVista = (v: VistaHoja): string => (v.tipo === 'lista' ? `lista-${v.id}` : v.tipo);

/** Lee los pasos del `state` del historial (puede venir de otra página o de una versión anterior). */
export function leerPasos(state: unknown): PasosHoja {
    const p = (state as { hoja?: Partial<PasosHoja> } | null)?.hoja;
    if (!p) return SIN_PASOS;
    const n = p.aPasarLista;
    return { aPasarLista: typeof n === 'number' && n > 0 ? n : null, aListas: p.aListas === true };
}

/** Desde pasar lista a las listas del mes. */
export const alAbrir = (): PasosHoja => ({ aPasarLista: 1, aListas: false });

/** Desde las listas del mes a una lista o a lista nueva. */
export const alEntrar = (p: PasosHoja): PasosHoja => ({
    aPasarLista: p.aPasarLista === null ? null : p.aPasarLista + 1,
    aListas: true,
});
