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
