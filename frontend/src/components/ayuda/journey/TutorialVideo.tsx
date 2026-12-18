import React from 'react';
import { ArrowLeft, CheckCircle2, MousePointerClick, Volume2 } from 'lucide-react';
import { Button } from '../../ui/Button';
import { rutaVideo, type JourneyDef } from './journeys';

/**
 * El video corto de un tutorial (18-12-2026): grabado en el celular con la app real y datos inventados, con voz.
 * `preload="none"` + póster: la página no baja el video hasta que la persona lo toca (datos móviles en obra).
 * Visto hasta el final = tutorial completado. Si el tutorial además tiene recorrido interactivo, se ofrece debajo.
 */
export const TutorialVideo: React.FC<{
    journey: JourneyDef;
    completadoAt?: string;
    onCompletar: (id: string) => void;
    onExit: () => void;
    /** Abre el recorrido interactivo (solo si el tutorial lo tiene). */
    onPracticar?: (desde: Element) => void;
    /** Se abrió desde su portada en «Videos cortos»: parte solo (fue un toque de la persona). */
    reproducir?: boolean;
}> = ({ journey, completadoAt, onCompletar, onExit, onPracticar, reproducir = false }) => (
    <div className="w-full max-w-4xl mx-auto space-y-4">
        <div>
            <Button variant="ghost" size="sm" onClick={onExit} leftIcon={<ArrowLeft className="h-4 w-4" />}>Volver</Button>
        </div>

        <div>
            <p className="text-caption font-bold uppercase tracking-widest text-muted-foreground">{journey.modulo}</p>
            <h1 className="text-title font-bold text-brand-dark leading-tight mt-0.5">{journey.titulo}</h1>
            <p className="text-body text-muted-foreground mt-1">{journey.descripcion}</p>
            {completadoAt && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-caption font-bold text-success">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Ya lo viste el {new Date(completadoAt).toLocaleDateString('es-CL')}
                </p>
            )}
        </div>

        <div className="flex flex-col md:flex-row md:items-start gap-5">
            <video
                key={journey.id}
                src={rutaVideo(journey) ?? undefined}
                poster={rutaVideo(journey, 'jpg') ?? undefined}
                controls
                playsInline
                autoPlay={reproducir}
                preload="none"
                onEnded={() => onCompletar(journey.id)}
                aria-label={`Video: ${journey.titulo}`}
                className="block mx-auto md:mx-0 h-[min(72dvh,640px)] max-w-full aspect-[9/16] rounded-card border border-border bg-black object-contain"
            />

            <div className="flex-1 min-w-0 space-y-3">
                <p className="flex items-start gap-2 text-caption text-muted-foreground">
                    <Volume2 className="h-4 w-4 shrink-0 mt-px" />
                    <span>Tiene voz: súbele el volumen. Dura {journey.video?.duracion} y los datos son de ejemplo.</span>
                </p>
                {onPracticar && (
                    <div className="rounded-card border border-border bg-card p-4 space-y-2">
                        <p className="text-caption font-bold text-brand-dark">¿Quieres probarlo tú?</p>
                        <p className="text-caption text-muted-foreground">
                            Practica en la pantalla real con datos de ejemplo. No cambia nada de verdad.
                        </p>
                        <Button variant="secondary" size="sm" onClick={e => onPracticar(e.currentTarget)} leftIcon={<MousePointerClick className="h-4 w-4" />}>
                            Practicar paso a paso
                        </Button>
                    </div>
                )}
            </div>
        </div>
    </div>
);
