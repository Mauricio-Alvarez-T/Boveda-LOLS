import type React from 'react';
import { useAuth } from '../../context/AuthContext';
import { useVencimientosVehiculos } from '../../hooks/useVencimientosVehiculos';
import { useSolicitudesIngreso } from '../../hooks/useSolicitudesIngreso';
import { useIdeasPendientes } from '../../hooks/useIdeas';
import { useErroresSoporte } from '../../hooks/useErroresSoporte';
import { useSitioWebPendientes } from '../../hooks/useSitioWebPendientes';
import { ICONO_MENU } from '../soporte/iconosMenu';
import { menuVisible, type ClaveMenu, type SeccionMenu } from './menuLateral';

/** Contador de una sección del menú. */
interface ContadorMenu {
    /** Contador opcional (Vehículos: vencimientos; Gestiones: solicitudes de ingreso). 0 o undefined = no se muestra. */
    badge?: number;
    /** true = hay algo vencido → rojo; false = pendiente/por vencer → ámbar. */
    badgeUrgente?: boolean;
    /** Tooltip del contador; sin él, VencimientosBadge arma el suyo ("N por vencer"). */
    badgeTitle?: string;
    /** aria-label del botón del contador; sin él VencimientosBadge anuncia "Ver vencimientos: …". */
    badgeAriaLabel?: string;
    /** Adónde lleva el clic en el NÚMERO (menú del computador, expandido). Sin él abre el panel de vencimientos. */
    badgeDestino?: string;
}

export type ItemMenu = SeccionMenu & ContadorMenu & { icon: React.ElementType };

const s = (n: number) => (n === 1 ? '' : 's');

/**
 * Las secciones de la persona con su ícono y su contador: lo que muestran el menú lateral del computador (`Sidebar`) y
 * «Su barra» del celular (`NavegacionMovil`). Los contadores son stores compartidos: usarlo en los dos no pide dos veces.
 */
export function useMenuPrincipal(): ItemMenu[] {
    const { user, hasPermission } = useAuth();
    // Contador de vencimientos del módulo Vehículos: reemplaza al aviso por correo de los documentos.
    const vencimientos = useVencimientosVehiculos();
    // Solicitudes de ingreso pendientes (ficha digital). Solo cuenta para quien puede aprobar.
    const solicitudes = useSolicitudesIngreso();
    // Ideas para Bóveda (mig 120): los revisores ven la bandeja con su número.
    const ideas = useIdeasPendientes();
    // Errores de Soporte (mig 141): avisos por revisar (solo el Super Administrador; 0 para el resto).
    const errores = useErroresSoporte();
    // Sitio web (mig 147): fotos por aprobar + obras que la próxima publicación cambia (solo quien publica).
    const sitioWeb = useSitioWebPendientes();

    const contadores: Partial<Record<ClaveMenu, ContadorMenu>> = {
        gestiones: {
            // Pendiente = ÁMBAR (por hacer, no es error). El store ya devuelve 0 sin permiso de aprobar.
            badge: solicitudes.pendientes,
            badgeUrgente: false,
            badgeTitle: `${solicitudes.pendientes} solicitud${solicitudes.pendientes === 1 ? '' : 'es'} de ingreso pendiente${s(solicitudes.pendientes)}`,
            badgeAriaLabel: 'Ver solicitudes de ingreso pendientes',
            badgeDestino: '/consultas?tab=solicitudes',
        },
        vehiculos: {
            badge: vencimientos.total,
            // Rojo si hay algo vencido; ámbar si solo faltan vencimientos por llegar.
            badgeUrgente: vencimientos.vencidos > 0,
        },
        sitio_web: {
            // Por hacer = ÁMBAR. El clic lleva a la lista filtrada («acción en el lugar»).
            badge: sitioWeb.pendientes,
            badgeUrgente: false,
            badgeTitle: `${sitioWeb.pendientes} pendiente${s(sitioWeb.pendientes)} del sitio web (fotos por aprobar u obras por publicar)`,
            badgeAriaLabel: 'Ver lo pendiente del sitio web',
            badgeDestino: '/sitio-web?filtro=pendientes',
        },
        revisar_ideas: {
            // Pendiente = ÁMBAR (por revisar, no es error).
            badge: ideas.pendientes,
            badgeUrgente: false,
            badgeTitle: `${ideas.pendientes} idea${s(ideas.pendientes)} por revisar`,
            badgeAriaLabel: 'Ver ideas por revisar',
            badgeDestino: '/ideas',
        },
        soporte: {
            // Por revisar = ÁMBAR (no es un error de quien mira). El clic lleva a la pestaña «Errores».
            badge: errores.pendientes,
            badgeUrgente: false,
            badgeTitle: `${errores.pendientes} error${errores.pendientes === 1 ? '' : 'es'} por revisar`,
            badgeAriaLabel: 'Ver errores por revisar',
            badgeDestino: '/soporte?vista=errores',
        },
    };
    // Qué secciones ve: la regla pura de `menuLateral.ts` (la misma que muestra la ficha de Soporte · usuarios).
    return menuVisible(hasPermission, user).map(x => ({ ...x, icon: ICONO_MENU[x.clave], ...contadores[x.clave] }));
}
