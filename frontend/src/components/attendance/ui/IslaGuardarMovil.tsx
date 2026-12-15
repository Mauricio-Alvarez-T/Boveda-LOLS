import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'framer-motion';
import { AlertTriangle, ArrowRight, CircleCheck, Loader2, Lock, PenLine, Search, WifiOff, X } from 'lucide-react';
import { Button } from '../../ui/Button';
import WhatsAppIcon from '../../ui/WhatsAppIcon';
import { cn } from '../../../utils/cn';
import { alSoltarDeslizador, AVISO_DESLIZAR, type Isla } from '../islaGuardar';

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
}

/** Cuánto dura el aviso sobre la isla. */
const DURACION_AVISO_ISLA = 3500;
/** Lado del botón verde que se desliza (px). */
const PERILLA = 44;
const REBOTE = 'cubic-bezier(.2,.9,.3,1.2)';

/**
 * Riel «Desliza para guardar»: el botón verde se arrastra hasta el final y recién ahí guarda. Solo cuenta un arrastre
 * que empieza EN el botón (un toque en el riel, o en el botón sin arrastrar, solo explica cómo se hace).
 */
const Deslizador: React.FC<{ texto: string; onGuardar: () => void; onAviso: (texto: string) => void }> = ({ texto, onGuardar, onAviso }) => {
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
        <div ref={rielRef} onClick={tocarRiel} className="relative h-12 min-w-0 flex-1 select-none rounded-full bg-green-100 dark:bg-green-950/60">
            <div aria-hidden className="absolute inset-y-0 left-0 rounded-full bg-green-200 dark:bg-green-900/70" style={{ width: dx + PERILLA + 4, transition: transicion }} />
            <span
                aria-hidden
                className="pointer-events-none absolute inset-0 flex items-center justify-center whitespace-nowrap pl-11 pr-2 text-sm font-bold text-green-800 dark:text-green-300"
                style={{ opacity: Math.max(0, 1 - avance / 0.3) }}
            >
                {texto}
            </span>
            <div
                ref={perillaRef}
                role="slider"
                tabIndex={0}
                aria-label={`${texto}: arrastra el botón hasta el final`}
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
 * «Isla blanca» de abajo de «Pasar lista» en el celular (Marcos 2026-12-15, vista 2 del lienzo de 6 vistas): flota
 * sobre la lista con el riel «Desliza para guardar» (verde suave), la lupa y el WhatsApp. El WhatsApp queda con candado
 * hasta guardar; guardada, la isla muestra «Guardada HH:MM · Corregir» y «Enviar». Lógica en `islaGuardar.ts`.
 * Solo celular (`md:hidden`); el computador sigue con el Guardar de arriba.
 */
export const IslaGuardarMovil: React.FC<IslaGuardarMovilProps> = ({
    isla, sinSenal, aviso, onAviso, onCerrarAviso, onGuardar, onCorregir, onWhatsApp, onBuscar, buscando, hayBusqueda,
}) => {
    const [islaRef, animar] = useAnimate();
    const reducir = useReducedMotion();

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
        <div className="pointer-events-none absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 flex flex-col items-stretch gap-2 md:hidden">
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

            {isla.tipo === 'deslizar' && isla.fallo && (
                <div role="alert" className="pointer-events-auto flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 shadow-[var(--shadow-md)] dark:border-amber-900/60 dark:bg-amber-950/80">
                    <IconoFallo className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-amber-950 dark:text-amber-100">{isla.fallo.titulo}</p>
                        <p className="text-xs text-amber-900/80 dark:text-amber-200/80">{isla.fallo.detalle}</p>
                    </div>
                </div>
            )}

            <div ref={islaRef} className="pointer-events-auto flex h-16 items-center gap-1.5 rounded-full border border-border bg-card p-2 shadow-[var(--shadow-dense)]">
                {isla.tipo === 'deslizar' && <Deslizador key={isla.texto} texto={isla.texto} onGuardar={onGuardar} onAviso={onAviso} />}

                {isla.tipo === 'guardando' && (
                    <div role="status" className="flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-green-100 text-sm font-bold text-green-800 dark:bg-green-950/60 dark:text-green-300">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        Guardando…
                    </div>
                )}

                {isla.tipo === 'guardada' && (
                    <motion.button
                        type="button"
                        onClick={onCorregir}
                        initial={{ opacity: 0, y: 10, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        aria-label={`Lista guardada${isla.hora ? ` a las ${isla.hora}` : ''}. Tocar para corregir`}
                        className="flex h-12 min-w-0 flex-1 items-center gap-1 rounded-full border border-green-200 bg-green-50 pl-2.5 pr-1.5 text-left text-green-800 active:scale-[0.98] dark:border-green-900 dark:bg-green-950/50 dark:text-green-300"
                    >
                        <CircleCheck className="h-5 w-5 shrink-0" aria-hidden />
                        <span className="flex min-w-0 flex-col leading-tight">
                            <span className="truncate text-sm font-bold">Guardada{isla.hora ? ` ${isla.hora}` : ''}</span>
                            <span className="flex items-center gap-1 text-xs font-semibold"><PenLine className="h-3 w-3" aria-hidden />Corregir</span>
                        </span>
                    </motion.button>
                )}

                {isla.tipo === 'info' && (
                    <div className="flex min-w-0 flex-1 items-center gap-2 pl-2" aria-live="polite">
                        {isla.candado && <Lock className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />}
                        <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-foreground">{isla.titulo}</p>
                            {isla.detalle && <p className="truncate text-xs text-muted-foreground">{isla.detalle}</p>}
                        </div>
                    </div>
                )}

                {/* eslint-disable-next-line no-restricted-syntax -- botón redondo de 48 px de la isla; IconButton no tiene esta forma */}
                <button
                    type="button"
                    onClick={onBuscar}
                    aria-label={buscando ? 'Cerrar búsqueda' : 'Buscar trabajador'}
                    title={buscando ? 'Cerrar búsqueda' : 'Buscar trabajador'}
                    className={cn(
                        'relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors active:scale-95',
                        buscando ? 'bg-brand-dark text-white' : 'bg-muted text-brand-primary'
                    )}
                >
                    {buscando ? <X className="h-5 w-5" aria-hidden /> : <Search className="h-5 w-5" aria-hidden />}
                    {!buscando && hayBusqueda && <span className="absolute right-0.5 top-0.5 h-3 w-3 rounded-full border-2 border-card bg-brand-primary" aria-hidden />}
                </button>

                {wa.estado === 'bloqueado' && (
                    // eslint-disable-next-line no-restricted-syntax -- WhatsApp con candado (redondo, con insignia); IconButton no tiene esta forma
                    <button
                        type="button"
                        onClick={whatsappBloqueado}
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
                {wa.estado === 'activo' && isla.tipo === 'guardada' && (
                    <motion.div className="shrink-0" initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35, ease: [0.2, 0.9, 0.3, 1.3] }}>
                        <Button
                            onClick={onWhatsApp}
                            aria-label="Enviar por WhatsApp"
                            title="Compartir por WhatsApp"
                            className="h-12 gap-1 rounded-full px-3 text-base font-bold"
                            leftIcon={<WhatsAppIcon className="h-5 w-5" />}
                        >
                            Enviar
                        </Button>
                    </motion.div>
                )}
                {wa.estado === 'activo' && isla.tipo !== 'guardada' && (
                    // eslint-disable-next-line no-restricted-syntax -- WhatsApp redondo de la isla (día cerrado o sin permiso de guardar, lista guardada)
                    <button
                        type="button"
                        onClick={onWhatsApp}
                        aria-label="Enviar por WhatsApp"
                        title="Compartir por WhatsApp"
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-primary text-white shadow-[var(--shadow-sm)] active:scale-95"
                    >
                        <WhatsAppIcon className="h-5 w-5" />
                    </button>
                )}
            </div>
        </div>
    );
};
