import React, { useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Bell, Building2, Calendar, ChevronLeft, ChevronRight, ClipboardList, FileDown, HardHat } from 'lucide-react';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { NumeroRodante } from '../../ui/NumeroRodante';
import { BordeScroll } from '../../ui/BordeScroll';
import { ListaImportante } from '../../layout/ListaImportante';
import type { AvisosImportantes } from '../../layout/useAvisosImportantes';
import type { ObraEnPreparacion } from '../../dashboard/widgets/resumenSinLista';
import { useBordesScroll } from '../../../hooks/useBordesScroll';
import { useTheme } from '../../../context/ThemeContext';
import { cn } from '../../../utils/cn';
import { chipStyle } from '../chipEstado';
import { fechaCorta } from '../fechaCorta';
import type { EstadoAsistencia } from '../../../types/entities';

export interface ContadorEstado {
    count: number;
    estado: EstadoAsistencia;
}

/** Todo lo que estaba en la barra de arriba y en la cabecera del celular (opción 9A, Marcos 2026-12-15). */
export interface DatosMenuIsla {
    date: string;
    setDate: (d: string) => void;
    navigateDate: (offset: number) => void;
    /** El día se está cargando: los contadores son los del día anterior y van apagados. */
    cargando: boolean;
    total: number;
    desglose: ContadorEstado[];
    statusFilter: number | null;
    onStatusFilter: (estadoId: number | null) => void;
    obraId: number | null;
    obraNombre: string;
    obras: { id: number; nombre: string }[];
    onObra: (id: number | null) => void;
    empresaId: number | null;
    empresas: { id: number; nombre: string }[];
    onEmpresa: (id: number | null) => void;
    /** Pestaña «Actividades»; sin permiso (o sin obra) no está. */
    onActividades?: () => void;
    /** Reporte mensual en Excel; sin permiso no está. */
    reporte: {
        mes: string;
        anio: string;
        onMes: (v: string) => void;
        onAnio: (v: string) => void;
        onExportar: () => void;
    } | null;
}

interface MenuIslaMovilProps {
    id: string;
    datos: DatosMenuIsla;
    avisos: AvisosImportantes;
    onYaEmpezo: (o: ObraEnPreparacion) => void;
    onCerrar: () => void;
}

const MESES = [
    ['01', 'Enero'], ['02', 'Febrero'], ['03', 'Marzo'], ['04', 'Abril'], ['05', 'Mayo'], ['06', 'Junio'],
    ['07', 'Julio'], ['08', 'Agosto'], ['09', 'Septiembre'], ['10', 'Octubre'], ['11', 'Noviembre'], ['12', 'Diciembre'],
];
const ANIOS = ['2024', '2025', '2026', '2027'];
/** Cómo se lee cada estado en su contador; los demás llevan el nombre que tengan en Configuración. */
const ROTULO_ESTADO: Record<string, string> = { A: 'Asisten', F: 'Faltan' };
// `@container`: en 360 px el azulejo mide 150 px y sus textos van un punto más chicos para no cortarse.
const CLASE_AZULEJO = '@container relative flex min-h-16 w-full min-w-0 items-center gap-2.5 max-[380px]:gap-2 rounded-2xl bg-muted px-2.5 max-[380px]:px-2 py-2 text-left transition-transform active:scale-[0.98] has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-brand-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40';
const CLASE_SELECT = 'h-12 w-full rounded-xl border border-border bg-card px-3 text-base font-medium text-foreground outline-none focus:border-brand-primary';

const ContenidoAzulejo: React.FC<{ icono: React.ElementType; titulo: string; detalle: string; tono?: 'neutro' | 'accion' | 'aviso' }> = ({
    icono: Icono, titulo, detalle, tono = 'neutro',
}) => (
    <>
        <span aria-hidden className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full @max-[10rem]:h-9 @max-[10rem]:w-9 @max-[8.5rem]:h-8 @max-[8.5rem]:w-8',
            tono === 'accion' ? 'bg-brand-primary text-white' : tono === 'aviso' ? 'bg-red-600 text-white' : 'bg-foreground/10 text-foreground')}>
            <Icono className="h-5 w-5" />
        </span>
        <span className="min-w-0 leading-tight">
            <span className="block truncate text-ui font-bold text-foreground @max-[10rem]:text-sm @max-[8.5rem]:text-section">{titulo}</span>
            <span className="block truncate text-section text-muted-foreground @max-[10rem]:text-xs @max-[8.5rem]:text-label">{detalle}</span>
        </span>
    </>
);

