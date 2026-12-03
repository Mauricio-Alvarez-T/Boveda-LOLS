import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '../context/AuthContext';
import { esSuperAdmin } from '../components/dashboard/widgets/inventarioPerfil/perfil';
import { crearStore } from './crearStoreContador';

/**
 * El número de «Errores» de Soporte (mig 141): cuántos avisos esperan revisión (falla, pantalla rota, permiso) y si en
 * la última hora varias personas tuvieron respuestas lentas. Solo el Super Administrador (rol 1) y nunca con «ver
 * como». Un solo pedido compartido entre el menú y la pestaña (`crearStore`, como `useIdeasPendientes`), cada 5 minutos.
 */

export interface ResumenErrores {
    pendientes: number;
    lentos: { personas: number; veces: number; desde: string | null; hasta: string | null };
}

const VACIO: ResumenErrores = { pendientes: 0, lentos: { personas: 0, veces: 0, desde: null, hasta: null } };
const store = crearStore<ResumenErrores>(VACIO, '/soporte/errores/resumen', data => {
    const d = data as Partial<ResumenErrores> | undefined;
    return {
        pendientes: Number(d?.pendientes) || 0,
        lentos: {
            personas: Number(d?.lentos?.personas) || 0, veces: Number(d?.lentos?.veces) || 0,
            desde: d?.lentos?.desde ?? null, hasta: d?.lentos?.hasta ?? null,
        },
    };
});

export function useErroresSoporte() {
    const { user, verComo } = useAuth();
    const activo = esSuperAdmin(user) && !verComo;
    const snap = useSyncExternalStore(store.subscribe, store.get);
    useEffect(() => (activo ? store.montar() : undefined), [activo]);
    const refetch = useCallback(() => store.cargar(), []);
    return { ...(activo ? snap : VACIO), refetch };
}
