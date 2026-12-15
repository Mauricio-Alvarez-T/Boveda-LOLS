import { useState, useCallback, useRef, useEffect } from 'react';
import api from '../../services/api';
import { toast } from 'sonner';
import type { Trabajador, Empresa, Obra, Cargo } from '../../types/entities';
import type { ApiResponse } from '../../types';
import { queryApi, type FiltrosGrilla } from '../../components/consultas/filtrosGrilla';

// Interface extendida para la búsqueda avanzada
export interface TrabajadorAvanzado extends Trabajador {
    docs_porcentaje: number;
}

/**
 * OJO: no hay texto de búsqueda. Desde el 2026-09-17 el buscador se filtra EN EL CLIENTE
 * (`Consultas.tsx` + `utils/busquedaTrabajadores.ts`): son menos de 500 personas, el backend no pagina y
 * devuelve el set completo, así que teclear no necesita red y el resultado sale en el mismo frame.
 * El parámetro `q` del endpoint sigue existiendo para otros consumidores, pero esta grilla no lo usa.
 *
 * @param enabled false = no consultar la grilla (usuario sin `trabajadores.ver`, p. ej.
 *   terreno que solo llega a Consultas por la ficha de ingreso digital): evita el 403 + toast.
 */
export const useConsultasData = (filtros: FiltrosGrilla, enabled: boolean = true) => {
    // Catálogos
    const [empresas, setEmpresas] = useState<{value: string | number; label: string}[]>([]);
    const [obras, setObras] = useState<{value: string | number; label: string}[]>([]);
    const [cargos, setCargos] = useState<{value: string | number; label: string}[]>([]);
    // Tipos de documento OBLIGATORIOS y activos: alimentan el filtro "le falta este documento".
    // Se filtran acá y no en el backend porque el CRUD de tipos ya devuelve ambas columnas.
    const [tiposObligatorios, setTiposObligatorios] = useState<{value: string | number; label: string}[]>([]);

    const [loading, setLoading] = useState(false);
    const [workers, setWorkers] = useState<TrabajadorAvanzado[]>([]);
    // ¿Ya terminó una búsqueda? La primera parte 300 ms después de entrar (el debounce de abajo) y, hasta que
    // vuelve, la lista está vacía y sin «loading»: «Sin resultados» se veía ~300 ms al abrir Trabajadores (más con
    // la señal de obra; análisis celular 2026-12-15). Mientras no haya terminado ninguna, la grilla sigue en contorno.
    const [buscado, setBuscado] = useState(false);
    // Cancela la búsqueda anterior cuando llega una nueva (evita requests apiladas → 429).
    const abortRef = useRef<AbortController | null>(null);

    // Cargar catálogos
    const fetchCatalogs = useCallback(async () => {
        try {
            const [empRes, obraRes, cargoRes, tipoRes] = await Promise.all([
                api.get<ApiResponse<Empresa[]>>('/empresas?activo=true'),
                api.get<ApiResponse<Obra[]>>('/obras?activo=true'),
                api.get<ApiResponse<Cargo[]>>('/cargos?activo=true'),
                api.get<ApiResponse<{ id: number; nombre: string; obligatorio: boolean | number; activo: boolean | number }[]>>('/documentos/tipos')
            ]);

            setEmpresas([{ value: '', label: 'Todas las Empresas' }, ...empRes.data.data.map(e => ({ value: e.id, label: e.razon_social }))]);
            setObras([{ value: '', label: 'Todas las Obras' }, ...obraRes.data.data.map(o => ({ value: o.id, label: o.nombre }))]);
            setCargos([{ value: '', label: 'Todos los Cargos' }, ...cargoRes.data.data.map(c => ({ value: c.id, label: c.nombre }))]);
            setTiposObligatorios((tipoRes.data.data || [])
                .filter(t => !!t.obligatorio && !!t.activo)
                .map(t => ({ value: t.id, label: t.nombre })));
        } catch (err) {
            console.error('Error fetching catalogs', err);
        }
    }, []);

    /** Trae la lista con los filtros puestos. El backend no pagina: devuelve el set filtrado completo. */
    const performSearch = useCallback(async () => {
        if (!enabled) return;
        // Cancelar la petición anterior en vuelo y abrir una nueva.
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        setLoading(true);

        try {
            const res = await api.get<{ data: TrabajadorAvanzado[] }>(`/fiscalizacion/trabajadores-avanzado?${queryApi(filtros)}`, { signal: controller.signal });
            setWorkers(res.data.data || []);
        } catch (err) {
            // Petición cancelada por una búsqueda más nueva → no es error.
            if ((err as { code?: string })?.code === 'ERR_CANCELED') return;
            toast.error('Error al realizar la búsqueda');
        } finally {
            // Solo apagar el spinner si esta sigue siendo la búsqueda vigente
            // (un request cancelado no debe apagar el de su reemplazo).
            if (abortRef.current === controller) { setLoading(false); setBuscado(true); }
        }
    }, [filtros, enabled]);

    // Búsqueda automática (con debounce) al cambiar un filtro. `filtros` solo cambia de identidad cuando
    // cambia un valor (ver conCambios); `enabled`, al entrar a la sección de la grilla (B8).
    useEffect(() => {
        const timeoutId = setTimeout(performSearch, 300);
        return () => clearTimeout(timeoutId);
    }, [performSearch]);

    // Abortar cualquier búsqueda en vuelo al desmontar.
    useEffect(() => () => abortRef.current?.abort(), []);

    // Carga inicial de catálogos
    useEffect(() => {
        fetchCatalogs();
    }, [fetchCatalogs]);

    return {
        empresas, obras, cargos, tiposObligatorios, fetchCatalogs, workers, performSearch,
        loading: loading || (enabled && !buscado),
    };
};
