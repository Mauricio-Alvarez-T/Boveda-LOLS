/**
 * Reglas puras de la página de Inicio (pages/Dashboard.tsx): qué módulos ve cada perfil y en qué orden, qué filas
 * de pendientes se arman y qué color y cifra lleva cada tarjeta. Sin React ni JSX (el jest del front solo corre `.ts`).
 */
import type { TonoTarjeta } from './tarjetaActiva';

export type Severidad = 'critical' | 'warning' | 'info';

/** Fila de pendiente. Misma forma que `BandejaItem` (BandejaDelDia.tsx), repetida aquí porque este módulo no importa `.tsx`. */
export interface FilaPendiente {
    severity: Severidad;
    title: string;
    description: string;
    ruta: string;
}

export type Modulo = 'asistencia' | 'gestiones' | 'inventario' | 'vehiculos';

export const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

export interface PerfilInicio {
    /** inventario.ver */
    canInventario: boolean;
    /** asistencia.actividades_sugeridas.ver */
    canActividades: boolean;
    /** trabajadores.solicitud.aprobar */
    canAprobarSolicitudes: boolean;
    /** documentos.entrega.registrar (RRHH arma lotes) */
    canRegistrarEntregas: boolean;
    /** asistencia.ver: tarjeta Asistencia */
    verAsistencia: boolean;
    /** vehiculos.ver: tarjeta Vehículos */
    verVehiculos: boolean;
    /** trabajadores.ver: ranking de obras (solo con «todas las obras») */
    verRanking: boolean;
    /** Portador que no registra: su Inicio abre con «Tus documentos». */
    esPortador: boolean;
    /** Crea fichas de ingreso y no aprueba ni registra entregas. */
    creaFichas: boolean;
    /** Terreno: crea fichas y no es portador. Su Inicio abre con «Tus solicitudes». */
    esTerreno: boolean;
    verGestiones: boolean;
    /** El portador y terreno ven Gestiones primero (también en la barra del celular). */
    gestionesPrimero: boolean;
}

export function perfilInicio(permisos: readonly string[]): PerfilInicio {
    const tiene = (p: string) => permisos.includes(p);
    const canAprobarSolicitudes = tiene('trabajadores.solicitud.aprobar');
    const canRegistrarEntregas = tiene('documentos.entrega.registrar');
    const esPortador = tiene('documentos.entrega.portar') && !canRegistrarEntregas;
    const creaFichas = tiene('trabajadores.solicitud.crear') && !canAprobarSolicitudes && !canRegistrarEntregas;
    const esTerreno = creaFichas && !esPortador;
    return {
        canInventario: tiene('inventario.ver'),
        canActividades: tiene('asistencia.actividades_sugeridas.ver'),
        canAprobarSolicitudes,
        canRegistrarEntregas,
        verAsistencia: tiene('asistencia.ver'),
        verVehiculos: tiene('vehiculos.ver'),
        verRanking: tiene('trabajadores.ver'),
        esPortador,
        creaFichas,
        esTerreno,
        verGestiones: canRegistrarEntregas || tiene('trabajadores.ver') || tiene('trabajadores.solicitud.crear')
            || canAprobarSolicitudes || tiene('documentos.entrega.portar'),
        gestionesPrimero: esPortador || esTerreno,
    };
}

/** Módulos que ve el perfil, en el orden de las tarjetas y de la barra del celular. */
export function modulosVisibles(p: PerfilInicio): Modulo[] {
    return [
        ...(p.gestionesPrimero && p.verGestiones ? ['gestiones' as const] : []),
        ...(p.verAsistencia ? ['asistencia' as const] : []),
        ...(p.verGestiones && !p.gestionesPrimero ? ['gestiones' as const] : []),
        ...(p.canInventario ? ['inventario' as const] : []),
        ...(p.verVehiculos ? ['vehiculos' as const] : []),
    ];
}

/** Solicitudes de ingreso pendientes: una sola fila-resumen, solo para quien aprueba y solo si hay algo. */
export function filaSolicitudes(pendientes: number, puedeAprobar: boolean): FilaPendiente[] {
    const n = pendientes;
    if (!puedeAprobar || n <= 0) return [];
    return [{
        severity: 'warning',
        title: `${n} solicitud${n === 1 ? '' : 'es'} de ingreso pendiente${n === 1 ? '' : 's'}`,
        description: 'Fichas de terreno por revisar: aprobar crea al trabajador',
        ruta: '/consultas?tab=solicitudes',
    }];
}

