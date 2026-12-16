import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
    Search, History, User, Clock, ChevronLeft, ChevronRight,
    Building2, Users, ChevronDown, Download, X, Filter as FilterIcon,
} from 'lucide-react';
import { format } from 'date-fns';
import api from '../../services/api';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Cargando, Skeleton, SkeletonCirculo } from '../ui/Skeleton';
import { cn } from '../../utils/cn';
import {
    normalizeLogDetail, getLabel, getModuloLabel,
    type BulkAsistenciaTrabajador,
} from '../../utils/logNormalizer';
import {
    describirAccion, resumenRegistro, camposDetalle, agruparPorDia, fechaHoraCompleta,
    opcionesModulo, etiquetaTipoEntidad, etiquetaFiltroAccion, equipoLegible, CLASES_TONO,
    type AccionVisible, type Campo,
} from '../../utils/historialRegistro';

/* ─────────────────────────── Tipos ─────────────────────────── */

interface Log {
    id: number;
    usuario_id: number;
    usuario_nombre: string;
    modulo: string;
    accion: 'CREATE' | 'UPDATE' | 'DELETE' | 'LOGIN' | 'UPLOAD' | 'EMAIL';
    item_id: string;
    entidad_tipo: string | null;
    entidad_label: string | null;
    detalle: string;
    ip: string;
    user_agent: string;
    created_at: string;
}

interface LogsFiltros {
    usuarios: { id: number; nombre: string }[];
    modulos: string[];
    entidad_tipos: string[];
    acciones: string[];
    acciones_default: string[];
}

interface PaginatedResponse {
    data: Log[];
    total: number;
    page: number;
    limit: number;
    total_pages: number;
}

interface PanelFilters {
    q: string;
    usuario_id: string;
    modulo: string;
    accion: string[];
    entidad_tipo: string;
    desde: string;
    hasta: string;
    incluir_logins: boolean;
}

const DEFAULT_FILTERS: PanelFilters = {
    q: '',
    usuario_id: '',
    modulo: '',
    accion: [],
    entidad_tipo: '',
    desde: '',
    hasta: '',
    incluir_logins: false,
};

const PAGE_SIZE = 20;

/* ─────────────────── Sub-componentes (sin cambios funcionales) ─────────────────── */

