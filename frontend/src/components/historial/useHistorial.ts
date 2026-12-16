/**
 * Datos de la sección Historial: la lista (de a páginas, que se van sumando), las cifras del resumen y las
 * opciones de los filtros. Lista, resumen y Excel usan la MISMA query (historialFiltros.queryHistorial).
 *
 * «Cargar más» suma páginas en vez de reemplazarlas: así «Siguiente» en el panel de detalle puede pasar del
 * último registro cargado al primero de la página que sigue sin perder la posición.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../services/api';
import { queryHistorial, type FiltrosHistorial } from './historialFiltros';
import type { LogHistorial, OpcionesFiltroHistorial, ResumenHistorial } from './tipos';

export const POR_PAGINA = 30;

interface Pagina { data: LogHistorial[]; total: number; total_pages: number }

/** /logs responde la página directo; algunos interceptores la envuelven en `{ data: … }`. */
const leerPagina = (cuerpo: unknown): Pagina => {
    const c = cuerpo as { data?: unknown };
    const p = (Array.isArray(c?.data) ? c : c?.data) as Partial<Pagina> | undefined;
    return { data: p?.data ?? [], total: p?.total ?? 0, total_pages: p?.total_pages ?? 1 };
};

const conPagina = (qs: string, pagina: number) =>
    `${qs ? `${qs}&` : ''}page=${pagina}&limit=${POR_PAGINA}`;

export function useHistorial(filtros: FiltrosHistorial) {
    // La búsqueda espera 300 ms sin teclear; el resto de los filtros aplica al tiro.
    const [qEstable, setQEstable] = useState(filtros.q);
    useEffect(() => {
        const t = setTimeout(() => setQEstable(filtros.q), 300);
        return () => clearTimeout(t);
    }, [filtros.q]);
    const qs = useMemo(() => queryHistorial({ ...filtros, q: qEstable }), [filtros, qEstable]);

    const [logs, setLogs] = useState<LogHistorial[]>([]);
    const [total, setTotal] = useState(0);
    const [pagina, setPagina] = useState(1);
    const [totalPaginas, setTotalPaginas] = useState(1);
    const [cargando, setCargando] = useState(true);
    const [cargandoMas, setCargandoMas] = useState(false);
    const [error, setError] = useState(false);
    const [resumen, setResumen] = useState<ResumenHistorial | null>(null);
    const [opciones, setOpciones] = useState<OpcionesFiltroHistorial | null>(null);
    const [recarga, setRecarga] = useState(0);
    // De qué consulta son los `logs` en pantalla: entre que cambian los filtros y llega la respuesta, `logs` todavía son
    // los de antes (sirve para no abrir solo un registro de la lista vieja).
    const [cargadoDe, setCargadoDe] = useState<string | null>(null);
    // Cada consulta lleva un número: la respuesta de una consulta vieja (filtros ya cambiados) se descarta.
    const pedido = useRef(0);
    // Lo ya cargado, para no duplicar al sumar una página (leerlo dentro de un setState no es confiable).
    const logsRef = useRef<LogHistorial[]>([]);
    useEffect(() => { logsRef.current = logs; }, [logs]);

    useEffect(() => {
        let vivo = true;
        api.get('/logs/filtros')
            .then(res => { if (vivo) setOpciones(res.data?.data ?? null); })
            .catch(() => { /* sin opciones: los selects quedan con «Todos» */ });
        return () => { vivo = false; };
    }, []);

    useEffect(() => {
        const id = ++pedido.current;
        const cargar = async () => {
            setCargando(true);
            setError(false);
            setResumen(null);
            const [lista, cifras] = await Promise.allSettled([
                api.get(`/logs?${conPagina(qs, 1)}`),
                api.get(`/logs/resumen${qs ? `?${qs}` : ''}`),
            ]);
            if (id !== pedido.current) return;
            if (lista.status === 'fulfilled') {
                const p = leerPagina(lista.value.data);
                setLogs(p.data);
                setTotal(p.total);
                setTotalPaginas(p.total_pages);
                setPagina(1);
                setCargadoDe(qs);
            } else {
                setLogs([]);
                setTotal(0);
                setTotalPaginas(1);
                setError(true);
            }
            setResumen(cifras.status === 'fulfilled' ? (cifras.value.data?.data ?? null) : null);
            setCargando(false);
        };
        void cargar();
    }, [qs, recarga]);

    const hayMas = pagina < totalPaginas;

    /** Trae la página siguiente y la suma. Devuelve los registros nuevos (null si no había más o cambió la consulta). */
    const cargarMas = useCallback(async (): Promise<LogHistorial[] | null> => {
        if (cargandoMas || !hayMas) return null;
        const id = pedido.current;
        setCargandoMas(true);
        try {
            const res = await api.get(`/logs?${conPagina(qs, pagina + 1)}`);
            if (id !== pedido.current) return null;
            const p = leerPagina(res.data);
            // Si entraron registros nuevos arriba, la página siguiente repite algunos: no duplicarlos.
            const vistos = new Set(logsRef.current.map(l => l.id));
            const nuevos = p.data.filter(l => !vistos.has(l.id));
            setLogs(prev => [...prev, ...nuevos.filter(n => !prev.some(l => l.id === n.id))]);
            setPagina(n => n + 1);
            setTotal(p.total);
            setTotalPaginas(p.total_pages);
            return nuevos;
        } catch {
            return null;
        } finally {
            if (id === pedido.current) setCargandoMas(false);
        }
    }, [cargandoMas, hayMas, qs, pagina]);

    const recargar = useCallback(() => setRecarga(n => n + 1), []);

    return { logs, total, cargando, cargandoMas, hayMas, error, resumen, opciones, cargarMas, recargar, qs, cargadoDe };
}
