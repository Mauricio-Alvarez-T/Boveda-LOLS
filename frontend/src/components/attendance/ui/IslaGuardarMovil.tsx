import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'framer-motion';
import { AlertTriangle, ArrowRight, CircleCheck, Loader2, Lock, PenLine, Search, WifiOff, X } from 'lucide-react';
import { IconoCentroControl } from '../../ui/IconoCentroControl';
import WhatsAppIcon from '../../ui/WhatsAppIcon';
import { VentanaYaEmpezo } from '../../layout/ListaImportante';
import { useAvisosImportantes } from '../../layout/useAvisosImportantes';
import type { ObraEnPreparacion } from '../../dashboard/widgets/resumenSinLista';
import { cn } from '../../../utils/cn';
import { alSoltarDeslizador, AVISO_DESLIZAR, type Isla } from '../islaGuardar';
import { fechaCorta } from '../fechaCorta';
import { MenuIslaMovil, type DatosMenuIsla } from './MenuIslaMovil';

/** Aviso corto que sale sobre la isla (el `n` cambia en cada aviso, aunque el texto se repita). */
export interface AvisoIsla {
    texto: string;
    n: number;
}

interface IslaGuardarMovilProps {
    isla: Isla;
    /** El último fallo fue sin respuesta del servidor (ícono de sin señal). */
    sinSenal: boolean;
    aviso: AvisoIsla | null;
    onAviso: (texto: string) => void;
    onCerrarAviso: () => void;
    onGuardar: () => void;
    onCorregir: () => void;
    onWhatsApp: () => void;
    onBuscar: () => void;
    buscando: boolean;
    hayBusqueda: boolean;
    menu: DatosMenuIsla;
    /** Trae los avisos de «Importante» (la campana): solo donde no está la barra de arriba, que ya los tiene. */
    conAvisos: boolean;
}

/**
 * Segunda línea de la isla: de qué obra y de qué día es la lista. La obra se acorta con «…»; el número del día, nunca. En
 * los celulares angostos el día va sin «Mar» para que se alcance a leer la obra; en uno de 320 px queda solo el día.
 * Va dentro de un `@container`.
 */
const ObraYDia: React.FC<{ obra: string; fecha: string; className?: string }> = ({ obra, fecha, className }) => {
    const [dia, numero] = fechaCorta(fecha).split(' ');
    return (
        <span className={cn('flex w-full min-w-0 items-center text-label font-semibold', className)}>
            <span className="truncate @max-[8rem]:hidden">{obra}</span>
            <span className="shrink-0 whitespace-pre @max-[8rem]:hidden"> · </span>
            {numero ? <span className="shrink-0 whitespace-pre"><span className="@min-[8rem]:@max-[11.5rem]:hidden">{dia} </span>{numero}</span> : dia}
        </span>
    );
};

/** Cuánto dura el aviso sobre la isla. */
const DURACION_AVISO_ISLA = 3500;
/** Cómo se llama el botón del menú: el tutorial «Reporte Mensual» lo busca por este texto en el celular. */
const ETIQUETA_MENU_ISLA = 'Fecha, obra y más opciones';
/** Lado del botón verde que se desliza (px). */
const PERILLA = 44;
const REBOTE = 'cubic-bezier(.2,.9,.3,1.2)';

/**
 * Riel «Desliza para guardar»: el botón verde se arrastra hasta el final y recién ahí guarda. Solo cuenta un arrastre
 * que empieza EN el botón (un toque en el riel, o en el botón sin arrastrar, solo explica cómo se hace).
 */
