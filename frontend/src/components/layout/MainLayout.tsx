import React, { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { ObraSelector } from './ObraSelector';
import { AlertaAtrasosAlEntrar } from '../documentos-fisicos/AlertaAtrasosAlEntrar';
import { AvisoSinListaAlEntrar } from '../dashboard/AvisoSinListaAlEntrar';
import { AvisoVideosNuevos } from '../ayuda/AvisoVideosNuevos';
import { CampanaImportante } from './CampanaImportante';
import { AvisoSoporte } from '../soporte/AvisoSoporte';
import { ActivarAvisos } from './ActivarAvisos';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { EntornoBanner } from './EntornoBanner';
import { FranjaVerComo } from './FranjaVerComo';
import { HojaCuenta } from './HojaCuenta';
import { NavegacionMovil } from './NavegacionMovil';
import { estaEnTodo, NOMBRE_BARRA, seccionDeRuta } from './puestosBarra';
import { useMenuPrincipal } from './useMenuPrincipal';
import { Smartphone } from 'lucide-react';
import { usePageHeader } from '../../context/PageHeaderContext';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../utils/cn';
import { precargarSecciones } from '../../paginas';
import { debeRetomar, marcarCerrada } from '../inventario/nuevo-movimiento/borradorSolicitud';
import { RUTA_PEDIR } from '../dashboard/widgets/inventarioPerfil/formato';

/**
 * Secciones que no dependen de la obra elegida: en el celular no muestran el selector «Obra» del encabezado
 * (Marcos 2026-10-21: «acá no es necesario su uso»), así la barra respira. En el computador sigue visible.
 * Las demás páginas pueden ocultarlo igual con `useSetCentroMovil(…, { ocultarObra: true })`.
 */
const SIN_OBRA_EN_CELULAR = ['/configuracion', '/ideas', '/ayuda', '/costos', '/sitio-web', '/obras-finalizadas', '/vehiculos', '/soporte', '/historial'];

export const MainLayout: React.FC = () => {
    const [isCollapsed, setIsCollapsed] = useState(false);
    const { title, actions, centroMovil, ocultarObraMovil, sinBarraMovil } = usePageHeader();
    // Asistencia en el celular va sin barra (9A, Marcos 2026-12-15): sus botones están en la isla de abajo. No se
    // esconde con CSS: la campana quedaría montada dos veces (acá y en la isla), preguntando al servidor por partida doble.
    const esCelular = useMediaQuery('(max-width: 767.98px)');
    const { user, verComo } = useAuth();
    const location = useLocation();
    // Celular: «Todo» (todas las secciones) va encima de la página, que sigue abajo tal como estaba (diseno.md §9.22).
    const todo = esCelular && estaEnTodo(location.state);
    const sinBarra = sinBarraMovil && esCelular && !todo;
    const secciones = useMenuPrincipal();
    const seccion = seccionDeRuta(secciones, location.pathname);
    // Con botones de la página al lado va el nombre corto («Ideas»): el largo quedaría cortado.
    const tituloMovil = (actions && seccion && NOMBRE_BARRA[seccion.clave]) ?? seccion?.label;
    /** «Mi cuenta» abierta: guarda el paso del historial en que se abrió, así el botón Atrás no la deja sobre otra pantalla. */
    const [cuenta, setCuenta] = useState<string | null>(null);
    const contenido = useRef<HTMLDivElement>(null);
    const navigate = useNavigate();

    // La app se cerró con «Nueva solicitud» en pantalla (el sistema la cerró, se apagó el teléfono, una recarga): al
    // entrar se vuelve a ella, en el mismo paso (borradorSolicitud, 04-12-2026). Una vez por entrada; antes de ir se
    // apaga la marca, así un borrador que no pueda abrirse nunca deja a nadie dando vueltas. Si ya se entró por
    // Inventario, lo abre esa página.
    useEffect(() => {
        if (!user?.id || verComo || !debeRetomar(user.id)) return;
        if (location.pathname.startsWith('/inventario')) return;
        marcarCerrada(user.id);
        navigate(RUTA_PEDIR, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, verComo]);

    // La página, pegada a la pantalla mientras la app está abierta (index.css `app-fija`): no se corre ni deja una franja
    // vacía abajo. El login no la lleva: ahí la página sí se mueve.
    useLayoutEffect(() => {
        const html = document.documentElement;
        html.classList.add('app-fija');
        return () => html.classList.remove('app-fija');
    }, []);

    // Con sesión, bajar en reposo el código de todas las secciones: así ningún clic del menú espera.
    useEffect(() => {
        const w = window as Window & { requestIdleCallback?: (cb: () => void) => number; cancelIdleCallback?: (id: number) => void };
        if (w.requestIdleCallback) {
            const id = w.requestIdleCallback(precargarSecciones);
            return () => w.cancelIdleCallback?.(id);
        }
        const t = window.setTimeout(precargarSecciones, 1500);
        return () => window.clearTimeout(t);
    }, []);

    return (
        // Columna: arriba la franja de «ver como» (si se está mirando como otra persona: sobre el menú y el contenido),
        // abajo la fila menú + contenido, que ocupa el resto de la pantalla.
        <div className="flex h-full flex-col bg-background">
            {/* Mobile Orientation Lock Overlay — superficie oscura constante (independiente del tema) */}
            <div className="fixed inset-0 z-[9999] bg-neutral-900 flex-col items-center justify-center p-8 text-center overflow-hidden hidden max-md:landscape:flex">
                {/* Giro en CSS (`.gira-telefono`, index.css): no corre mientras el overlay está oculto.
                    Sin backdrop-blur: el fondo es opaco, no había nada que desenfocar. */}
                <div className="gira-telefono h-24 w-24 rounded-[2rem] bg-brand-primary/10 flex items-center justify-center mb-8 border border-brand-primary/20">
                    <Smartphone className="h-12 w-12 text-brand-primary" />
                </div>
                <h2 className="text-2xl font-black text-white uppercase tracking-tighter mb-3">
                    Gira tu dispositivo
                </h2>
                <p className="text-white/70 text-sm font-medium leading-relaxed max-w-[260px]">
                    Bóveda LOLS está diseñada para una experiencia vertical óptima. Por favor, vuelve a la orientación vertical.
                </p>
                <div className="mt-12 flex items-center gap-2 px-4 py-2 bg-white/5 rounded-full border border-white/10">
                    <div className="h-1.5 w-1.5 rounded-full bg-brand-primary motion-safe:animate-pulse" />
                    <span className="text-caption font-bold text-white/50 uppercase tracking-widest">Esperando rotación...</span>
                </div>
            </div>

            {/* «Ver como» (Soporte · usuarios): con quién, solo lectura, cuánto queda y «Volver a mi cuenta». */}
            <FranjaVerComo />

            <div className="flex min-h-0 flex-1">
            {/* Sidebar */}
            <Sidebar
                isCollapsed={isCollapsed}
                setIsCollapsed={setIsCollapsed}
            />

            {/* Main Content Area */}
            <main className={cn('flex-1 flex flex-col min-w-0 h-full', sinBarra && 'pt-[env(safe-area-inset-top)]')}>
                {/* Franja de entorno: solo en staging (VITE_ENTORNO), encima de todo. */}
                <EntornoBanner />
                {/* Al iniciar sesión: documentos en terreno pasados de 4 días hábiles (jefatura 2026-10-21). */}
                <AlertaAtrasosAlEntrar />
                {/* Una vez al día, a RR.HH.: obras que no pasaron la lista en días hábiles anteriores (Marcos 2026-11-18). */}
                <AvisoSinListaAlEntrar />
                {/* Una sola vez por persona: los videos cortos de su cargo en Ayuda (Marcos 2026-12-22). */}
                <AvisoVideosNuevos />
                {/* «Le avisamos a soporte…» y «Contar qué pasó» (errores de Soporte, mig 141). */}
                <AvisoSoporte />
                {/* Franja «Active los avisos de sus pendientes» a quien está en el horario (la X: hasta mañana). */}
                <ActivarAvisos />

                {/* Top Navbar — fixed above scroll area. Sin marco (dueño 2026-10-20, idea de la propuesta L del
                    lienzo): mismo fondo que la página, sin borde ni sombra, alineado con el contenido (md:px-5). */}
                {!sinBarra && (
                <header className="shrink-0 h-14 md:h-16 bg-background flex items-center justify-between px-3 md:px-5 z-50 relative gap-2">
                    {/* Celular: la inicial de la persona abre «Mi cuenta» (tema y salida). Las secciones están en la barra de abajo. */}
                    {/* eslint-disable-next-line no-restricted-syntax -- inicial redonda de 36 px con área de dedo de 44 */}
                    <button type="button" onClick={() => setCuenta(location.key)} aria-label="Mi cuenta" aria-haspopup="dialog"
                        className="-ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 md:hidden">
                        <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-primary text-sm font-semibold text-white">
                            {user?.nombre?.charAt(0)?.toUpperCase() ?? 'U'}
                        </span>
                    </button>

                    {/* Page Title — hidden on mobile */}
                    <div className="hidden md:flex flex-1 min-w-0 items-center overflow-hidden">
                        {title}
                    </div>
                    {/* En el celular: lo que ponga la página (el Inicio, su módulo en curso); si no, el nombre de la sección. */}
                    <div className="flex min-w-0 flex-1 items-center md:hidden">
                        {(!todo && centroMovil) || (
                            // Una sola línea que se parte: si el nombre no cabe entero (Inventario lleva más botones) baja a la
                            // línea que no se ve, en vez de quedar cortado. La barra de abajo ya dice dónde se está.
                            <span className="flex h-7 min-w-0 flex-1 flex-wrap overflow-hidden">
                                <span className="h-7 w-px" />
                                <span className={cn('whitespace-nowrap font-bold leading-7 tracking-tight text-foreground', actions && !todo ? 'text-lg' : 'text-title-sm')}>{todo ? 'Todo' : tituloMovil}</span>
                            </span>
                        )}
                    </div>

                    <div className="flex items-center justify-end gap-1.5 md:gap-3 min-w-0">
                        {/* Page Actions Injected */}
                        {actions && !todo && (
                            <div className="flex items-center gap-1 md:gap-2 mr-1 md:mr-2 shrink-0">
                                {actions}
                            </div>
                        )}

                        {/* «Importante» para RR.HH.: obras que no pasaron la lista (2026-11-18). Solo si hay alguna. Con «Todo» sobre
                            Asistencia no va: la de la isla sigue montada debajo. */}
                        {!(todo && sinBarraMovil) && <CampanaImportante />}

                        {/* Usuario (nombre en el header) */}
                        {user && (
                            <div className="hidden md:flex items-center gap-2 min-w-0">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">
                                    {user.nombre?.charAt(0)?.toUpperCase() ?? 'U'}
                                </span>
                                <span className="text-sm font-medium text-foreground truncate max-w-[180px]">{user.nombre}</span>
                            </div>
                        )}

                        <div className="hidden md:block h-6 w-px bg-border mx-1" />
                        {/* Una página que no depende de la obra lo oculta en el celular (lista de arriba o useSetCentroMovil). */}
                        <div className={!todo && (ocultarObraMovil || SIN_OBRA_EN_CELULAR.some(r => location.pathname.startsWith(r))) ? 'hidden md:contents' : 'contents'}><ObraSelector /></div>
                    </div>
                </header>
                )}

                <div className="relative flex min-h-0 flex-1 flex-col">
                {/* Page Content — actual scroll container. El aire para el final de la página es el `pb-12`; en el
                    celular lo pone `fondo-panel` (index.css), que suma el alto de la barra de abajo. Con «Todo» encima la
                    sección sigue montada (Atrás la devuelve donde estaba) pero no se ve ni se puede tocar. */}
                <div ref={contenido} inert={todo} className={cn(todo && 'isolate invisible', 'flex-1 min-h-0 p-2 md:px-5 md:pt-2 pb-12 max-md:pb-0 overflow-y-auto overflow-x-hidden relative flex flex-col')}>
                    {/* Cambio de sección (dueño 2026-10-22): «no me gusta que salga una animación de carga entremedio de
                        un click… da a entender que la web es lenta», y después, en Chrome, «un ligero parpadeo»: la
                        página nueva entra EN SECO, sin fundido (el fundido de toda la página arrancaba en blanco). Su
                        código ya está precargado (`precargarSecciones`); si aún no llegó, el Suspense de acá no muestra
                        nada (menú y encabezado siguen) en vez del círculo a pantalla completa de App. Cada sección pinta
                        su contorno quieto y, si los datos llegan después, aparecen con un fundido (hooks/useAparecer). */}
                    <div key={location.pathname} className="fondo-panel bg-transparent flex-1 flex flex-col min-h-0">
                        <ErrorBoundary resetKey={location.pathname}>
                            <Suspense fallback={null}>
                                <Outlet />
                            </Suspense>
                        </ErrorBoundary>
                    </div>
                </div>
                {/* Celular: «Su barra» y «Todo». No se esconde con CSS: en el computador no se monta. */}
                {esCelular && <NavegacionMovil items={secciones} caja={contenido} />}
                </div>
            </main>
            </div>
            {esCelular && <HojaCuenta abierta={cuenta === location.key} onCerrar={() => setCuenta(null)} />}
        </div>
    );
};
