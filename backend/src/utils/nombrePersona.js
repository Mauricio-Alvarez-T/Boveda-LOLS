/**
 * Nombres y apellidos de trabajadores: se guardan SIEMPRE en MAYÚSCULA (pedido de Marcos, 2026-12-15).
 * Era la costumbre de la oficina (380 de 392 fichas ya estaban así) y lo escrito a mano desde el celular
 * llegaba mezclado ("Juan pérez") a la lista, los contratos y los mensajes.
 *
 * - Quita espacios al inicio/fin y deja uno solo entre palabras.
 * - `toUpperCase()` sin configuración regional: ñ → Ñ y é → É igual en cualquier servidor.
 * - Lo que no es texto (null, undefined, números) se devuelve tal cual: la validación es de otro lado.
 */
function nombreEnMayusculas(v) {
    if (typeof v !== 'string') return v;
    return v.trim().replace(/\s+/g, ' ').toUpperCase();
}

/** Campos de nombre de la ficha del trabajador (tabla `trabajadores` y `solicitudes_ingreso`). */
const CAMPOS_NOMBRE = ['nombres', 'apellido_paterno', 'apellido_materno'];

module.exports = { nombreEnMayusculas, CAMPOS_NOMBRE };
