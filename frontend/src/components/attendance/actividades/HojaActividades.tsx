import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useIsPresent, type Variants } from 'framer-motion';
import { ArrowLeft, Plus } from 'lucide-react';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { useAuth } from '../../../context/AuthContext';
import { useArrastreHoja } from '../../../hooks/useArrastreHoja';
import { modalesAbiertos } from '../../../utils/pilaModales';
import ActividadesSugeridasList from './ActividadesSugeridasList';
import ActividadSugeridaForm from './ActividadSugeridaForm';
import ActividadSugeridaAsistencia from './ActividadSugeridaAsistencia';
import ActividadesErrorBoundary from './ActividadesErrorBoundary';
import { claveVista, type VistaHoja } from './pasosHoja';
import type { NavegacionHoja } from './useHojaActividades';

const CURVA: [number, number, number, number] = [0.32, 0.72, 0, 1];
/** Cuánto hay que bajar la hoja (o qué tan rápido) para que se cierre. */
const BAJAR_PX = 110;
const BAJAR_VELOCIDAD = 500;
/** Un segundo toque antes de esto es el mismo toque: retrocedería dos veces y sacaría a la persona de Asistencia. */
const DOBLE_TOQUE_MS = 400;

const TITULOS: Record<VistaHoja['tipo'], string> = {
    listas: 'Actividades',
    nueva: 'Nueva lista',
    lista: 'Lista de la semana',
};

// Entrar a una lista la trae desde la derecha; volver la devuelve. `dir`: 1 = entrar, -1 = volver.
const PANTALLA: Variants = {
    entra: (dir: number) => ({ x: dir > 0 ? '100%' : '-25%', zIndex: 1 }),
    quieta: { x: 0, zIndex: 1 },
    sale: (dir: number) => ({ x: dir > 0 ? '-25%' : '100%', zIndex: dir > 0 ? 0 : 2, transition: { duration: 0.36, ease: CURVA, zIndex: { duration: 0 } } }),
};

/** Una pantalla de la hoja. La que se está yendo no recibe toques (`inert`): abriría otra lista desde la de atrás. */
const PantallaHoja: React.FC<{ dir: number; children: React.ReactNode }> = ({ dir, children }) => {
    const presente = useIsPresent();
    return (
        <motion.div
            custom={dir}
            variants={PANTALLA}
            initial="entra" animate="quieta" exit="sale"
            transition={{ duration: 0.36, ease: CURVA, zIndex: { duration: 0 } }}
            inert={!presente}
            className="absolute inset-0 overflow-y-auto overscroll-contain bg-inherit px-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
            <ActividadesErrorBoundary>{children}</ActividadesErrorBoundary>
        </motion.div>
    );
};

interface Props {
    nav: NavegacionHoja;
    /** null = «Todas las obras». */
    obraNombre: string | null;
}

/**
 * Actividades sugeridas en el CELULAR: una hoja que sube sobre la lista de asistencia, que queda asomada detrás
 * (opción 4 del lienzo «cómo volver a la lista», Marcos 2026-12-16; antes no había flecha para volver). Se sale con la
 * flecha, tirando la hoja hacia abajo desde su barrita o su cabecera, tocando lo oscuro o con el «Atrás» del teléfono.
 * Una sola flecha: de una lista vuelve a las listas del mes, y de ahí a pasar lista.
 *
 * Si hay algo sin guardar (una lista a medio armar, asistencia marcada), pregunta antes de salir.
 * Va dentro de un `<AnimatePresence>` en un portal. En el computador Actividades sigue en la página.
 */
