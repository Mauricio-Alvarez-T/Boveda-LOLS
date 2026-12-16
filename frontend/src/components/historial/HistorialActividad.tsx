/**
 * Sección Historial (2026-12-16): quién hizo qué y cuándo en la Bóveda, con el lenguaje visual de Gestiones.
 *
 * Pedido del dueño: «que se parezca más a lo que es la Bóveda ahora» (Gestiones) y «mejorar cómo se
 * interactúa». Por eso:
 *  - Contenedor blanco `rounded-3xl` con barra arriba y lista sobre gris, como Gestiones → Solicitudes.
 *  - Toda la card abre el detalle (FilaRegistro), que en el computador ancho (≥1280px) es un PANEL LATERAL
 *    que no tapa la lista; con ↑/↓ (o j/k, o los botones ‹ ›) se pasa al registro de al lado sin cerrar.
 *    En pantallas más chicas es una ventana (hoja desde abajo en el celular) con Anterior / Siguiente.
 *  - Atajos de un clic (FiltrosRapidos de Trabajadores), riel de filtros (FiltrosRail), chips «Persona: … ×».
 *  - Franja de cifras (BarraResumen) y Excel con las mismas palabras de la pantalla (excelHistorial).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
    History, Search, X, RefreshCw, FileSpreadsheet, CalendarDays, CalendarRange, Calendar, Trash2, UserRound,
    ChevronUp, ChevronDown, LayoutList, ArrowDownToLine,
} from 'lucide-react';
import { toast } from 'sonner';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { modalesAbiertos } from '../../utils/pilaModales';
import { cn } from '../../utils/cn';
import { getModuloLabel } from '../../utils/logNormalizer';
import { agruparPorDia, opcionesModulo } from '../../utils/historialRegistro';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Modal } from '../ui/Modal';
import { EmptyState } from '../ui/EmptyState';
import { Cargando, Skeleton } from '../ui/Skeleton';
import { FiltrosRail } from '../consultas/FiltrosRail';
import { FiltrosRapidos, type FiltroRapido } from '../consultas/FiltrosRapidos';
import { BotonFiltros } from '../consultas/BotonFiltros';
import { FilaRegistro } from './FilaRegistro';
import { DetalleRegistro } from './RegistroDetalle';
import { BarraResumen } from './BarraResumen';
import { PanelFiltrosHistorial } from './PanelFiltrosHistorial';
import { useHistorial } from './useHistorial';
import {
    FILTROS_VACIOS, rangoAtajo, atajoFechaActivo, etiquetaPeriodo, contarFiltros, chipsFiltros, quitarFiltro,
    type FiltrosHistorial, type AtajoFecha,
} from './historialFiltros';
import type { LogHistorial } from './tipos';

const ID_PANEL_FILTROS = 'historial-filtros';

/* ─────────────────────────── Detalle: navegación y atajos ─────────────────────────── */

/** «3 de 120» + ‹ ›. `posicion` es 1-based; null = nada elegido. */
const NavegacionDetalle: React.FC<{
    posicion: number | null; total: number; puedeAnterior: boolean; puedeSiguiente: boolean;
    onAnterior: () => void; onSiguiente: () => void; cargando: boolean; compacta?: boolean;
}> = ({ posicion, total, puedeAnterior, puedeSiguiente, onAnterior, onSiguiente, cargando, compacta }) => (
    <div className={cn('flex items-center gap-1', compacta ? '' : 'w-full justify-between')}>
        {!compacta && (
            <Button variant="glass" size="sm" onClick={onAnterior} disabled={!puedeAnterior} leftIcon={<ChevronUp className="h-4 w-4" />}>
                Anterior
            </Button>
        )}
        <span className="px-1 text-caption font-semibold tabular-nums text-muted-foreground">
            {posicion ? `${posicion.toLocaleString('es-CL')} de ${total.toLocaleString('es-CL')}` : ''}
        </span>
        {compacta ? (
            <>
                <IconButton size="sm" onClick={onAnterior} disabled={!puedeAnterior} aria-label="Registro anterior" title="Anterior (↑)"
                    icon={<ChevronUp className="h-4 w-4" />} />
                <IconButton size="sm" onClick={onSiguiente} disabled={!puedeSiguiente || cargando} aria-label="Registro siguiente" title="Siguiente (↓)"
                    icon={<ChevronDown className={cn('h-4 w-4', cargando && 'animate-pulse')} />} />
            </>
        ) : (
            <Button variant="glass" size="sm" onClick={onSiguiente} disabled={!puedeSiguiente} isLoading={cargando} rightIcon={<ChevronDown className="h-4 w-4" />}>
                Siguiente
            </Button>
        )}
    </div>
);

