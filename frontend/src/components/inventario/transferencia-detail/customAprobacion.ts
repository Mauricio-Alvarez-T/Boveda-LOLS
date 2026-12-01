/**
 * Aprobación de ítems personalizados (fuera de catálogo) de una solicitud: tipos y reglas puras que comparten
 * CustomAprobacionEditor (solicitud mixta, dentro de AprobarForm) y MaterialesAprobacionPanel (solicitud solo
 * de materiales). Sin React: el jest del front solo corre `.ts`.
 */

/** Ítem personalizado tal como viene en la solicitud. */
export interface CustomItemSrc {
    id: number;
    descripcion: string;
    cantidad: number;
    unidad: string | null;
    cantidad_aprobada?: number | null;
    aprobado?: boolean;
    nota_aprobador?: string | null;
    fuente?: 'comprar' | 'obra';
    origen_obra_id?: number | null;
}
/** Lo que decide el aprobador sobre un ítem pedido. */
export interface CustomEdit {
    id: number; descripcion: string; unidad: string;
    cantidad_aprobada: number; aprobado: boolean; nota_aprobador: string;
    fuente: 'comprar' | 'obra'; origen_obra_id: number | null;
}
/** Ítem que agrega el aprobador (`_k` = clave local de la fila). */
export interface CustomNuevo {
    _k: number; descripcion: string; cantidad: number; unidad: string; observacion: string;
    fuente: 'comprar' | 'obra'; origen_obra_id: number | null;
}

/** Estado inicial de ediciones desde los ítems custom de la transferencia. */
export const initCustomEdits = (items: CustomItemSrc[]): CustomEdit[] =>
    items.map(it => ({
        id: it.id,
        descripcion: it.descripcion,
        unidad: it.unidad || '',
        cantidad_aprobada: it.cantidad_aprobada != null ? Number(it.cantidad_aprobada) : (Number(it.cantidad) || 1),
        aprobado: it.aprobado !== false,
        nota_aprobador: it.nota_aprobador || '',
        fuente: (it.fuente === 'obra' ? 'obra' : 'comprar') as 'comprar' | 'obra',
        origen_obra_id: it.origen_obra_id ?? null,
    }));

/** Construye el payload items_custom_nuevos a partir del estado de nuevos. */
export const buildNuevosPayload = (nuevos: CustomNuevo[]) =>
    nuevos.filter(n => n.descripcion.trim()).map(n => ({
        descripcion: n.descripcion.trim(),
        cantidad: Number(n.cantidad) || 1,
        unidad: n.unidad.trim() || undefined,
        observacion: n.observacion.trim() || undefined,
        fuente: n.fuente,
        origen_obra_id: n.fuente === 'obra' ? n.origen_obra_id : null,
    }));

/** ¿Falta elegir obra en algún ítem marcado "traer de obra"? Bloquea el confirmar. */
export const customFaltaOrigen = (edits: CustomEdit[], nuevos: CustomNuevo[]) =>
    edits.some(e => e.aprobado && e.fuente === 'obra' && !e.origen_obra_id)
    || nuevos.some(n => n.descripcion.trim() && n.fuente === 'obra' && !n.origen_obra_id);

/** Cuántos ítems van a quedar aprobados: los pedidos que siguen marcados más los nuevos con descripción. */
export const contarAprobados = (edits: CustomEdit[], nuevos: CustomNuevo[]) =>
    edits.filter(e => e.aprobado).length + nuevos.filter(n => n.descripcion.trim()).length;
