import React from 'react';
import { ArrowRight, Truck } from 'lucide-react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { cn } from '../../utils/cn';
import type { Transferencia } from '../../types/entities';
import { formatBodegaNombreResponsable } from '../../utils/formatBodega';
// Estados y tipos de flujo: la tabla es una sola y vive en utils/statusConfig.ts.
import { transferenciaEstadoConfig as estadoConfig, tipoFlujoConfig } from '../../utils/statusConfig';
import { Cargando, Skeleton } from '../ui/Skeleton';

interface Props {
    transferencias: Transferencia[];
    loading: boolean;
    selectedId: number | null;
    onSelect: (id: number) => void;
    searchQuery: string;
    /** Total real del backend (la lista solo trae la primera página). */
    total?: number;
    /** Abre el modo Histórico (tabla paginada con todo). */
    onVerHistorico?: () => void;
}

const TransferenciasList: React.FC<Props> = ({
    transferencias, loading, selectedId, onSelect,
    searchQuery,
    total,
    onVerHistorico,
}) => {
    const esDesktop = useMediaQuery('(min-width: 768px)');
    const filtered = transferencias.filter(t =>
        !searchQuery || t.codigo.toLowerCase().includes(searchQuery.toLowerCase())
    );

    // Pie de la lista. En el celular va al final de ella: debajo quedaría tapado por la barra de secciones (diseno.md §9.22).
    const pie = !loading && !searchQuery && onVerHistorico && total != null && total > transferencias.length && (
            <div className="shrink-0 px-3 md:px-4 pt-2 max-md:pb-2 border-t border-border/50 text-label text-muted-foreground">
                Mostrando {transferencias.length} de {total} ·{' '}
                {/* eslint-disable-next-line no-restricted-syntax -- link inline al histórico */}
                <button
                    onClick={onVerHistorico}
                    className="font-bold text-brand-primary hover:underline max-md:min-h-11"
                >
                    Ver histórico completo
                </button>
            </div>
        );

    return (
        <div className="flex flex-col flex-1 min-h-0">

            {/* Lista estilo master (Vehículos) — borde izquierdo coloreado por estado + separadores */}
            <div className="flex-1 min-h-0 overflow-y-auto aire-barra">
                {loading ? (
                    // Silueta de las filas: código, estado y fecha; abajo el destino. Borde izquierdo neutro (sin estado aún).
                    <Cargando que="las solicitudes">
                        {[0, 1, 2, 3, 4, 5, 6, 7].map(i => (
                            <div key={i} className="px-3 md:px-4 py-1.5 border-l-[3px] border-l-border border-b border-b-border/50 last:border-b-0" aria-hidden="true">
                                <div className="flex items-center gap-1.5 min-w-0">
                                    <Skeleton className="h-3.5 w-24 shrink-0" />
                                    <Skeleton className="h-4 w-16 shrink-0 rounded" />
                                    <Skeleton className="ml-auto h-3 w-10 shrink-0" />
                                </div>
                                <div className="flex items-center gap-1 mt-1 min-w-0">
                                    <ArrowRight className="h-2.5 w-2.5 shrink-0 text-muted-foreground/40" />
                                    <Skeleton className={cn('h-3', i % 3 === 1 ? 'w-2/5' : 'w-3/5')} />
                                </div>
                            </div>
                        ))}
                    </Cargando>
                ) : filtered.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground">
                        <Truck className="h-8 w-8 mx-auto opacity-20 mb-2" />
                        <p className="text-xs">No hay transferencias</p>
                    </div>
                ) : (
                    filtered.map(t => {
                        const cfg = estadoConfig[t.estado] || estadoConfig.pendiente;
                        const destinoBodega = (t as any).destino_bodega_nombre as string | null | undefined;
                        const destino = (t as any).destino_obra_nombre
                            || (destinoBodega ? formatBodegaNombreResponsable(destinoBodega, (t as any).destino_bodega_responsable_nombre) : null)
                            || '—';
                        const isSelected = t.id === selectedId;
                        const fechaStr = new Date(t.fecha_solicitud).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' });
                        const borderLeft = estadoConfig[t.estado]?.borderLeft || 'border-l-gray-300';
                        const flujo = t.tipo_flujo && t.tipo_flujo !== 'solicitud'
                            ? tipoFlujoConfig[t.tipo_flujo] || null
                            : null;
                        const solicitante = (t as any).solicitante_nombre as string | undefined;

                        return (
                            <div
                                key={t.id}
                                onClick={() => onSelect(t.id)}
                                className={cn(
                                    "cursor-pointer transition-all px-3 md:px-4 py-1.5 border-l-[3px] border-b border-b-border/50 last:border-b-0",
                                    borderLeft,
                                    isSelected
                                        ? "bg-brand-primary/[0.06]"
                                        : "hover:bg-brand-primary/[0.03]"
                                )}
                            >
                                {/* Fila 1: Código + estado + fecha */}
                                <div className="flex items-center gap-1.5 min-w-0">
                                    <span className={cn(
                                        "text-xs font-bold shrink-0",
                                        isSelected ? "text-green-700 dark:text-green-300" : "text-brand-dark"
                                    )}>
                                        {t.codigo}
                                    </span>
                                    <span className={cn("text-caption font-bold px-1.5 py-0.5 rounded border leading-none shrink-0", cfg.classes)}>
                                        {cfg.label}
                                    </span>
                                    <span className="text-label text-muted-foreground/60 tabular-nums ml-auto shrink-0">
                                        {fechaStr}
                                    </span>
                                </div>

                                {/* Fila 2: Destino · tipo de flujo */}
                                <div className="flex items-center gap-1 mt-0.5 text-label text-muted-foreground min-w-0">
                                    <ArrowRight className="h-2.5 w-2.5 shrink-0 text-muted-foreground/40" />
                                    <span className="truncate font-medium">{destino}</span>
                                    {flujo && (
                                        <>
                                            <span className="text-muted-foreground/30 shrink-0">·</span>
                                            <span className="truncate shrink-0 text-muted-foreground/70">{flujo.label}</span>
                                        </>
                                    )}
                                    {solicitante && (
                                        <>
                                            <span className="text-muted-foreground/30 shrink-0">·</span>
                                            <span className="truncate shrink-0 text-muted-foreground/70">{solicitante}</span>
                                        </>
                                    )}
                                </div>
                            </div>
                        );
                    })
                )}
                {!esDesktop && pie}
            </div>

            {/* La lista solo trae la primera página del backend: si hay más, ofrecer el
                histórico completo. Oculto durante búsqueda client-side (contaría mal). */}
            {esDesktop && pie}
        </div>
    );
};

export default TransferenciasList;
