import React from 'react';
import { Lightbulb } from 'lucide-react';
import { cn } from '../../utils/cn';
import { useBordesScroll } from '../../hooks/useBordesScroll';
import { useMisIdeasResumen } from '../../hooks/useIdeas';
import { ETIQUETA_BUZON_IDEAS } from '../ideas/ideasConfig';
import { GloboAviso } from './GloboAviso';
import { GRUPOS_TODO, NOMBRE_TODO, type ClaveModulo } from './puestosBarra';
import type { ItemMenu } from './useMenuPrincipal';

const CLASE_BALDOSA = 'flex min-w-0 select-none flex-col items-center gap-1.5 rounded-2xl py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50 [-webkit-touch-callout:none]';
// En pantallas bajas (celulares chicos, o con la barra de direcciones a la vista) los íconos se achican: todo cabe sin deslizar.
const CLASE_ICONO = 'relative flex h-[3.875rem] w-[3.875rem] items-center justify-center rounded-[1.3rem] border border-border transition-[background-color,color,scale] duration-200 [@media(max-height:700px)]:h-12 [@media(max-height:700px)]:w-12 [@media(max-height:700px)]:rounded-2xl';

// El nombre nunca se corta con «…»: en un teléfono angosto «Presupuestos» se pasa unos píxeles de su columna, centrado.
const CLASE_NOMBRE = 'whitespace-nowrap text-xs font-bold leading-tight tracking-tight text-foreground max-[340px]:text-label max-[340px]:tracking-tighter';

export interface GestosBaldosa {
    onPointerDown: (e: React.PointerEvent, clave: ClaveModulo) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onPointerUp: () => void;
    onPointerCancel: () => void;
}

interface Props {
    items: ItemMenu[];
    onTocar: (item: ItemMenu) => void;
    gestos: GestosBaldosa;
    /** Módulo en la mano (arrastrando o elegido). */
    llevando: ClaveModulo | null;
    /** Se está arrastrando: su baldosa queda vacía (lo que se ve es lo que lleva el dedo). */
    arrastrando: boolean;
    /** «Elegir tocando», para quien no pueda o no quiera arrastrar. */
    eligiendo: boolean;
    onElegir: () => void;
    ayuda: string;
    /** Quien no revisa ideas tiene aquí «Comparte tu idea» (abre su ventana, no es una sección). */
    onIdea?: () => void;
}

/**
 * «Todo» (diseno.md §9.22): todas las secciones de la persona, por grupo. Tocar una entra; arrastrarla a la barra de abajo
 * la deja fija ahí. Reemplaza al menú que entraba como un telón desde la izquierda (Marcos y Mauricio 2026-12-16).
 */
export const TodoMovil: React.FC<Props> = ({ items, onTocar, gestos, llevando, arrastrando, eligiendo, onElegir, ayuda, onIdea }) => {
    const { novedades } = useMisIdeasResumen();
    const grupos = GRUPOS_TODO
        .map(g => ({ titulo: g.titulo, items: g.claves.map(c => items.find(i => i.clave === c)).filter((i): i is ItemMenu => !!i) }))
        .map((g, i, todos) => ({ ...g, idea: !!onIdea && i === todos.length - 1 }))
        .filter(g => g.items.length > 0 || g.idea);
    const { ref, antes, despues } = useBordesScroll<HTMLElement>(items.length, 'y');
    return (
        <section ref={ref} aria-label="Todas las secciones"
            className="absolute inset-0 z-30 flex flex-col overflow-y-auto overscroll-contain bg-background px-3 pt-1 pb-[var(--alto-barra)] md:hidden">
            <div className="todo-entra flex flex-col gap-4 [@media(max-height:700px)]:gap-2">
                {grupos.map(g => (
                    <div key={g.titulo} className="rounded-[1.6rem] border border-border bg-card px-2 pb-4 pt-4 [@media(max-height:700px)]:pb-1 [@media(max-height:700px)]:pt-2">
                        <h2 className="px-2 pb-3 text-sm font-bold text-muted-foreground [@media(max-height:700px)]:pb-1">{g.titulo}</h2>
                        <div className="grid grid-cols-4">
                            {g.items.map(item => {
                                const clave = item.clave as ClaveModulo;
                                const enMano = llevando === clave;
                                return (
                                    // eslint-disable-next-line no-restricted-syntax -- baldosa de módulo (ícono grande + nombre) que además se arrastra
                                    <button key={clave} type="button" onClick={() => onTocar(item)}
                                        aria-pressed={eligiendo ? enMano : undefined}
                                        aria-label={item.badge ? `${item.label}: ${item.badgeTitle ?? `${item.badge} por vencer o vencidos`}` : item.label}
                                        onPointerDown={e => gestos.onPointerDown(e, clave)} onPointerMove={gestos.onPointerMove}
                                        onPointerUp={gestos.onPointerUp} onPointerCancel={gestos.onPointerCancel}
                                        onContextMenu={e => e.preventDefault()}
                                        // `touch-none`: si no, el navegador toma el gesto como deslizar y corta el arrastre. Si la
                                        // pantalla es tan baja que hay que deslizar, manda deslizar (queda «elegir tocando»).
                                        className={cn(CLASE_BALDOSA, antes || despues ? 'touch-pan-y' : 'touch-none')}>
                                        <span className={cn(CLASE_ICONO,
                                            enMano && arrastrando ? 'scale-90 border-dashed bg-transparent text-transparent'
                                                : enMano ? 'scale-105 border-transparent bg-brand-primary text-white'
                                                    : 'bg-muted text-foreground')}>
                                            <item.icon className="h-[1.7rem] w-[1.7rem] [@media(max-height:700px)]:h-6 [@media(max-height:700px)]:w-6" aria-hidden />
                                            {!enMano && <GloboAviso n={item.badge} urgente={item.badgeUrgente} className="-right-1.5 -top-1.5 ring-2 ring-card" />}
                                        </span>
                                        <span className={CLASE_NOMBRE}>{NOMBRE_TODO[clave] ?? item.label}</span>
                                    </button>
                                );
                            })}
                            {g.idea && (
                                // eslint-disable-next-line no-restricted-syntax -- baldosa igual a las de los módulos; abre la ventana de ideas
                                <button type="button" onClick={onIdea} aria-label={novedades > 0 ? `${ETIQUETA_BUZON_IDEAS}: ${novedades} con novedades` : ETIQUETA_BUZON_IDEAS} className={CLASE_BALDOSA}>
                                    <span className={cn(CLASE_ICONO, 'bg-muted text-foreground')}>
                                        <Lightbulb className="h-[1.7rem] w-[1.7rem] [@media(max-height:700px)]:h-6 [@media(max-height:700px)]:w-6" aria-hidden />
                                        <GloboAviso n={novedades} className="-right-1.5 -top-1.5 ring-2 ring-card" />
                                    </span>
                                    <span className={CLASE_NOMBRE}>Su idea</span>
                                </button>
                            )}
                        </div>
                    </div>
                ))}
            </div>
            {/* La ayuda es también un botón: quien no pueda arrastrar toca aquí, después el módulo y después su lugar. */}
            {/* eslint-disable-next-line no-restricted-syntax -- línea de ayuda que se puede tocar */}
            <button type="button" onClick={onElegir} aria-pressed={eligiendo}
                className={cn('mx-auto mt-auto min-h-11 max-w-full rounded-full px-4 py-2 text-center text-section font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50',
                    llevando || eligiendo ? 'text-green-700 dark:text-green-300' : 'text-muted-foreground')}>
                <span role="status">{ayuda}</span>
            </button>
        </section>
    );
};
