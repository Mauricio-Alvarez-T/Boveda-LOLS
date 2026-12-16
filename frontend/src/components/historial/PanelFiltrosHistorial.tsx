/**
 * Contenido del riel de filtros del Historial (el mismo FiltrosRail de Gestiones → Trabajadores): una columna,
 * cada filtro con su rótulo. Los atajos de un clic (Hoy, Borrados, Lo mío…) quedan fuera, en la barra.
 */
import React, { useMemo } from 'react';
import { Select } from '../ui/Select';
import { Input } from '../ui/Input';
import { cn } from '../../utils/cn';
import { opcionesModulo, etiquetaTipoEntidad, etiquetaFiltroAccion } from '../../utils/historialRegistro';
import { ACCIONES_FILTRO, type FiltrosHistorial } from './historialFiltros';
import type { OpcionesFiltroHistorial } from './tipos';

interface Props {
    filtros: FiltrosHistorial;
    opciones: OpcionesFiltroHistorial | null;
    onCambio: (cambio: Partial<FiltrosHistorial>) => void;
}

const Rotulo: React.FC<{ children: React.ReactNode; htmlFor?: string }> = ({ children, htmlFor }) => (
    <label htmlFor={htmlFor} className="mb-1.5 block text-caption font-semibold uppercase tracking-wider text-muted-foreground">{children}</label>
);

export const PanelFiltrosHistorial: React.FC<Props> = ({ filtros, opciones, onCambio }) => {
    const usuarios = useMemo(
        () => [{ value: '', label: 'Todas' }, ...(opciones?.usuarios ?? []).map(u => ({ value: String(u.id), label: u.nombre }))],
        [opciones],
    );
    const modulos = useMemo(
        () => [{ value: '', label: 'Todos' }, ...opcionesModulo(opciones?.modulos ?? []).map(m => ({ value: m.valor, label: m.etiqueta }))],
        [opciones],
    );
    const tipos = useMemo(
        () => [{ value: '', label: 'Todo' }, ...(opciones?.entidad_tipos ?? [])
            .map(t => ({ value: t, label: etiquetaTipoEntidad(t) }))
            .sort((a, b) => a.label.localeCompare(b.label, 'es'))],
        [opciones],
    );
    const toggleAccion = (a: string) =>
        onCambio({ accion: filtros.accion.includes(a) ? filtros.accion.filter(x => x !== a) : [...filtros.accion, a] });

    return (
        <div className="flex flex-col gap-5 py-2">
            <div>
                <Rotulo htmlFor="historial-persona">Quién lo hizo</Rotulo>
                <Select id="historial-persona" options={usuarios} value={filtros.usuario_id}
                    onChange={e => onCambio({ usuario_id: e.target.value })} className="h-10 text-sm" />
            </div>
            <div>
                <Rotulo htmlFor="historial-modulo">Módulo</Rotulo>
                <Select id="historial-modulo" options={modulos} value={filtros.modulo}
                    onChange={e => onCambio({ modulo: e.target.value })} className="h-10 text-sm" />
            </div>
            <div>
                <Rotulo htmlFor="historial-tipo">Sobre qué</Rotulo>
                <Select id="historial-tipo" options={tipos} value={filtros.entidad_tipo}
                    onChange={e => onCambio({ entidad_tipo: e.target.value })} className="h-10 text-sm" />
            </div>

            <div>
                <Rotulo>Fechas</Rotulo>
                <div className="grid grid-cols-2 gap-2">
                    <div>
                        <label htmlFor="historial-desde" className="sr-only">Desde</label>
                        <Input id="historial-desde" type="date" value={filtros.desde} max={filtros.hasta || undefined}
                            onChange={e => onCambio({ desde: e.target.value })} className="h-10 text-sm" aria-label="Desde" />
                    </div>
                    <div>
                        <label htmlFor="historial-hasta" className="sr-only">Hasta</label>
                        <Input id="historial-hasta" type="date" value={filtros.hasta} min={filtros.desde || undefined}
                            onChange={e => onCambio({ hasta: e.target.value })} className="h-10 text-sm" aria-label="Hasta" />
                    </div>
                </div>
            </div>

            <div>
                <Rotulo>Qué se hizo</Rotulo>
                {/* Formato único de menús (diseno.md §9.13): pista y opciones rectangulares; varias a la vez. */}
                <div className="flex flex-wrap gap-1 rounded-2xl bg-muted p-1" role="group" aria-label="Qué se hizo">
                    {ACCIONES_FILTRO.map(a => {
                        const activa = filtros.accion.includes(a);
                        return (
                            // eslint-disable-next-line no-restricted-syntax -- chip de filtro multi-select con texto (estado por relleno + aria-pressed)
                            <button key={a} type="button" aria-pressed={activa} onClick={() => toggleAccion(a)}
                                className={cn('rounded-xl px-3 py-1.5 text-caption font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40',
                                    activa ? 'bg-brand-primary text-white' : 'text-muted-foreground hover:bg-background hover:text-brand-dark')}>
                                {etiquetaFiltroAccion(a)}
                            </button>
                        );
                    })}
                </div>
            </div>

            <label className="flex cursor-pointer select-none items-start gap-2.5">
                <input type="checkbox" checked={filtros.incluir_logins}
                    onChange={e => onCambio({ incluir_logins: e.target.checked })}
                    className="mt-0.5 h-4 w-4 cursor-pointer rounded accent-brand-primary" />
                <span className="text-sm text-brand-dark">
                    Incluir inicios de sesión
                    <span className="block text-caption text-muted-foreground">Ocultos por defecto: son muchos y casi nunca se buscan.</span>
                </span>
            </label>
        </div>
    );
};
