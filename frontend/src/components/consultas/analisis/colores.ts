/** Paleta de Análisis de trabajadores (sin componentes: react-refresh pide archivos aparte para constantes). */
/**
 * Colores de Análisis (dueño 2026-11-30: «métele más color»). Cada KPI y tarjeta lleva el suyo: círculo SÓLIDO
 * con ícono blanco (como las tarjetas del Inicio), cifra en la rampa 700/300 (AA en claro y oscuro), franja
 * arriba y barras/minigráfico del mismo color. Ámbar se reserva para pendientes (`tono="aviso"`) y rojo para
 * lo malo; el resto identifica el tema, no juzga.
 */
export type Color = 'verde' | 'azul' | 'violeta' | 'cian' | 'naranja' | 'rosa' | 'ambar' | 'rojo' | 'neutro';

interface ClasesColor { circulo: string; cifra: string; trazo: string; barra: string; franja: string; tinte: string; css: string }
export const PALETA: Record<Color, ClasesColor> = {
    verde: { circulo: 'bg-green-600 text-white', cifra: 'text-green-700 dark:text-green-300', trazo: 'text-green-600 dark:text-green-400', barra: 'bg-green-600 dark:bg-green-500', franja: 'bg-green-500', tinte: 'from-green-500/10', css: 'var(--color-green-600)' },
    azul: { circulo: 'bg-blue-600 text-white', cifra: 'text-blue-700 dark:text-blue-300', trazo: 'text-blue-600 dark:text-blue-400', barra: 'bg-blue-600 dark:bg-blue-500', franja: 'bg-blue-500', tinte: 'from-blue-500/10', css: 'var(--color-blue-600)' },
    violeta: { circulo: 'bg-violet-600 text-white', cifra: 'text-violet-700 dark:text-violet-300', trazo: 'text-violet-600 dark:text-violet-400', barra: 'bg-violet-600 dark:bg-violet-500', franja: 'bg-violet-500', tinte: 'from-violet-500/10', css: 'var(--color-violet-600)' },
    cian: { circulo: 'bg-cyan-600 text-white', cifra: 'text-cyan-700 dark:text-cyan-300', trazo: 'text-cyan-600 dark:text-cyan-400', barra: 'bg-cyan-600 dark:bg-cyan-500', franja: 'bg-cyan-500', tinte: 'from-cyan-500/10', css: 'var(--color-cyan-600)' },
    naranja: { circulo: 'bg-orange-600 text-white', cifra: 'text-orange-700 dark:text-orange-300', trazo: 'text-orange-600 dark:text-orange-400', barra: 'bg-orange-500', franja: 'bg-orange-500', tinte: 'from-orange-500/10', css: 'var(--color-orange-500)' },
    rosa: { circulo: 'bg-pink-600 text-white', cifra: 'text-pink-700 dark:text-pink-300', trazo: 'text-pink-600 dark:text-pink-400', barra: 'bg-pink-600 dark:bg-pink-500', franja: 'bg-pink-500', tinte: 'from-pink-500/10', css: 'var(--color-pink-600)' },
    ambar: { circulo: 'bg-amber-500 text-white', cifra: 'text-amber-700 dark:text-amber-300', trazo: 'text-amber-600 dark:text-amber-400', barra: 'bg-amber-500', franja: 'bg-amber-500', tinte: 'from-amber-500/10', css: 'var(--color-amber-500)' },
    rojo: { circulo: 'bg-red-600 text-white', cifra: 'text-red-700 dark:text-red-300', trazo: 'text-red-600 dark:text-red-400', barra: 'bg-red-600 dark:bg-red-500', franja: 'bg-red-500', tinte: 'from-red-500/10', css: 'var(--color-red-600)' },
    neutro: { circulo: 'bg-muted text-muted-foreground', cifra: 'text-foreground', trazo: 'text-muted-foreground', barra: 'bg-muted-foreground/60', franja: 'bg-border', tinte: 'from-transparent', css: 'var(--muted-foreground)' },
};
