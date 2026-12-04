/**
 * La lista del día a medio pasar, guardada en el teléfono (`localStorage`, por usuario, obra y fecha). Pedido
 * 04-12-2026, tras los borradores de «Nueva solicitud» y «Registrar entrega»: el jefe de obra marca 30-50 trabajadores
 * y recién al final toca «Guardar»; si la app se cerraba antes (llamada, el sistema la mata, recarga, sin señal al
 * guardar), perdía todo.
 *
 * Se guardan solo los CAMBIOS que hizo el usuario (parches por trabajador), junto a una firma de lo que había en
 * Bóveda al cargar el día (las filas guardadas y quiénes están en la lista). Al volver a cargar ese día, si la firma
 * no es la misma —alguien más guardó la lista, entró o salió un trabajador— el borrador se descarta ENTERO: nunca se
 * mezclan cambios viejos con una lista que cambió. Se borra cuando Bóveda confirma el «Guardar», con «Descartar
 * cambios» o a los 7 días. Comodidad, nunca la fuente de verdad: si el almacenamiento falla, todo sigue sin él.
 * Sin JSX ni `import.meta` (test en node).
 */

export interface Almacen {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
}

/** Lo que el usuario puede cambiar de la fila de un trabajador. */
export interface Parche {
    estado_id?: number;
    tipo_ausencia_id?: number | null;
    observacion?: string | null;
    hora_entrada?: string | null;
    hora_salida?: string | null;
    hora_colacion_inicio?: string | null;
    hora_colacion_fin?: string | null;
    horas_extra?: number;
}

/** Fila guardada en Bóveda, con lo que sirve para saber si cambió. */
export interface FilaGuardada {
    trabajador_id: number;
    id?: number;
    estado_id?: number | null;
    tipo_ausencia_id?: number | null;
    observacion?: string | null;
    hora_entrada?: string | null;
    hora_salida?: string | null;
    hora_colacion_inicio?: string | null;
    hora_colacion_fin?: string | null;
    horas_extra?: number | string | null;
}

export interface BorradorLista {
    parches: Record<number, Parche>;
    guardado_at: string;
}

export const VIDA_MS = 7 * 24 * 60 * 60 * 1000;
/** Como mucho tantos días/obras a medio pasar por usuario; los más antiguos se descartan. */
export const MAXIMO = 10;

export const claveLista = (usuarioId: number): string => `boveda.asistencia.borradores.${usuarioId}`;
/** Un día de una obra (o de todas, en la vista global). */
export const claveDia = (obraId: number | null | undefined, fecha: string): string => `${obraId ?? 'ALL'}_${fecha}`;

const local = (): Almacen | null => {
    try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
};

const esObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const textoONull = (x: unknown) => x === null || typeof x === 'string';

/**
 * Huella de lo que había en Bóveda para ese día: cada fila guardada (con sus valores) y quiénes están en la lista.
 * Si cambia cualquiera de los dos, los cambios guardados en el teléfono ya no aplican.
 */
export function firmaDia(guardadas: FilaGuardada[], trabajadorIds: number[]): string {
    const filas = [...guardadas]
        .sort((a, b) => a.trabajador_id - b.trabajador_id)
        .map(f => [f.trabajador_id, f.id ?? '', f.estado_id ?? '', f.tipo_ausencia_id ?? '', f.observacion ?? '',
            f.hora_entrada ?? '', f.hora_salida ?? '', f.hora_colacion_inicio ?? '', f.hora_colacion_fin ?? '',
            Number(f.horas_extra) || 0].join('~'))
        .join('|');
    const ids = [...trabajadorIds].sort((a, b) => a - b).join(',');
    // djb2: corto y estable; no es seguridad, solo «¿es lo mismo de antes?».
    let h = 5381;
    const s = `${filas}#${ids}`;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return `${(h >>> 0).toString(36)}.${s.length}`;
}

function leerMapa(usuarioId: number, almacen: Almacen | null): Record<string, unknown> {
    try {
        const crudo = almacen?.getItem(claveLista(usuarioId));
        if (!crudo) return {};
        const m: unknown = JSON.parse(crudo);
        return esObj(m) ? m : {};
    } catch { return {}; }
}

function escribirMapa(usuarioId: number, mapa: Record<string, unknown>, almacen: Almacen | null): void {
    try {
        if (Object.keys(mapa).length === 0) almacen?.removeItem(claveLista(usuarioId));
        else almacen?.setItem(claveLista(usuarioId), JSON.stringify(mapa));
    } catch { /* sin espacio o bloqueado */ }
}

