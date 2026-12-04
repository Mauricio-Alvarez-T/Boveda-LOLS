/**
 * «Registrar entrega» a medio contar, guardada en el teléfono (`localStorage`, por usuario y por solicitud). Pedido
 * 04-12-2026, a continuación del borrador de «Nueva solicitud»: el jefe de obra cuenta ítem por ítem lo que bajó del
 * camión y, si la app se cierra (llamada, el sistema la mata, se recarga, vuelve atrás), perdía el conteo.
 *
 * Un borrador VIEJO es peor que ninguno: estas cantidades mueven stock y dejan diferencias que quien recibe no puede
 * corregir después. Por eso cada cantidad se guarda junto al «pendiente» contra el que se escribió, y al leer se
 * descarta entero (sin mezclar) si cambiaron los ítems o algún pendiente (otro viaje registrado desde otro teléfono,
 * el aprobador cambió algo). Solo se guarda lo que difiere de lo prellenado (el pendiente de cada ítem); igual a lo
 * prellenado no hay nada que perder. Se borra cuando Bóveda confirma la entrega, con «Empezar de cero» o a los 7 días.
 * La foto no se guarda (un archivo no cabe aquí). Sin JSX ni `import.meta` (test en node).
 */

export interface Almacen {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
}

/** Fila del formulario, tal cual la usa `RecibirForm` (alineada por posición con los ítems). */
export interface LineaRecepcion { item_id: number; cantidad_recibida: number; correcto: boolean; observacion: string }

/** Lo que se espera recibir hoy: el pendiente de cada ítem de catálogo y de cada personalizado. */
export interface PendientesRecepcion {
    items: { item_id: number; pendiente: number }[];
    custom: { id: number; pendiente: number }[];
}

/** Lo que el usuario lleva contado. */
export interface EstadoRecepcion {
    lineas: LineaRecepcion[];
    custom: Record<number, number>;
    cierreFinal: boolean;
}

interface Guardado {
    v: 1;
    transferencia_id: number;
    guardado_at: string;
    /** El formulario estaba en pantalla: al volver a la solicitud se abre solo. */
    abierta: boolean;
    items: (LineaRecepcion & { pendiente: number })[];
    custom: { id: number; cantidad: number; pendiente: number }[];
    cierreFinal: boolean;
}

export interface BorradorRecepcion extends EstadoRecepcion {
    abierta: boolean;
    guardado_at: string;
}

export const VIDA_MS = 7 * 24 * 60 * 60 * 1000;
/** Como mucho tantas solicitudes a medio recibir por usuario; las más antiguas se descartan. */
export const MAXIMO = 10;

export const claveRecepcion = (usuarioId: number): string => `boveda.recepcion.borradores.${usuarioId}`;

const local = (): Almacen | null => {
    try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
};

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const esObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';

/** Lo prellenado: cada ítem con su pendiente, «correcto» y sin observación. */
export const lineasIniciales = (p: PendientesRecepcion): LineaRecepcion[] =>
    p.items.map(i => ({ item_id: i.item_id, cantidad_recibida: i.pendiente, correcto: true, observacion: '' }));

/** Personalizados aprobados con su saldo (aprobada − ya recibido). Lo usa también el formulario. */
export const pendientesCustom = (xs: { id: number; cantidad: number; cantidad_aprobada?: number | null; cantidad_recibida?: number; aprobado?: boolean }[]) =>
    xs.filter(c => c.aprobado !== false).map(c => {
        const aprob = c.cantidad_aprobada != null ? c.cantidad_aprobada : c.cantidad;
        return { id: c.id, aprob, pendiente: Math.max(0, aprob - (c.cantidad_recibida || 0)) };
    });

/** ¿Hay algo distinto de lo prellenado? Si no, no hay nada que guardar. */
export function tieneCambios(e: EstadoRecepcion, p: PendientesRecepcion): boolean {
    if (e.cierreFinal) return true;
    if (Object.values(e.custom).some(v => v > 0)) return true;
    return p.items.some((it, idx) => {
        const l = e.lineas[idx];
        return !!l && (l.cantidad_recibida !== it.pendiente || !l.correcto || l.observacion.trim() !== '');
    });
}

/** Cuántas filas difieren de lo prellenado (para el aviso «Retomamos…»). */
export const filasCambiadas = (e: EstadoRecepcion, p: PendientesRecepcion): number =>
    p.items.filter((it, idx) => {
        const l = e.lineas[idx];
        return !!l && (l.cantidad_recibida !== it.pendiente || !l.correcto || l.observacion.trim() !== '');
    }).length + Object.values(e.custom).filter(v => v > 0).length;

function leerMapa(usuarioId: number, almacen: Almacen | null): Record<string, unknown> {
    try {
        const crudo = almacen?.getItem(claveRecepcion(usuarioId));
        if (!crudo) return {};
        const m: unknown = JSON.parse(crudo);
        return esObj(m) && !Array.isArray(m) ? m : {};
    } catch { return {}; }
}

function escribirMapa(usuarioId: number, mapa: Record<string, unknown>, almacen: Almacen | null): void {
    try {
        if (Object.keys(mapa).length === 0) almacen?.removeItem(claveRecepcion(usuarioId));
        else almacen?.setItem(claveRecepcion(usuarioId), JSON.stringify(mapa));
    } catch { /* sin espacio o bloqueado */ }
}

const fechaDe = (g: unknown): number => (esObj(g) ? Date.parse(String(g.guardado_at)) : NaN);

/**
 * Guarda el conteo de esa solicitud (o lo borra si quedó igual a lo prellenado). De paso descarta los vencidos y
 * deja como mucho `MAXIMO` solicitudes por usuario.
 */
