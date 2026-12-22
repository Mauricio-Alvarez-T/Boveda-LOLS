import React, { useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { useSetPageHeader } from '../context/PageHeaderContext';
import { EmptyState } from '../components/ui/EmptyState';
import { JOURNEYS } from '../components/ayuda/journey/journeys';
import { journeysVisibles, conVideo } from '../components/ayuda/journey/journeysVisibles';
import { VideosCortos } from '../components/ayuda/journey/VideosCortos';
import { carpetasDeVideos } from '../components/ayuda/journey/carpetasVideos';
import { MENUS_NUEVOS } from '../components/ayuda/menusNuevos';
import { TutorialVideo } from '../components/ayuda/journey/TutorialVideo';
import { subirAlComienzo } from '../components/ayuda/journey/subirAlComienzo';
import { useAuth } from '../context/AuthContext';
import { useTutorialProgreso } from '../hooks/ayuda/useTutorialProgreso';

/**
 * Centro de ayuda: SOLO los videos cortos, en carpetas por sección (Marcos 22-12-2026: «solo los videos… separados con
 * las carpetas y saca lo que tenía como tipo de ayuda»). Antes tenía además los tutoriales escritos «Paso a paso»; sus
 * recorridos (`JourneyRunner` y los de Asistencia, Vehículos y Gestiones) siguen en `components/ayuda`, sin uso, por si
 * se quieren de vuelta. Cada persona ve los videos de su cargo (`journeysVisibles`, por permisos) y queda anotado cuáles
 * vio (`useTutorialProgreso`, en su cuenta). Ver docs/reglas/ayuda.md.
 */

const headerTitle = (
    <div className="flex items-center gap-3">
        <BookOpen className="h-6 w-6 text-brand-primary" />
        <div className="flex flex-col leading-tight">
            <h1 className="text-lg font-bold text-brand-dark">Centro de ayuda</h1>
            <p className="text-muted-foreground text-xs">Videos cortos de cada tarea</p>
        </div>
    </div>
);

const CentroAyuda: React.FC = () => {
    useSetPageHeader(headerTitle);

    const { completados, marcar, isCompleto } = useTutorialProgreso();
    const { hasPermission, user } = useAuth();
    // Solo los videos de su cargo (por permisos); el Super Administrador y RR.HH. ven todos.
    const videos = useMemo(() => conVideo(journeysVisibles(JOURNEYS, hasPermission, user), MENUS_NUEVOS), [hasPermission, user]);
    // En carpetas por sección (Marcos 21-12-2026). La carpeta y el video abiertos van en la dirección (`?seccion=…&video=…`):
    // así el Atrás del teléfono o del navegador vuelve del video a su carpeta, y de la carpeta a todas, sin salir de Ayuda.
    const carpetas = useMemo(() => carpetasDeVideos(videos), [videos]);
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const desdeAyuda = !!(useLocation().state as { desdeAyuda?: boolean } | null)?.desdeAyuda;
    const claveCarpeta = params.get('seccion');
    const direccion = (seccion: string | null, video?: string) =>
        ({ search: new URLSearchParams({ ...(seccion && { seccion }), ...(video && { video }) }).toString() });
    const abrir = (seccion: string | null, video?: string) => navigate(direccion(seccion, video), { state: { desdeAyuda: true } });
    /** «Volver» deshace el último paso; si se entró directo por la dirección, no hay paso que deshacer y se reemplaza. */
    const volverA = (seccion: string | null) => (desdeAyuda ? navigate(-1) : navigate(direccion(seccion), { replace: true }));
    const carpeta = carpetas.length > 1 ? carpetas.find(c => c.clave === claveCarpeta) ?? null : null;
    const selected = videos.find(j => j.id === params.get('video')) ?? null;

    if (selected) {
        return (
            <TutorialVideo journey={selected} completadoAt={completados[selected.id]} onCompletar={marcar}
                onExit={() => volverA(carpeta?.clave ?? null)} reproducir={desdeAyuda} />
        );
    }

    return (
        <div className="w-full max-w-6xl mx-auto space-y-5">
            <div>
                <h2 className="text-headline font-bold text-brand-dark">¿Con qué te ayudamos hoy?</h2>
                <p className="text-body text-muted-foreground mt-1">
                    Mira el video corto de cada tarea.{' '}
                    {hasPermission('ayuda.ver_todos') ? 'Aquí ves todos, para ayudar a quien tenga dudas.' : 'Aquí ves los de tu cargo.'}
                </p>
            </div>

            {videos.length === 0
                ? <EmptyState icon={BookOpen} title="Todavía no hay videos para tu cargo" description="Los iremos sumando de a poco." />
                : <VideosCortos carpetas={carpetas} abierta={carpeta} onAbrir={clave => (clave ? abrir(clave) : volverA(null))} esVisto={isCompleto}
                    onVer={(id, desde) => { subirAlComienzo(desde); abrir(carpeta?.clave ?? null, id); }} />}
        </div>
    );
};

export default CentroAyuda;
