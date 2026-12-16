import type { ClaveMenu } from './menuLateral';

/**
 * «Su barra» del celular (Marcos y Mauricio 2026-12-16, opción 9; diseno.md §9.22): Inicio + hasta tres módulos que elige
 * cada persona + «Todo». Aquí está la parte pura: qué módulos quedan fijos, cómo se cambian y en qué grupo va cada uno en
 * «Todo». Qué secciones ve cada persona lo sigue diciendo `menuLateral.ts`: la barra nunca muestra una que no le toca.
 */
export type ClaveModulo = Exclude<ClaveMenu, 'inicio'>;

/** Puestos que cada persona llena a su gusto (entre Inicio y «Todo»). */
export const PUESTOS = 3;

/** Qué va fijo mientras la persona no elija: lo que más se usa en la obra y en la oficina, en este orden. */
const PRIMERO: readonly ClaveModulo[] = [
    'asistencia', 'gestiones', 'inventario', 'vehiculos', 'sitio_web', 'presupuestos', 'obras_finalizadas',
    'revisar_ideas', 'historial', 'soporte', 'configuracion', 'ayuda',
];

/** Los grupos de «Todo». Cada clave del menú va en uno (lo cuida su prueba). */
export const GRUPOS_TODO: readonly { titulo: string; claves: readonly ClaveModulo[] }[] = [
    { titulo: 'En la obra', claves: ['asistencia', 'inventario', 'vehiculos', 'presupuestos'] },
    { titulo: 'Personas y oficina', claves: ['gestiones', 'obras_finalizadas', 'sitio_web', 'historial'] },
    { titulo: 'Mejoras y ayuda', claves: ['revisar_ideas', 'soporte', 'ayuda', 'configuracion'] },
];

/** Nombres cortos: en «Todo» caben unas 13 letras y en la barra unas 11. Sin entrada, va el nombre del menú. */
export const NOMBRE_TODO: Partial<Record<ClaveModulo, string>> = { obras_finalizadas: 'Finalizadas' };
export const NOMBRE_BARRA: Partial<Record<ClaveMenu, string>> = {
    obras_finalizadas: 'Finalizadas', revisar_ideas: 'Ideas', configuracion: 'Configurar',
};

/**
 * Los módulos que van fijos: los guardados que la persona todavía puede ver, sin repetir, y los que falten según
 * `PRIMERO`. Con menos de tres módulos, la barra lleva menos puestos. `guardados` viene del teléfono: puede ser cualquier
 * cosa.
 */
export function puestosDe(guardados: unknown, visibles: readonly ClaveMenu[]): ClaveModulo[] {
    const puede = (c: unknown): c is ClaveModulo => c !== 'inicio' && visibles.includes(c as ClaveMenu);
    const elegidos = Array.isArray(guardados) ? guardados.filter(puede) : [];
    return [...new Set([...elegidos, ...PRIMERO.filter(puede)])].slice(0, PUESTOS);
}

/** Deja `clave` en el puesto `i`. Si ya estaba en otro, los dos se cambian de lugar. */
export function ponerEnPuesto(puestos: readonly ClaveModulo[], clave: ClaveModulo, i: number): ClaveModulo[] {
    if (i < 0 || i >= puestos.length) return [...puestos];
    const nuevos = [...puestos];
    const antes = nuevos.indexOf(clave);
    if (antes >= 0) nuevos[antes] = nuevos[i];
    nuevos[i] = clave;
    return nuevos;
}

/** A qué sección del menú pertenece una dirección (`/consultas?tab=…` → gestiones); null si a ninguna. */
export function seccionDeRuta<S extends { clave: ClaveMenu; path: string }>(secciones: readonly S[], pathname: string): S | null {
    return secciones.find(s => {
        const base = s.path.split('?')[0];
        return base === '/' ? pathname === '/' : pathname === base || pathname.startsWith(`${base}/`);
    }) ?? null;
}

/**
 * Sobre cuál puesto está el dedo: el de esa columna, si ya bajó hasta la barra (o le falta menos de `margen` px: el dedo
 * tapa lo que lleva). -1 = ninguno.
 */
export function puestoBajoElDedo(cajas: readonly { left: number; right: number; top: number }[], x: number, y: number, margen = 34): number {
    return cajas.findIndex(c => x >= c.left && x <= c.right && y >= c.top - margen);
}

/** ¿Está abierta la pantalla «Todo»? Es una marca del paso del historial, no una dirección propia. */
export const estaEnTodo = (estado: unknown): boolean => (estado as { todo?: boolean } | null)?.todo === true;

const claveGuardada = (usuario: number) => `boveda_barra_${usuario}`;

/** Lo elegido se guarda en el teléfono, por persona (dos que comparten un equipo no se pisan). */
export function leerPuestos(usuario: number): unknown {
    try {
        return JSON.parse(localStorage.getItem(claveGuardada(usuario)) ?? 'null');
    } catch {
        return null; // sin acceso al almacenamiento o dato roto: los de partida
    }
}

export function guardarPuestos(usuario: number, puestos: readonly ClaveModulo[]): void {
    try {
        localStorage.setItem(claveGuardada(usuario), JSON.stringify(puestos));
    } catch { /* sin espacio o modo privado: dura hasta recargar */ }
}
