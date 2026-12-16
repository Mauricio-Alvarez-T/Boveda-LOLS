/**
 * Filtros de la sección Historial (2026-12-16): estado, query string, atajos de un clic y los chips
 * «Persona: … ×» que muestran qué se está mirando. Funciones puras, con test (historialFiltros.test.ts).
 *
 * Las fechas son del día LOCAL (Chile): `toISOString()` ya es «mañana» en la tarde-noche chilena y el
 * atajo «Hoy» mostraría el día equivocado. El servidor compara `created_at` con `desde 00:00:00`.
 */
import { etiquetaFiltroAccion, etiquetaTipoEntidad } from '../../utils/historialRegistro';

export interface FiltrosHistorial {
    q: string;
    usuario_id: string;
    /** Slug o CSV de slugs (opcionesModulo junta los que se ven con el mismo nombre). */
    modulo: string;
    /** ENUM del backend + `DESCARGA` (UPDATE de descargar/imprimir; logs.routes.js). */
    accion: string[];
    entidad_tipo: string;
    desde: string;
    hasta: string;
    incluir_logins: boolean;
}

export const FILTROS_VACIOS: FiltrosHistorial = {
    q: '', usuario_id: '', modulo: '', accion: [], entidad_tipo: '', desde: '', hasta: '', incluir_logins: false,
};

/** Chips de acción del panel de filtros, en orden de uso. LOGIN va aparte («Incluir inicios de sesión»). */
export const ACCIONES_FILTRO = ['CREATE', 'UPDATE', 'DESCARGA', 'DELETE', 'UPLOAD', 'EMAIL'] as const;

/* ─────────────────────────── Fechas ─────────────────────────── */

const dos = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD del día local. */
export const fechaLocal = (d: Date): string => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

const fechaCorta = (iso: string): string => {
    const [y, m, d] = iso.split('-');
    return y && m && d ? `${d}/${m}/${y}` : iso;
};

export type AtajoFecha = 'hoy' | '7d' | '30d';

export const ETIQUETA_ATAJO_FECHA: Record<AtajoFecha, string> = { hoy: 'Hoy', '7d': 'Últimos 7 días', '30d': 'Últimos 30 días' };

/** Rango del atajo, contando hoy: «7 días» = hoy y los 6 anteriores. */
export const rangoAtajo = (atajo: AtajoFecha, ahora: Date = new Date()): { desde: string; hasta: string } => {
    const dias = atajo === 'hoy' ? 0 : atajo === '7d' ? 6 : 29;
    const inicio = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - dias);
    return { desde: fechaLocal(inicio), hasta: fechaLocal(ahora) };
};

/** Qué atajo de fecha está puesto (el rango coincide exacto), o null. */
export const atajoFechaActivo = (f: Pick<FiltrosHistorial, 'desde' | 'hasta'>, ahora: Date = new Date()): AtajoFecha | null => {
    for (const a of ['hoy', '7d', '30d'] as AtajoFecha[]) {
        const r = rangoAtajo(a, ahora);
        if (f.desde === r.desde && f.hasta === r.hasta) return a;
    }
    return null;
};

/** El período en palabras, para el resumen: «Hoy», «Últimos 7 días», «Desde el 01/12/2026», «Todo el registro». */
export const etiquetaPeriodo = (f: Pick<FiltrosHistorial, 'desde' | 'hasta'>, ahora: Date = new Date()): string => {
    const atajo = atajoFechaActivo(f, ahora);
    if (atajo) return ETIQUETA_ATAJO_FECHA[atajo];
    if (f.desde && f.hasta) return f.desde === f.hasta ? `El ${fechaCorta(f.desde)}` : `Del ${fechaCorta(f.desde)} al ${fechaCorta(f.hasta)}`;
    if (f.desde) return `Desde el ${fechaCorta(f.desde)}`;
    if (f.hasta) return `Hasta el ${fechaCorta(f.hasta)}`;
    return 'Todo el registro';
};

/* ─────────────────────────── Query ─────────────────────────── */

/** Query string para /logs, /logs/resumen y /logs/exportar: los tres ven exactamente lo mismo. */
export const queryHistorial = (f: FiltrosHistorial, extra: Record<string, string> = {}): string => {
    const qs = new URLSearchParams();
    if (f.q.trim()) qs.set('q', f.q.trim());
    if (f.usuario_id) qs.set('usuario_id', f.usuario_id);
    if (f.modulo) qs.set('modulo', f.modulo);
    if (f.accion.length) qs.set('accion', f.accion.join(','));
    if (f.entidad_tipo) qs.set('entidad_tipo', f.entidad_tipo);
    if (f.desde) qs.set('desde', f.desde);
    if (f.hasta) qs.set('hasta', f.hasta);
    if (f.incluir_logins) qs.set('incluir_logins', 'true');
    for (const [k, v] of Object.entries(extra)) qs.set(k, v);
    return qs.toString();
};

/** Filtros puestos (la búsqueda cuenta: también cambia lo que se ve). Las fechas cuentan como uno. */
export const contarFiltros = (f: FiltrosHistorial): number =>
    [f.q.trim(), f.usuario_id, f.modulo, f.accion.length, f.entidad_tipo, f.desde || f.hasta, f.incluir_logins].filter(Boolean).length;

/* ─────────────────────────── Chips ─────────────────────────── */

export type ClaveChip = 'q' | 'usuario_id' | 'modulo' | 'accion' | 'entidad_tipo' | 'fecha' | 'incluir_logins';

export interface ChipFiltro { clave: ClaveChip; etiqueta: string }

/** Nombres que el filtro guarda como id o slug (salen de /logs/filtros). */
export interface NombresFiltro {
    usuario?: (id: string) => string | undefined;
    modulo?: (valor: string) => string | undefined;
}

/** Qué se está mirando, en palabras, para la fila de chips con ×. */
export const chipsFiltros = (f: FiltrosHistorial, nombres: NombresFiltro = {}, ahora: Date = new Date()): ChipFiltro[] => {
    const chips: ChipFiltro[] = [];
    if (f.q.trim()) chips.push({ clave: 'q', etiqueta: `Busca «${f.q.trim()}»` });
    if (f.usuario_id) chips.push({ clave: 'usuario_id', etiqueta: `Persona: ${nombres.usuario?.(f.usuario_id) ?? `#${f.usuario_id}`}` });
    if (f.modulo) chips.push({ clave: 'modulo', etiqueta: `Módulo: ${nombres.modulo?.(f.modulo) ?? f.modulo}` });
    if (f.entidad_tipo) chips.push({ clave: 'entidad_tipo', etiqueta: `Sobre: ${etiquetaTipoEntidad(f.entidad_tipo)}` });
    if (f.accion.length) chips.push({ clave: 'accion', etiqueta: `Acción: ${f.accion.map(etiquetaFiltroAccion).join(', ')}` });
    if (f.desde || f.hasta) chips.push({ clave: 'fecha', etiqueta: etiquetaPeriodo(f, ahora) });
    if (f.incluir_logins) chips.push({ clave: 'incluir_logins', etiqueta: 'Con inicios de sesión' });
    return chips;
};

/** Saca un chip (la × del chip). */
export const quitarFiltro = (f: FiltrosHistorial, clave: ClaveChip): FiltrosHistorial => {
    switch (clave) {
        case 'fecha': return { ...f, desde: '', hasta: '' };
        case 'accion': return { ...f, accion: [] };
        case 'incluir_logins': return { ...f, incluir_logins: false };
        default: return { ...f, [clave]: '' };
    }
};