export const HojaActividades: React.FC<Props> = ({ nav, obraNombre }) => {
    const { vista } = nav;
    const { hasPermission } = useAuth();
    const puedeCrear = hasPermission('asistencia.actividades_sugeridas.crear');
    const idTitulo = useId();
    const hojaRef = useRef<HTMLDivElement>(null);
    const arrastre = useArrastreHoja();
    const presente = useIsPresent();

    const clave = claveVista(vista);
    const enListas = vista.tipo === 'listas';
    // Sin obra elegida, dentro de una lista cada pantalla ya dice de qué obra es.
    const subtitulo = obraNombre ?? (enListas ? 'Todas las obras' : null);
    // Hacia qué lado se desliza: se ajusta en el render al cambiar de pantalla (sin efecto, no parpadea).
    const [paso, setPaso] = useState({ clave, dir: 1 });
    if (paso.clave !== clave) setPaso({ clave, dir: enListas ? -1 : 1 });

    const sucio = useRef(false);
    const marcarSucio = useCallback((s: boolean) => { sucio.current = s; }, []);
    useEffect(() => { sucio.current = false; }, [clave]);
    const ultimoPaso = useRef(0);
    /** Cambia de pantalla una sola vez por toque, y nunca con la hoja ya cerrándose. */
    const navegar = (paso: () => void) => {
        const ahora = Date.now();
        if (!presente || ahora - ultimoPaso.current < DOBLE_TOQUE_MS) return;
        ultimoPaso.current = ahora;
        paso();
    };
    const siPuedeSalir = (salir: () => void) => {
        if (sucio.current && !window.confirm('Tienes cambios sin guardar. ¿Estás seguro de que deseas salir y perderlos?')) return;
        navegar(salir);
    };

    const cerrar = () => siPuedeSalir(nav.cerrar);
    const volver = () => (enListas ? cerrar() : siPuedeSalir(nav.volverAListas));

    // Escape hace lo mismo que la flecha, salvo con una ventana encima (esa tecla es suya).
    const volverRef = useRef(volver);
    useEffect(() => { volverRef.current = volver; });
    useEffect(() => {
        const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && modalesAbiertos.length === 0) volverRef.current(); };
        window.addEventListener('keydown', tecla);
        return () => window.removeEventListener('keydown', tecla);
    }, []);
    useEffect(() => { hojaRef.current?.focus({ preventScroll: true }); }, []);

    return (
        // Bajo las ventanas (z 1000), que se abren desde adentro, y sobre el menú lateral. Mientras se cierra, lo de adentro ya
        // no se toca pero esta caja sigue tapando: un segundo toque en la flecha le marcaría algo a alguien en la lista.
        <div className="fixed inset-0 z-[900]">
            <div className="contents" inert={!presente}>
            <motion.div
                aria-hidden
                onClick={cerrar}
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}
                className="absolute inset-0 touch-none bg-black/50"
            />
            <motion.div
                ref={hojaRef}
                role="dialog" aria-modal="true" aria-labelledby={idTitulo} tabIndex={-1}
                drag="y" dragListener={false} dragControls={arrastre.controls}
                dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 1 }} dragMomentum={false}
                onDragEnd={(_, info) => { if (info.offset.y > BAJAR_PX || info.velocity.y > BAJAR_VELOCIDAD) cerrar(); }}
                initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ duration: 0.42, ease: CURVA }}
                // En oscuro la página es negra: la hoja va un punto más clara para que se note encima, y las tarjetas sobre ella.
                className="absolute inset-x-0 bottom-0 top-[calc(env(safe-area-inset-top)+3.25rem)] flex flex-col overflow-hidden rounded-t-[1.75rem] border-t border-border bg-background shadow-2xl outline-none dark:bg-[color-mix(in_srgb,var(--card)_78%,var(--background))]"
            >
                {/* Barrita y cabecera: lo único que arrastra la hoja (useArrastreHoja); los botones se tocan. */}
                <div className="shrink-0 touch-none" onPointerDown={arrastre.empezar}>
                    <div className="flex justify-center pb-2 pt-2.5" aria-hidden><div className="h-1.5 w-12 rounded-full bg-muted-foreground/50" /></div>
                    <div className="flex min-h-11 items-center gap-2.5 px-2 pb-3">
                        <IconButton
                            size="lg"
                            onClick={volver}
                            aria-label={enListas ? 'Volver a pasar lista' : 'Volver a las listas de actividades'}
                            icon={<ArrowLeft className="h-5 w-5" />}
                            className="shrink-0 bg-muted text-foreground"
                        />
                        <div className="min-w-0 flex-1">
                            <h2 id={idTitulo} className="truncate text-lg font-bold leading-tight text-foreground">{TITULOS[vista.tipo]}</h2>
                            {subtitulo && <p className="truncate text-section text-muted-foreground">{subtitulo}</p>}
                        </div>
                        {enListas && puedeCrear && (
                            <Button onClick={() => navegar(nav.abrirNueva)} leftIcon={<Plus className="h-4 w-4" />} className="shrink-0 px-4">Nueva lista</Button>
                        )}
                    </div>
                </div>

                <div className="relative min-h-0 flex-1 overflow-hidden bg-inherit">
                    <AnimatePresence initial={false} custom={paso.dir}>
                        <PantallaHoja key={clave} dir={paso.dir}>
                            {vista.tipo === 'listas' && <ActividadesSugeridasList enHoja onSelect={id => navegar(() => nav.abrirLista(id))} onCreate={() => navegar(nav.abrirNueva)} />}
                            {vista.tipo === 'nueva' && <ActividadSugeridaForm enHoja onCreated={nav.verCreada} onCancel={() => navegar(nav.volverAListas)} onSucio={marcarSucio} />}
                            {vista.tipo === 'lista' && <ActividadSugeridaAsistencia enHoja actividadId={vista.id} onBack={nav.volverAListas} onSucio={marcarSucio} />}
                        </PantallaHoja>
                    </AnimatePresence>
                </div>
            </motion.div>
            </div>
        </div>
    );
};

export default HojaActividades;