export function guardarRecepcion(
    usuarioId: number, transferenciaId: number, estado: EstadoRecepcion, pendientes: PendientesRecepcion,
    abierta: boolean, almacen: Almacen | null = local(), ahora = new Date(),
): void {
    const mapa = leerMapa(usuarioId, almacen);
    for (const k of Object.keys(mapa)) {
        const t = fechaDe(mapa[k]);
        if (!Number.isFinite(t) || ahora.getTime() - t > VIDA_MS) delete mapa[k];
    }
    if (!tieneCambios(estado, pendientes)) {
        delete mapa[transferenciaId];
    } else {
        const g: Guardado = {
            v: 1, transferencia_id: transferenciaId, guardado_at: ahora.toISOString(), abierta,
            items: pendientes.items.map((it, idx) => {
                const l = estado.lineas[idx] ?? { item_id: it.item_id, cantidad_recibida: it.pendiente, correcto: true, observacion: '' };
                return { item_id: it.item_id, cantidad_recibida: l.cantidad_recibida, correcto: l.correcto, observacion: l.observacion, pendiente: it.pendiente };
            }),
            custom: pendientes.custom.map(c => ({ id: c.id, cantidad: estado.custom[c.id] || 0, pendiente: c.pendiente })),
            cierreFinal: estado.cierreFinal,
        };
        delete mapa[transferenciaId];
        mapa[transferenciaId] = g;
        const claves = Object.keys(mapa).sort((a, b) => fechaDe(mapa[b]) - fechaDe(mapa[a]));
        for (const k of claves.slice(MAXIMO)) delete mapa[k];
    }
    escribirMapa(usuarioId, mapa, almacen);
}

export function borrarRecepcion(usuarioId: number, transferenciaId: number, almacen: Almacen | null = local()): void {
    const mapa = leerMapa(usuarioId, almacen);
    if (!(String(transferenciaId) in mapa)) return;
    delete mapa[transferenciaId];
    escribirMapa(usuarioId, mapa, almacen);
}

/**
 * Anota si el formulario está en pantalla, sin tocar el conteo ni su hora. Cerrado a propósito: el conteo queda,
 * pero ya no se abre solo al volver a la solicitud. Abierto de nuevo: si la app se cierra, vuelve a abrirse solo.
 */
export function marcarRecepcion(usuarioId: number, transferenciaId: number, abierta: boolean, almacen: Almacen | null = local()): void {
    const mapa = leerMapa(usuarioId, almacen);
    const g = mapa[transferenciaId];
    if (!esObj(g) || g.abierta === abierta) return;
    mapa[transferenciaId] = { ...g, abierta };
    escribirMapa(usuarioId, mapa, almacen);
}

const mismosIds = (a: number[], b: number[]): boolean =>
    a.length === b.length && [...a].sort((x, y) => x - y).every((x, i) => x === [...b].sort((p, q) => p - q)[i]);

/**
 * El conteo guardado de esa solicitud, alineado con los ítems de HOY, o null. Si los ítems o algún pendiente ya no
 * son los mismos contra los que se contó (o venció), se borra entero: nunca se mezcla un conteo viejo con uno nuevo.
 */
export function leerRecepcion(
    usuarioId: number, transferenciaId: number, pendientes: PendientesRecepcion,
    almacen: Almacen | null = local(), ahora = new Date(),
): BorradorRecepcion | null {
    const g = leerMapa(usuarioId, almacen)[transferenciaId];
    if (g === undefined) return null;
    const descartar = () => { borrarRecepcion(usuarioId, transferenciaId, almacen); return null; };
    if (!esObj(g) || g.v !== 1 || g.transferencia_id !== transferenciaId || !Array.isArray(g.items) || !Array.isArray(g.custom)) return descartar();
    const t = fechaDe(g);
    if (!Number.isFinite(t) || ahora.getTime() - t > VIDA_MS) return descartar();

    const items = g.items.filter((l): l is Guardado['items'][number] =>
        esObj(l) && num(l.item_id) && num(l.cantidad_recibida) && l.cantidad_recibida >= 0 && num(l.pendiente)
        && typeof l.correcto === 'boolean' && typeof l.observacion === 'string');
    const custom = g.custom.filter((c): c is Guardado['custom'][number] =>
        esObj(c) && num(c.id) && num(c.cantidad) && c.cantidad >= 0 && num(c.pendiente));
    if (items.length !== g.items.length || custom.length !== g.custom.length) return descartar();

    if (!mismosIds(items.map(i => i.item_id), pendientes.items.map(i => i.item_id))) return descartar();
    if (!mismosIds(custom.map(c => c.id), pendientes.custom.map(c => c.id))) return descartar();
    const porItem = new Map(items.map(i => [i.item_id, i]));
    const porCustom = new Map(custom.map(c => [c.id, c]));
    if (pendientes.items.some(p => porItem.get(p.item_id)!.pendiente !== p.pendiente)) return descartar();
    if (pendientes.custom.some(p => porCustom.get(p.id)!.pendiente !== p.pendiente)) return descartar();

    return {
        lineas: pendientes.items.map(p => {
            const l = porItem.get(p.item_id)!;
            return { item_id: l.item_id, cantidad_recibida: l.cantidad_recibida, correcto: l.correcto, observacion: l.observacion };
        }),
        custom: Object.fromEntries(custom.filter(c => c.cantidad > 0).map(c => [c.id, c.cantidad])),
        cierreFinal: g.cierreFinal === true,
        abierta: g.abierta === true,
        guardado_at: new Date(t).toISOString(),
    };
}
