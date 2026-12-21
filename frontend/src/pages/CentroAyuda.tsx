import React, { useMemo, useState } from 'react';
import { BookOpen, Search, Clock, ArrowRight, CheckCircle2, RotateCcw, Play, ListChecks } from 'lucide-react';
import { cn } from '../utils/cn';
import { useSetPageHeader } from '../context/PageHeaderContext';
import { EmptyState } from '../components/ui/EmptyState';
import { ProgressBar } from '../components/ui/ProgressBar';
import { showConfirmToast } from '../utils/toastUtils';
import { JourneyRunner } from '../components/ayuda/journey/JourneyRunner';
import { AsistenciaJourneyRunner } from '../components/ayuda/asistencia/AsistenciaJourneyRunner';
import { VehiculosJourneyRunner } from '../components/ayuda/vehiculos/VehiculosJourneyRunner';
import { ConsultasJourneyRunner } from '../components/ayuda/consultas/ConsultasJourneyRunner';
import { JOURNEYS, type JourneyDef } from '../components/ayuda/journey/journeys';
import { journeysVisibles, conVideo, practicables } from '../components/ayuda/journey/journeysVisibles';
import { VideosCortos } from '../components/ayuda/journey/VideosCortos';
import { carpetasDeVideos } from '../components/ayuda/journey/carpetasVideos';
import { useAtrasDelTelefono } from '../hooks/useAtrasDelTelefono';
import { TutorialVideo } from '../components/ayuda/journey/TutorialVideo';
import { subirAlComienzo } from '../components/ayuda/journey/subirAlComienzo';
import { useAuth } from '../context/AuthContext';
import { textoBusqueda } from '../components/ayuda/journey/buscarJourneys';
import { useTutorialProgreso } from '../hooks/ayuda/useTutorialProgreso';
import { PestanasElasticas } from '../components/ui/PestanasElasticas';
import { BarraPaginada } from '../components/ui/BarraPaginada';

/** Clave de «Todas» en la fila de categorías (ningún módulo se llama así). */
const TODAS = '__todas';

/** Las dos partes de Ayuda, separadas para que no se mezclen (Marcos 18-12-2026). */
type Parte = 'videos' | 'pasos';

/**
 * Centro de ayuda. Tutoriales organizados por FLUJO DE TRABAJO (end-to-end): cada
 * recorrido (`JourneyRunner`) usa las PANTALLAS REALES de la app con datos de
 * ejemplo, guiando crear → aprobar → recibir con texto entre pasos. Muestra el progreso del usuario (cross-device).
 * Desde 18-12-2026, dos partes con un selector arriba (Marcos: «hace dos partes… para que no se mezclen»): «Videos»
 * (una portada por video; tocarla lo reproduce; es la que se ve al entrar) y «Paso a paso» (buscador, categorías y
 * tarjetas escritas, que abren directo el recorrido). Cada persona ve solo los de su cargo (`journeysVisibles`,
 * por permisos). Desde 21-12-2026 los videos van en carpetas por sección (`carpetasVideos.ts`). Ver docs/reglas/ayuda.md.
 */

const headerTitle = (
    <div className="flex items-center gap-3">
        <BookOpen className="h-6 w-6 text-brand-primary" />
        <div className="flex flex-col leading-tight">
            <h1 className="text-lg font-bold text-brand-dark">Centro de ayuda</h1>
            <p className="text-muted-foreground text-xs">Aprende a usar Bóveda LOLS paso a paso</p>
        </div>
    </div>
);

