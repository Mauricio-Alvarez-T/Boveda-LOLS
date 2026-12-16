import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { EVENTO_ASISTENCIA_GUARDADA } from '../../hooks/usePasarLista';
import { hoyChile, PERMISO_DIAS_PASADOS } from '../../utils/fechaChile';
import type { EnPreparacionData, ObraEnPreparacion, SinListaData } from '../dashboard/widgets/resumenSinLista';
import { claveVistos, clavesAvisos, contarNuevos, guardarVistos, leerVistos } from './campanaVistos';

const CADA_MS = 5 * 60 * 1000;

export interface AvisosImportantes {
    obras: SinListaData['obras'];
    enPrep: ObraEnPreparacion[];
    /** Cuántos avisos hay (0 = la campana no aparece). */
    n: number;
    /** Los que llevan número rojo: todos, menos los que el Super Administrador ya vio. */
    nuevos: number;
    hoy: string;
    hoyPreparacion: string;
    /** «2 obras no pasaron la lista y una obra sigue en preparación…» (para el lector de pantalla). */
    texto: string;
    /** Al abrir los avisos: al Super Administrador se le va el número. */
    marcarVistos: () => void;
}

/**
 * Datos de la campana «Importante». Los usa la campana de la barra de arriba y, en Asistencia en el celular (que va sin
 * barra), el menú de la isla de abajo. Nunca los dos a la vez: cada uno pregunta al servidor por su cuenta.
 */
export function useAvisosImportantes(activo = true): AvisosImportantes {
    const { user, hasPermission, verComo } = useAuth();
    const location = useLocation();
    const [datos, setDatos] = useState<SinListaData | null>(null);
    const [prep, setPrep] = useState<EnPreparacionData | null>(null);
    const puede = activo && !!user && !verComo && hasPermission(PERMISO_DIAS_PASADOS);
    // Super Administrador: lo ve por control; el número no se le queda (ver CampanaImportante).
    const soloControl = user?.rol_id === 1;
    const [vistos, setVistos] = useState<string[] | null>(null);

    const preguntar = useCallback(() => {
        if (!puede) return;
        api.get<{ data: SinListaData }>('/dashboard/asistencia/sin-lista')
            .then(res => setDatos(res.data.data ?? null))
            .catch(() => { /* se queda con lo último que supo */ });
        api.get<{ data: EnPreparacionData }>('/dashboard/asistencia/en-preparacion')
            .then(res => setPrep(res.data.data ?? null))
            .catch(() => { /* idem */ });
    }, [puede]);

    // Al entrar, al cambiar de pantalla y cada 5 minutos.
    useEffect(() => {
        preguntar();
        if (!puede) return;
        const id = window.setInterval(preguntar, CADA_MS);
        return () => window.clearInterval(id);
    }, [preguntar, puede, location.pathname]);

    // Al guardar una asistencia (la obra puede dejar de faltar).
    useEffect(() => {
        if (!puede) return;
        window.addEventListener(EVENTO_ASISTENCIA_GUARDADA, preguntar);
        return () => window.removeEventListener(EVENTO_ASISTENCIA_GUARDADA, preguntar);
    }, [preguntar, puede]);

    const obras = puede ? (datos?.obras ?? []) : [];
    const enPrep = puede ? (prep?.obras ?? []) : [];
    const n = obras.length + enPrep.length;
    const claves = clavesAvisos(puede ? datos : null, puede ? prep : null);
    const llave = user ? claveVistos(user.id) : '';
    return {
        obras,
        enPrep,
        n,
        nuevos: soloControl && n > 0 ? contarNuevos(claves, vistos ?? leerVistos(llave)) : n,
        hoy: datos?.hoy ?? prep?.hoy ?? hoyChile(),
        hoyPreparacion: prep?.hoy ?? hoyChile(),
        texto: [
            obras.length ? (obras.length === 1 ? 'una obra no pasó la lista' : `${obras.length} obras no pasaron la lista`) : '',
            enPrep.length ? (enPrep.length === 1 ? 'una obra sigue en preparación con trabajadores' : `${enPrep.length} obras siguen en preparación con trabajadores`) : '',
        ].filter(Boolean).join(' y '),
        marcarVistos: () => {
            if (!soloControl) return;
            guardarVistos(llave, claves);
            setVistos(claves);
        },
    };
}
