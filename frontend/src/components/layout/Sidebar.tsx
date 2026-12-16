import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
    LayoutDashboard,
    Users,
    FileText,
    CheckSquare,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    LogOut,
    Settings,
    X,
    SearchCheck,
    Package,
    Truck,
    Archive,
    BookOpen,
    Lightbulb,
    Inbox,
    Calculator,
    Globe,
    UserSearch,
    History
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '../../utils/cn';
import { useAuth } from '../../context/AuthContext';
import { Logo } from '../ui/Logo';
import { useBordesScroll } from '../../hooks/useBordesScroll';
import { useVencimientosVehiculos } from '../../hooks/useVencimientosVehiculos';
import { useSolicitudesIngreso } from '../../hooks/useSolicitudesIngreso';
import { VencimientosPanel } from '../vehiculos/VencimientosPanel';
import { VencimientosBadge } from '../vehiculos/VencimientosBadge';
import { ThemeToggle } from '../ui/ThemeToggle';
import { IconButton } from '../ui/IconButton';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { useMisIdeasResumen, useIdeasPendientes } from '../../hooks/useIdeas';
import { useErroresSoporte } from '../../hooks/useErroresSoporte';
import { useSitioWebPendientes } from '../../hooks/useSitioWebPendientes';
import { pedirSalida } from '../../utils/salidaProtegida';
import { ETIQUETA_BUZON_IDEAS } from '../ideas/ideasConfig';
import { menuVisible, veBuzonIdeas, type ClaveMenu } from './menuLateral';

// Buzón de ideas (≈45 KB con el visor y la compresión de fotos): se baja al abrirlo, no al entrar (2026-10-21,
// celular lento). `lazyWithRetry` recupera el «chunk viejo» tras un deploy.
const ProponerMejoraModal = lazyWithRetry(() => import('../ideas/ProponerMejoraModal'));

