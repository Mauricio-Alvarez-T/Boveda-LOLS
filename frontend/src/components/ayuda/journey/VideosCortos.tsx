import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Boxes, Check, ChevronRight, ClipboardCheck, Lightbulb, Play, PlayCircle, SearchCheck, type LucideIcon } from 'lucide-react';
import { Button } from '../../ui/Button';
import { rutaVideo, type JourneyDef } from './journeys';
import { resumenNombres, type Carpeta } from './carpetasVideos';

/**
 * «Videos cortos» de Ayuda (Marcos 18-12-2026: «quiero que ingresen al módulo de ayuda y le aparezcan como pequeños
 * instructivos»; y luego «hace dos partes… para que no se mezclen»): la parte «Videos» de la página.
 *
 * Desde el 21-12-2026, en CARPETAS POR SECCIÓN (Marcos eligió la «C · Carpetas» de la maqueta: «carpetas por sección me
 * gustó esa vista»): una tarjeta por sección con tres portadas en abanico; al tocarla se ven solo sus videos y «Todas las
 * secciones» vuelve. Quien tiene videos de una sola sección los ve directo, sin carpeta. La carpeta abierta la guarda
 * `CentroAyuda` (así, al volver de un video, se sigue en la misma) y el Atrás del teléfono la cierra.
 *
 * La portada es el mismo póster del video (540×960, ~50 KB) y se baja recién cuando se ve en pantalla. Sin texto debajo:
 * la portada ya trae el nombre del video.
 */

const ICONO: Record<string, LucideIcon> = { Asistencia: ClipboardCheck, Gestiones: SearchCheck, Inventario: Boxes, Ideas: Lightbulb };

/**
 * El abanico: las portadas de los lados nacen juntas y se abren con un resorte (framer); al pasar el dedo o el mouse se
 * abren un poco más (CSS, en una capa aparte para no pelear con la de framer).
 */
const RESORTE = { type: 'spring', stiffness: 260, damping: 22 } as const;

const cuantos = (c: Carpeta<JourneyDef>) => `${c.videos.length} ${c.videos.length === 1 ? 'video' : 'videos'}`;
const resumen = (c: Carpeta<JourneyDef>) => `${cuantos(c)} · unos ${c.minutos} min`;

const Portada: React.FC<{ journey: JourneyDef; visto: boolean; onVer: (id: string, desde: Element) => void }> = ({ journey: j, visto, onVer }) => (
    // eslint-disable-next-line no-restricted-syntax -- portada-acción: toda la portada se toca, no encaja en Button
    <button type="button" onClick={e => onVer(j.id, e.currentTarget)} aria-label={`Ver video: ${j.titulo} (${j.video?.duracion})`}
        className="group block w-full text-left rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40">
        <span className="relative block aspect-[9/16] overflow-hidden rounded-card border border-border bg-card">
            <img src={rutaVideo(j, 'jpg') ?? undefined} alt="" width={540} height={960} loading="lazy" decoding="async"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
            <span aria-hidden className="absolute inset-0 flex items-center justify-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white shadow-lg backdrop-blur-sm transition-transform group-hover:scale-110 group-active:scale-95">
                    <Play className="ml-0.5 h-5 w-5 fill-current" />
                </span>
            </span>
            <span aria-hidden className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-label font-bold text-white">{j.video?.duracion}</span>
            {visto && (
                <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-success px-2 py-0.5 text-label font-bold text-white">
                    <Check className="h-3 w-3" /> Visto
                </span>
            )}
        </span>
    </button>
);

const Grilla: React.FC<{ videos: readonly JourneyDef[]; esVisto: (id: string) => boolean; onVer: (id: string, desde: Element) => void }> = ({ videos, esVisto, onVer }) => (
    <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
        {videos.map(j => <li key={j.id}><Portada journey={j} visto={esVisto(j.id)} onVer={onVer} /></li>)}
    </ul>
);