const fechaDe = (g: unknown): number => (esObj(g) ? Date.parse(String(g.guardado_at)) : NaN);

/** Solo los campos conocidos y con el tipo correcto; null si no queda nada. */
function limpiarParche(p: unknown): Parche | null {
    if (!esObj(p)) return null;
    const out: Parche = {};
    if (num(p.estado_id)) out.estado_id = p.estado_id;
    if (p.tipo_ausencia_id === null || num(p.tipo_ausencia_id)) out.tipo_ausencia_id = p.tipo_ausencia_id as number | null;
    for (const k of ['observacion', 'hora_entrada', 'hora_salida', 'hora_colacion_inicio', 'hora_colacion_fin'] as const) {
        if (k in p && textoONull(p[k])) out[k] = p[k] as string | null;
    }
    if (num(p.horas_extra) && p.horas_extra >= 0) out.horas_extra = p.horas_extra;
    return Object.keys(out).length ? out : null;
}

/**
 * Anota un cambio del usuario en la fila de un trabajador (se suma a los anteriores de ese día). Si la firma del día
 * ya no es la de los cambios guardados, se parte de cero. De paso descarta lo vencido y deja como mucho `MAXIMO` días.
 */
export function anotarCambio(
    usuarioId: number, clave: string, firma: string, trabajadorId: number, parche: Parche,
    almacen: Almacen | null = local(), ahora = new Date(),
): void {
    const limpio = limpiarParche(parche);
    if (!limpio) return;
    const mapa = leerMapa(usuarioId, almacen);
    for (const k of Object.keys(mapa)) {
        const t = fechaDe(mapa[k]);
        if (!Number.isFinite(t) || ahora.getTime() - t > VIDA_MS) delete mapa[k];
    }
    const previo = mapa[clave];
    const parches: Record<string, Parche> =
        esObj(previo) && previo.v === 1 && previo.firma === firma && esObj(previo.parches) ? { ...(previo.parches as Record<string, Parche>) } : {};
    parches[trabajadorId] = { ...(parches[trabajadorId] ?? {}), ...limpio };
    delete mapa[clave];
    mapa[clave] = { v: 1, firma, guardado_at: ahora.toISOString(), parches };
    const claves = Object.keys(mapa).sort((a, b) => fechaDe(mapa[b]) - fechaDe(mapa[a]));
    for (const k of claves.slice(MAXIMO)) delete mapa[k];
    escribirMapa(usuarioId, mapa, almacen);
}

export function borrarLista(usuarioId: number, clave: string, almacen: Almacen | null = local()): void {
    const mapa = leerMapa(usuarioId, almacen);
    if (!(clave in mapa)) return;
    delete mapa[clave];
    escribirMapa(usuarioId, mapa, almacen);
}

/**
 * Los cambios guardados de ese día, si siguen valiendo para lo que hay HOY en Bóveda (misma firma) y para los
 * trabajadores de la lista. Si no (otra firma, vencido, roto, un trabajador que ya no está), se borra entero.
 */
export function leerLista(
    usuarioId: number, clave: string, firma: string, trabajadorIds: number[],
    almacen: Almacen | null = local(), ahora = new Date(),
): BorradorLista | null {
    const g = leerMapa(usuarioId, almacen)[clave];
    if (g === undefined) return null;
    const descartar = () => { borrarLista(usuarioId, clave, almacen); return null; };
    if (!esObj(g) || g.v !== 1 || g.firma !== firma || !esObj(g.parches)) return descartar();
    const t = fechaDe(g);
    if (!Number.isFinite(t) || ahora.getTime() - t > VIDA_MS) return descartar();
    const enLista = new Set(trabajadorIds);
    const parches: Record<number, Parche> = {};
    for (const [k, v] of Object.entries(g.parches)) {
        const id = Number(k);
        const p = limpiarParche(v);
        if (!Number.isInteger(id) || !enLista.has(id) || !p) return descartar();
        parches[id] = p;
    }
    if (Object.keys(parches).length === 0) return descartar();
    return { parches, guardado_at: new Date(t).toISOString() };
}

/** Aplica los cambios guardados sobre la lista cargada (sin tocar la original). */
export function aplicarParches<T extends object>(lista: Record<number, T>, parches: Record<number, Parche>): Record<number, T> {
    const out: Record<number, T> = { ...lista };
    for (const [k, p] of Object.entries(parches)) {
        const id = Number(k);
        if (out[id]) out[id] = { ...out[id], ...p };
    }
    return out;
}
