/**
 * Obras que ofrece la ventana «Agregar trabajadores» de una lista de actividades sugeridas.
 *
 * Al ARMAR la lista se ofrecen solo las otras obras: los trabajadores de la obra de la lista ya están
 * en pantalla. Al REGISTRAR la asistencia (`incluirAnfitriona`) va también la obra de la lista, primera:
 * la lista ya no se edita y es la única forma de sumar a alguien de la misma obra que no venía en ella
 * (Héctor Herrera, EW 195, 2026-12-14).
 */
export function obrasParaAgregar<T extends { id: number }>(
    obras: T[],
    obraAnfitrionaId: number,
    incluirAnfitriona: boolean,
): T[] {
    const otras = obras.filter(o => o.id !== obraAnfitrionaId);
    if (!incluirAnfitriona) return otras;
    const anfitriona = obras.find(o => o.id === obraAnfitrionaId);
    return anfitriona ? [anfitriona, ...otras] : otras;
}
