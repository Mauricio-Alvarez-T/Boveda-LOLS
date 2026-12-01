import type { VehiculoVenta, VentaCierreClave } from '../../types/entities';

/**
 * Cierre de la venta de un vehículo (mig 165, dueño 01-dic-2026): comprobante de venta + seguro dado de baja + TAG
 * devuelto + GPS dado de baja / retirado. El comprobante del TAG es opcional. Lo que falta lo calcula el backend
 * (`backend/src/services/ventaCierre.js`); aquí solo se cuenta y ordena.
 */
export const PUNTOS_CIERRE: { clave: VentaCierreClave; texto: string }[] = [
    { clave: 'comprobante', texto: 'Comprobante de venta' },
    { clave: 'seguro', texto: 'Seguro dado de baja' },
    { clave: 'tag', texto: 'TAG devuelto' },
    { clave: 'gps', texto: 'GPS dado de baja / retirado' },
];

export interface EstadoCierre {
    /** false si la base aún no tiene la mig 165: no se dibuja el cierre. */
    disponible: boolean;
    hechos: number;
    total: number;
    completa: boolean;
}

export function estadoCierre(v: Pick<VehiculoVenta, 'faltantes'>): EstadoCierre {
    const total = PUNTOS_CIERRE.length;
    if (!Array.isArray(v.faltantes)) return { disponible: false, hechos: 0, total, completa: false };
    return { disponible: true, hechos: total - v.faltantes.length, total, completa: v.faltantes.length === 0 };
}

/** Las ventas sin cerrar primero; dentro de cada grupo, el orden que trae el backend (más reciente primero). */
export function ordenarVentas<T extends Pick<VehiculoVenta, 'faltantes'>>(ventas: T[]): T[] {
    const abierta = (v: T) => (estadoCierre(v).disponible && !estadoCierre(v).completa ? 0 : 1);
    return ventas.map((v, i) => ({ v, i })).sort((a, b) => abierta(a.v) - abierta(b.v) || a.i - b.i).map(x => x.v);
}

/** Cuántas ventas falta cerrar (para el punto ámbar de la tarjeta «Vendidos»). */
export const contarSinCerrar = (ventas: Pick<VehiculoVenta, 'faltantes'>[]) =>
    ventas.filter(v => { const e = estadoCierre(v); return e.disponible && !e.completa; }).length;
