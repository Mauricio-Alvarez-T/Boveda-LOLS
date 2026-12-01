/** Paleta de Análisis de trabajadores (sin componentes: react-refresh pide archivos aparte para constantes). */
/**
 * PRODUCCIÓN — paleta NEUTRA (dueño 2026-12-01: la pasada de color de staging no le gustó; se sube «Costo de cada
 * obra» sin color mientras elige una de las 3 propuestas). Los temas (verde, azul, violeta…) se ven neutros como el
 * Análisis de antes: tile gris, cifra en tinta, barras verde LOLS y series verde/azul de marca. Solo el ámbar
 * (pendiente) y el rojo (malo) conservan color. Para aplicar la paleta elegida basta cambiar este archivo.
 */
export type Color = 'verde' | 'azul' | 'violeta' | 'cian' | 'naranja' | 'rosa' | 'ambar' | 'rojo' | 'neutro';

interface ClasesColor { circulo: string; cifra: string; trazo: string; barra: string; franja: string; tinte: string; css: string }

const tema = (css: string): ClasesColor => ({
    circulo: 'bg-muted text-muted-foreground', cifra: 'text-foreground', trazo: 'text-muted-foreground',
    barra: 'bg-brand-primary', franja: 'bg-transparent', tinte: 'from-transparent', css,
});

export const PALETA: Record<Color, ClasesColor> = {
    verde: tema('var(--brand-primary)'),
    cian: tema('var(--brand-primary)'),
    rosa: tema('var(--brand-primary)'),
    azul: tema('var(--brand-secondary)'),
    violeta: tema('var(--brand-secondary)'),
    naranja: tema('var(--brand-secondary)'),
    ambar: { circulo: 'bg-amber-500/15 text-amber-700 dark:text-amber-400', cifra: 'text-amber-700 dark:text-amber-400', trazo: 'text-amber-600 dark:text-amber-400', barra: 'bg-amber-500', franja: 'bg-transparent', tinte: 'from-transparent', css: 'var(--color-amber-500)' },
    rojo: { circulo: 'bg-red-500/15 text-red-700 dark:text-red-400', cifra: 'text-red-700 dark:text-red-400', trazo: 'text-red-600 dark:text-red-400', barra: 'bg-red-600', franja: 'bg-transparent', tinte: 'from-transparent', css: 'var(--color-red-600)' },
    neutro: { circulo: 'bg-muted text-muted-foreground', cifra: 'text-foreground', trazo: 'text-muted-foreground', barra: 'bg-muted-foreground/60', franja: 'bg-transparent', tinte: 'from-transparent', css: 'var(--muted-foreground)' },
};