const JourneyCard: React.FC<{ journey: JourneyDef; completado: boolean; onOpen: (e: React.MouseEvent<HTMLElement>) => void }> = ({ journey, completado, onOpen }) => {
    const Icon = journey.icon;
    const disponible = journey.estado === 'disponible';
    return (
        // eslint-disable-next-line no-restricted-syntax -- tarjeta-acción (toda la card es clickable; no encaja en Button)
        <button
            type="button"
            onClick={disponible ? onOpen : undefined}
            disabled={!disponible}
            className={cn(
                'group flex flex-col text-left rounded-card border p-5 transition-all h-full',
                completado ? 'border-success bg-success/5 shadow-sm' : 'border-border bg-card',
                disponible
                    ? 'hover:border-brand-primary/40 hover:shadow-sm cursor-pointer'
                    : 'opacity-70 cursor-default'
            )}
        >
            <div className="flex items-center justify-between">
                <div className={cn('h-11 w-11 rounded-xl flex items-center justify-center', completado ? 'bg-success/15' : 'bg-muted')}>
                    <Icon className={cn('h-5 w-5 transition-colors', completado ? 'text-success' : 'text-muted-foreground group-hover:text-brand-primary')} />
                </div>
                {completado ? (
                    <span className="inline-flex items-center gap-1 text-label font-bold text-success bg-success/10 rounded-full px-2.5 py-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Completado
                    </span>
                ) : disponible ? (
                    <span className="text-label font-bold text-success bg-success/10 rounded-full px-2.5 py-1">Disponible</span>
                ) : (
                    <span className="text-label font-bold text-muted-foreground bg-muted rounded-full px-2.5 py-1">Próximamente</span>
                )}
            </div>

            <p className="text-caption font-bold uppercase tracking-widest text-muted-foreground mt-4">{journey.modulo}</p>
            <h3 className="text-title-sm font-bold text-brand-dark leading-snug mt-0.5">{journey.titulo}</h3>
            <p className="text-caption text-muted-foreground mt-1.5 flex-1">{journey.descripcion}</p>

            <div className="flex items-center justify-between mt-4 pt-3 border-t border-border">
                {journey.duracion ? (
                    <span className="inline-flex items-center gap-1.5 text-caption text-muted-foreground">
                        <Clock className="h-3.5 w-3.5" /> {journey.duracion}
                    </span>
                ) : <span />}
                {disponible && (
                    <span className="inline-flex items-center gap-1 text-caption font-bold text-brand-primary">
                        {completado ? 'Repetir' : 'Empezar'} <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                )}
            </div>
        </button>
    );
};

