/**
 * Buscador con sugerencias del Análisis «Por trabajador»: nombre, apellido o RUT (sin puntos ni tildes), con el
 * mismo motor que la grilla de Gestiones (`utils/busquedaTrabajadores`). Incluye desvinculados. Teclado: ↑/↓
 * mueven, Enter elige, Esc limpia. Patrón combobox de WAI-ARIA (el foco se queda en el input).
 */
import React, { useId, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '../../../utils/cn';
import { buscarPersonas, nombreCompleto, type Persona, type PersonaIndexada } from './analisis';

export const BuscadorPersona: React.FC<{
    indice: PersonaIndexada[] | null;
    onElegir: (p: Persona) => void;
    compacto?: boolean;
    autoFocus?: boolean;
}> = ({ indice, onElegir, compacto = false, autoFocus = false }) => {
    const [q, setQ] = useState('');
    const [activa, setActiva] = useState(0);
    const [abierto, setAbierto] = useState(false);
    const id = useId();
    const sugerencias = useMemo(() => (indice ? buscarPersonas(indice, q) : []), [indice, q]);
    const mostrar = abierto && q.trim().length > 0;

    const elegir = (p: Persona | undefined) => {
        if (!p) return;
        onElegir(p);
        setQ('');
        setAbierto(false);
    };
    const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setAbierto(true); setActiva(a => Math.min(a + 1, sugerencias.length - 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActiva(a => Math.max(a - 1, 0)); }
        else if (e.key === 'Enter') { e.preventDefault(); elegir(sugerencias[activa]); }
        else if (e.key === 'Escape') { setQ(''); setAbierto(false); }
    };

    return (
        <div className={cn('relative w-full', compacto ? 'max-w-sm' : 'max-w-xl')}>
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
                type="search"
                role="combobox"
                aria-expanded={mostrar}
                aria-controls={`${id}-lista`}
                aria-activedescendant={mostrar && sugerencias[activa] ? `${id}-op-${sugerencias[activa].id}` : undefined}
                aria-autocomplete="list"
                aria-label="Buscar trabajador por nombre o RUT"
                placeholder={!indice ? 'Cargando trabajadores…' : compacto ? 'Buscar otro…' : 'Buscar por nombre o RUT…'}
                disabled={!indice}
                autoFocus={autoFocus}
                value={q}
                onChange={e => { setQ(e.target.value); setActiva(0); setAbierto(true); }}
                onFocus={() => setAbierto(true)}
                onBlur={() => setAbierto(false)}
                onKeyDown={onKey}
                className={cn('w-full rounded-xl border border-input bg-card pl-9 pr-3 text-ui text-brand-dark placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring',
                    compacto ? 'h-9' : 'h-11')}
            />
            {mostrar && (
                <ul id={`${id}-lista`} role="listbox" aria-label="Trabajadores que coinciden"
                    className="absolute left-0 right-0 top-full z-20 mt-1 max-h-80 overflow-auto rounded-2xl border border-border bg-card p-1 shadow-[var(--shadow-md)]">
                    {sugerencias.length === 0 && (
                        <li className="px-3 py-3 text-caption text-muted-foreground">Nadie coincide con «{q.trim()}»</li>
                    )}
                    {sugerencias.map((p, i) => (
                        <li key={p.id} id={`${id}-op-${p.id}`} role="option" aria-selected={i === activa}
                            // mousedown (no click): elige antes de que el blur del input cierre la lista.
                            onMouseDown={e => { e.preventDefault(); elegir(p); }}
                            onMouseEnter={() => setActiva(i)}
                            className={cn('flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2',
                                i === activa ? 'bg-muted' : '')}>
                            <span className="min-w-0">
                                <span className="block truncate text-ui font-semibold text-brand-dark">{nombreCompleto(p)}</span>
                                <span className="block truncate text-caption text-muted-foreground">
                                    {[p.rut, p.cargo, p.obra].filter(Boolean).join(' · ')}
                                </span>
                            </span>
                            {!p.activo && (
                                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-micro font-semibold text-muted-foreground">Desvinculado</span>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};