const Deslizador: React.FC<{ texto: string; corto: string; obra: string; fecha: string; onGuardar: () => void; onAviso: (texto: string) => void }> = ({
    texto, corto, obra, fecha, onGuardar, onAviso,
}) => {
    const rielRef = useRef<HTMLDivElement>(null);
    const perillaRef = useRef<HTMLDivElement>(null);
    const arrastre = useRef<{ x0: number; max: number } | null>(null);
    const dxRef = useRef(0);
    const [dx, setDx] = useState(0);
    const [arrastrando, setArrastrando] = useState(false);
    const [max, setMax] = useState(1);

    const mover = (valor: number) => { dxRef.current = valor; setDx(valor); };
    const recorrido = () => Math.max(1, (rielRef.current?.clientWidth ?? 0) - PERILLA - 4);
    const guardar = () => { const m = recorrido(); setMax(m); mover(m); onGuardar(); };

    const abajo = (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* sin captura igual se arrastra mientras el dedo siga encima */ }
        const m = recorrido();
        setMax(m);
        arrastre.current = { x0: e.clientX - dxRef.current, max: m };
        setArrastrando(true);
    };
    const mueve = (e: React.PointerEvent<HTMLDivElement>) => {
        const a = arrastre.current;
        if (a) mover(Math.min(a.max, Math.max(0, e.clientX - a.x0)));
    };
    const suelta = (cancelado: boolean) => {
        const a = arrastre.current;
        if (!a) return;
        arrastre.current = null;
        setArrastrando(false);
        if (!cancelado && alSoltarDeslizador({ desdeElBoton: true, avance: dxRef.current / a.max }) === 'guardar') {
            guardar();
            return;
        }
        mover(0);
        if (!cancelado) onAviso(AVISO_DESLIZAR);
    };
    const tocarRiel = (e: React.MouseEvent) => {
        if (perillaRef.current?.contains(e.target as Node)) return;
        onAviso(AVISO_DESLIZAR);
    };

    const avance = dx / max;
    const transicion = arrastrando ? 'none' : `transform 0.3s ${REBOTE}, width 0.3s ${REBOTE}`;
    const enReposo = dx === 0 && !arrastrando;
    return (
        <div ref={rielRef} onClick={tocarRiel} className="@container relative h-12 min-w-0 flex-1 select-none rounded-full bg-green-100 dark:bg-green-950/60">
            <div aria-hidden className="absolute inset-y-0 left-0 rounded-full bg-green-200 dark:bg-green-900/70" style={{ width: dx + PERILLA + 4, transition: transicion }} />
            <span
                aria-hidden
                className="pointer-events-none absolute inset-0 flex flex-col justify-center whitespace-nowrap pl-[3.25rem] pr-3 leading-tight"
                style={{ opacity: Math.max(0, 1 - avance / 0.3) }}
            >
                {/* En los celulares angostos (360 px) la frase no cabe en el riel: queda la palabra. */}
                <span className="text-section font-bold text-green-800 dark:text-green-300">
                    <span className="text-xs @max-[11.5rem]:hidden @min-[12.5rem]:text-section">{texto}</span>
                    <span className="@min-[11.5rem]:hidden">{corto}</span>
                </span>
                <ObraYDia obra={obra} fecha={fecha} className="text-foreground" />
            </span>
            <div
                ref={perillaRef}
                role="slider"
                tabIndex={0}
                aria-label={`${texto} la lista de ${obra}, ${fechaCorta(fecha)}: arrastra el botón hasta el final`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(avance * 100)}
                onPointerDown={abajo}
                onPointerMove={mueve}
                onPointerUp={() => suelta(false)}
                onPointerCancel={() => suelta(true)}
                onKeyDown={(e) => {
                    // Con teclado no hay toques sin querer: Enter, espacio o Fin guardan.
                    if (e.key === 'Enter' || e.key === ' ' || e.key === 'End') { e.preventDefault(); guardar(); }
                }}
                className="absolute left-0.5 top-0.5 flex h-11 w-11 cursor-grab touch-none items-center justify-center rounded-full bg-brand-primary text-white shadow-[0_2px_8px_rgba(0,0,0,0.22)] outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card active:cursor-grabbing"
                style={{ transform: `translateX(${dx}px)`, transition: transicion }}
            >
                {/* Empujoncito suave mientras espera (con «reducir movimiento» no se mueve: MotionConfig de main.tsx). */}
                <motion.span
                    className="flex"
                    animate={enReposo ? { x: [0, 5, 0] } : { x: 0 }}
                    transition={enReposo ? { duration: 1.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.15 }}
                >
                    <ArrowRight className="h-5 w-5" aria-hidden />
                </motion.span>
            </div>
        </div>
    );
};