const CentroAyuda: React.FC = () => {
    useSetPageHeader(headerTitle);

    const { completados, marcar, reiniciar, isCompleto } = useTutorialProgreso();
    const { hasPermission, user } = useAuth();
    // Solo los tutoriales de su cargo (por permisos); el Super Administrador ve todos.
    const visibles = useMemo(() => journeysVisibles(JOURNEYS, hasPermission, user), [hasPermission, user]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    /** Con video, el tutorial abre el video; «Practicar paso a paso» pasa al recorrido interactivo. */
    const [practicando, setPracticando] = useState(false);
    const [query, setQuery] = useState('');
    const [cat, setCat] = useState<string | null>(null);
    /** El video se abrió desde su portada: parte solo. */
    const [reproducir, setReproducir] = useState(false);
    const [parteElegida, setParte] = useState<Parte>('videos');

    const videos = useMemo(() => conVideo(visibles), [visibles]);
    // Los videos en carpetas por sección (Marcos 21-12-2026). La abierta vive aquí: al volver de un video se sigue en ella.
    const carpetas = useMemo(() => carpetasDeVideos(videos), [videos]);
    const [claveCarpeta, setClaveCarpeta] = useState<string | null>(null);
    const carpeta = carpetas.length > 1 ? carpetas.find(c => c.clave === claveCarpeta) ?? null : null;
    // Sin videos para su cargo no hay selector: solo las tarjetas.
    const parte: Parte = videos.length === 0 ? 'pasos' : parteElegida;
    // La grilla de abajo (buscador, categorías y tarjetas) es para practicar: sin los que son solo video.
    const paraPracticar = useMemo(() => practicables(visibles), [visibles]);
    const categorias = useMemo(() => Array.from(new Set(paraPracticar.map(j => j.modulo))), [paraPracticar]);
    const opcionesCat = useMemo(() => [{ key: TODAS }, ...categorias.map(c => ({ key: c }))], [categorias]);

    // Avance de la parte «Paso a paso» (solo disponibles) + por categoría.
    const disponibles = useMemo(() => paraPracticar.filter(j => j.estado === 'disponible'), [paraPracticar]);
    const completadosDisp = disponibles.filter(j => isCompleto(j.id)).length;
    const catProg = useMemo(() => {
        const m: Record<string, { disp: number; comp: number }> = {};
        paraPracticar.forEach(j => {
            if (!m[j.modulo]) m[j.modulo] = { disp: 0, comp: 0 };
            if (j.estado === 'disponible') { m[j.modulo].disp++; if (completados[j.id]) m[j.modulo].comp++; }
        });
        return m;
    }, [completados, paraPracticar]);

    const filtradas = useMemo(() => {
        const q = query.trim().toLowerCase();
        return paraPracticar.filter(j => {
            if (cat && j.modulo !== cat) return false;
            if (q && !textoBusqueda(j).includes(q)) return false;
            return true;
        });
    }, [query, cat, paraPracticar]);

    const selected = selectedId ? visibles.find(j => j.id === selectedId) || null : null;
    // Con una carpeta abierta, el Atrás del teléfono vuelve a las carpetas (no sale de Ayuda).
    useAtrasDelTelefono(!!carpeta && parte === 'videos' && !selected, () => { setClaveCarpeta(null); return false; });
    /** Desde su portada abre el video (y parte solo); desde la tarjeta de abajo, el recorrido para practicar. */
    const abrir = (id: string, desde: Element | undefined, comoVideo: boolean) => {
        subirAlComienzo(desde); setPracticando(!comoVideo); setReproducir(comoVideo); setSelectedId(id);
    };

    if (selected && selected.estado === 'disponible') {
        const props = {
            journey: selected,
            completadoAt: completados[selected.id],
            onCompletar: marcar,
            onExit: () => setSelectedId(null),
        };
        if (selected.video && (selected.soloVideo || !practicando)) {
            return <TutorialVideo {...props} reproducir={reproducir} onPracticar={selected.soloVideo ? undefined : (desde) => { subirAlComienzo(desde); setPracticando(true); }} />;
        }
        if (selected.runner === 'asistencia') return <AsistenciaJourneyRunner {...props} />;
        if (selected.runner === 'vehiculos') return <VehiculosJourneyRunner {...props} />;
        if (selected.runner === 'consultas') return <ConsultasJourneyRunner {...props} />;
        return <JourneyRunner {...props} />;
    }

    const pedirReinicio = () => showConfirmToast({
        message: '¿Reiniciar tu progreso de tutoriales?',
        confirmLabel: 'Sí, reiniciar',
        cancelLabel: 'No',
        onConfirm: async () => { await reiniciar(); },
    });

    return (
        <div className="w-full max-w-6xl mx-auto space-y-5">
            {/* Intro */}
            <div>
                <h2 className="text-headline font-bold text-brand-dark">¿Con qué te ayudamos hoy?</h2>
                <p className="text-body text-muted-foreground mt-1">
                    Mira el video corto de cada tarea o practícala paso a paso sobre la app real.{' '}
                    {hasPermission('ayuda.ver_todos') ? 'Aquí ves todos, para ayudar a quien tenga dudas.' : 'Aquí ves los de tu cargo.'}
                </p>
            </div>

            {videos.length > 0 && (
                <div className="flex w-full sm:w-fit rounded-2xl border border-border bg-card p-1">
                    <PestanasElasticas
                        opciones={[{ key: 'videos' as const }, { key: 'pasos' as const }]}
                        activa={parte}
                        onCambiar={setParte}
                        aria-label="Qué quieres ver: videos o paso a paso"
                        claseFila="gap-1 w-full"
                        claseOpcion="flex h-11 flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold whitespace-nowrap"
                        claseInactiva="text-muted-foreground hover:bg-background hover:text-brand-dark"
                        render={o => o.key === 'videos'
                            ? <><Play className="h-4 w-4 fill-current" /> Videos · {videos.length}</>
                            : <><ListChecks className="h-4 w-4" /> Paso a paso · {disponibles.length}</>}
                    />
                </div>
            )}

            {parte === 'videos' ? (
                <VideosCortos carpetas={carpetas} abierta={carpeta} onAbrir={setClaveCarpeta} esVisto={isCompleto} onVer={(id, desde) => abrir(id, desde, true)} />
            ) : (<>

            {/* Resumen de avance */}
            {disponibles.length > 0 && (
                <div className="rounded-card border border-border bg-card p-4 flex items-center gap-4">
                    <div className="flex-1 min-w-0">
                        <p className="text-caption font-bold text-brand-dark mb-1.5">
                            Tu progreso: {completadosDisp} de {disponibles.length} completados
                        </p>
                        <ProgressBar recibido={completadosDisp} pendiente={disponibles.length - completadosDisp} showLabel />
                    </div>
                    {completadosDisp > 0 && (
                        // eslint-disable-next-line no-restricted-syntax -- enlace de acción secundaria (texto)
                        <button
                            type="button"
                            onClick={pedirReinicio}
                            className="shrink-0 inline-flex items-center gap-1.5 text-caption font-bold text-muted-foreground hover:text-destructive transition-colors"
                        >
                            <RotateCcw className="h-3.5 w-3.5" /> Reiniciar
                        </button>
                    )}
                </div>
            )}

            {/* Buscador + filtros */}
            <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Haz la tarea sobre la pantalla real, con datos de ejemplo. No cambia nada de verdad.</p>
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50" />
                    <input
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder="Buscar un tutorial..."
                        className="w-full h-11 pl-9 pr-3 text-sm bg-card border border-input rounded-control outline-none focus:ring-2 focus:ring-brand-primary/40 focus:border-brand-primary"
                    />
                </div>
                <div className="min-w-0">
                    <div className="flex w-fit min-w-0 max-w-full rounded-2xl border border-border bg-card p-1">
                    <BarraPaginada>{p => (
                        <PestanasElasticas estiloOpcion={p.estiloOpcion} revelar={p.revelar}
                            opciones={opcionesCat}
                            activa={cat ?? TODAS}
                            onCambiar={(k) => setCat(k === TODAS ? null : k)}
                            aria-label="Categorías de tutoriales"
                            claseFila="gap-1"
                            claseOpcion="flex h-8 shrink-0 items-center px-3 rounded-xl text-caption font-bold whitespace-nowrap"
                            claseInactiva="text-muted-foreground hover:bg-background hover:text-brand-dark"
                            render={(o) => {
                                if (o.key === TODAS) return 'Todas';
                                const cp = catProg[o.key];
                                return `${o.key}${cp && cp.disp > 0 ? ` · ${cp.comp}/${cp.disp}` : ''}`;
                            }}
                        />
                    )}</BarraPaginada>
                    </div>
                </div>
            </div>

            {/* Grid de tutoriales */}
            {filtradas.length === 0 ? (
                <EmptyState
                    icon={BookOpen}
                    title={visibles.length === 0 ? 'Todavía no hay tutoriales para tu cargo' : 'No encontramos tutoriales'}
                    description={visibles.length === 0 ? 'Los iremos sumando de a poco.' : 'Prueba con otra palabra o quita el filtro de categoría.'}
                />
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filtradas.map(j => (
                        <JourneyCard key={j.id} journey={j} completado={isCompleto(j.id)} onOpen={e => abrir(j.id, e.currentTarget, false)} />
                    ))}
                </div>
            )}
            </>)}
        </div>
    );
};

export default CentroAyuda;
