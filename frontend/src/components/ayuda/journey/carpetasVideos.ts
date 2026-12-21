/**
 * Carpetas de la parte «Videos» de Ayuda (Marcos 21-12-2026: «carpetas por sección me gustó esa vista»): en vez de
 * todos los videos juntos, una carpeta por sección de la app; al tocarla se ven solo los suyos. Funciones puras para
 * poder testearlas sin pantalla.
 */

/** Lo que se necesita de un tutorial con video. */
export interface ConVideo {
    modulo: string;
    video?: { duracion?: string };
}

export interface Carpeta<J> {
    /** El nombre de la sección, que sirve también de clave. */
    clave: string;
    videos: J[];
    /** Cuánto duran todos juntos, redondeado al minuto (al menos 1). */
    minutos: number;
}

/** El orden de la barra de abajo («Su barra»): Asistencia, Gestiones, Inventario. Las demás van después. */
const ORDEN = ['Asistencia', 'Gestiones', 'Inventario'];

/** Los videos de Solicitudes se hacen en Inventario, y así lo dicen sus portadas («Bóveda · Inventario»). */
const NOMBRE: Record<string, string> = { Solicitudes: 'Inventario' };

export const nombreSeccion = (modulo: string): string => NOMBRE[modulo] ?? modulo;

/** «38 s», «1 min», «1 min 10 s» → segundos; lo que no se entiende cuenta 0. */
export function segundosDe(duracion: string | undefined): number {
    const t = duracion ?? '';
    const min = /(\d+)\s*min/.exec(t);
    const seg = /(\d+)\s*s\b/.exec(t);
    return (min ? Number(min[1]) * 60 : 0) + (seg ? Number(seg[1]) : 0);
}

/** Agrupa los videos por sección, cada carpeta con sus videos en el orden del catálogo. */
export function carpetasDeVideos<J extends ConVideo>(videos: readonly J[]): Carpeta<J>[] {
    const porNombre = new Map<string, J[]>();
    for (const j of videos) {
        const n = nombreSeccion(j.modulo);
        const lista = porNombre.get(n);
        if (lista) lista.push(j); else porNombre.set(n, [j]);
    }
    const lugar = (n: string) => { const i = ORDEN.indexOf(n); return i < 0 ? ORDEN.length : i; };
    // sort es estable: las que no están en ORDEN quedan en el orden en que aparecen.
    return [...porNombre.entries()]
        .sort((a, b) => lugar(a[0]) - lugar(b[0]))
        .map(([clave, lista]) => ({
            clave,
            videos: lista,
            minutos: Math.max(1, Math.round(lista.reduce((s, j) => s + segundosDe(j.video?.duracion), 0) / 60)),
        }));
}

/** «Pasar la lista, Jornada incompleta, Corregir la lista y 5 más» (o «A, B y C» si son 3 o menos). */
export function resumenNombres(nombres: readonly string[]): string {
    if (nombres.length <= 1) return nombres.join('');
    if (nombres.length <= 3) return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
    return `${nombres.slice(0, 3).join(', ')} y ${nombres.length - 3} más`;
}