const CompactDiffViewer: React.FC<{ cambios: Record<string, { de: any, a: any }>, trabajador?: string, fecha?: string, responsable?: string }> = ({ cambios, trabajador, fecha, responsable }) => {
    const keys = Object.keys(cambios);
    if (keys.length === 0) return (
        <div className="flex flex-col items-center justify-center p-8 text-center bg-background rounded-2xl border border-dashed border-border">
            <History className="h-8 w-8 text-muted-foreground mb-2 opacity-50" />
            <p className="text-sm text-muted-foreground font-medium italic">Sin cambios detectados en este registro</p>
        </div>
    );

    return (
        <div className="space-y-6">
            <div className="bg-card p-4 rounded-2xl border border-border shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="h-10 w-10 bg-brand-primary/5 rounded-full flex items-center justify-center">
                        <History className="h-5 w-5 text-brand-primary" />
                    </div>
                    <div>
                        <h4 className="text-sm font-bold text-brand-dark uppercase tracking-tight">Detalle de Cambios</h4>
                        <p className="text-xs text-muted-foreground font-medium">Comparativa de valores modificados</p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    {responsable && (
                        <div className="flex items-center gap-2 bg-brand-primary/5 px-3 py-1.5 rounded-full border border-brand-primary/10">
                            <span className="text-caption font-bold text-brand-primary uppercase tracking-tighter">Hecho por:</span>
                            <span className="text-xs font-bold text-brand-dark">{responsable}</span>
                        </div>
                    )}
                    {trabajador && (
                        <div className="flex items-center gap-2 bg-background px-3 py-1.5 rounded-full border border-border/50">
                            <User className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="text-xs font-semibold text-brand-dark">{trabajador}</span>
                        </div>
                    )}
                    {fecha && (
                        <div className="flex items-center gap-2 bg-background px-3 py-1.5 rounded-full border border-border/50">
                            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="text-xs font-semibold text-brand-dark">{fecha}</span>
                        </div>
                    )}
                </div>
            </div>

            <div className="space-y-3">
                {keys.map(key => (
                    <div key={key} className="bg-card rounded-2xl border border-border overflow-hidden">
                        <div className="px-5 py-3 bg-background border-b border-border flex items-center justify-between">
                            <span className="text-xs font-black text-brand-dark uppercase tracking-widest opacity-80">{getLabel(key)}</span>
                            <div className="h-2 w-2 rounded-full bg-brand-primary opacity-50" />
                        </div>
                        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="flex flex-col gap-2">
                                <div className="flex items-center gap-2 mb-0.5">
                                    <div className="h-2 w-2 rounded-full bg-destructive opacity-40" />
                                    <span className="text-caption font-black text-brand-dark uppercase tracking-widest">Valor Anterior</span>
                                </div>
                                <div className="bg-destructive/5 p-4 rounded-xl border border-destructive/10 min-h-[56px] flex items-center">
                                    <span className="text-base text-destructive font-medium line-through decoration-destructive/30 underline-offset-4 decoration-2">
                                        {cambios[key].de ?? '—'}
                                    </span>
                                </div>
                            </div>
                            <div className="flex flex-col gap-2">
                                <div className="flex items-center gap-2 mb-0.5">
                                    <div className="h-2 w-2 rounded-full bg-brand-accent opacity-40" />
                                    <span className="text-caption font-black text-brand-dark uppercase tracking-widest">Valor Actualizado</span>
                                </div>
                                <div className="bg-brand-accent/5 p-4 rounded-xl border border-brand-accent/10 min-h-[56px] flex items-center">
                                    <span className="text-base text-brand-dark font-bold">
                                        {cambios[key].a ?? '—'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

const LegacyDiffViewer: React.FC<{ antes: any, nuevo: any, responsable?: string }> = ({ antes, nuevo, responsable }) => {
    const ignoredKeys = new Set(['id', 'created_at', 'updated_at', 'usuario_id', 'password', 'password_hash']);
    const allKeys = Array.from(new Set([...Object.keys(antes || {}), ...Object.keys(nuevo || {})]));
    const normalize = (v: any) => (v === null || v === undefined || v === '') ? null : v;
    const changedKeys = allKeys.filter(k => {
        if (ignoredKeys.has(k)) return false;
        return JSON.stringify(normalize(antes?.[k])) !== JSON.stringify(normalize(nuevo?.[k]));
    });

    if (changedKeys.length === 0) return <p className="text-sm font-medium text-muted-foreground italic">Sin cambios detectados</p>;

    const cambios: Record<string, { de: any, a: any }> = {};
    for (const k of changedKeys) {
        cambios[k] = { de: antes?.[k] ?? null, a: nuevo?.[k] ?? null };
    }
    return <CompactDiffViewer cambios={cambios} responsable={responsable} />;
};

/* ─────────────── Ficha del registro: cabecera única para TODOS los detalles ─────────────── */

/**
 * Responde de un vistazo QUÉ pasó (badge con el verbo real), SOBRE QUÉ (entidad), QUIÉN y CUÁNDO.
 * Antes cada visor armaba su propia cabecera («Datos del registro», «Hecho por», «Tomada por»), la
 * fecha no aparecía y una descarga se veía como «Editó».
 */
const CabeceraRegistro: React.FC<{ log: Log; accion: AccionVisible; resumen: string }> = ({ log, accion, resumen }) => {
    const modulo = getModuloLabel(log.modulo);
    const titulo = log.entidad_label || modulo;
    const tipo = log.entidad_label ? etiquetaTipoEntidad(log.entidad_tipo) : '';
    const subtitulo = [tipo, modulo].filter((s, i, arr) => s && arr.indexOf(s) === i).join(' · ');
    return (
        <div className="bg-card rounded-2xl border border-border p-4 sm:p-5 space-y-3">
            <div className="flex items-start gap-3">
                <span className={cn('text-micro font-bold px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0 mt-1', CLASES_TONO[accion.tono])}>
                    {accion.etiqueta}
                </span>
                <div className="min-w-0">
                    <p className="text-base font-bold text-brand-dark break-words">{titulo}</p>
                    {subtitulo && subtitulo !== titulo && <p className="text-xs text-muted-foreground">{subtitulo}</p>}
                </div>
            </div>
            {resumen && <p className="text-sm text-brand-dark break-words">{resumen}</p>}
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-border">
                <div className="flex items-start gap-2 min-w-0">
                    <User className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                    <div className="min-w-0">
                        <dt className="text-caption font-bold uppercase tracking-wider text-muted-foreground">Quién</dt>
                        <dd className="text-sm font-semibold text-brand-dark break-words">
                            {log.usuario_nombre || 'Sistema'} <span className="font-normal text-muted-foreground">· {accion.verbo.toLowerCase()}</span>
                        </dd>
                    </div>
                </div>
                <div className="flex items-start gap-2 min-w-0">
                    <Clock className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                    <div className="min-w-0">
                        <dt className="text-caption font-bold uppercase tracking-wider text-muted-foreground">Cuándo</dt>
                        <dd className="text-sm font-semibold text-brand-dark first-letter:uppercase">{fechaHoraCompleta(log.created_at)}</dd>
                    </div>
                </div>
            </dl>
        </div>
    );
};

/** Campos legibles del registro. Con número impar, el último ocupa el ancho completo (antes quedaba una celda vacía). */
const CamposRegistro: React.FC<{ campos: Campo[] }> = ({ campos }) => (
    // Líneas divisorias con gap-px sobre fondo de borde: sin cálculo de bordes por celda.
    <div className="rounded-2xl border border-border overflow-hidden">
        <dl className="grid grid-cols-1 md:grid-cols-2 gap-px bg-border">
            {campos.map((c, i) => (
                <div key={c.clave} className={cn(
                    'bg-card p-4 flex flex-col gap-1',
                    campos.length % 2 === 1 && i === campos.length - 1 && 'md:col-span-2',
                )}>
                    <dt className="text-caption font-bold text-muted-foreground uppercase tracking-wider">{c.etiqueta}</dt>
                    <dd className="text-sm text-brand-dark font-semibold break-words">{c.valor}</dd>
                </div>
            ))}
        </dl>
    </div>
);

/** Pie técnico en gris: n° de registro, ids internos, IP y equipo. Sirve para soporte; no compite con lo de arriba. */
const PieRegistro: React.FC<{ log: Log; referencias: Campo[] }> = ({ log, referencias }) => {
    const partes = [
        `Registro N° ${log.id}`,
        log.item_id ? `ID ${log.item_id}` : null,
        ...referencias.map(r => `${r.etiqueta} ${r.valor}`),
        log.ip ? `IP ${log.ip}` : null,
        equipoLegible(log.user_agent) || null,
    ].filter(Boolean) as string[];
    return (
        <p className="text-caption text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 px-1" title={log.user_agent || undefined}>
            {partes.map(p => <span key={p}>{p}</span>)}
        </p>
    );
};

interface BulkAsistenciaPayload {
    type: 'bulk_asistencia';
    obra_id: number | null;
    obra_nombre: string;
    fecha_asistencia: string;
    total: number;
    creados: number;
    actualizados: number;
    trabajadores: BulkAsistenciaTrabajador[];
    resumen?: string;
}

const formatFechaAsistencia = (raw: string): string => {
    if (!raw) return '';
    const parts = raw.split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : raw;
};

const BulkAsistenciaViewer: React.FC<{ data: BulkAsistenciaPayload; responsable?: string }> = ({ data, responsable }) => {
    const [expanded, setExpanded] = useState<Record<number, boolean>>({});
    const toggle = (i: number) => setExpanded(p => ({ ...p, [i]: !p[i] }));

    return (
        <div className="space-y-5">
            <div className="bg-card p-4 rounded-2xl border border-border shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="h-10 w-10 bg-brand-primary/5 rounded-full flex items-center justify-center">
                        <Building2 className="h-5 w-5 text-brand-primary" />
                    </div>
                    <div>
                        <h4 className="text-sm font-bold text-brand-dark uppercase tracking-tight">{data.obra_nombre}</h4>
                        <p className="text-xs text-muted-foreground font-medium">Toma de asistencia • {formatFechaAsistencia(data.fecha_asistencia)}</p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {responsable && (
                        <div className="flex items-center gap-2 bg-brand-primary/5 px-3 py-1.5 rounded-full border border-brand-primary/10">
                            <span className="text-caption font-bold text-brand-primary uppercase tracking-tighter">Tomada por:</span>
                            <span className="text-xs font-bold text-brand-dark">{responsable}</span>
                        </div>
                    )}
                    <div className="flex items-center gap-2 bg-background px-3 py-1.5 rounded-full border border-border/50">
                        <Users className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="text-xs font-semibold text-brand-dark">{data.total} trabajadores</span>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div className="bg-brand-accent/5 border border-brand-accent/15 rounded-2xl p-3 flex items-center justify-between">
                    <span className="text-caption font-black text-brand-dark uppercase tracking-widest">Registrados</span>
                    <span className="text-xl font-black text-brand-accent tabular-nums">{data.creados}</span>
                </div>
                <div className="bg-warning/5 border border-warning/15 rounded-2xl p-3 flex items-center justify-between">
                    <span className="text-caption font-black text-brand-dark uppercase tracking-widest">Modificados</span>
                    <span className="text-xl font-black text-warning tabular-nums">{data.actualizados}</span>
                </div>
            </div>

            <div className="bg-card rounded-2xl border border-border overflow-hidden">
                <div className="px-4 py-2.5 bg-brand-primary border-b border-border">
                    <span className="text-label font-black text-white uppercase tracking-widest opacity-80">Trabajadores</span>
                </div>
                <div className="max-h-[420px] overflow-y-auto divide-y divide-border/50">
                    {data.trabajadores.map((t, i) => {
                        const hasCambios = t.cambios && Object.keys(t.cambios).length > 0;
                        const isOpen = !!expanded[i];
                        return (
                            <div key={i} className="px-4 py-2.5">
                                <div className={cn("flex items-center justify-between gap-3", hasCambios && "cursor-pointer")} onClick={() => hasCambios && toggle(i)}>
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className={cn(
                                            "text-micro font-black px-1.5 py-0.5 rounded",
                                            t.accion === 'CREATE' ? "bg-brand-accent/10 text-brand-accent" : "bg-warning/10 text-warning"
                                        )}>
                                            {t.accion === 'CREATE' ? 'NUEVO' : 'EDITADO'}
                                        </span>
                                        <span className="text-xs font-semibold text-brand-dark truncate">{t.nombre}</span>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {t.estado && (
                                            <span className="text-caption font-bold bg-background border border-border/50 px-2 py-0.5 rounded-full text-brand-dark">{t.estado}</span>
                                        )}
                                        {hasCambios && (
                                            <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
                                        )}
                                    </div>
                                </div>
                                {hasCambios && isOpen && (
                                    <div className="mt-2 ml-4 space-y-1">
                                        {Object.entries(t.cambios!).map(([campo, val]) => (
                                            <div key={campo} className="flex items-center gap-2 text-caption">
                                                <span className="font-black uppercase tracking-wider text-muted-foreground">{campo}:</span>
                                                <span className="text-destructive line-through decoration-destructive/30">{val.de ?? '—'}</span>
                                                <span className="text-muted-foreground">→</span>
                                                <span className="text-brand-dark font-bold">{val.a ?? '—'}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

/* ─────────────────────────── Fila de la lista ─────────────────────────── */

/**
 * Una fila: QUÉ pasó (badge con el verbo real) y SOBRE QUÉ (entidad, en negrita; clic = buscar
 * su nombre), el resumen, y a la derecha QUIÉN y a qué hora (el día va en el encabezado del grupo).
 */
const FilaRegistro: React.FC<{ log: Log; onDetalle: () => void; onEntidad: (label: string) => void }> = ({ log, onDetalle, onEntidad }) => {
    const parsed = normalizeLogDetail(log.detalle);
    const accion = describirAccion(log, parsed);
    const resumen = resumenRegistro(log, parsed);
    const fecha = new Date(log.created_at);
    const hora = Number.isNaN(fecha.getTime()) ? '' : format(fecha, 'HH:mm');
    return (
        <div className="bg-card rounded-2xl border border-border hover:shadow-md hover:border-brand-primary/30 transition-all p-3 flex items-center gap-3">
            <div className="flex-1 min-w-0">
                <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 min-w-0">
                    <span className={cn('text-micro font-bold px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0', CLASES_TONO[accion.tono])}>
                        {accion.etiqueta}
                    </span>
                    {log.entidad_label && (
                        // eslint-disable-next-line no-restricted-syntax -- enlace de texto inline: filtra el historial por esta entidad; no es CTA ni botón-icono
                        <button
                            type="button"
                            onClick={() => onEntidad(log.entidad_label!)}
                            className="text-label font-bold text-brand-dark hover:text-brand-primary hover:underline underline-offset-2 truncate min-w-0 max-w-full sm:max-w-[420px] text-left"
                            title={`Buscar «${log.entidad_label}» en el historial`}
                        >
                            {log.entidad_label}
                        </button>
                    )}
                    <span className="text-caption text-muted-foreground">{getModuloLabel(log.modulo)}</span>
                </div>
                {resumen && (
                    <p className="text-label text-muted-foreground truncate mt-0.5" title={resumen}>{resumen}</p>
                )}
            </div>

            <div className="text-right shrink-0 max-w-[40%] sm:max-w-[220px]">
                <p className="text-caption font-semibold text-brand-dark truncate" title={log.usuario_nombre || 'Sistema'}>
                    {log.usuario_nombre || 'Sistema'}
                </p>
                <p className="text-caption text-muted-foreground tabular-nums" title={fechaHoraCompleta(log.created_at)}>{hora}</p>
            </div>

            <Button variant="ghost" size="sm" onClick={onDetalle} className="text-caption font-extrabold shrink-0">
                Detalle
            </Button>
        </div>
    );
};

/* ─────────────────────────── Componente principal ─────────────────────────── */

export const ActivityLogsPanel: React.FC = () => {
    const [logs, setLogs] = useState<Log[]>([]);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [filters, setFilters] = useState<PanelFilters>(DEFAULT_FILTERS);
    const [filterOptions, setFilterOptions] = useState<LogsFiltros | null>(null);
    const [showFilters, setShowFilters] = useState(false);
    const [openLog, setOpenLog] = useState<Log | null>(null);

    // Cargar dropdowns una sola vez al montar.
    useEffect(() => {
        let cancelled = false;
        api.get('/logs/filtros')
            .then(res => { if (!cancelled) setFilterOptions(res.data.data); })
            .catch(err => { console.error('Error cargando filtros logs', err); });
        return () => { cancelled = true; };
    }, []);

    // Construye query string con los filtros activos. Compartido por fetch
    // y export para que el CSV refleje exactamente lo que se ve.
    const buildQuery = useCallback((extra: Record<string, string> = {}): string => {
        const qs = new URLSearchParams();
        if (filters.q) qs.set('q', filters.q);
        if (filters.usuario_id) qs.set('usuario_id', filters.usuario_id);
        if (filters.modulo) qs.set('modulo', filters.modulo);
        if (filters.accion.length > 0) qs.set('accion', filters.accion.join(','));
        if (filters.entidad_tipo) qs.set('entidad_tipo', filters.entidad_tipo);
        if (filters.desde) qs.set('desde', filters.desde);
        if (filters.hasta) qs.set('hasta', filters.hasta);
        if (filters.incluir_logins) qs.set('incluir_logins', 'true');
        for (const [k, v] of Object.entries(extra)) qs.set(k, v);
        return qs.toString();
    }, [filters]);

    // Debounce para `q`
    const qDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [debouncedQ, setDebouncedQ] = useState(filters.q);
    useEffect(() => {
        if (qDebounceRef.current) clearTimeout(qDebounceRef.current);
        qDebounceRef.current = setTimeout(() => setDebouncedQ(filters.q), 300);
        return () => {
            if (qDebounceRef.current) clearTimeout(qDebounceRef.current);
        };
    }, [filters.q]);

    // Reset page a 1 cuando cambian filtros (excepto page misma).
    useEffect(() => {
        setPage(1);
    }, [filters.usuario_id, filters.modulo, filters.accion, filters.entidad_tipo,
        filters.desde, filters.hasta, filters.incluir_logins, debouncedQ]);

    // Fetch
    useEffect(() => {
        let cancelled = false;
        const fetchLogs = async () => {
            setLoading(true);
            try {
                const qs = buildQuery({ page: String(page), limit: String(PAGE_SIZE) });
                const res = await api.get<{ data: PaginatedResponse } | PaginatedResponse>(`/logs?${qs}`);
                if (cancelled) return;
                // El endpoint puede responder con la estructura directa o anidada.
                const payload: PaginatedResponse = (res.data as any).data && Array.isArray((res.data as any).data)
                    ? (res.data as any) as PaginatedResponse
                    : ((res.data as any).data as PaginatedResponse);
                setLogs(payload.data || []);
                setTotal(payload.total || 0);
                setTotalPages(payload.total_pages || 1);
            } catch (err) {
                console.error('Error fetching logs', err);
                setLogs([]);
                setTotal(0);
                setTotalPages(1);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        fetchLogs();
        return () => { cancelled = true; };
    }, [page, buildQuery, debouncedQ]);

    const handleExportCSV = () => {
        const qs = buildQuery();
        // Usa el endpoint de export con los mismos filtros. Forzamos descarga
        // dejando que el navegador maneje el Content-Disposition.
        const baseURL = api.defaults.baseURL || '';
        const url = `${baseURL}/logs/export${qs ? `?${qs}` : ''}`;
        // Como necesitamos auth, fetch con credentials. Pero `api` usa Axios
        // con interceptor de token → preferimos descargar via blob:
        api.get(`/logs/export${qs ? `?${qs}` : ''}`, { responseType: 'blob' })
            .then(res => {
                const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8' });
                const link = document.createElement('a');
                link.href = URL.createObjectURL(blob);
                link.download = `historial_${new Date().toISOString().split('T')[0]}.csv`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(link.href);
            })
            .catch(err => {
                console.error('Error exportando CSV', err);
                // Fallback: abrir en nueva pestaña (sólo si auth via cookie funciona)
                window.open(url, '_blank');
            });
    };

    const toggleAccion = (accion: string) => {
        setFilters(prev => ({
            ...prev,
            accion: prev.accion.includes(accion)
                ? prev.accion.filter(a => a !== accion)
                : [...prev.accion, accion],
        }));
    };

    const clearFilters = () => setFilters(DEFAULT_FILTERS);

    // Clic en la entidad de una fila → busca su nombre (lo que quedó registrado con ese texto).
    const verHistorialDe = (label: string) => {
        setFilters(f => ({ ...f, q: label }));
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const opcionesModuloVisibles = useMemo(() => opcionesModulo(filterOptions?.modulos || []), [filterOptions]);
    const opcionesTipoEntidad = useMemo(
        () => (filterOptions?.entidad_tipos || [])
            .map(t => ({ valor: t, etiqueta: etiquetaTipoEntidad(t) }))
            .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es')),
        [filterOptions],
    );

    const activeFilterCount = useMemo(() => {
        let n = 0;
        if (filters.usuario_id) n++;
        if (filters.modulo) n++;
        if (filters.accion.length > 0) n++;
        if (filters.entidad_tipo) n++;
        if (filters.desde) n++;
        if (filters.hasta) n++;
        if (filters.incluir_logins) n++;
        return n;
    }, [filters]);

    return (
        <div className="space-y-4">
            {/* ═══ Barra de filtros ═══ */}
            <div className="bg-card rounded-2xl border border-border p-4 space-y-3">
                {/* Línea 1: búsqueda + toggle filtros + export */}
                <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center">
                    <div className="relative flex-1 min-w-0">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder="Buscar por entidad, usuario o detalle..."
                            className="pl-10"
                            value={filters.q}
                            onChange={(e) => setFilters(f => ({ ...f, q: e.target.value }))}
                        />
                        {filters.q && (
                            <IconButton
                                onClick={() => setFilters(f => ({ ...f, q: '' }))}
                                aria-label="Limpiar búsqueda"
                                className="absolute right-3 top-1/2 -translate-y-1/2 h-6 w-6"
                                icon={<X className="h-3 w-3" />}
                            />
                        )}
                    </div>

                    {/* Mobile: ambos botones en fila ocupando 50/50 (flex-1) para
                        evitar apretujamiento en pantallas <360px. Desktop: ancho
                        natural (md:flex-none) y se ubican junto al input. */}
                    <div className="flex items-center gap-2 md:shrink-0">
                        <Button
                            variant="glass"
                            size="sm"
                            onClick={() => setShowFilters(v => !v)}
                            leftIcon={<FilterIcon className="h-4 w-4" />}
                            className={cn('flex-1 md:flex-none justify-center', showFilters && 'bg-brand-primary/10 text-brand-primary')}
                        >
                            Filtros
                            {activeFilterCount > 0 && (
                                <span className="ml-1 inline-flex items-center justify-center h-4 min-w-4 px-1 text-micro font-black bg-brand-primary text-white rounded-full">
                                    {activeFilterCount}
                                </span>
                            )}
                        </Button>
                        <Button
                            variant="glass"
                            size="sm"
                            onClick={handleExportCSV}
                            leftIcon={<Download className="h-4 w-4" />}
                            className="flex-1 md:flex-none justify-center"
                        >
                            CSV
                        </Button>
                    </div>
                </div>

                {/* Línea 2: panel filtros expandible */}
                {showFilters && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-border">
                        {/* Usuario */}
                        <div>
                            <label className="text-caption font-bold uppercase tracking-wider text-muted-foreground/70 mb-1 block">Usuario</label>
                            <select
                                value={filters.usuario_id}
                                onChange={(e) => setFilters(f => ({ ...f, usuario_id: e.target.value }))}
                                className="w-full h-9 bg-background border border-border rounded-lg text-xs font-medium text-brand-dark px-3 outline-none focus:border-brand-primary cursor-pointer"
                            >
                                <option value="">Todos</option>
                                {filterOptions?.usuarios.map(u => (
                                    <option key={u.id} value={u.id}>{u.nombre}</option>
                                ))}
                            </select>
                        </div>

                        {/* Módulo */}
                        <div>
                            <label className="text-caption font-bold uppercase tracking-wider text-muted-foreground/70 mb-1 block">Módulo</label>
                            <select
                                value={filters.modulo}
                                onChange={(e) => setFilters(f => ({ ...f, modulo: e.target.value }))}
                                className="w-full h-9 bg-background border border-border rounded-lg text-xs font-medium text-brand-dark px-3 outline-none focus:border-brand-primary cursor-pointer"
                            >
                                <option value="">Todos</option>
                                {opcionesModuloVisibles.map(m => (
                                    <option key={m.valor} value={m.valor}>{m.etiqueta}</option>
                                ))}
                            </select>
                        </div>

                        {/* Tipo entidad */}
                        <div>
                            <label className="text-caption font-bold uppercase tracking-wider text-muted-foreground/70 mb-1 block">Sobre qué</label>
                            <select
                                value={filters.entidad_tipo}
                                onChange={(e) => setFilters(f => ({ ...f, entidad_tipo: e.target.value }))}
                                className="w-full h-9 bg-background border border-border rounded-lg text-xs font-medium text-brand-dark px-3 outline-none focus:border-brand-primary cursor-pointer"
                            >
                                <option value="">Todos</option>
                                {opcionesTipoEntidad.map(t => (
                                    <option key={t.valor} value={t.valor}>{t.etiqueta}</option>
                                ))}
                            </select>
                        </div>

                        {/* Desde / Hasta */}
                        <div>
                            <label className="text-caption font-bold uppercase tracking-wider text-muted-foreground/70 mb-1 block">Desde</label>
                            <input
                                type="date"
                                value={filters.desde}
                                onChange={(e) => setFilters(f => ({ ...f, desde: e.target.value }))}
                                className="w-full h-9 bg-background border border-border rounded-lg text-xs font-medium text-brand-dark px-3 outline-none focus:border-brand-primary"
                            />
                        </div>
                        <div>
                            <label className="text-caption font-bold uppercase tracking-wider text-muted-foreground/70 mb-1 block">Hasta</label>
                            <input
                                type="date"
                                value={filters.hasta}
                                onChange={(e) => setFilters(f => ({ ...f, hasta: e.target.value }))}
                                className="w-full h-9 bg-background border border-border rounded-lg text-xs font-medium text-brand-dark px-3 outline-none focus:border-brand-primary"
                            />
                        </div>

                        {/* Limpiar */}
                        <div className="flex items-end">
                            <Button
                                variant="glass"
                                size="sm"
                                onClick={clearFilters}
                                disabled={activeFilterCount === 0 && !filters.q}
                                className="w-full"
                            >
                                Limpiar filtros
                            </Button>
                        </div>

                        {/* Línea 3: chips acciones + toggle accesos */}
                        <div className="md:col-span-2 lg:col-span-3 pt-3 border-t border-border space-y-3">
                            <div>
                                <label className="text-caption font-bold uppercase tracking-wider text-muted-foreground/70 mb-2 block">Acción</label>
                                {/* Formato único de menús (diseno.md §9.13): pista y opciones rectangulares; varias a la vez. */}
                                <div className="flex w-fit flex-wrap gap-1 rounded-2xl bg-muted p-1">
                                    {(filterOptions?.acciones || ['CREATE', 'UPDATE', 'DELETE', 'UPLOAD', 'EMAIL', 'LOGIN']).map(acc => {
                                        const active = filters.accion.includes(acc);
                                        return (
                                            // eslint-disable-next-line no-restricted-syntax -- chip de filtro multi-select labeled (estado por texto + fill); no es icon-button
                                            <button
                                                key={acc}
                                                onClick={() => toggleAccion(acc)}
                                                className={cn(
                                                    "px-3 py-1.5 rounded-xl text-caption font-black uppercase tracking-wider transition-colors",
                                                    active
                                                        ? "bg-brand-primary text-white"
                                                        : "text-muted-foreground hover:bg-background hover:text-brand-dark"
                                                )}
                                            >
                                                {etiquetaFiltroAccion(acc)}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <label className="flex items-center gap-2.5 cursor-pointer select-none w-fit">
                                <input
                                    type="checkbox"
                                    checked={filters.incluir_logins}
                                    onChange={(e) => setFilters(f => ({ ...f, incluir_logins: e.target.checked }))}
                                    className="h-4 w-4 rounded accent-brand-primary cursor-pointer"
                                />
                                <span className="text-xs font-medium text-brand-dark">Incluir inicios de sesión</span>
                                <span className="text-caption text-muted-foreground/70">— ocultos por default para reducir ruido</span>
                            </label>
                        </div>
                    </div>
                )}
            </div>

            {/* ═══ Tabla de logs ═══ */}
            <div className="space-y-2">
                {loading && logs.length === 0 ? (
                    // La forma de cada registro: la persona, acción + quién + módulo, el resumen y la hora.
                    <Cargando que="los registros" className="space-y-2">
                        {[0, 1, 2, 3, 4].map(i => (
                            <div key={i} className="bg-card rounded-2xl border border-border p-3 flex items-center gap-3" aria-hidden="true">
                                <SkeletonCirculo className="h-9 w-9" />
                                <div className="flex-1 min-w-0 space-y-2">
                                    <div className="flex items-center gap-1.5">
                                        <Skeleton className="h-4 w-14 rounded" />
                                        <Skeleton className={cn('h-3.5', i % 2 ? 'w-28' : 'w-36')} />
                                        <Skeleton className="h-3 w-16 max-sm:hidden" />
                                    </div>
                                    <Skeleton className={cn('h-3', i % 3 === 1 ? 'w-2/5' : 'w-3/5')} />
                                </div>
                                <Skeleton className="h-3 w-20 shrink-0" />
                            </div>
                        ))}
                    </Cargando>
                ) : logs.length === 0 ? (
                    <div className="h-40 flex flex-col items-center justify-center text-center p-8 bg-card rounded-2xl border border-border border-dashed">
                        <History className="h-8 w-8 text-border mb-2" />
                        <p className="text-sm text-muted-foreground">No hay registros con estos filtros</p>
                        {(activeFilterCount > 0 || filters.q) && (
                            <Button variant="ghost" size="sm" onClick={clearFilters} className="mt-2 text-xs font-bold">
                                Limpiar filtros
                            </Button>
                        )}
                    </div>
                ) : (
                    // Agrupado por día: se recorre en orden («Hoy», «Ayer», …) y la fila solo lleva la hora.
                    <div className="space-y-4">
                        {agruparPorDia(logs).map(grupo => (
                            <section key={grupo.clave} className="space-y-2" aria-label={grupo.titulo}>
                                <h3 className="text-caption font-bold uppercase tracking-widest text-muted-foreground px-1 pt-1">
                                    {grupo.titulo}
                                </h3>
                                {grupo.logs.map(log => (
                                    <FilaRegistro key={log.id} log={log} onDetalle={() => setOpenLog(log)} onEntidad={verHistorialDe} />
                                ))}
                            </section>
                        ))}
                    </div>
                )}
            </div>

            {/* ═══ Paginación ═══ */}
            {logs.length > 0 && (
                <div className="bg-card rounded-2xl border border-border p-3 flex items-center justify-between">
                    <span className="text-caption font-bold uppercase tracking-widest text-muted-foreground">
                        {total} {total === 1 ? 'registro' : 'registros'} · Página {page} de {totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="glass"
                            size="sm"
                            disabled={page === 1 || loading}
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            leftIcon={<ChevronLeft className="h-4 w-4" />}
                        >
                            Anterior
                        </Button>
                        <Button
                            variant="glass"
                            size="sm"
                            disabled={page >= totalPages || loading}
                            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                            rightIcon={<ChevronRight className="h-4 w-4" />}
                        >
                            Siguiente
                        </Button>
                    </div>
                </div>
            )}

            {/* ═══ Modal detalle ═══ */}
            {openLog && (
                <Modal
                    isOpen={!!openLog}
                    onClose={() => setOpenLog(null)}
                    title={`Detalle · ${getModuloLabel(openLog.modulo)}`}
                    size="lg"
                >
                    <DetailModalContent log={openLog} />
                </Modal>
            )}
        </div>
    );
};

/**
 * Detalle de un registro: siempre la misma cabecera (qué · sobre qué · quién · cuándo), después el
 * contenido propio del tipo (cambios campo a campo, lista de asistencia o campos) y al pie las
 * referencias técnicas. Quién lo hizo va solo en la cabecera (antes cada visor lo repetía).
 */
const DetailModalContent: React.FC<{ log: Log }> = ({ log }) => {
    const parsed = normalizeLogDetail(log.detalle);
    const obj = parsed && typeof parsed === 'object' ? (parsed as any) : null;
    const accion = describirAccion(log, parsed);
    const { principales, referencias } = camposDetalle(obj);

    let resumen = resumenRegistro(log, parsed);
    let cuerpo: React.ReactNode = null;
    if (obj?.type === 'bulk_asistencia') {
        cuerpo = <BulkAsistenciaViewer data={obj as BulkAsistenciaPayload} />;
    } else if (obj?.type === 'compact' || obj?.type === 'diff') {
        // El resumen de un diff repite los cambios que se listan abajo: en la cabecera, solo qué campos.
        const keys = Object.keys(obj.type === 'compact' ? (obj.cambios || {}) : { ...obj.antes, ...obj.nuevo });
        resumen = keys.length ? `Cambió: ${keys.slice(0, 4).map(getLabel).join(', ')}${keys.length > 4 ? ` y ${keys.length - 4} más` : ''}` : resumen;
        cuerpo = obj.type === 'compact'
            ? <CompactDiffViewer cambios={obj.cambios || {}} trabajador={obj.trabajador} fecha={obj.fecha} />
            : <LegacyDiffViewer antes={obj.antes} nuevo={obj.nuevo} />;
    } else if (principales.length > 0) {
        cuerpo = <CamposRegistro campos={principales} />;
        // Sin resumen guardado, el de la fila se arma con estos mismos campos: no repetirlo arriba.
        if (!(typeof obj?.resumen === 'string' && obj.resumen.trim())) resumen = '';
    }

    return (
        <div className="space-y-4">
            <CabeceraRegistro log={log} accion={accion} resumen={resumen} />
            {cuerpo}
            <PieRegistro log={log} referencias={referencias} />
        </div>
    );
};