/**
 * «Isla blanca» de abajo de «Pasar lista» en el celular (Marcos 2026-12-15, opción 9A «Menú y lupa primero»): flota
 * sobre la lista con, en este orden, el menú (lo que estaba en la barra de arriba: `MenuIslaMovil`), la lupa, el riel
 * «Desliza para guardar» con la obra y el día, y el WhatsApp. El WhatsApp queda con candado hasta guardar; guardada, la
 * isla muestra «Guardada · Corregir». Lógica en `islaGuardar.ts`.
 * Solo celular: quien la usa la monta bajo 768 px. Es la única salida de la pantalla (no hay barra arriba), así que va
 * en todos los estados de la lista.
 */
export const IslaGuardarMovil: React.FC<IslaGuardarMovilProps> = ({
    isla, sinSenal, aviso, onAviso, onCerrarAviso, onGuardar, onCorregir, onWhatsApp, onBuscar, buscando, hayBusqueda, menu, conAvisos,
}) => {
    const [islaRef, animar] = useAnimate();
    const reducir = useReducedMotion();
    const avisos = useAvisosImportantes(conAvisos);
    const [abierto, setAbierto] = useState(false);
    const [yaEmpezo, setYaEmpezo] = useState<ObraEnPreparacion | null>(null);
    const botonMenu = useRef<HTMLButtonElement>(null);
    const idMenu = useId();
    const cerrarMenu = () => setAbierto(false);
    /** Los demás botones de la isla cierran el menú antes de hacer lo suyo. */
    const y = (accion: () => void) => () => { cerrarMenu(); accion(); };

    useEffect(() => {
        if (!abierto) return;
        const alTeclear = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            setAbierto(false);
            botonMenu.current?.focus();
        };
        document.addEventListener('keydown', alTeclear);
        return () => document.removeEventListener('keydown', alTeclear);
    }, [abierto]);

    // Con un filtro puesto la lista se ve corta y los contadores están en el menú: se dice aquí, y se quita de un toque.
    const estadoFiltrado = menu.statusFilter === null ? null : menu.desglose.find(x => x.estado.id === menu.statusFilter)?.estado;
    const filtro = [
        menu.statusFilter === null ? null : estadoFiltrado ? `${estadoFiltrado.codigo} · ${estadoFiltrado.nombre}` : 'un estado',
        menu.empresas.find(e => e.id === menu.empresaId)?.nombre,
    ].filter(Boolean).join(' · ');
    const quitarFiltro = () => { menu.onStatusFilter(null); menu.onEmpresa(null); };

    useEffect(() => {
        if (!aviso) return;
        const t = window.setTimeout(onCerrarAviso, DURACION_AVISO_ISLA);
        return () => window.clearTimeout(t);
    }, [aviso, onCerrarAviso]);

    const whatsappBloqueado = () => {
        if (isla.whatsapp.estado !== 'bloqueado') return;
        // animate() imperativo no lo cubre el MotionConfig: «reducir movimiento» se respeta aquí a mano.
        if (!reducir && islaRef.current) void animar(islaRef.current, { x: [0, -8, 7, -5, 3, 0] }, { duration: 0.45 });
        onAviso(isla.whatsapp.aviso);
    };

    const IconoFallo = sinSenal ? WifiOff : AlertTriangle;
    const wa = isla.whatsapp;
    return (
        <>
        <AnimatePresence>
            {abierto && (
                // Oscurece toda la pantalla (también la franja de pruebas) y cierra al tocarla. Sin desenfoque: en un
                // Android viejo el `backdrop-blur` sobre la lista se traba.
                <motion.div key="velo" aria-hidden onClick={cerrarMenu} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }} className="fixed inset-0 z-[51] touch-none bg-black/60 md:hidden" />
            )}
        </AnimatePresence>
        {/* Flota sobre la barra de abajo y baja con ella cuando se esconde (`baja-con-barra`, index.css). Con su menú abierto
            queda, junto con lo oscuro, por encima de la barra. */}
        <div className={cn('baja-con-barra pointer-events-none absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom),calc(var(--alto-barra)+0.5rem))] flex flex-col items-stretch gap-2 md:hidden', abierto ? 'z-[52]' : 'z-20')}>
            {/* Un aviso a la vez: el nuevo espera que el anterior se vaya (si no, se apilan un instante). */}
            <AnimatePresence mode="wait">
                {aviso && (
                    <motion.p
                        key={aviso.n}
                        role="status"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className="mx-auto max-w-full rounded-xl bg-foreground px-3 py-2 text-center text-xs font-semibold text-background shadow-[var(--shadow-md)]"
                    >
                        {aviso.texto}
                    </motion.p>
                )}
            </AnimatePresence>

            {filtro && !abierto && (
                // eslint-disable-next-line no-restricted-syntax -- píldora flotante del filtro puesto (texto + X), no un botón de acción
                <button type="button" onClick={quitarFiltro} aria-label={`Viendo solo ${filtro}. Quitar el filtro`}
                    className="pointer-events-auto mx-auto flex h-11 max-w-full items-center gap-2 rounded-full border border-border bg-card pl-4 pr-3 text-section font-semibold text-foreground shadow-[var(--shadow-md)] active:scale-[0.98]">
                    <span className="truncate">Viendo solo {filtro}</span>
                    <X className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
            )}

            {isla.tipo === 'deslizar' && isla.fallo && !abierto && (
                <div role="alert" className="pointer-events-auto flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 shadow-[var(--shadow-md)] dark:border-amber-900/60 dark:bg-amber-950/80">
                    <IconoFallo className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-amber-950 dark:text-amber-100">{isla.fallo.titulo}</p>
                        <p className="text-xs text-amber-900/80 dark:text-amber-200/80">{isla.fallo.detalle}</p>
                    </div>
                </div>
            )}

            <div className="relative">
            <AnimatePresence>
                {abierto && <MenuIslaMovil key="menu" id={idMenu} datos={menu} avisos={avisos} onYaEmpezo={setYaEmpezo} onCerrar={cerrarMenu} />}
            </AnimatePresence>
            <div ref={islaRef} className="pointer-events-auto relative flex h-16 items-center gap-1.5 rounded-full border border-border bg-card p-2 shadow-[var(--shadow-dense)]">
                {/* eslint-disable-next-line no-restricted-syntax -- botón redondo de 48 px de la isla, con número de avisos; IconButton no tiene esta forma */}
                <button
                    ref={botonMenu}
                    type="button"
                    onClick={() => setAbierto(a => !a)}
                    aria-expanded={abierto}
                    aria-controls={abierto ? idMenu : undefined}
                    aria-label={`${ETIQUETA_MENU_ISLA}${avisos.nuevos > 0 ? ` (${avisos.nuevos} ${avisos.nuevos === 1 ? 'aviso importante' : 'avisos importantes'})` : ''}`}
                    className={cn(
                        'relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 active:scale-95',
                        abierto ? 'bg-foreground text-background' : 'bg-muted text-foreground'
                    )}
                >
                    <IconoCentroControl className="h-6 w-6" claseHueco={abierto ? 'fill-foreground' : 'fill-muted'} />
                    {avisos.nuevos > 0 && (
                        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-card bg-red-600 px-1 text-label font-bold text-white tabular-nums" aria-hidden>
                            {avisos.nuevos}
                        </span>
                    )}
                </button>

                {/* eslint-disable-next-line no-restricted-syntax -- botón redondo de 48 px de la isla; IconButton no tiene esta forma */}
                <button
                    type="button"
                    onClick={y(onBuscar)}
                    aria-label={buscando ? 'Cerrar búsqueda' : 'Buscar trabajador'}
                    title={buscando ? 'Cerrar búsqueda' : 'Buscar trabajador'}
                    className={cn(
                        'relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors active:scale-95',
                        buscando ? 'bg-foreground text-background' : 'bg-muted text-brand-primary'
                    )}
                >
                    {buscando ? <X className="h-5 w-5" aria-hidden /> : <Search className="h-5 w-5" aria-hidden />}
                    {!buscando && hayBusqueda && <span className="absolute right-0.5 top-0.5 h-3 w-3 rounded-full border-2 border-card bg-brand-primary" aria-hidden />}
                </button>

                {isla.tipo === 'deslizar' && (
                    <Deslizador key={isla.texto} texto={isla.texto} corto={isla.corto} obra={menu.obraNombre} fecha={menu.date} onGuardar={y(onGuardar)} onAviso={onAviso} />
                )}

                {isla.tipo === 'cargando' && (
                    <div className="@container flex h-12 min-w-0 flex-1 flex-col justify-center rounded-full bg-muted pl-4 pr-3 leading-tight">
                        <span className="text-section font-bold text-muted-foreground">Cargando…</span>
                        <ObraYDia obra={menu.obraNombre} fecha={menu.date} className="text-foreground" />
                    </div>
                )}

                {isla.tipo === 'guardando' && (
                    <div role="status" className="flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-green-100 text-sm font-bold text-green-800 dark:bg-green-950/60 dark:text-green-300">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        Guardando…
                    </div>
                )}

                {isla.tipo === 'guardada' && (
                    <motion.button
                        type="button"
                        onClick={y(onCorregir)}
                        initial={{ opacity: 0, y: 10, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        aria-label={`Lista de ${menu.obraNombre}, ${fechaCorta(menu.date)}, guardada${isla.hora ? ` a las ${isla.hora}` : ''}. Tocar para corregir`}
                        className="@container flex h-12 min-w-0 flex-1 items-center gap-1.5 rounded-full border border-green-200 bg-green-50 pl-3 pr-3 text-left text-green-800 active:scale-[0.98] dark:border-green-900 dark:bg-green-950/50 dark:text-green-300"
                    >
                        {/* Angosto: el visto se va y quedan las dos palabras (la píldora verde ya dice que está guardada). */}
                        <CircleCheck className="h-5 w-5 shrink-0 @max-[11.5rem]:hidden" aria-hidden />
                        <span className="flex min-w-0 flex-1 flex-col leading-tight">
                            <span className="flex items-center gap-1.5 whitespace-nowrap text-section font-bold">
                                Guardada
                                <span className="flex items-center gap-0.5 text-foreground"><PenLine className="h-3 w-3 shrink-0" aria-hidden />Corregir</span>
                            </span>
                            <ObraYDia obra={menu.obraNombre} fecha={menu.date} className="text-foreground" />
                        </span>
                    </motion.button>
                )}

                {isla.tipo === 'info' && (
                    <div className="@container flex min-w-0 flex-1 items-center gap-2 px-2 leading-tight" aria-live="polite">
                        {isla.candado && <Lock className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />}
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-section font-bold text-foreground">{isla.titulo}</p>
                            <ObraYDia obra={menu.obraNombre} fecha={menu.date} className="text-muted-foreground" />
                        </div>
                    </div>
                )}

                {wa.estado === 'bloqueado' && (
                    // eslint-disable-next-line no-restricted-syntax -- WhatsApp con candado (redondo, con insignia); IconButton no tiene esta forma
                    <button
                        type="button"
                        onClick={() => { cerrarMenu(); whatsappBloqueado(); }}
                        // Sin la razón en la etiqueta: la dice el aviso al tocarlo, y el paso «Guardar» de la Ayuda busca
                        // botones que digan «guardar» (useTutorialSpotlight) y resaltaría este.
                        aria-label="Enviar por WhatsApp (con candado)"
                        className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground/60"
                    >
                        <WhatsAppIcon className="h-5 w-5" />
                        <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-card bg-muted-foreground text-card" aria-hidden>
                            <Lock className="h-2.5 w-2.5" strokeWidth={3} />
                        </span>
                    </button>
                )}
                {wa.estado === 'activo' && (
                    // Recién guardada entra con un rebote: es lo que sigue.
                    <motion.button
                        type="button"
                        onClick={y(onWhatsApp)}
                        initial={{ opacity: 0, scale: 0.7 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.35, ease: [0.2, 0.9, 0.3, 1.3] }}
                        aria-label="Enviar por WhatsApp"
                        title="Compartir por WhatsApp"
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-primary text-white shadow-[var(--shadow-sm)] active:scale-95"
                    >
                        <WhatsAppIcon className="h-6 w-6" />
                    </motion.button>
                )}
            </div>
            </div>
        </div>
        {/* «Ya empezó…» de los avisos: fuera del menú, que se cierra al tocarlo. */}
        <VentanaYaEmpezo obra={yaEmpezo} hoy={avisos.hoyPreparacion} onCerrar={() => setYaEmpezo(null)} />
        </>
    );
};