interface SidebarProps {
    isCollapsed: boolean;
    setIsCollapsed: (v: boolean) => void;
    mobileOpen: boolean;
    setMobileOpen: (v: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isCollapsed, setIsCollapsed, mobileOpen, setMobileOpen }) => {
    const { user, logout, hasPermission, verComo } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    // Contador de vencimientos del módulo Vehículos: número en el menú + panel al
    // hacer clic. Reemplaza al aviso por correo de los documentos.
    const vencimientos = useVencimientosVehiculos();
    const [showVencimientos, setShowVencimientos] = React.useState(false);
    // Solicitudes de ingreso pendientes (ficha digital): número en Gestiones; el clic
    // lleva a la pestaña de solicitudes. Solo cuenta para quien puede aprobar.
    const solicitudes = useSolicitudesIngreso();
    // Ideas para Bóveda (mig 120): todos proponen desde el pie del menú; el punto avisa
    // que una idea propia cambió de estado. Los revisores ven además la bandeja con su número.
    const misIdeas = useMisIdeasResumen();
    const ideasPendientes = useIdeasPendientes();
    // Errores de Soporte (mig 141): avisos por revisar (solo el Super Administrador; 0 para el resto).
    const erroresSoporte = useErroresSoporte();
    // Sitio web (mig 147): fotos por aprobar + obras que la próxima publicación cambia (solo quien publica).
    const sitioWeb = useSitioWebPendientes();
    const [showIdeas, setShowIdeas] = React.useState(false);
    // El buzón se baja recién la primera vez que se abre y queda montado (para su animación de cierre).
    const [ideasCargado, setIdeasCargado] = React.useState(false);
    if (showIdeas && !ideasCargado) setIdeasCargado(true);

    // Auto-close mobile drawer on route change
    React.useEffect(() => {
        setMobileOpen(false);
    }, [location.pathname]);

    /** Lo que se le suma a cada sección del menú: su ícono y, en algunas, un contador. */
    type ExtraMenu = {
        icon: React.ElementType;
        /** Contador opcional (Vehículos: vencimientos; Gestiones: solicitudes de ingreso). 0 o undefined = no se muestra. */
        badge?: number;
        /** true = hay algo vencido → rojo; false = pendiente/por vencer → ámbar. */
        badgeUrgente?: boolean;
        /** Tooltip del contador; sin él, VencimientosBadge arma el suyo ("N por vencer"). */
        badgeTitle?: string;
        /** aria-label del botón del contador; sin él VencimientosBadge anuncia "Ver vencimientos: …". */
        badgeAriaLabel?: string;
        /** Qué hace el clic en el NÚMERO (menú expandido). Sin él abre el panel de vencimientos. */
        onBadgeClick?: (e: React.MouseEvent) => void;
    };
    // Navegar desde un número del menú. Si la pantalla abierta tiene cambios sin guardar (la obra del Sitio web), ella
    // pregunta primero y navega si se acepta (utils/salidaProtegida).
    const ir = (destino: string) => { setMobileOpen(false); if (!pedirSalida(destino)) navigate(destino); };

    const extras: Record<ClaveMenu, ExtraMenu> = {
        inicio: { icon: LayoutDashboard },
        asistencia: { icon: CheckSquare },
        gestiones: {
            icon: SearchCheck,
            // Pendiente = ÁMBAR (por hacer, no es error). El store ya devuelve 0 sin permiso de aprobar.
            badge: solicitudes.pendientes,
            badgeUrgente: false,
            badgeTitle: `${solicitudes.pendientes} solicitud${solicitudes.pendientes === 1 ? '' : 'es'} de ingreso pendiente${solicitudes.pendientes === 1 ? '' : 's'}`,
            badgeAriaLabel: 'Ver solicitudes de ingreso pendientes',
            onBadgeClick: () => ir('/consultas?tab=solicitudes'),
        },
        inventario: { icon: Package },
        vehiculos: {
            icon: Truck,
            badge: vencimientos.total,
            // Rojo si hay algo vencido; ámbar si solo faltan vencimientos por llegar.
            badgeUrgente: vencimientos.vencidos > 0,
        },
        obras_finalizadas: { icon: Archive },
        presupuestos: { icon: Calculator },
        sitio_web: {
            icon: Globe,
            // Por hacer = ÁMBAR. El clic lleva a la lista filtrada («acción en el lugar»).
            badge: sitioWeb.pendientes,
            badgeUrgente: false,
            badgeTitle: `${sitioWeb.pendientes} pendiente${sitioWeb.pendientes === 1 ? '' : 's'} del sitio web (fotos por aprobar u obras por publicar)`,
            badgeAriaLabel: 'Ver lo pendiente del sitio web',
            onBadgeClick: () => ir('/sitio-web?filtro=pendientes'),
        },
        ayuda: { icon: BookOpen },
        revisar_ideas: {
            icon: Inbox,
            // Pendiente = ÁMBAR (por revisar, no es error).
            badge: ideasPendientes.pendientes,
            badgeUrgente: false,
            badgeTitle: `${ideasPendientes.pendientes} idea${ideasPendientes.pendientes === 1 ? '' : 's'} por revisar`,
            badgeAriaLabel: 'Ver ideas por revisar',
            onBadgeClick: () => ir('/ideas'),
        },
        soporte: {
            icon: UserSearch,
            // Por revisar = ÁMBAR (no es un error de quien mira). El clic lleva a la pestaña «Errores».
            badge: erroresSoporte.pendientes,
            badgeUrgente: false,
            badgeTitle: `${erroresSoporte.pendientes} error${erroresSoporte.pendientes === 1 ? '' : 'es'} por revisar`,
            badgeAriaLabel: 'Ver errores por revisar',
            onBadgeClick: () => ir('/soporte?vista=errores'),
        },
        historial: { icon: History },
        configuracion: { icon: Settings },
    };
    // Qué secciones ve: la regla pura de `menuLateral.ts` (la misma que muestra la ficha de Soporte · usuarios).
    const menuItems = menuVisible(hasPermission, user).map(s => ({ ...s, ...extras[s.clave] }));

    // ¿Quedan secciones más abajo? Una medición por menú: el del celular solo existe abierto, por eso se vuelve a medir.
    const clavesMenu = menuItems.map(i => i.clave).join(',');
    const { ref: refMenuMovil, despues: masAbajoMovil } = useBordesScroll<HTMLElement>(mobileOpen ? clavesMenu : '', 'y');
    const { ref: refMenuPc, despues: masAbajoPc } = useBordesScroll<HTMLElement>(clavesMenu, 'y');

    const sidebarContent = (isMobile: boolean) => (
        <>
            {/* Logo Section */}
            <div className={cn("flex items-center justify-between transition-all duration-300", isMobile ? "h-16 shrink-0" : "h-[84px] min-h-16 shrink-[999]", (!isMobile && isCollapsed) ? "px-0 justify-center" : "pl-3 pr-5")}>
                <div className={cn("flex flex-1 items-center overflow-hidden transition-all duration-300", (!isMobile && isCollapsed) ? "justify-center" : "justify-start")}>
                    <Logo
                        variant="green"
                        iconOnly={!isMobile && isCollapsed}
                        className={cn(
                            "transition-all duration-300 transform-gpu shrink-0",
                            (!isMobile && isCollapsed) ? "h-10 w-auto" : "h-14 w-auto"
                        )}
                    />
                </div>
                {isMobile && (
                    <IconButton
                        variant="ghost"
                        size="md"
                        aria-label="Cerrar menú"
                        onClick={() => setMobileOpen(false)}
                        className="shrink-0"
                        icon={<X className="h-5 w-5" />}
                    />
                )}
            </div>

            {/* Navigation — se adapta al alto de la pantalla (Marcos 2026-12-16: con 12 secciones el pie quedaba cortado):
                las secciones bajan de 48 a 44 px (36 en el computador) y, si aún no caben, se deslizan; el pie no se mueve.
                En el computador primero cede el logo (84 → 64 px): si todo cabe, nada cambia. Plegado va sin barra de
                desplazamiento, que no dejaría sitio a los íconos. */}
            <nav ref={isMobile ? refMenuMovil : refMenuPc} className={cn(
                "flex min-h-0 flex-col gap-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3",
                isMobile ? "mt-2 flex-1" : "mt-4 flex-auto",
                !isMobile && (isCollapsed ? "scrollbar-none" : "custom-scrollbar")
            )}>
                {menuItems.map((item) => (
                    <NavLink
                        key={item.path}
                        to={item.path}
                        // Con cambios sin guardar en la pantalla abierta, ella pregunta antes de salir.
                        onClick={e => { if (pedirSalida(item.path)) { e.preventDefault(); setMobileOpen(false); } }}
                        className={({ isActive }) => cn(
                            "flex items-center rounded-xl transition-all group relative text-base whitespace-nowrap overflow-hidden h-12",
                            isMobile ? "min-h-11" : "min-h-9",
                            (!isMobile && isCollapsed) ? "justify-center px-0 w-12 mx-auto" : "justify-start pl-[18px] pr-4 w-full gap-[14px]",
                            isActive
                                ? "bg-brand-primary/8 text-brand-primary font-semibold"
                                : "text-muted-foreground hover:bg-background hover:text-brand-dark font-medium"
                        )}
                        title={(!isMobile && isCollapsed) ? item.label : ''}
                    >
                        <item.icon className="h-5 w-5 shrink-0" />
                        {(isMobile || !isCollapsed) && (
                            <motion.span
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                            >
                                {item.label}
                            </motion.span>
                        )}
                        {/* Contador: se hace clic en el NÚMERO (no en el item) y ejecuta
                            `onBadgeClick` si el item lo define (Gestiones → pestaña de
                            solicitudes); si no, abre el panel de vencimientos (Vehículos).
                            Menú colapsado: solo el número sobre el ícono, y el clic navega
                            como cualquier otro item. */}
                        {!!item.badge && (
                            (isMobile || !isCollapsed) ? (
                                <VencimientosBadge
                                    total={item.badge}
                                    vencidos={item.badgeUrgente ? 1 : 0}
                                    title={item.badgeTitle}
                                    ariaLabel={item.badgeAriaLabel}
                                    onClick={e => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        if (item.onBadgeClick) item.onBadgeClick(e);
                                        else setShowVencimientos(true);
                                    }}
                                    className="ml-auto"
                                />
                            ) : (
                                <VencimientosBadge total={item.badge} vencidos={item.badgeUrgente ? 1 : 0}
                                    title={item.badgeTitle} className="absolute top-1 right-1" />
                            )
                        )}
                    </NavLink>
                ))}

                {/* Buzón de ideas: último del menú, para todos MENOS quien revisa (Marcos 20-10: él y
                    Mauricio reciben las ideas, no las mandan → un solo botón, "Revisar ideas"; si
                    quieren proponer, la bandeja tiene "Proponer una idea"). No es una página — abre
                    el modal — así que imita a un ítem inactivo (sin estado "activo"). Con novedades
                    en "Mis ideas" lleva un número ámbar, como los demás contadores. */}
                {veBuzonIdeas(hasPermission) && (
                // eslint-disable-next-line no-restricted-syntax -- ítem de menú que abre un modal; mismo layout que NavLink, Button no lo soporta
                <button
                    type="button"
                    onClick={() => { setMobileOpen(false); setShowIdeas(true); }}
                    className={cn(
                        "flex items-center rounded-xl transition-all group relative text-base whitespace-nowrap overflow-hidden h-12 font-medium",
                        "text-muted-foreground hover:bg-background hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40",
                        isMobile ? "min-h-11" : "min-h-9",
                        (!isMobile && isCollapsed) ? "justify-center px-0 w-12 mx-auto" : "justify-start pl-[18px] pr-4 w-full gap-[14px]"
                    )}
                    title={misIdeas.novedades > 0
                        ? `${misIdeas.novedades} de tus ideas con novedades`
                        : ((!isMobile && isCollapsed) ? ETIQUETA_BUZON_IDEAS : 'Proponer una mejora para Bóveda')}
                >
                    <Lightbulb className="h-5 w-5 shrink-0" />
                    {(isMobile || !isCollapsed) && (
                        <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{ETIQUETA_BUZON_IDEAS}</motion.span>
                    )}
                    {misIdeas.novedades > 0 && (
                        (isMobile || !isCollapsed) ? (
                            <span className="ml-auto inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-warning px-1.5 text-micro font-bold text-warning-foreground tabular-nums"
                                aria-label={`${misIdeas.novedades} con novedades`}>
                                {misIdeas.novedades}
                            </span>
                        ) : (
                            <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-warning pointer-events-none" />
                        )
                    )}
                </button>
                )}
            </nav>

            {/* Footer: tema + usuario */}
            <div className={cn("relative shrink-0 p-3 border-t border-border space-y-3", isMobile && "pb-[max(0.75rem,env(safe-area-inset-bottom))]")}>
                {/* «Hay más abajo»: solo mientras queden secciones escondidas; no tapa el toque. */}
                <div aria-hidden className={cn(
                    "pointer-events-none absolute inset-x-0 bottom-full mb-px flex h-10 items-end justify-center bg-gradient-to-t from-card to-transparent transition-opacity duration-200 ease-apple motion-reduce:transition-none",
                    (isMobile ? masAbajoMovil : masAbajoPc) ? "opacity-100" : "opacity-0"
                )}>
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                </div>
                {(isMobile || !isCollapsed) && (
                    <div className="flex justify-center">
                        <ThemeToggle />
                    </div>
                )}
                <div className={cn(
                    "flex items-center rounded-xl bg-background transition-all whitespace-nowrap overflow-hidden h-[52px]",
                    (!isMobile && isCollapsed) ? "justify-center px-0 w-12 mx-auto" : "justify-start pl-[10px] pr-3 w-full gap-[6px]"
                )}>
                    <div className="h-9 w-9 shrink-0 rounded-full bg-brand-primary flex items-center justify-center text-sm font-semibold text-white">
                        {user?.nombre?.[0]}
                    </div>
                    {(isMobile || !isCollapsed) && (
                        <div className="flex-1 min-w-0 pr-1">
                            <p className="text-sm font-bold text-brand-dark truncate leading-tight">{user?.nombre}</p>
                            <p className="text-label font-medium text-muted-foreground truncate leading-tight tracking-wide">{user?.rol}</p>
                        </div>
                    )}
                    {(isMobile || !isCollapsed) && (
                        <IconButton
                            variant="danger"
                            size="sm"
                            // Con «ver como» (Soporte · usuarios) cierra solo la sesión prestada y vuelve a la propia.
                            aria-label={verComo ? 'Volver a mi cuenta' : 'Cerrar sesión'}
                            title={verComo ? 'Volver a mi cuenta' : 'Cerrar sesión'}
                            onClick={logout}
                            className="shrink-0"
                            icon={<LogOut className="h-4 w-4" />}
                        />
                    )}
                </div>
            </div>
        </>
    );

    return (
        <>
            {/* Desktop Sidebar */}
            <motion.aside
                animate={{ width: isCollapsed ? '72px' : '260px' }}
                className="hidden md:flex h-full sticky top-0 bg-card/80 backdrop-blur-xl border-r border-border flex-col z-60 transition-all duration-300"
            >
                {sidebarContent(false)}

                {/* Collapse Toggle */}
                <IconButton
                    variant="ghost"
                    aria-label={isCollapsed ? 'Expandir menú' : 'Colapsar menú'}
                    onClick={() => setIsCollapsed(!isCollapsed)}
                    className="absolute right-[-14px] top-20 h-7 w-7 bg-card border border-border z-50 shadow-sm"
                    icon={isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
                />
            </motion.aside>

            {/* Mobile Drawer */}
            <AnimatePresence>
                {mobileOpen && (
                    <>
                        {/* Overlay */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="md:hidden fixed inset-0 bg-black/40 backdrop-blur-sm z-[100]"
                            onClick={() => setMobileOpen(false)}
                        />
                        {/* Drawer */}
                        <motion.aside
                            initial={{ x: '-100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '-100%' }}
                            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
                            className="md:hidden fixed inset-y-0 left-0 w-[280px] bg-card flex flex-col z-[100] shadow-2xl"
                        >
                            {sidebarContent(true)}
                        </motion.aside>
                    </>
                )}
            </AnimatePresence>

            {/* Ideas para Bóveda — también UNA vez, fuera de sidebarContent. Con novedades
                abre directo en "Mis ideas". */}
            {ideasCargado && (
                <React.Suspense fallback={null}>
                    <ProponerMejoraModal
                        isOpen={showIdeas}
                        onClose={() => setShowIdeas(false)}
                        pestanaInicial={misIdeas.novedades > 0 ? 'mias' : 'nueva'}
                    />
                </React.Suspense>
            )}

            {/* Panel de vencimientos — se renderiza UNA vez (fuera de sidebarContent,
                que se monta dos veces: escritorio y drawer móvil). */}
            <VencimientosPanel
                isOpen={showVencimientos}
                onClose={() => setShowVencimientos(false)}
                resumen={vencimientos}
                loading={vencimientos.loading}
            />
        </>
    );
};
