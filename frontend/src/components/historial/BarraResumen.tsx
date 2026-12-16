/**
 * Franja de cifras arriba de la lista (2026-12-16): cuántos registros hay en lo que se está mirando, cuántos
 * fueron borrados, cuántas personas y quiénes registran más. Usa los MISMOS filtros que la lista
 * (GET /logs/resumen). «Borrados» y cada persona se pueden pinchar: filtran.
 */
import React from 'react';
import { Trash2, UserRound } from 'lucide-react';
import { cn } from '../../utils/cn';
import { NumeroRodante } from '../ui/NumeroRodante';
import { Skeleton } from '../ui/Skeleton';
import type { ResumenHistorial } from './tipos';

interface Props {
    resumen: ResumenHistorial | null;
    cargando: boolean;
    periodo: string;
    soloBorrados: boolean;
    usuarioId: string;
    onBorrados: () => void;
    onPersona: (usuarioId: number) => void;
    /** En la columna angosta de la lista (con panel de detalle): las cajas bajan de línea en vez de correrse de lado. */
    compacta?: boolean;
}

const Cifra: React.FC<{ n: number | null; label: string; tono?: 'neutro' | 'critico' }> = ({ n, label, tono = 'neutro' }) => (
    <span className="flex min-w-0 flex-col">
        <span className={cn('text-title-sm font-bold leading-none tabular-nums tracking-tight',
            tono === 'critico' && n ? 'text-red-600 dark:text-red-400' : 'text-brand-dark')}>
            {n === null ? '—' : <NumeroRodante value={n} />}
        </span>
        <span className="mt-1 text-caption font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
    </span>
);

const CAJA = 'flex shrink-0 items-center gap-3 rounded-2xl bg-muted/60 px-4 py-2.5';
const CAJA_COMPACTA = 'flex shrink-0 items-center gap-2.5 rounded-2xl bg-muted/60 px-3 py-2';

export const BarraResumen: React.FC<Props> = ({ resumen, cargando, periodo, soloBorrados, usuarioId, onBorrados, onPersona, compacta = false }) => {
    const n = (v: number | undefined) => (cargando || !resumen ? null : v ?? 0);
    const caja = compacta ? CAJA_COMPACTA : CAJA;
    return (
        <div className={cn('flex shrink-0 items-stretch gap-2 border-b border-border px-3 py-3 sm:px-4',
            compacta ? 'flex-wrap' : 'overflow-x-auto scrollbar-none')} aria-label={`Resumen · ${periodo}`}>
            <div className={caja}>
                <Cifra n={n(resumen?.total)} label={periodo} />
            </div>

            {/* eslint-disable-next-line no-restricted-syntax -- cifra que filtra (toggle con aria-pressed); Button no admite este layout de número + rótulo */}
            <button type="button" onClick={onBorrados} aria-pressed={soloBorrados}
                title={soloBorrados ? 'Quitar el filtro de borrados' : 'Ver solo los borrados'}
                className={cn(caja, 'text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40',
                    soloBorrados ? 'bg-destructive/10 ring-1 ring-destructive/40' : 'hover:bg-muted')}>
                <Trash2 aria-hidden className={cn('h-4 w-4', resumen?.borrados ? 'text-destructive' : 'text-muted-foreground')} />
                <Cifra n={n(resumen?.borrados)} label="Borrados" tono="critico" />
            </button>

            <div className={caja}>
                <Cifra n={n(resumen?.personas)} label={resumen?.personas === 1 ? 'Persona' : 'Personas'} />
            </div>

            <div className={cn(caja, 'gap-2', compacta && 'min-w-0 max-w-full overflow-x-auto scrollbar-none')}>
                <span className="shrink-0 text-caption font-semibold uppercase tracking-wider text-muted-foreground">Más activos</span>
                {cargando || !resumen ? (
                    <span className="flex gap-1.5" aria-hidden><Skeleton className="h-7 w-24 rounded-xl" /><Skeleton className="h-7 w-20 rounded-xl" /></span>
                ) : resumen.top_usuarios.length === 0 ? (
                    <span className="text-caption text-muted-foreground">—</span>
                ) : (
                    resumen.top_usuarios.map(u => {
                        const activo = usuarioId === String(u.usuario_id);
                        return (
                            // eslint-disable-next-line no-restricted-syntax -- chip de persona que filtra (aria-pressed); nombre + cantidad
                            <button key={u.usuario_id} type="button" onClick={() => onPersona(u.usuario_id)} aria-pressed={activo}
                                title={activo ? `Quitar el filtro de ${u.nombre}` : `Ver todo lo que hizo ${u.nombre}`}
                                className={cn('inline-flex max-w-[200px] shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1 text-caption font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40',
                                    activo ? 'bg-brand-primary text-white' : 'bg-card text-brand-dark hover:text-brand-primary')}>
                                <UserRound aria-hidden className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{u.nombre}</span>
                                <span className={cn('tabular-nums', activo ? 'text-white/80' : 'text-muted-foreground')}>{u.n.toLocaleString('es-CL')}</span>
                            </button>
                        );
                    })
                )}
            </div>
        </div>
    );
};
