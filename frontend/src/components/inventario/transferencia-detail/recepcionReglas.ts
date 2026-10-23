/**
 * Reglas PURAS del formulario de recepción (sin React) para testearlas sin montar RecibirForm.
 * Ver docs/reglas/inventario-transferencias.md §Recepción parcial.
 */

interface ItemEnviado {
    item_id: number;
    item_descripcion?: string | null;
    unidad?: string | null;
    cantidad_solicitada: number | string;
    cantidad_enviada?: number | string | null;
}

/**
 * ¿Con este viaje llega TODO lo enviado? (catálogo: lo de este viaje ≥ lo pendiente de cada ítem;
 * personalizados: igual con su pendiente). Si es así no quedan más viajes y «Faltan más viajes»
 * se bloquea — el servidor responde 400 PARCIAL_SIN_PENDIENTE.
 */
export function llegaTodoEsteViaje(
    catalogo: { esteViaje: number; pendiente: number }[],
    personalizados: { esteViaje: number; pendiente: number }[] = [],
): boolean {
    return [...catalogo, ...personalizados].every(x => (Number(x.esteViaje) || 0) >= (Number(x.pendiente) || 0));
}

/**
 * Ítems de catálogo que el aprobador envió por MENOS de lo pedido. Quien recibe ve «pidieron 50» y
 * espera 40 más, pero esta entrega es solo por lo enviado (lo demás va en la solicitud de faltante).
 * Un ítem sin enviada (aún no aprobado) no cuenta.
 */
export function enviadosDeMenos(items: ItemEnviado[]): { descripcion: string; unidad: string; pedida: number; enviada: number }[] {
    return items
        .filter(it => it.cantidad_enviada != null && Number(it.cantidad_enviada) < Number(it.cantidad_solicitada))
        .map(it => ({
            descripcion: it.item_descripcion || `Item #${it.item_id}`,
            unidad: it.unidad || '',
            pedida: Number(it.cantidad_solicitada),
            enviada: Number(it.cantidad_enviada),
        }));
}
