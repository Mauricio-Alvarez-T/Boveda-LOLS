import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '../context/AuthContext';
import { crearStore } from './crearStoreContador';

/**
 * Contadores de Ideas para Bóveda, como stores de módulo (mismo diseño que
 * `useSolicitudesIngreso`): una sola request compartida entre el menú lateral,
 * el modal y la bandeja; al cambiar algo, `refetch` baja el número en todos lados.
 *
 *  · `useMisIdeasResumen`: para cualquier usuario — cuántas ideas tiene y cuántas
 *    cambiaron de estado sin que las haya visto (el punto en "Proponer una mejora").
 *  · `useIdeasPendientes`: solo revisores (`ideas.revisar`) — el número del menú.
 */

const misIdeasStore = crearStore(
    { total: 0, novedades: 0 },
    '/ideas/mias/resumen',
    d => {
        const r = (d || {}) as { total?: number; novedades?: number };
        return { total: Number(r.total) || 0, novedades: Number(r.novedades) || 0 };
    },
);

const pendientesStore = crearStore(
    { total: 0 },
    '/ideas/pendientes/count',
    d => ({ total: Number((d as { total?: number } | null)?.total) || 0 }),
);

export function useMisIdeasResumen() {
    const { isAuthenticated } = useAuth();
    const snap = useSyncExternalStore(misIdeasStore.subscribe, misIdeasStore.get);
    useEffect(() => (isAuthenticated ? misIdeasStore.montar() : undefined), [isAuthenticated]);
    const refetch = useCallback(() => misIdeasStore.cargar(), []);
    return { ...snap, refetch };
}

export function useIdeasPendientes() {
    const { hasPermission } = useAuth();
    const puedeRevisar = hasPermission('ideas.revisar');
    const snap = useSyncExternalStore(pendientesStore.subscribe, pendientesStore.get);
    useEffect(() => (puedeRevisar ? pendientesStore.montar() : undefined), [puedeRevisar]);
    const refetch = useCallback(() => (puedeRevisar ? pendientesStore.cargar() : Promise.resolve()), [puedeRevisar]);
    return { pendientes: puedeRevisar ? snap.total : 0, refetch };
}
