import React from 'react';
import { cn } from '../../../../utils/cn';
import { CIFRA, PILDORA } from '../fichasInicio';
import type { TonoTarjeta } from '../tarjetaActiva';

const FOCO = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const ANILLO: Record<TonoTarjeta, string> = {
    rojo: 'ring-red-500', ambar: 'ring-amber-500', azul: 'ring-blue-500', verde: 'ring-green-600', neutro: 'ring-border',
};

/** Un paso del circuito ya armado por cada vista (cada una decide textos, marca y adónde lleva). */
export interface PasoCircuitoVista {
    key: string;
    total: number;
    texto: string;
    /** null = sin resaltar (círculo chico y gris). */
    tono: TonoTarjeta | null;
    bajada: React.ReactNode;
    /** «hasta N días» ya armado; null = no se muestra. Solo desde 640 px. */
    hasta: string | null;
    nota?: string;
    aria: string;
    title?: string;
    onClick: () => void;
}

/**
 * El circuito en UNA línea (≈ 80 px): tres círculos unidos con su conteo (Pedida → Aprobada → Recibida, sin
 * «Despachada»: don Luis 2026-10-23); los pasos resaltados, más grandes, en su color y con anillo. Desde 640 px, bajo
 * cada uno, «hasta N días». Ancho tope de 672 px para que en el computador se lea como un camino. Lo usan las vistas
 * de quien aprueba, de obra y del superadmin (antes, tres copias del mismo marcado).
 * `compacto`: bajo 640 px los nombres en `text-label`, para que no se peguen a 360 px (superadmin).
 */
export const CircuitoTres: React.FC<{ pasos: PasoCircuitoVista[]; etiqueta: string; className?: string; compacto?: boolean }> = ({
    pasos, etiqueta, className, compacto,
}) => (
    <ol aria-label={etiqueta} className={cn('grid w-full max-w-2xl grid-cols-3', className)}>
        {pasos.map((p, i) => (
            <li key={p.key} className="relative min-w-0">
                {/* La línea va de centro a centro de los círculos (columnas parejas). */}
                {i > 0 && <span className="absolute right-1/2 top-[21px] z-0 h-0.5 w-full bg-border" aria-hidden />}
                {/* eslint-disable-next-line no-restricted-syntax -- etapa del circuito: abre su lista */}
                <button type="button" onClick={p.onClick} aria-label={p.aria} title={p.title}
                    className={cn('relative z-10 flex min-h-11 w-full min-w-0 flex-col items-center gap-0.5 rounded-xl px-0.5 pb-1 text-center transition-colors duration-200 hover:bg-muted/50', FOCO)}>
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-card">
                        <span className={cn('flex items-center justify-center rounded-full font-bold tabular-nums',
                            p.tono ? cn('h-11 w-11 text-base ring-2', PILDORA[p.tono], ANILLO[p.tono]) : 'h-9 w-9 bg-muted text-sm text-foreground')}>
                            {p.total}
                        </span>
                    </span>
                    <span className={cn(compacto ? 'mt-0.5 text-xs leading-tight max-sm:text-label' : 'mt-0.5 text-xs leading-tight',
                        p.tono ? 'font-bold text-foreground' : 'font-medium text-zinc-700 dark:text-zinc-300')}>{p.texto}</span>
                    <span className={cn('leading-tight', p.tono ? cn('text-xs font-semibold', CIFRA[p.tono]) : 'text-label text-muted-foreground')}>
                        {p.bajada}
                    </span>
                    {p.hasta !== null && (
                        <span className="text-label leading-tight text-muted-foreground max-sm:hidden">{p.hasta}</span>
                    )}
                    {p.nota && <span className="text-label leading-tight text-muted-foreground">{p.nota}</span>}
                </button>
            </li>
        ))}
    </ol>
);