/** Una carpeta: tres portadas en abanico, el nombre de la sección, cuántos videos y cuáles. */
const TarjetaCarpeta: React.FC<{ carpeta: Carpeta<JourneyDef>; orden: number; quieto: boolean; onAbrir: () => void }> = ({ carpeta: c, orden, quieto, onAbrir }) => {
    const Icono = ICONO[c.clave] ?? PlayCircle;
    // Al centro la primera (la más usada); a los lados la segunda y la tercera, si las hay (una carpeta de un solo
    // video muestra una sola portada, no la misma tres veces).
    const [centro, izq, der] = [c.videos[0], c.videos[1], c.videos[2]];
    const capa = 'absolute top-2.5 aspect-[9/16] w-[72px] transition-transform duration-300';
    const foto = 'h-full w-full rounded-[10px] border border-border object-cover shadow-lg';
    const abre = (giro: number) => ({
        initial: quieto ? false : { rotate: 0 }, animate: { rotate: giro },
        transition: { ...RESORTE, delay: 0.25 + orden * 0.08 },
    });
    return (
        <motion.button type="button" onClick={onAbrir} aria-label={`Abrir los videos de ${c.clave}: ${resumen(c)}`}
            initial={quieto ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.45, delay: orden * 0.08, ease: [0.2, 0.8, 0.2, 1] }}
            className="group flex min-h-[168px] w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 pr-2.5 text-left transition-colors hover:border-brand-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40">
            <span aria-hidden className="relative h-[148px] w-[122px] shrink-0">
                {izq && (
                    <span className={`${capa} left-1 z-[1] group-hover:-translate-x-[3px] group-hover:-rotate-[4deg] group-active:-translate-x-[3px] group-active:-rotate-[4deg]`}>
                        <motion.img {...abre(-11)} src={rutaVideo(izq, 'jpg') ?? undefined} alt="" width={540} height={960} loading="lazy" decoding="async" className={foto} />
                    </span>
                )}
                {der && (
                    <span className={`${capa} left-[42px] z-[2] group-hover:translate-x-[3px] group-hover:rotate-[4deg] group-active:translate-x-[3px] group-active:rotate-[4deg]`}>
                        <motion.img {...abre(11)} src={rutaVideo(der, 'jpg') ?? undefined} alt="" width={540} height={960} loading="lazy" decoding="async" className={foto} />
                    </span>
                )}
                <span className={`${capa} left-[23px] z-[3]`}>
                    <img src={rutaVideo(centro, 'jpg') ?? undefined} alt="" width={540} height={960} loading="lazy" decoding="async" className={foto} />
                </span>
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-center gap-2">
                    <Icono className="h-[18px] w-[18px] shrink-0 text-brand-dark" aria-hidden />
                    <span className="truncate text-title-sm font-extrabold tracking-title text-brand-dark">{c.clave}</span>
                </span>
                {/* Corto y en una línea: en el computador van tres carpetas lado a lado y el texto queda angosto. */}
                <span className="whitespace-nowrap text-section font-bold text-brand-primary">{cuantos(c)} · {c.minutos} min</span>
                <span className="text-section text-muted-foreground">{resumenNombres(c.videos.map(j => j.video?.nombre ?? j.titulo))}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
        </motion.button>
    );
};

export const VideosCortos: React.FC<{
    carpetas: readonly Carpeta<JourneyDef>[];
    /** La sección abierta (null = las carpetas). */
    abierta: Carpeta<JourneyDef> | null;
    onAbrir: (clave: string | null) => void;
    esVisto: (id: string) => boolean;
    onVer: (id: string, desde: Element) => void;
}> = ({ carpetas, abierta, onAbrir, esVisto, onVer }) => {
    const quieto = !!useReducedMotion();

    // Una sola sección: sus videos directo, sin carpeta.
    if (carpetas.length === 1) {
        return (
            <section aria-label="Videos cortos" className="space-y-3">
                <p className="text-sm text-muted-foreground">Cómo se hace cada tarea, en menos de un minuto. Con voz: súbele el volumen.</p>
                <Grilla videos={carpetas[0].videos} esVisto={esVisto} onVer={onVer} />
            </section>
        );
    }

    if (abierta) {
        const Icono = ICONO[abierta.clave] ?? PlayCircle;
        return (
            <motion.section key={abierta.clave} aria-label={`Videos de ${abierta.clave}`} className="space-y-3"
                initial={quieto ? false : { opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}>
                <Button variant="ghost" onClick={() => onAbrir(null)} leftIcon={<ArrowLeft className="h-4 w-4" />} className="-ml-3">Todas las secciones</Button>
                <div className="flex items-center gap-3">
                    <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card">
                        <Icono className="h-5 w-5 text-brand-dark" />
                    </span>
                    <div className="min-w-0">
                        <h3 className="text-title font-bold tracking-title text-brand-dark">{abierta.clave}</h3>
                        <p className="text-sm text-muted-foreground">{resumen(abierta)} · con voz: súbele el volumen.</p>
                    </div>
                </div>
                <Grilla videos={abierta.videos} esVisto={esVisto} onVer={onVer} />
            </motion.section>
        );
    }

    return (
        <section aria-label="Videos cortos" className="space-y-3">
            <p className="text-sm text-muted-foreground">Elige la sección. Cada video dura menos de un minuto.</p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {carpetas.map((c, i) => <TarjetaCarpeta key={c.clave} carpeta={c} orden={i} quieto={quieto} onAbrir={() => onAbrir(c.clave)} />)}
            </div>
        </section>
    );
};
