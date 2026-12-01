/** Cálculos puros de la página Vehículos: vencimientos por vehículo y empresa, conteos, lista y filtros. */
import { etiquetaVencimiento, textoVencimiento } from '../../utils/vencimientos';
import type { EmpresaVehiculo, Vehiculo, VehiculoVencimiento } from '../../types/entities';

/** Nivel 2 de la página: una empresa, los vehículos sin empresa o el historial de vendidos. */
export type SeleccionEmpresa = EmpresaVehiculo | 'sin' | 'vendidos' | null;
export interface ConteoVenc { total: number; vencidos: number }

/** vehiculo_id → { total, vencidos, detalle } para el badge y su tooltip. */
export function vencimientosPorVehiculo(items: Pick<VehiculoVencimiento, 'vehiculo_id' | 'dias_restantes' | 'categoria' | 'subtipo'>[]) {
    const m = new Map<number, ConteoVenc & { detalle: string[] }>();
    for (const it of items) {
        if (it.vehiculo_id == null) continue;
        const acc = m.get(it.vehiculo_id) ?? { total: 0, vencidos: 0, detalle: [] };
        acc.total++;
        if (Number(it.dias_restantes) < 0) acc.vencidos++;
        acc.detalle.push(`${etiquetaVencimiento(it.categoria, it.subtipo)}: ${textoVencimiento(Number(it.dias_restantes)).toLowerCase()}`);
        m.set(it.vehiculo_id, acc);
    }
    return m;
}

/** empresa_id (o 'sin') → { total, vencidos }, sumando los de sus vehículos. */
export function vencimientosPorEmpresa(vehiculos: Pick<Vehiculo, 'id' | 'empresa_id'>[], porVehiculo: Map<number, ConteoVenc>) {
    const m = new Map<number | 'sin', ConteoVenc>();
    for (const v of vehiculos) {
        const c = porVehiculo.get(v.id);
        if (!c) continue;
        const key = v.empresa_id ?? 'sin';
        const acc = m.get(key) ?? { total: 0, vencidos: 0 };
        acc.total += c.total;
        acc.vencidos += c.vencidos;
        m.set(key, acc);
    }
    return m;
}

/** ¿El vehículo cae en «Sin empresa»? (sin empresa, o su empresa no está activa: nunca queda inalcanzable). */
const sinEmpresa = (v: Pick<Vehiculo, 'empresa_id'>, activas: Set<number>) => v.empresa_id == null || !activas.has(v.empresa_id);

/** Vehículos por empresa activa y cuántos quedan «Sin empresa». */
export function conteosPorEmpresa(vehiculos: Pick<Vehiculo, 'empresa_id'>[], activas: Set<number>) {
    const porEmpresa = new Map<number, number>();
    let sin = 0;
    for (const v of vehiculos) {
        if (sinEmpresa(v, activas)) sin++;
        else porEmpresa.set(v.empresa_id!, (porEmpresa.get(v.empresa_id!) || 0) + 1);
    }
    return { porEmpresa, sin };
}

/** Vehículos del nivel 2 (antes de los filtros). «Vendidos» no lista vehículos activos. */
export function vehiculosDeEmpresa<T extends Pick<Vehiculo, 'empresa_id'>>(vehiculos: T[], activas: Set<number>, sel: SeleccionEmpresa): T[] {
    if (sel === null || sel === 'vendidos') return [];
    return sel === 'sin' ? vehiculos.filter(v => sinEmpresa(v, activas)) : vehiculos.filter(v => v.empresa_id === sel.id);
}

/** Filtros del nivel 2: texto libre + 4 listas (AND entre ellos). */
export const CAMPOS_FILTRO = ['patente', 'marca', 'modelo', 'tipo'] as const;
export type CampoFiltro = (typeof CAMPOS_FILTRO)[number];
export type FiltrosVehiculo = { q: string } & Record<CampoFiltro, string>;
export const FILTROS_VACIOS: FiltrosVehiculo = { q: '', patente: '', marca: '', modelo: '', tipo: '' };
type Filtrable = Pick<Vehiculo, 'patente' | 'marca' | 'modelo' | 'tipo' | 'anio'>;

/** Valores únicos y ordenados de cada lista, acotados a los vehículos dados. */
export const opcionesDeFiltro = (vehiculos: Filtrable[]) =>
    Object.fromEntries(CAMPOS_FILTRO.map(c => [c, Array.from(new Set(vehiculos.map(v => v[c]))).sort()])) as Record<CampoFiltro, string[]>;

export function filtrarVehiculos<T extends Filtrable>(vehiculos: T[], f: FiltrosVehiculo): T[] {
    const q = f.q.trim().toLowerCase();
    return vehiculos.filter(v =>
        (!q || [v.patente, v.marca, v.modelo, String(v.anio), v.tipo].some(x => x.toLowerCase().includes(q)))
        && CAMPOS_FILTRO.every(c => !f[c] || v[c] === f[c]));
}

/** Cuántos filtros hay puestos (para el contador del botón). */
export const contarFiltros = (f: FiltrosVehiculo) => (f.q.trim() ? 1 : 0) + CAMPOS_FILTRO.filter(c => f[c]).length;
