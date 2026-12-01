/**
 * Helpers centralizados para manejo de fechas en formato YYYY-MM-DD.
 *
 * Existencia: auditoría módulo Inventario Sprint 4 (Item 4.2). Antes había
 * 3+ definiciones duplicadas (el WhatsApp de actividades sugeridas, FacturasTab.tsx,
 * TransferenciaDetail.tsx) cada una con su criterio. Centralizar acá garantiza
 * un único origen y evita bugs por timezone (toLocaleDateString aplica TZ del
 * navegador y puede mostrar el día anterior si la fecha viene en UTC).
 */

/**
 * Normaliza una fecha que puede venir como 'YYYY-MM-DD' o como ISO completo
 * 'YYYY-MM-DDTHH:mm:ss.000Z' (MySQL2 driver devuelve columnas DATE como
 * objetos Date que JSON.stringify convierte a ISO).
 *
 * Devuelve solo la parte YYYY-MM-DD sin tocar zona horaria.
 */
export function normalizarFecha(raw: string | null | undefined): string {
    if (!raw) return '';
    return String(raw).split('T')[0];
}

/**
 * Formato corto DD-MM-YYYY desde cualquier representación.
 * Ej.: '2026-04-28' → '28-04-2026'.
 */
export function fmtFechaCorta(raw: string | null | undefined): string {
    const norm = normalizarFecha(raw);
    const parts = norm.split('-');
    if (parts.length !== 3) return norm;
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

/** Formato DD/MM/YYYY desde 'YYYY-MM-DD' o ISO, sin tocar zona horaria. Sin fecha → `vacio`. */
export const fmtFechaBarras = (raw: string | null | undefined, vacio = ''): string =>
    (raw ? normalizarFecha(raw).split('-').reverse().join('/') : vacio);

/** Fecha y hora completas "28-04-2026, 14:30" (es-CL) para listados de movimientos. */
export function fmtFechaHoraLarga(raw: string): string {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? raw
        : d.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * Formato amigable "28 abr 2026" usando locale es-CL.
 *
 * IMPORTANTE: si raw es solo 'YYYY-MM-DD' (sin hora) construye un Date local
 * con `T00:00:00` para evitar el bug de UTC. Si raw ya trae hora la deja
 * pasar y deja que toLocaleDateString aplique la conversión.
 */
export function fmtFecha(raw: string | null | undefined): string {
    if (!raw) return '';
    const s = String(raw);
    const isoLocal = s.length === 10 && /^\d{4}-\d{2}-\d{2}$/.test(s)
        ? `${s}T00:00:00`
        : s;
    const d = new Date(isoLocal);
    if (isNaN(d.getTime())) return s;
    return d.toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Formato corto CON hora "28 abr, 14:30" (es-CL). Para timelines, historial de
 * recepciones y mensajes donde importa la hora. Centraliza el `fmtDateTime` que
 * antes vivía local en TransferenciaDetail.tsx (refactor Fase 1).
 */
export function fmtFechaHora(raw: string | null | undefined): string {
    return raw
        ? new Date(raw).toLocaleString('es-CL', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
        : '';
}

/**
 * Día del mes (DD) desde la fecha. Útil para encabezados de tablas mensuales.
 */
export function diaDelMes(raw: string | null | undefined): string {
    const parts = normalizarFecha(raw).split('-');
    return parts.length === 3 ? parts[2] : '';
}

/**
 * Duración legible a partir de días. Para tarjetas de "Obras Finalizadas".
 * Ej.: 12 → "12 días" · 243 → "8 meses (243 días)" · 400 → "1 año 1 mes (400 días)".
 * null/negativo → "—" (obra sin asistencias ni fechas manuales).
 */
export function formatDuracion(dias: number | null | undefined): string {
    if (dias == null || isNaN(dias) || dias < 0) return '—';
    if (dias < 31) return `${dias} día${dias === 1 ? '' : 's'}`;
    const meses = Math.floor(dias / 30.44);
    if (meses < 12) return `${meses} mes${meses === 1 ? '' : 'es'} (${dias} días)`;
    const anios = Math.floor(meses / 12);
    const mesesResto = meses % 12;
    const partes = [`${anios} año${anios === 1 ? '' : 's'}`];
    if (mesesResto > 0) partes.push(`${mesesResto} mes${mesesResto === 1 ? '' : 'es'}`);
    return `${partes.join(' ')} (${dias} días)`;
}
