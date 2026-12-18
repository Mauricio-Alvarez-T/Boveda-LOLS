import React from 'react';
import { Check, Play } from 'lucide-react';
import { rutaVideo, type JourneyDef } from './journeys';

/**
 * «Videos cortos» de Ayuda (Marcos 18-12-2026: «quiero que ingresen al módulo de ayuda y le aparezcan como pequeños
 * instructivos»): lo primero de la página, una portada por video, en 2 columnas en el celular. Tocar una abre el video,
 * que parte solo. La portada es el mismo póster del video (540×960, ~50 KB) y se baja recién cuando se ve en pantalla.
 * Sin texto debajo: la portada ya trae el nombre del video, y el título largo del tutorial era otro nombre para lo mismo.
 */
export const VideosCortos: React.FC<{
    videos: readonly JourneyDef[];
    esVisto: (id: string) => boolean;
    onVer: (id: string, desde: Element) => void;
}> = ({ videos, esVisto, onVer }) => (
    <section aria-labelledby="videos-cortos" className="space-y-3">
        <div>
            <h2 id="videos-cortos" className="text-title-sm font-bold text-brand-dark">Videos cortos</h2>
            <p className="text-sm text-muted-foreground">Cómo se hace cada tarea, en menos de un minuto. Con voz: súbele el volumen.</p>
        </div>
        <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {videos.map(j => {
                const visto = esVisto(j.id);
                return (
                    <li key={j.id}>
                        {/* eslint-disable-next-line no-restricted-syntax -- portada-acción: toda la portada se toca, no encaja en Button */}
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
                    </li>
                );
            })}
        </ul>
    </section>
);