/** Alerta del tablero de Inventario → fila de pendiente. */
export function filaAlertaInventario(a: { tipo: string; estancada?: boolean; titulo: string; detalle: string }): FilaPendiente {
    return {
        severity: a.tipo === 'discrepancia'
            ? 'critical'
            : (a.estancada || a.tipo === 'faltante' || a.tipo === 'rechazo') ? 'warning' : 'info',
        title: a.titulo,
        description: a.detalle,
        ruta: '/inventario',
    };
}

const ORDEN_SEVERIDAD = { critical: 0, warning: 1, info: 2 } as const;

/**
 * Gestiones para quien NO registra entregas: sus pendientes de siempre (solicitudes, sus lotes de portador,
 * documentos por vencer, contratos, trabajadores sin documentos), los más graves primero.
 */
export function itemsGestiones(d: {
    solicitudItems: FilaPendiente[];
    documentosFisicosItems: FilaPendiente[];
    otrasTareas: { severity: Severidad; title: string; description: string; action: { ruta: string } }[];
    sinDocs: number;
    registraEntregas: boolean;
}): FilaPendiente[] {
    return [
        ...d.solicitudItems,
        ...(d.registraEntregas ? [] : d.documentosFisicosItems),
        ...d.otrasTareas.map(t => ({ severity: t.severity, title: t.title, description: t.description, ruta: t.action.ruta })),
        ...(d.sinDocs > 0 ? [{
            severity: 'warning' as const,
            title: `${d.sinDocs} trabajador${d.sinDocs === 1 ? '' : 'es'} sin documentos obligatorios`,
            description: 'Completar su carpeta en Gestiones',
            ruta: '/consultas?completitud=faltantes',
        }] : []),
    ].sort((a, b) => ORDEN_SEVERIDAD[a.severity] - ORDEN_SEVERIDAD[b.severity]);
}

/** Rojo con faltas reiteradas u obras que no pasaron la lista; ámbar si hoy falta guardar alguna (no en fin de semana). */
export function tonoAsistencia(
    reiterados: number | null,
    obrasSinLista: number,
    obrasHoy: { finDeSemana: boolean; sinGuardar: readonly unknown[] } | null,
): TonoTarjeta {
    return (reiterados ?? 0) > 0 || obrasSinLista > 0 ? 'rojo'
        : obrasHoy && !obrasHoy.finDeSemana && obrasHoy.sinGuardar.length > 0 ? 'ambar' : 'verde';
}

/** Tarjeta de pendientes: rojo si alguno es crítico, ámbar si hay alguno, verde si no queda nada. */
export function tonoPendientes(items: readonly FilaPendiente[], total: number): TonoTarjeta {
    return items.some(i => i.severity === 'critical') ? 'rojo' : total > 0 ? 'ambar' : 'verde';
}

/** Papeles de vehículos ya vencidos (días restantes negativos). */
export const contarVencidos = (items: readonly { dias_restantes: number | string }[]) =>
    items.filter(v => Number(v.dias_restantes) < 0).length;

/** Franja de la tarjeta Vehículos: manda lo vencido; si no hay, lo que está por vencer. */
export function resumenVehiculos(vencidos: number, total: number, cargando: boolean): { tono: TonoTarjeta; cifra: number | null; detalle: string } {
    const porVencer = total - vencidos;
    return {
        tono: vencidos > 0 ? 'rojo' : porVencer > 0 ? 'ambar' : 'verde',
        cifra: cargando && total === 0 ? null : vencidos > 0 ? vencidos : porVencer,
        detalle: vencidos > 0 ? plural(vencidos, 'vencido', 'vencidos') : 'por vencer',
    };
}

/** A dónde lleva el título del módulo en el encabezado del celular. */
export function rutaModulo(m: Modulo, p: Pick<PerfilInicio, 'esPortador' | 'esTerreno'>): string {
    const ruta: Record<Modulo, string> = {
        asistencia: '/asistencia',
        gestiones: p.esPortador ? '/consultas?tab=fisicos' : p.esTerreno ? '/consultas?tab=solicitudes' : '/consultas?tab=inicio',
        inventario: '/inventario?tab=transferencias',
        vehiculos: '/vehiculos',
    };
    return ruta[m];
}

/** La cola de la tarjeta elegida solo se ve cuando las tarjetas van en UNA fila (si no, apuntaría a la de abajo). */
export const colaVisible = (tarjetas: number) => (tarjetas <= 1 ? '' : tarjetas === 2 ? 'hidden sm:block' : 'hidden xl:block');
