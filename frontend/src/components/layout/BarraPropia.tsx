import React from 'react';
import { NavLink } from 'react-router-dom';
import { LayoutGrid } from 'lucide-react';
import { cn } from '../../utils/cn';
import { GloboAviso } from './GloboAviso';
import { NOMBRE_BARRA, type ClaveModulo } from './puestosBarra';
import type { ClaveMenu } from './menuLateral';
import type { ItemMenu } from './useMenuPrincipal';

const CLASE_OPCION = 'relative flex h-full min-w-0 flex-1 basis-0 select-none flex-col items-center justify-center gap-1 rounded-2xl text-label font-bold transition-[color,opacity,scale] duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-primary/50 motion-reduce:transition-none';
const ACTIVA = 'text-green-700 dark:text-green-300';
const INACTIVA = 'text-zinc-600 dark:text-zinc-300';

const Contenido: React.FC<{ icono: React.ElementType; texto: string; badge?: number; urgente?: boolean }> = ({ icono: Icono, texto, badge, urgente }) => (
    <>
        <span className="relative inline-flex">
            <Icono className="h-6 w-6" aria-hidden />
            <GloboAviso n={badge} urgente={urgente} className="-right-3 -top-1.5 ring-2 ring-card" />
        </span>
        <span className="max-w-full truncate px-0.5 leading-tight tracking-tight">{texto}</span>
    </>
);

interface Props {
    inicio: ItemMenu;
    /** Los módulos que la persona dejó fijos, en su orden. */
    fijos: ItemMenu[];
    /** Sección abierta; null = ninguna del menú. */
    activa: ClaveMenu | null;
    todoAbierto: boolean;
    onTodo: () => void;
    onIr: (item: ItemMenu, e: React.MouseEvent) => void;
    /** Módulo que se está llevando a la barra (arrastrando o eligiendo): los puestos se marcan. */
    llevando: ItemMenu | null;
    /** Puesto que está bajo el dedo; -1 = ninguno. */
    sobre: number;
    /** El que recién quedó fijo: entra cayendo en su puesto. */
    recien: ClaveModulo | null;
    /** Con «elegir tocando»: deja el módulo en ese puesto. Sin él, los puestos solo se marcan (se está arrastrando). */
    onDejarEn?: (i: number) => void;
}

/**
 * «Su barra» (diseno.md §9.22): fija abajo en el celular, en todas las secciones. Inicio, los módulos que la persona dejó
 * fijos y «Todo». La píldora verde viaja a la sección abierta; si esa sección no está en la barra, «Todo» va en verde.
 * Se esconde al bajar (`useOcultarAlBajar`, §9.21) y las ventanas y los pasos largos la tapan (z-40).
 */
export const BarraPropia = React.forwardRef<HTMLElement, Props>(({
    inicio, fijos, activa, todoAbierto, onTodo, onIr, llevando, sobre, recien, onDejarEn,
}, ref) => {
    const total = fijos.length + 2;
    const indiceFijo = fijos.findIndex(f => f.clave === activa);
    const indice = todoAbierto ? total - 1 : activa === 'inicio' ? 0 : indiceFijo >= 0 ? indiceFijo + 1 : -1;
    const enTodo = todoAbierto || indice === -1;
    const opcion = (item: ItemMenu, i: number) => (
        <NavLink to={item.path} draggable={false} onClick={e => onIr(item, e)}
            aria-current={i === indice ? 'page' : undefined}
            aria-label={item.badge ? `${item.label}: ${item.badgeTitle ?? `${item.badge} por vencer o vencidos`}` : item.label}
            className={cn(CLASE_OPCION, i === indice ? ACTIVA : INACTIVA)}>
            <Contenido icono={item.icon} texto={NOMBRE_BARRA[item.clave] ?? item.label} badge={item.badge} urgente={item.badgeUrgente} />
        </NavLink>
    );
    return (
        <nav ref={ref} aria-label="Secciones"
            className="barra-propia fixed inset-x-0 bottom-0 z-40 h-[var(--alto-barra)] border-t border-border bg-card px-1.5 pt-1.5 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] md:hidden">
            <div className="relative flex h-[3.75rem]">
                {/* La píldora: una sola, se mueve con `translate` (compositor). */}
                <span aria-hidden className={cn('absolute inset-y-0 left-0 px-0.5 transition-[translate,opacity] duration-[380ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none', (indice < 0 || llevando) && 'opacity-0')}
                    style={{ width: `${100 / total}%`, translate: `${Math.max(0, indice) * 100}% 0` }}>
                    <span className="block h-full rounded-2xl bg-green-50 dark:bg-green-500/15" />
                </span>

                {opcion(inicio, 0)}

                {fijos.map((item, i) => (
                    <div key={i} data-puesto={i} className="relative h-full min-w-0 flex-1 basis-0">
                        <div key={item.clave} className={cn('flex h-full', item.clave === recien && 'modulo-cae', llevando && 'transition-[opacity,scale] duration-200', llevando && (sobre === i ? 'scale-75 opacity-25' : 'opacity-60'))}>
                            {opcion(item, i + 1)}
                        </div>
                        {llevando && (onDejarEn ? (
                            // eslint-disable-next-line no-restricted-syntax -- puesto de la barra (recuadro punteado del ancho de la opción)
                            <button type="button" onClick={() => onDejarEn(i)} aria-label={`Dejar ${llevando.label} en lugar de ${item.label}`}
                                className="absolute inset-x-0.5 inset-y-0 rounded-2xl border-2 border-dashed border-green-600 bg-green-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50 dark:border-green-400" />
                        ) : (
                            <span aria-hidden className={cn('pointer-events-none absolute inset-x-0.5 inset-y-0 rounded-2xl border-2 border-dashed transition-colors duration-200',
                                sobre === i ? 'border-green-600 bg-green-500/15 dark:border-green-400' : 'border-zinc-400 dark:border-zinc-500')} />
                        ))}
                    </div>
                ))}

                {/* eslint-disable-next-line no-restricted-syntax -- opción de la barra (ícono + nombre), igual a las de al lado */}
                <button type="button" onClick={onTodo} aria-expanded={todoAbierto} aria-label="Todo: ver todas las secciones"
                    className={cn(CLASE_OPCION, enTodo ? ACTIVA : INACTIVA)}>
                    <Contenido icono={LayoutGrid} texto="Todo" />
                </button>
            </div>
        </nav>
    );
});
BarraPropia.displayName = 'BarraPropia';
