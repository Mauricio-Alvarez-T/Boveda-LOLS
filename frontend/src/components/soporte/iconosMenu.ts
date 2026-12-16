import type React from 'react';
import {
    Archive, BookOpen, Calculator, CheckSquare, Globe, Inbox, KeyRound, LayoutDashboard, Lightbulb, Package, SearchCheck, Settings,
    Truck, UserSearch, History,
} from 'lucide-react';
import type { ClaveTarjeta } from './accesosPerfil';

/**
 * Los íconos de las secciones («Comparte tu idea» incluida): el menú (`useMenuPrincipal`) y, en Soporte, el recuadro «Lo
 * que puede usar…» (AccesosVerComo) y el Panorama.
 */
export const ICONO_MENU: Record<ClaveTarjeta, React.ElementType> = {
    inicio: LayoutDashboard,
    asistencia: CheckSquare,
    gestiones: SearchCheck,
    inventario: Package,
    vehiculos: Truck,
    obras_finalizadas: Archive,
    presupuestos: Calculator,
    sitio_web: Globe,
    ayuda: BookOpen,
    revisar_ideas: Inbox,
    soporte: UserSearch,
    historial: History,
    configuracion: Settings,
    buzon_ideas: Lightbulb,
    otros: KeyRound,
};