/** Azulejo que abre la lista del teléfono (obra, empresa): el `<select>` va encima, transparente. */
const AzulejoLista: React.FC<{
    icono: React.ElementType; titulo: string; detalle: string; tono?: 'neutro' | 'accion'; etiqueta: string;
    valor: number | null; todas: string; opciones: { id: number; nombre: string }[]; onElegir: (id: number | null) => void;
    className?: string;
}> = ({ etiqueta, valor, todas, opciones, onElegir, className, ...contenido }) => (
    <div className={cn(CLASE_AZULEJO, className)}>
        <ContenidoAzulejo {...contenido} />
        <select
            aria-label={etiqueta}
            value={valor ?? ''}
            onChange={e => onElegir(e.target.value ? Number(e.target.value) : null)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        >
            <option value="">{todas}</option>
            {opciones.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        </select>
    </div>
);

const CabeceraVista: React.FC<{ titulo: string; onVolver: () => void; children?: React.ReactNode }> = ({ titulo, onVolver, children }) => (
    <div className="flex items-center gap-1">
        <IconButton aria-label="Volver al menú de la lista" onClick={onVolver} icon={<ChevronLeft className="h-5 w-5" />} className="h-11 w-11 shrink-0 rounded-full text-muted-foreground" />
        <h2 className="min-w-0 flex-1 truncate text-base font-bold text-foreground">{titulo}</h2>
        {children}
    </div>
);

/** Aire entre el borde de arriba de la hoja y lo que la recorta (px). */
const AIRE_ARRIBA = 8;

/**
 * Alto que le cabe a la hoja: desde la isla hasta el borde de arriba de la primera caja que la recorta (`overflow`
 * distinto de `visible`). Con la franja de pruebas o el aviso «Los avisos de Bóveda están desactivados» arriba, esa caja
 * empieza más abajo y `100dvh` ya no sirve (diseno.md §8.16): la cabecera de «Importante» (con su «Volver») y el primer
 * aviso quedaban cortados y no se alcanzaban ni deslizando (2026-12-17). Se vuelve a medir si esa caja cambia de alto
 * (se cierra el aviso, se gira el teléfono).
 */
const useAltoDisponible = (ref: React.RefObject<HTMLElement | null>): number | null => {
    const [alto, setAlto] = useState<number | null>(null);
    useLayoutEffect(() => {
        const ancla = ref.current?.parentElement;
        if (!ancla) return;
        let recorte = ancla.parentElement;
        while (recorte && recorte !== document.body && getComputedStyle(recorte).overflowY === 'visible') recorte = recorte.parentElement;
        const caja = recorte && recorte !== document.body ? recorte : null;
        const medir = () => {
            const arriba = Math.max(0, caja?.getBoundingClientRect().top ?? 0);
            setAlto(Math.max(0, Math.floor(ancla.getBoundingClientRect().bottom - arriba - AIRE_ARRIBA)));
        };
        medir();
        const ro = typeof ResizeObserver === 'undefined' || !caja ? null : new ResizeObserver(medir);
        if (ro && caja) ro.observe(caja);
        window.addEventListener('resize', medir);
        return () => { ro?.disconnect(); window.removeEventListener('resize', medir); };
    }, [ref]);
    return alto;
};

/**
 * Panel que sube desde la isla de «Pasar lista» en el celular: la fecha, los contadores (que filtran), y los azulejos
 * Obra, Actividades, Avisos, Empresa y Reporte (las secciones de Bóveda están en la barra de abajo). Reemplaza la barra de arriba y la cabecera de la lista. Va detrás
 * de la isla (por eso el espacio de abajo) y se cierra al elegir algo, al tocar lo oscuro o con Escape.
 */
export const MenuIslaMovil: React.FC<MenuIslaMovilProps> = ({ id, datos: d, avisos, onYaEmpezo, onCerrar }) => {
    const [vista, setVista] = useState<'inicio' | 'avisos' | 'reporte'>('inicio');
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === 'dark';
    const { ref: refContadores, antes, despues } = useBordesScroll<HTMLDivElement>(d.desglose.map(x => x.estado.id).join(','));
    // Tope: 30 días hacia adelante (misma regla que la fecha del computador). El pasado no se limita.
    const [maxFecha] = useState(() => new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]);
    const y = (accion: () => void) => () => { onCerrar(); accion(); };
    // Si el último aviso se resuelve con la lista de avisos abierta, se vuelve al menú.
    const vistaReal = vista === 'avisos' && avisos.n === 0 ? 'inicio' : vista;
    // Con un número impar de azulejos (según los permisos), la obra ocupa la fila entera: no queda un hueco.
    const azulejos = 2 + [d.onActividades, avisos.n > 0, d.reporte].filter(Boolean).length;
    const empresa = d.empresas.find(e => e.id === d.empresaId)?.nombre;
    const refHoja = useRef<HTMLElement>(null);
    const altoDisponible = useAltoDisponible(refHoja);

    return (
        <motion.section
            ref={refHoja}
            id={id}
            aria-label="Fecha, obra y más opciones"
            style={altoDisponible === null ? undefined : { maxHeight: `min(calc(100dvh - 2rem), ${altoDisponible}px)` }}
            initial={{ opacity: 0, scale: 0.9, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16, transition: { duration: 0.14 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="pointer-events-auto absolute inset-x-0 bottom-0 max-h-[calc(100dvh-2rem)] origin-[2rem_100%] overflow-y-auto overscroll-contain rounded-[2rem] border border-border bg-popover px-3 pb-[4.75rem] pt-3 shadow-[var(--shadow-dense)]"
        >
            {vistaReal === 'inicio' && (
                <div className="space-y-2">
                    <div className="flex items-center justify-between rounded-2xl bg-muted p-1">
                        <IconButton aria-label="Día anterior" onClick={() => d.navigateDate(-1)} icon={<ChevronLeft className="h-5 w-5" />} className="h-11 w-11 shrink-0 rounded-xl text-muted-foreground" />
                        <div className="relative flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-brand-primary/40">
                            <Calendar className="h-4 w-4 shrink-0 text-brand-primary" aria-hidden />
                            <span className="truncate text-body font-bold text-foreground" aria-hidden>{fechaCorta(d.date)}-{d.date.slice(0, 4)}</span>
                            <input
                                type="date"
                                aria-label="Fecha de la lista"
                                value={d.date}
                                max={maxFecha}
                                onChange={e => { if (e.target.value) d.setDate(e.target.value); }}
                                // En el computador la lista de fechas solo se abre desde su ícono, que aquí no se ve.
                                onClick={e => { try { e.currentTarget.showPicker?.(); } catch { /* el teléfono lo abre solo */ } }}
                                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                            />
                        </div>
                        <IconButton aria-label="Día siguiente" onClick={() => d.navigateDate(1)} icon={<ChevronRight className="h-5 w-5" />} className="h-11 w-11 shrink-0 rounded-xl text-muted-foreground" />
                    </div>

                    <div className="relative">
                        <div ref={refContadores} className={cn('flex gap-2 overflow-x-auto scrollbar-none rounded-2xl transition-opacity', d.cargando && 'opacity-40')}>
                            {/* eslint-disable-next-line no-restricted-syntax -- contador que filtra la lista (cifra + rótulo), no un botón de acción */}
                            <button type="button" aria-pressed={d.statusFilter === null} onClick={y(() => d.onStatusFilter(null))}
                                className="flex h-12 min-w-[6.25rem] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-muted px-2.5 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-primary/40">
                                <span className="text-title-sm font-black tabular-nums"><NumeroRodante value={d.total} /></span>
                                <span className="truncate text-section font-semibold">Total</span>
                            </button>
                            {d.desglose.map(({ count, estado }) => {
                                const activo = d.statusFilter === estado.id;
                                return (
                                    // eslint-disable-next-line no-restricted-syntax -- contador que filtra la lista, con el color del estado
                                    <button type="button" key={estado.id} aria-pressed={activo} onClick={y(() => d.onStatusFilter(activo ? null : estado.id))}
                                        style={chipStyle(estado.color, activo, isDark)}
                                        className={cn('flex h-12 min-w-[6.25rem] max-w-44 flex-1 items-center justify-center gap-1.5 rounded-2xl border px-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset', activo && 'ring-2 ring-inset')}>
                                        <span className="text-title-sm font-black tabular-nums"><NumeroRodante value={count} /></span>
                                        <span className="truncate text-section font-semibold">{ROTULO_ESTADO[estado.codigo] ?? estado.nombre}</span>
                                    </button>
                                );
                            })}
                        </div>
                        <BordeScroll lado="inicio" visible={antes} />
                        <BordeScroll lado="fin" visible={despues} />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                        <AzulejoLista icono={HardHat} tono="accion" titulo={d.obraNombre} detalle="Cambiar obra" etiqueta="Cambiar obra"
                            className={azulejos % 2 ? 'col-span-2' : undefined}
                            valor={d.obraId} todas="Todas las Obras" opciones={d.obras} onElegir={id => y(() => d.onObra(id))()} />
                        {d.onActividades && (
                            // eslint-disable-next-line no-restricted-syntax -- azulejo del menú (ícono + dos líneas)
                            <button type="button" onClick={y(d.onActividades)} className={CLASE_AZULEJO}>
                                <ContenidoAzulejo icono={ClipboardList} titulo="Actividades" detalle="Abrir" />
                            </button>
                        )}
                        {avisos.n > 0 && (
                            // eslint-disable-next-line no-restricted-syntax -- azulejo del menú (ícono + dos líneas)
                            <button type="button" aria-label={`Importante: ${avisos.texto}`} onClick={() => { avisos.marcarVistos(); setVista('avisos'); }} className={CLASE_AZULEJO}>
                                <ContenidoAzulejo icono={Bell} tono={avisos.nuevos > 0 ? 'aviso' : 'neutro'} titulo="Avisos" detalle={avisos.n === 1 ? '1 importante' : `${avisos.n} importantes`} />
                            </button>
                        )}
                        <AzulejoLista icono={Building2} titulo="Empresa" detalle={empresa ?? 'Todas'} etiqueta="Filtrar por empresa"
                            valor={d.empresaId} todas="Todas las empresas" opciones={d.empresas} onElegir={id => y(() => d.onEmpresa(id))()} />
                        {d.reporte && (
                            // eslint-disable-next-line no-restricted-syntax -- azulejo del menú (ícono + dos líneas). El tutorial «Reporte Mensual» lo busca por esta etiqueta.
                            <button type="button" aria-label="Reporte Mensual en Excel" onClick={() => setVista('reporte')} className={CLASE_AZULEJO}>
                                <ContenidoAzulejo icono={FileDown} titulo="Reporte" detalle="Excel del mes" />
                            </button>
                        )}
                    </div>
                </div>
            )}

            {vistaReal === 'avisos' && (
                <div className="space-y-2">
                    <CabeceraVista titulo="Importante" onVolver={() => setVista('inicio')}>
                        <span className="mr-1 rounded-full bg-red-600 px-2 py-0.5 text-label font-bold text-white tabular-nums">{avisos.n}</span>
                    </CabeceraVista>
                    <div className="overflow-hidden rounded-2xl border border-border">
                        <ListaImportante avisos={avisos} onCerrar={onCerrar} onYaEmpezo={onYaEmpezo} />
                    </div>
                </div>
            )}

            {vistaReal === 'reporte' && d.reporte && (
                <div className="space-y-3">
                    <CabeceraVista titulo="Reporte mensual" onVolver={() => setVista('inicio')} />
                    <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-1">
                            <span className="block px-1 text-section font-semibold text-muted-foreground">Mes</span>
                            <select value={d.reporte.mes} onChange={e => d.reporte?.onMes(e.target.value)} className={CLASE_SELECT}>
                                {MESES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                            </select>
                        </label>
                        <label className="block space-y-1">
                            <span className="block px-1 text-section font-semibold text-muted-foreground">Año</span>
                            <select value={d.reporte.anio} onChange={e => d.reporte?.onAnio(e.target.value)} className={CLASE_SELECT}>
                                {ANIOS.map(a => <option key={a} value={a}>{a}</option>)}
                            </select>
                        </label>
                    </div>
                    <Button onClick={y(d.reporte.onExportar)} leftIcon={<FileDown className="h-5 w-5" />} title="Reporte Mensual" className="h-12 w-full text-base font-bold">
                        Exportar Excel
                    </Button>
                </div>
            )}
        </motion.section>
    );
};
