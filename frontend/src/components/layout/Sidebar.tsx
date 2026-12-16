import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronLeft, ChevronRight, Lightbulb, LogOut } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '../../utils/cn';
import { useAuth } from '../../context/AuthContext';
import { Logo } from '../ui/Logo';
import { useBordesScroll } from '../../hooks/useBordesScroll';
import { useVencimientosVehiculos } from '../../hooks/useVencimientosVehiculos';
import { VencimientosPanel } from '../vehiculos/VencimientosPanel';
import { VencimientosBadge } from '../vehiculos/VencimientosBadge';
import { ThemeToggle } from '../ui/ThemeToggle';
import { IconButton } from '../ui/IconButton';
import { useMisIdeasResumen } from '../../hooks/useIdeas';
import { pedirSalida } from '../../utils/salidaProtegida';
import { ETIQUETA_BUZON_IDEAS } from '../ideas/ideasConfig';
import { BuzonIdeas } from '../ideas/BuzonIdeas';
import { veBuzonIdeas } from './menuLateral';
import { useMenuPrincipal } from './useMenuPrincipal';

interface SidebarProps {
    isCollapsed: boolean;
    setIsCollapsed: (v: boolean) => void;
}

/** Menú lateral del computador (desde 768 px). En el celular se navega con «Su barra» (`NavegacionMovil`, diseno.md §9.22). */
export const Sidebar: React.FC<SidebarProps> = ({ isCollapsed, setIsCollapsed }) => {
    const { user, logout, hasPermission, verComo } = useAuth();
    const navigate = useNavigate();
    // Contador de vencimientos del módulo Vehículos: número en el menú + panel al
    // hacer clic. Reemplaza al aviso por correo de los documentos.
    const vencimientos = useVencimientosVehiculos();
    const [showVencimientos, setShowVencimientos] = React.useState(false);
    // Ideas para Bóveda (mig 120): todos proponen desde el pie del menú; el punto avisa que una idea propia cambió de estado.
    const misIdeas = useMisIdeasResumen();
    const [showIdeas, setShowIdeas] = React.useState(false);
    // Navegar desde un número del menú. Si la pantalla abierta tiene cambios sin guardar (la obra del Sitio web), ella
    // pregunta primero y navega si se acepta (utils/salidaProtegida).
    const ir = (destino: string) => { if (!pedirSalida(destino)) navigate(destino); };
    const menuItems = useMenuPrincipal();

    // ¿Quedan secciones más abajo?
    const clavesMenu = menuItems.map(i => i.clave).join(',');
    const { ref: refMenu, despues: masAbajo } = useBordesScroll<HTMLElement>(clavesMenu, 'y');

    const contenido = (
        <>
            {/* Logo Section */}
            <div className={cn("flex items-center justify-between transition-all duration-300", "h-[84px] min-h-16 shrink-[999]", isCollapsed ? "px-0 justify-center" : "pl-3 pr-5")}>
                <div className={cn("flex flex-1 items-center overflow-hidden transition-all duration-300", isCollapsed ? "justify-center" : "justify-start")}>
                    <Logo
                        variant="green"
                        iconOnly={isCollapsed}
                        className={cn(
                            "transition-all duration-300 transform-gpu shrink-0",
                            isCollapsed ? "h-10 w-auto" : "h-14 w-auto"
                        )}
                    />
                </div>
            </div>

            {/* Navigation — se adapta al alto de la pantalla (Marcos 2026-12-16: con 12 secciones el pie quedaba cortado):
                las secciones bajan de 48 a 36 px y, si aún no caben, se deslizan; el pie no se mueve.
                Primero cede el logo (84 → 64 px): si todo cabe, nada cambia. Plegado va sin barra de
                desplazamiento, que no dejaría sitio a los íconos. */}
            <nav ref={refMenu} className={cn(
                "flex min-h-0 flex-col gap-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3 mt-4 flex-auto",
                isCollapsed ? "scrollbar-none" : "custom-scrollbar"
            )}>
                {menuItems.map((item) => (
                    <NavLink
                        key={item.path}
                        to={item.path}
                        // Con cambios sin guardar en la pantalla abierta, ella pregunta antes de salir.
                        onClick={e => { if (pedirSalida(item.path)) e.preventDefault(); }}
                        className={({ isActive }) => cn(
                            "flex items-center rounded-xl transition-all group relative text-base whitespace-nowrap overflow-hidden h-12 min-h-9",
                            isCollapsed ? "justify-center px-0 w-12 mx-auto" : "justify-start pl-[18px] pr-4 w-full gap-[14px]",
                            isActive
                                ? "bg-brand-primary/8 text-brand-primary font-semibold"
                                : "text-muted-foreground hover:bg-background hover:text-brand-dark font-medium"
                        )}
                        title={isCollapsed ? item.label : ''}
                    >
                        <item.icon className="h-5 w-5 shrink-0" />
                        {!isCollapsed && (
                            <motion.span
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                            >
                                {item.label}
                            </motion.span>
                        )}
                        {/* Contador: se hace clic en el NÚMERO (no en el item) y
                            lleva a `badgeDestino` si el item lo define (Gestiones → pestaña de
                            solicitudes); si no, abre el panel de vencimientos (Vehículos).
                            Menú colapsado: solo el número sobre el ícono, y el clic navega
                            como cualquier otro item. */}
                        {!!item.badge && (
                            !isCollapsed ? (
                                <VencimientosBadge
                                    total={item.badge}
                                    vencidos={item.badgeUrgente ? 1 : 0}
                                    title={item.badgeTitle}
                                    ariaLabel={item.badgeAriaLabel}
                                    onClick={e => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        if (item.badgeDestino) ir(item.badgeDestino);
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
                    onClick={() => setShowIdeas(true)}
                    className={cn(
                        "flex items-center rounded-xl transition-all group relative text-base whitespace-nowrap overflow-hidden h-12 min-h-9 font-medium",
                        "text-muted-foreground hover:bg-background hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40",
                        isCollapsed ? "justify-center px-0 w-12 mx-auto" : "justify-start pl-[18px] pr-4 w-full gap-[14px]"
                    )}
                    title={misIdeas.novedades > 0
                        ? `${misIdeas.novedades} de tus ideas con novedades`
                        : (isCollapsed ? ETIQUETA_BUZON_IDEAS : 'Proponer una mejora para Bóveda')}
                >
                    <Lightbulb className="h-5 w-5 shrink-0" />
                    {!isCollapsed && (
                        <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{ETIQUETA_BUZON_IDEAS}</motion.span>
                    )}
                    {misIdeas.novedades > 0 && (
                        !isCollapsed ? (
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
            <div className="relative shrink-0 space-y-3 border-t border-border p-3">
                {/* «Hay más abajo»: solo mientras queden secciones escondidas; no tapa el toque. */}
                <div aria-hidden className={cn(
                    "pointer-events-none absolute inset-x-0 bottom-full mb-px flex h-10 items-end justify-center bg-gradient-to-t from-card to-transparent transition-opacity duration-200 ease-apple motion-reduce:transition-none",
                    masAbajo ? "opacity-100" : "opacity-0"
                )}>
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                </div>
                {!isCollapsed && (
                    <div className="flex justify-center">
                        <ThemeToggle />
                    </div>
                )}
                <div className={cn(
                    "flex items-center rounded-xl bg-background transition-all whitespace-nowrap overflow-hidden h-[52px]",
                    isCollapsed ? "justify-center px-0 w-12 mx-auto" : "justify-start pl-[10px] pr-3 w-full gap-[6px]"
                )}>
                    <div className="h-9 w-9 shrink-0 rounded-full bg-brand-primary flex items-center justify-center text-sm font-semibold text-white">
                        {user?.nombre?.[0]}
                    </div>
                    {!isCollapsed && (
                        <div className="flex-1 min-w-0 pr-1">
                            <p className="text-sm font-bold text-brand-dark truncate leading-tight">{user?.nombre}</p>
                            <p className="text-label font-medium text-muted-foreground truncate leading-tight tracking-wide">{user?.rol}</p>
                        </div>
                    )}
                    {!isCollapsed && (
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
                {contenido}

                {/* Collapse Toggle */}
                <IconButton
                    variant="ghost"
                    aria-label={isCollapsed ? 'Expandir menú' : 'Colapsar menú'}
                    onClick={() => setIsCollapsed(!isCollapsed)}
                    className="absolute right-[-14px] top-20 h-7 w-7 bg-card border border-border z-50 shadow-sm"
                    icon={isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
                />
            </motion.aside>

            <BuzonIdeas abierto={showIdeas} onCerrar={() => setShowIdeas(false)} />

            {/* Panel de vencimientos: lo abre el número de Vehículos. */}
            <VencimientosPanel
                isOpen={showVencimientos}
                onClose={() => setShowVencimientos(false)}
                resumen={vencimientos}
                loading={vencimientos.loading}
            />
        </>
    );
};
