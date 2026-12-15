/**
 * Nombres y apellidos de trabajadores: SIEMPRE en MAYÚSCULA (pedido de Marcos, 2026-12-15).
 * El backend aplica la misma regla al guardar (backend/src/utils/nombrePersona.js); acá es para que
 * lo enviado y lo que se ve al escribir ya coincidan con lo que queda guardado.
 */
export function nombreEnMayusculas(v: string): string;
export function nombreEnMayusculas(v: string | null | undefined): string | null | undefined;
export function nombreEnMayusculas(v: string | null | undefined): string | null | undefined {
    return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').toUpperCase() : v;
}

/**
 * Props de los campos Nombres / Apellidos: se ven en mayúscula mientras se escribe y el teclado del
 * celular parte en mayúscula. El valor se convierte al ENVIAR, no en cada tecla: cambiar el texto
 * mientras se escribe duplica letras y mueve el cursor en teclados de Android.
 */
export const PROPS_INPUT_NOMBRE = { className: 'uppercase', autoCapitalize: 'characters' } as const;