/** Atajos desde un registro: ver todo lo de esa persona, de esa entidad o de ese módulo. */
const AccionesDetalle: React.FC<{
    log: LogHistorial;
    onPersona: (id: number) => void; onEntidad: (label: string) => void; onModulo: (modulo: string) => void;
}> = ({ log, onPersona, onEntidad, onModulo }) => (
    <div className="space-y-2">
        <p className="px-1 text-caption font-semibold uppercase tracking-wider text-muted-foreground">Ver más</p>
        <div className="flex flex-col gap-1.5">
            {log.usuario_id && (
                <Button variant="glass" size="sm" onClick={() => onPersona(log.usuario_id!)} leftIcon={<UserRound className="h-4 w-4" />}
                    className="h-auto justify-start whitespace-normal py-2 text-left">
                    Todo lo que hizo {log.usuario_nombre || 'esta persona'}
                </Button>
            )}
            {log.entidad_label && (
                <Button variant="glass" size="sm" onClick={() => onEntidad(log.entidad_label!)} leftIcon={<Search className="h-4 w-4" />}
                    className="h-auto justify-start whitespace-normal py-2 text-left">
                    Todo sobre {log.entidad_label}
                </Button>
            )}
            <Button variant="glass" size="sm" onClick={() => onModulo(log.modulo)} leftIcon={<LayoutList className="h-4 w-4" />}
                className="h-auto justify-start whitespace-normal py-2 text-left">
                Todo en {getModuloLabel(log.modulo)}
            </Button>
        </div>
    </div>
);

/* ─────────────────────────── Pantalla ─────────────────────────── */

