/** Partículas que van en minúscula dentro de un nombre («María de los Ángeles»), salvo al comienzo. */
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e']);

/**
 * Nombre de pila como se escribe: cada palabra con mayúscula inicial y el resto en minúscula («MARÍA JOSÉ» → «María José»,
 * «ana» → «Ana»). También después de guion o apóstrofo («Ana-María», «D'Arcy»).
 *
 * Reemplaza a `lowercase first-letter:uppercase` en la lista de Asistencia del celular: `::first-letter` no se aplica a un
 * `<span>` en línea, así que el nombre salía entero en minúscula («ana», «carla») (2026-12-17).
 */
export const nombrePropio = (texto: string | null | undefined): string => {
    if (!texto) return '';
    return texto
        .trim()
        .toLocaleLowerCase('es-CL')
        .split(/\s+/)
        .map((palabra, i) => (i > 0 && PARTICULAS.has(palabra)
            ? palabra
            : palabra.replace(/(^|[-'’])(\p{L})/gu, (_, borde: string, letra: string) => borde + letra.toLocaleUpperCase('es-CL'))))
        .join(' ');
};
