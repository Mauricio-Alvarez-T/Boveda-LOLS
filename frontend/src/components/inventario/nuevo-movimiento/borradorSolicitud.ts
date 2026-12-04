import type { CustomItemInput, Destino, ItemInput, Origen } from '../../../utils/inferMovimiento';

/**
 * La «Nueva solicitud» a medio armar, guardada en el teléfono (`localStorage`, por usuario). Pedido 04-12-2026: un
 * jefe de obra perdía listas de ~50 materiales cuando la ventana se cerraba (gesto, Atrás, la app cerrada por el
 * sistema, una llamada, un reinicio). Se escribe en cada cambio — sin esperas, así no queda nada en el aire si el
 * sistema mata la app — y se borra solo cuando Bóveda confirma la solicitud, cuando el usuario elige «Empezar de cero»
 * o a los 7 días. `abierta` dice si la página estaba en pantalla: si la app se cerró así, al volver a entrar se abre
 * sola en el mismo paso. Comodidad, nunca la fuente de verdad: si el almacenamiento falla, todo sigue sin él.
 * Solo modo «Pedir». Sin JSX ni `import.meta` (test en node).
 */

export interface Almacen {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
}

/** Lo que el asistente necesita para volver exactamente donde quedó. */
export interface EstadoSolicitud {
    paso: number;
    origen: Origen | null;
    destino: Destino | null;
    ordenGerencia: boolean;
    cart: ItemInput[];
    /** Tal cual en pantalla, también filas a medio escribir. */
    customItems: CustomItemInput[];
    motivo: string;
    observaciones: string;
    requierePionetas: boolean;
    cantidadPionetas: number;
}

export interface BorradorSolicitud extends EstadoSolicitud {
    v: 1;
    usuario_id: number;
    /** La página estaba en pantalla cuando se guardó por última vez. */
    abierta: boolean;
    /** ISO. */
    guardado_at: string;
}

export const VIDA_MS = 7 * 24 * 60 * 60 * 1000;

export const claveBorrador = (usuarioId: number): string => `boveda.solicitud.borrador.${usuarioId}`;

const local = (): Almacen | null => {
    try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
};

export const tieneContenido = (e: Pick<EstadoSolicitud, 'cart' | 'customItems'>): boolean =>
    e.cart.length > 0 || e.customItems.some(c => c.descripcion.trim() !== '');

/** Ítems que se muestran en el aviso: los del catálogo más los «otros materiales» con nombre. */
export const contarItems = (e: Pick<EstadoSolicitud, 'cart' | 'customItems'>): number =>
    e.cart.length + e.customItems.filter(c => c.descripcion.trim() !== '').length;

export function guardarBorrador(usuarioId: number, estado: EstadoSolicitud, abierta: boolean, almacen: Almacen | null = local(), ahora = new Date()): void {
    const b: BorradorSolicitud = { v: 1, usuario_id: usuarioId, abierta, guardado_at: ahora.toISOString(), ...estado };
    try { almacen?.setItem(claveBorrador(usuarioId), JSON.stringify(b)); } catch { /* sin espacio o bloqueado */ }
}

export function borrarBorrador(usuarioId: number, almacen: Almacen | null = local()): void {
    try { almacen?.removeItem(claveBorrador(usuarioId)); } catch { /* nada */ }
}

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const esObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';

const leerOrigen = (o: unknown): Origen => {
    if (esObj(o) && (o.tipo === 'obra' || o.tipo === 'bodega') && num(o.id)) return { tipo: o.tipo, id: o.id };
    return { tipo: 'central' };
};
const leerDestino = (d: unknown): Destino | null =>
    esObj(d) && (d.tipo === 'obra' || d.tipo === 'bodega') && num(d.id) ? { tipo: d.tipo, id: d.id } : null;

const leerCart = (xs: unknown[]): ItemInput[] => xs
    .filter((l): l is { item_id: number; cantidad: number } => esObj(l) && num(l.item_id) && l.item_id > 0 && num(l.cantidad) && l.cantidad > 0)
    .map(l => ({ item_id: l.item_id, cantidad: l.cantidad }));

const leerCustom = (xs: unknown[]): CustomItemInput[] => xs
    .filter((c): c is Record<string, unknown> & { descripcion: string; cantidad: number } =>
        esObj(c) && typeof c.descripcion === 'string' && num(c.cantidad) && c.cantidad >= 0)
    .map(c => ({
        descripcion: c.descripcion, cantidad: c.cantidad,
        ...(typeof c.unidad === 'string' ? { unidad: c.unidad } : {}),
        ...(typeof c.observacion === 'string' ? { observacion: c.observacion } : {}),
    }));

/** El borrador del usuario, o null si no hay, no tiene la forma de hoy o venció (y entonces se borra). */
export function leerBorrador(usuarioId: number, almacen: Almacen | null = local(), ahora = new Date()): BorradorSolicitud | null {
    try {
        const crudo = almacen?.getItem(claveBorrador(usuarioId));
        if (!crudo) return null;
        const b: unknown = JSON.parse(crudo);
        if (!esObj(b) || b.v !== 1 || b.usuario_id !== usuarioId || !Array.isArray(b.cart) || !Array.isArray(b.customItems)) return null;
        const t = Date.parse(String(b.guardado_at));
        if (!Number.isFinite(t)) return null;
        if (ahora.getTime() - t > VIDA_MS) { borrarBorrador(usuarioId, almacen); return null; }
        const destino = leerDestino(b.destino);
        const paso = !destino ? 0 : (b.paso === 0 || b.paso === 1 || b.paso === 2 ? b.paso : 1);
        return {
            v: 1, usuario_id: usuarioId, abierta: b.abierta === true, guardado_at: new Date(t).toISOString(),
            paso, origen: leerOrigen(b.origen), destino, ordenGerencia: b.ordenGerencia === true,
            cart: leerCart(b.cart), customItems: leerCustom(b.customItems),
            motivo: typeof b.motivo === 'string' ? b.motivo : '',
            observaciones: typeof b.observaciones === 'string' ? b.observaciones : '',
            requierePionetas: b.requierePionetas === true,
            cantidadPionetas: num(b.cantidadPionetas) && b.cantidadPionetas >= 0 ? b.cantidadPionetas : 0,
        };
    } catch {
        return null;
    }
}

/** La página se cerró a propósito: la lista queda, pero la app ya no la abre sola al entrar. */
export function marcarCerrada(usuarioId: number, almacen: Almacen | null = local()): void {
    try {
        const crudo = almacen?.getItem(claveBorrador(usuarioId));
        if (!crudo) return;
        const b = JSON.parse(crudo);
        if (!esObj(b) || b.abierta !== true) return;
        almacen?.setItem(claveBorrador(usuarioId), JSON.stringify({ ...b, abierta: false }));
    } catch { /* nada */ }
}

/** ¿La app se cerró con la solicitud en pantalla? Entonces al entrar se vuelve a ella. Solo lee. */
export const debeRetomar = (usuarioId: number, almacen: Almacen | null = local(), ahora = new Date()): boolean =>
    !!leerBorrador(usuarioId, almacen, ahora)?.abierta;

/** Saca del carrito los ítems que ya no están en el catálogo (dados de baja mientras el borrador esperaba). */
export function quitarInexistentes(cart: ItemInput[], ids: Set<number>): { cart: ItemInput[]; quitados: number } {
    const quedan = cart.filter(l => ids.has(l.item_id));
    return quedan.length === cart.length ? { cart, quitados: 0 } : { cart: quedan, quitados: cart.length - quedan.length };
}