export const HistorialActividad: React.FC = () => {
    const { user } = useAuth();
    const [filtros, setFiltros] = useState<FiltrosHistorial>(FILTROS_VACIOS);
    const h = useHistorial(filtros);
    const [selId, setSelId] = useState<number | null>(null);
    const [verFiltros, setVerFiltros] = useState(false);
    const [exportando, setExportando] = useState(false);
    // Panel de detalle solo con ancho de sobra (la lista necesita ~440px). Abajo, ventana.
    const conPanel = useMediaQuery('(min-width: 1280px)');
    const listaRef = useRef<HTMLDivElement>(null);

    const indice = selId === null ? -1 : h.logs.findIndex(l => l.id === selId);
    const seleccionado = indice >= 0 ? h.logs[indice] : null;

    // Con panel, el detalle no queda vacío: al llegar una lista nueva se abre su primer registro (como un correo). Una
    // vez por consulta: si lo cierras (× o Esc) no vuelve a abrirse solo hasta que cambien los filtros.
    const autoAbierto = useRef<string | null>(null);
    useEffect(() => {
        if (!conPanel || h.cargando || h.cargadoDe !== h.qs || selId !== null || !h.logs.length) return;
        if (autoAbierto.current === h.qs) return;
        autoAbierto.current = h.qs;
        setSelId(h.logs[0].id);
    }, [conPanel, h.cargando, h.cargadoDe, h.qs, h.logs, selId]);

    /* ── Cambiar filtros: deselecciona y vuelve arriba (la lista scrollea por dentro, no la ventana) ── */
    const cambiar = useCallback((cambio: Partial<FiltrosHistorial> | ((f: FiltrosHistorial) => FiltrosHistorial)) => {
        setFiltros(f => (typeof cambio === 'function' ? cambio(f) : { ...f, ...cambio }));
        setSelId(null);
        listaRef.current?.scrollTo({ top: 0 });
    }, []);
    const limpiar = useCallback(() => cambiar(() => FILTROS_VACIOS), [cambiar]);

    // Pinchar a alguien que ya es el filtro lo quita (los chips de «Más activos» funcionan como interruptor).
    const filtrarPersona = useCallback((id: number) =>
        cambiar(f => ({ ...f, usuario_id: f.usuario_id === String(id) ? '' : String(id) })), [cambiar]);
    const filtrarModulo = useCallback((modulo: string) => {
        // Si el módulo tiene «hermanos» con el mismo nombre (sabados-extra / actividades-sugeridas), van juntos.
        const opcion = opcionesModulo(h.opciones?.modulos ?? [modulo]).find(o => o.valor.split(',').includes(modulo));
        cambiar({ modulo: opcion?.valor ?? modulo });
    }, [cambiar, h.opciones]);
    const filtrarEntidad = useCallback((label: string) => cambiar({ q: label }), [cambiar]);
    const toggleBorrados = useCallback(() =>
        cambiar(f => ({ ...f, accion: f.accion.length === 1 && f.accion[0] === 'DELETE' ? [] : ['DELETE'] })), [cambiar]);

    /* ── Atajos de un clic ── */
    const atajoFecha = atajoFechaActivo(filtros);
    const soloBorrados = filtros.accion.length === 1 && filtros.accion[0] === 'DELETE';
    const miId = user?.id ? String(user.id) : '';
    const atajos = useMemo<FiltroRapido[]>(() => {
        const fecha = (a: AtajoFecha, label: string, icon: React.ElementType): FiltroRapido => ({
            id: a, label, icon, activo: atajoFecha === a,
            encender: () => cambiar(rangoAtajo(a)),
            apagar: () => cambiar({ desde: '', hasta: '' }),
        });
        const lista: FiltroRapido[] = [
            fecha('hoy', 'Hoy', CalendarDays),
            fecha('7d', '7 días', CalendarRange),
            fecha('30d', '30 días', Calendar),
            { id: 'borrados', label: 'Borrados', icon: Trash2, activo: soloBorrados, tono: 'peligro', encender: toggleBorrados, apagar: toggleBorrados },
        ];
        if (miId) {
            lista.push({
                id: 'mio', label: 'Lo que hice yo', icon: UserRound, activo: filtros.usuario_id === miId,
                encender: () => cambiar({ usuario_id: miId }), apagar: () => cambiar({ usuario_id: '' }),
            });
        }
        return lista;
    }, [atajoFecha, soloBorrados, miId, filtros.usuario_id, cambiar, toggleBorrados]);

    /* ── Chips de lo que se está mirando ── */
    const nombreUsuario = useCallback((id: string) => {
        const u = h.opciones?.usuarios.find(x => String(x.id) === id) ?? h.resumen?.top_usuarios.find(x => String(x.usuario_id) === id);
        return u?.nombre ?? (id === miId ? user?.nombre : undefined);
    }, [h.opciones, h.resumen, miId, user]);
    const nombreModulo = useCallback((valor: string) => getModuloLabel(valor.split(',')[0]), []);
    const chips = chipsFiltros(filtros, { usuario: nombreUsuario, modulo: nombreModulo });
    const nFiltros = contarFiltros(filtros);
    const periodo = etiquetaPeriodo(filtros);

    /* ── Navegación entre registros ── */
    const ir = useCallback(async (paso: 1 | -1) => {
        if (indice < 0) {
            if (h.logs[0]) setSelId(h.logs[0].id);
            return;
        }
        const j = indice + paso;
        if (j < 0) return;
        if (j < h.logs.length) { setSelId(h.logs[j].id); return; }
        // Pasado el último cargado: trae la página siguiente y sigue con su primero.
        const nuevos = await h.cargarMas();
        if (nuevos && nuevos.length) setSelId(nuevos[0].id);
    }, [indice, h]);

    // El elegido siempre a la vista (al navegar con el teclado o al cargar más). Si el foco estaba en la lista, se
    // muda a la card elegida: si no, tras ↓ la card anterior seguía con su anillo de foco y parecían dos elegidas.
    useEffect(() => {
        if (selId === null) return;
        const card = listaRef.current?.querySelector<HTMLElement>(`[data-registro="${selId}"]`);
        card?.scrollIntoView({ block: 'nearest' });
        if (card && listaRef.current?.contains(document.activeElement) && !card.contains(document.activeElement)) {
            card.querySelector<HTMLElement>('button[aria-current]')?.focus({ preventScroll: true });
        }
    }, [selId]);

    // ↑/↓ y j/k recorren; Escape cierra el panel. No cuando se escribe, ni con otra ventana encima.
    useEffect(() => {
        const tecla = (e: KeyboardEvent) => {
            if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
            const t = e.target as HTMLElement | null;
            if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
            const ventanaPropia = !conPanel && seleccionado ? 1 : 0;
            if (modalesAbiertos.length > ventanaPropia || verFiltros) return;
            if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); void ir(1); }
            else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); void ir(-1); }
            else if (e.key === 'Escape' && conPanel && selId !== null) setSelId(null);
        };
        document.addEventListener('keydown', tecla);
        return () => document.removeEventListener('keydown', tecla);
    }, [ir, conPanel, seleccionado, selId, verFiltros]);

    /* ── Excel ── */
    const exportar = async () => {
        setExportando(true);
        try {
            const [{ descargarExcelHistorial }, res] = await Promise.all([
                import('./excelHistorial'),
                api.get(`/logs/exportar${h.qs ? `?${h.qs}` : ''}`),
            ]);
            const { data, truncado, limite } = res.data as { data: LogHistorial[]; truncado: boolean; limite: number };
            const subtitulo = [periodo, ...chips.filter(c => c.clave !== 'fecha').map(c => c.etiqueta)].join(' · ');
            await descargarExcelHistorial(data, { subtitulo, truncado, limite });
            if (truncado) toast.info(`El Excel trae los ${limite.toLocaleString('es-CL')} registros más recientes. Acota con filtros para ver el resto.`);
        } catch {
            toast.error('No se pudo generar el Excel. Inténtalo de nuevo.');
        } finally {
            setExportando(false);
        }
    };

    const posicion = indice >= 0 ? indice + 1 : null;
    const puedeAnterior = indice > 0;
    const puedeSiguiente = indice < 0 ? h.logs.length > 0 : indice < h.logs.length - 1 || h.hayMas;
    const grupos = useMemo(() => agruparPorDia(h.logs), [h.logs]);

    const navegacion = (compacta: boolean) => (
        <NavegacionDetalle posicion={posicion} total={h.total} puedeAnterior={puedeAnterior} puedeSiguiente={puedeSiguiente}
            onAnterior={() => void ir(-1)} onSiguiente={() => void ir(1)} cargando={h.cargandoMas} compacta={compacta} />
    );
    const accionesDetalle = seleccionado && (
        <AccionesDetalle log={seleccionado} onPersona={filtrarPersona} onEntidad={filtrarEntidad} onModulo={filtrarModulo} />
    );

    return (
        // Raíz de una pantalla de alto fijo (la lista se mueve por dentro): `hasta-abajo` baja hasta el borde como
        // Gestiones (diseno.md, «Pantallas de alto fijo»).
        // Con panel (≥1280px), maestro-detalle como un correo (dueño 2026-12-16: «la lista cortita, para una búsqueda
        // visual rápida, y el detalle más grande»): a la izquierda una columna angosta con la barra, las cifras y la
        // lista; a la derecha el detalle, a todo el alto y con el resto del ancho. Antes la lista iba a lo ancho y la
        // mitad de cada card quedaba vacía, con el detalle apretado en 440px.
        <div className="hasta-abajo flex min-h-0 flex-1 overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-md)]">
            <div className={cn('@container flex min-h-0 min-w-0 flex-col',
                conPanel ? 'w-[clamp(440px,34%,560px)] shrink-0 border-r border-border' : 'flex-1')}>
                {/* ═══ Barra: filtros, búsqueda, Excel · atajos · chips ═══ */}
                <div className="shrink-0 space-y-2.5 border-b border-border px-3 py-3 sm:px-4">
                    <div className="flex items-center gap-2">
                        <BotonFiltros abierto={verFiltros} onToggle={() => setVerFiltros(v => !v)} activos={nFiltros} modo="lateral" controla={ID_PANEL_FILTROS} />
                        <div className="relative min-w-0 flex-1">
                            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            {/* Input nativo: el de ui/Input trae alto de formulario (44px) y la barra va a 40px como sus botones. */}
                            <input
                                type="search"
                                value={filtros.q}
                                onChange={e => cambiar({ q: e.target.value })}
                                placeholder="Buscar persona, trabajador, obra, documento…"
                                aria-label="Buscar en el historial"
                                className="h-10 w-full rounded-xl border border-input bg-card pl-9 pr-9 text-sm text-brand-dark placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
                            />
                            {filtros.q && (
                                <IconButton size="sm" onClick={() => cambiar({ q: '' })} aria-label="Borrar búsqueda"
                                    className="absolute right-1 top-1/2 -translate-y-1/2" icon={<X className="h-3.5 w-3.5" />} />
                            )}
                        </div>
                        <Button variant="glass" size="sm" onClick={() => void exportar()} isLoading={exportando}
                            leftIcon={<FileSpreadsheet className="h-4 w-4" />} title="Descargar en Excel lo que se está mirando" className="h-10 shrink-0">
                            <span className="hidden @lg:inline">Excel</span>
                        </Button>
                        <IconButton onClick={h.recargar} aria-label="Actualizar" title="Actualizar"
                            icon={<RefreshCw className={cn('h-4 w-4', h.cargando && h.logs.length > 0 && 'animate-spin')} />} />
                    </div>

                    {/* Sin el total al lado: la franja de cifras, justo debajo, ya lo dice. */}
                    <FiltrosRapidos filtros={atajos} />

                    {chips.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5" aria-label="Filtros puestos">
                            {chips.map(c => (
                                <span key={c.clave} className="inline-flex max-w-full items-center gap-1 rounded-xl bg-brand-primary/10 py-1 pl-2.5 pr-1 text-caption font-semibold text-brand-dark dark:bg-brand-primary/20">
                                    <span className="truncate">{c.etiqueta}</span>
                                    <IconButton size="sm" onClick={() => cambiar(f => quitarFiltro(f, c.clave))} aria-label={`Quitar filtro ${c.etiqueta}`}
                                        className="h-5 w-5 hover:bg-brand-primary/20" icon={<X className="h-3 w-3" />} />
                                </span>
                            ))}
                            <Button variant="ghost" size="sm" onClick={limpiar} className="h-7 px-2 text-caption font-semibold text-muted-foreground hover:text-brand-dark">
                                Limpiar todo
                            </Button>
                        </div>
                    )}
                </div>

                {/* ═══ Cifras ═══ */}
                <BarraResumen resumen={h.resumen} cargando={h.cargando} periodo={periodo} soloBorrados={soloBorrados}
                    usuarioId={filtros.usuario_id} onBorrados={toggleBorrados} onPersona={filtrarPersona} compacta={conPanel} />

                {/* ═══ Lista ═══ */}
                <div className="relative flex min-h-0 flex-1">
                    <AnimatePresence initial={false}>
                        {verFiltros && (
                            <FiltrosRail key="rail" id={ID_PANEL_FILTROS} modo="overlay" activeFilterCount={nFiltros}
                                onLimpiar={limpiar} onCerrar={() => setVerFiltros(false)}>
                                <PanelFiltrosHistorial filtros={filtros} opciones={h.opciones} onCambio={c => cambiar(c)} />
                            </FiltrosRail>
                        )}
                    </AnimatePresence>

                    <div ref={listaRef} className="min-w-0 flex-1 overflow-y-auto aire-barra overscroll-contain bg-muted/60 p-3 custom-scrollbar md:p-4">
                        {h.cargando && h.logs.length === 0 ? (
                            <Cargando que="los registros" className="flex flex-col gap-2.5">
                                <div className="flex items-center gap-2 px-1" aria-hidden><Skeleton className="h-3 w-40" /></div>
                                {[0, 1, 2, 3, 4, 5].map(i => (
                                    <div key={i} className="rounded-2xl border border-border bg-card p-3 shadow-sm" aria-hidden>
                                        <div className="flex items-start gap-2.5">
                                            <Skeleton className="h-9 w-9 shrink-0 rounded-xl" />
                                            <div className="min-w-0 flex-1 space-y-2">
                                                <div className="flex items-center gap-2"><Skeleton className="h-4 w-14 rounded" /><Skeleton className={cn('h-4', i % 2 ? 'w-40' : 'w-56')} /></div>
                                                <Skeleton className={cn('h-3', i % 3 === 1 ? 'w-2/5' : 'w-3/5')} />
                                                <Skeleton className="h-3 w-32" />
                                            </div>
                                            <Skeleton className="h-3 w-10 shrink-0" />
                                        </div>
                                    </div>
                                ))}
                            </Cargando>
                        ) : h.error ? (
                            <EmptyState icon={History} title="No se pudo cargar el historial" description="Revisa la conexión y vuelve a intentarlo."
                                className="h-full justify-center" action={<Button variant="secondary" onClick={h.recargar}>Reintentar</Button>} />
                        ) : h.logs.length === 0 ? (
                            <EmptyState icon={History} title="No hay registros con estos filtros"
                                description={nFiltros ? 'Prueba con otro período o quita algún filtro.' : 'Todavía no hay actividad registrada.'}
                                className="h-full justify-center"
                                action={nFiltros ? <Button variant="secondary" onClick={limpiar}>Limpiar filtros</Button> : undefined} />
                        ) : (
                            <div className={cn('flex flex-col gap-5 pb-10 sm:pb-5', h.cargando && 'opacity-60 transition-opacity')}>
                                {grupos.map(g => (
                                    <section key={g.clave} aria-label={g.titulo}>
                                        <h3 className="mb-2 flex items-center gap-2 px-1 text-caption font-semibold uppercase tracking-wider text-muted-foreground">
                                            <CalendarDays aria-hidden className="h-3.5 w-3.5 text-brand-primary" />
                                            <span className="truncate">{g.titulo}</span>
                                            <span className="tabular-nums">· {g.logs.length}</span>
                                        </h3>
                                        <div className="flex flex-col gap-2">
                                            {g.logs.map(log => (
                                                <FilaRegistro key={log.id} log={log} seleccionado={log.id === selId}
                                                    onAbrir={l => setSelId(l.id)} onPersona={filtrarPersona} onModulo={filtrarModulo} onEntidad={filtrarEntidad} />
                                            ))}
                                        </div>
                                    </section>
                                ))}
                                <div className="flex flex-col items-center gap-2 pt-1">
                                    <span className="text-caption text-muted-foreground tabular-nums">
                                        Mostrando {h.logs.length.toLocaleString('es-CL')} de {h.total.toLocaleString('es-CL')}
                                    </span>
                                    {h.hayMas && (
                                        <Button variant="glass" size="sm" onClick={() => void h.cargarMas()} isLoading={h.cargandoMas}
                                            leftIcon={<ArrowDownToLine className="h-4 w-4" />}>
                                            Cargar más
                                        </Button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                </div>
            </div>

            {/* Panel de detalle (≥1280px): no tapa la lista; ↑/↓ recorre sin cerrar. */}
            {conPanel && (
                <aside aria-label="Detalle del registro" className="flex min-w-0 flex-1 flex-col bg-card">
                    <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-5">
                        <span className="text-ui font-bold text-brand-dark">Detalle</span>
                        <div className="ml-auto flex items-center gap-1">
                            {navegacion(true)}
                            {seleccionado && (
                                <IconButton size="sm" onClick={() => setSelId(null)} aria-label="Cerrar detalle" title="Cerrar (Esc)" icon={<X className="h-4 w-4" />} />
                            )}
                        </div>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto aire-barra overscroll-contain p-5 custom-scrollbar">
                        {seleccionado ? (
                            // Tope de ancho para que en pantallas muy anchas no se estire de lado a lado.
                            <div className="mx-auto w-full max-w-5xl space-y-4">
                                <DetalleRegistro key={seleccionado.id} log={seleccionado} />
                                {accionesDetalle}
                            </div>
                        ) : (
                            <EmptyState icon={History} title="Elige un registro"
                                description="Pincha cualquier registro de la lista para ver qué pasó. Con las flechas ↑ ↓ pasas al de al lado."
                                className="h-full justify-center" />
                        )}
                    </div>
                </aside>
            )}

            {/* Pantallas más chicas: el detalle en una ventana (hoja desde abajo en el celular), con Anterior / Siguiente. */}
            {!conPanel && (
                <Modal isOpen={!!seleccionado} onClose={() => setSelId(null)} title="Detalle del registro" size="lg"
                    footer={navegacion(false)}>
                    {seleccionado && (
                        <div className="space-y-4">
                            <DetalleRegistro key={seleccionado.id} log={seleccionado} />
                            {accionesDetalle}
                        </div>
                    )}
                </Modal>
            )}
        </div>
    );
};
