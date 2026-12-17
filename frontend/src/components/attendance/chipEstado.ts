import type React from 'react';

/**
 * Estilo de los contadores por estado (A, F, JI…), con el color que el estado tiene en la base. En claro el texto se
 * oscurece sobre tinte pálido; en oscuro el tinte se hace más opaco y el texto se aclara para mantener contraste.
 */
export const chipStyle = (color: string, isActive: boolean, isDark: boolean): React.CSSProperties => ({
    backgroundColor: `color-mix(in srgb, ${color}, transparent ${isActive ? (isDark ? '60%' : '80%') : (isDark ? '80%' : '90%')})`,
    borderColor: `color-mix(in srgb, ${color}, transparent ${isActive ? (isDark ? '15%' : '30%') : (isDark ? '45%' : '60%')})`,
    color: isDark ? `color-mix(in srgb, ${color}, white 32%)` : `color-mix(in srgb, ${color}, black 45%)`,
    '--tw-ring-color': color,
} as React.CSSProperties);

/** Luminancia relativa (WCAG 2) de un color `#rgb` o `#rrggbb`; `null` si no es hex. */
export const luminancia = (color: string): number | null => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
    if (!m) return null;
    const hex = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
    const canal = (i: number) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * canal(0) + 0.7152 * canal(2) + 0.0722 * canal(4);
};

/** Contraste mínimo para texto chico (WCAG AA). */
const AA_TEXTO = 4.5;

/**
 * Color del texto sobre el relleno de un estado encendido (A, F, JI, TO… y los períodos, con el color de la base).
 * Blanco mientras dé 4.5:1; si no, casi negro: los colores vivos se pensaron como relleno con texto oscuro encima
 * (review-rubric §8). Con blanco, el verde #34C759 de «A» daba 2.2:1 y el rojo #FF3B30 de «F», 3.5:1 (2026-12-17).
 * Un color que no es hex sigue en blanco, como antes.
 */
export const claseTextoSobreEstado = (color: string | null | undefined): 'text-white' | 'text-neutral-950' => {
    const l = color ? luminancia(color) : null;
    if (l === null) return 'text-white';
    return 1.05 / (l + 0.05) >= AA_TEXTO ? 'text-white' : 'text-neutral-950';
};

/**
 * Cómo se lee un estado para el lector de pantalla y el tooltip: el nombre con su sigla, que es lo que se ve en el botón
 * («Falta (F)»). Algunos nombres ya la traen («Jornada Incompleta (JI)»): no se repite.
 */
export const nombreEstado = (estado: { nombre: string; codigo: string }): string =>
    estado.nombre.includes(`(${estado.codigo})`) ? estado.nombre : `${estado.nombre} (${estado.codigo})`;
