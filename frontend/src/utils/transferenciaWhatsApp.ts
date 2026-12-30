import type { Transferencia, TransferenciaItem } from '../types/entities';
import { fmtFechaHora } from './fechas';

/**
 * Ítem personalizado (no-catálogo) — subconjunto de campos que necesita el
 * mensaje de WhatsApp. No comparte interfaz con TransferenciaItem (no tiene
 * item_id ni splits).
 */
export interface WhatsappCustomItem {
    descripcion: string;
    cantidad: number;
    unidad?: string | null;
    observacion?: string | null;
    cantidad_aprobada?: number | null;
    cantidad_recibida?: number | null;
    aprobado?: boolean;
    nota_aprobador?: string | null;
    fuente?: 'comprar' | 'obra';
    origen_obra_nombre?: string | null;
}

export interface BuildWhatsappParams {
    t: Transferencia;
    items: TransferenciaItem[];
    itemsCustom: WhatsappCustomItem[];
    /** Etiqueta legible del estado (de statusConfig/estadoConfig). */
    estadoLabel: string;
    origen: string;
    destino: string;
    /** Enlace corto que abre la solicitud en Bóveda (`utils/enlaceSolicitud.ts`). Va al final: WhatsApp arma la tarjeta. */
    enlace?: string;
}

/** Nombre del mensaje según el flujo: los movimientos directos no son solicitudes. */
const nombreFlujo = (tipo?: string | null): string =>
    !tipo || tipo === 'solicitud' || tipo === 'solicitud_materiales' ? 'Solicitud'
        : tipo === 'devolucion' ? 'Devolución' : 'Movimiento';

/** Texto escrito por la persona: sin los signos de formato que puso alrededor (`*GATAS*` llegaba con los asteriscos). */
const limpio = (texto?: string | null): string => (texto || '').trim().replace(/^[*_~\s]+|[*_~\s]+$/g, '');

/**
 * Construye el texto del mensaje de WhatsApp de una transferencia.
 *
 * Función PURA (sin efectos): el envío lo maneja `utils/whatsappShare.ts`.
 * Mismo estilo que el WhatsApp diario de asistencia (2026-12-30): bloques con título en negrita, sin íconos, y el enlace
 * al final. Trae TODO el detalle; solo se omite lo que está vacío (antes salía «—»).
 * Ver docs/reglas/inventario-transferencias.md §Respaldo por WhatsApp.
 *
 * REGLA DE CANTIDADES (null-aware: un 0 explícito SE MUESTRA, NO usar `||`):
 *   pendiente→solicitada · aprobada/en_transito→enviada ?? solicitada ·
 *   recepcion_parcial→enviada + "Recibidas/Faltan" · recibida→recibida ?? enviada ?? solicitada + discrepancia ·
 *   rechazada/cancelada→última conocida + bloque motivo/actor.
 */
export function buildTransferenciaWhatsappText({
    t, items, itemsCustom, estadoLabel, origen, destino, enlace,
}: BuildWhatsappParams): string {
    const num = (v: unknown): number => Number(v) || 0;

    const lines: string[] = [];
    const conDato = (v: string) => v && v !== '—';
    lines.push(`*${nombreFlujo(t.tipo_flujo)} ${t.codigo}*`);
    lines.push([estadoLabel, t.fecha_solicitud ? fmtFechaHora(t.fecha_solicitud) : ''].filter(Boolean).join(' · '));
    if (conDato(origen)) lines.push(`Desde: ${origen}`);
    if (conDato(destino)) lines.push(`Para: *${destino}*`);

    // Estado terminal: motivo/actor arriba (lo más relevante del respaldo).
    if (t.estado === 'rechazada') {
        lines.push('');
        lines.push(`*RECHAZADA* · Motivo: ${limpio(t.observaciones_rechazo) || 'sin indicar'}`);
        if (t.rechazado_por_nombre) lines.push(`Rechazada por: ${t.rechazado_por_nombre}`);
    } else if (t.estado === 'cancelada') {
        lines.push('');
        lines.push('*CANCELADA*');
        if (t.cancelado_por_nombre) lines.push(`Cancelada por: ${t.cancelado_por_nombre}`);
    }

    if (items.length > 0) {
        const itemsLabel =
            t.estado === 'recibida' ? 'Recibidos' :
            t.estado === 'recepcion_parcial' ? 'En curso' :
            (t.estado === 'aprobada' || t.estado === 'en_transito') ? 'Enviados' :
            'Solicitados';
        lines.push('');
        lines.push(`*${itemsLabel} (${items.length})*`);
        items.forEach((it) => {
            // Cantidad por estado (null-aware: un 0 explícito SE MUESTRA).
            let cant: number;
            if (t.estado === 'recibida') {
                cant = it.cantidad_recibida != null ? Number(it.cantidad_recibida)
                    : it.cantidad_enviada != null ? Number(it.cantidad_enviada)
                        : Number(it.cantidad_solicitada);
            } else if (t.estado === 'pendiente') {
                cant = Number(it.cantidad_solicitada);
            } else {
                cant = it.cantidad_enviada != null ? Number(it.cantidad_enviada) : Number(it.cantidad_solicitada);
            }
            const unidad = it.unidad ? ` ${it.unidad}` : '';
            const desc = it.item_descripcion || `Item #${it.item_id}`;
            lines.push(`- ${cant}${unidad} · ${desc}`);
            // Aprobación parcial: el aprobador envió menos de lo pedido → dejarlo explícito
            // (si no, el receptor/transportista ve "10" y no sabe que se pidieron 50).
            if (
                (t.estado === 'aprobada' || t.estado === 'en_transito') &&
                it.cantidad_enviada != null &&
                Number(it.cantidad_enviada) < Number(it.cantidad_solicitada)
            ) {
                const sol = Number(it.cantidad_solicitada);
                lines.push(`   _Solicitadas: ${sol} · Sin enviar: ${sol - Number(it.cantidad_enviada)}_`);
            }
            if (t.estado === 'recepcion_parcial' && it.cantidad_enviada != null) {
                const recibida = num(it.cantidad_recibida);
                lines.push(`   _Recibidas: ${recibida} · Faltan: ${Number(it.cantidad_enviada) - recibida}_`);
            }
            if (
                t.estado === 'recibida' &&
                it.cantidad_enviada != null &&
                it.cantidad_recibida != null &&
                Number(it.cantidad_enviada) !== Number(it.cantidad_recibida)
            ) {
                const diff = Number(it.cantidad_recibida) - Number(it.cantidad_enviada);
                lines.push(`   _Enviadas: ${Number(it.cantidad_enviada)} (${diff > 0 ? '+' : ''}${diff})_`);
            }
            if (limpio(it.observacion)) lines.push(`   _${limpio(it.observacion)}_`);
        });
    }

    // Items personalizados: omitir los que el aprobador quitó (aprobado===false).
    const customVisibles = itemsCustom.filter(it => it.aprobado !== false);
    const customAprobada = (it: WhatsappCustomItem) =>
        it.cantidad_aprobada != null ? Number(it.cantidad_aprobada) : Number(it.cantidad);
    const customShown = (it: WhatsappCustomItem) =>
        t.estado === 'recibida' && it.cantidad_recibida != null ? Number(it.cantidad_recibida) : customAprobada(it);
    const fmtCustom = (it: WhatsappCustomItem) => {
        const unidad = it.unidad ? ` ${it.unidad}` : '';
        return `- ${customShown(it)}${unidad} · ${it.descripcion}`;
    };
    const pushCustomProgress = (it: WhatsappCustomItem) => {
        if (t.estado !== 'recepcion_parcial') return;
        const recibida = num(it.cantidad_recibida);
        lines.push(`   _Recibidas: ${recibida} · Faltan: ${customAprobada(it) - recibida}_`);
    };
    const pushCustomRecibida = (it: WhatsappCustomItem) => {
        if (t.estado !== 'recibida' || it.cantidad_recibida == null) return;
        const aprobada = customAprobada(it);
        const recibida = Number(it.cantidad_recibida);
        if (recibida !== aprobada) {
            const diff = recibida - aprobada;
            lines.push(`   _Aprobadas: ${aprobada} (${diff > 0 ? '+' : ''}${diff})_`);
        }
    };
    const aComprar = customVisibles.filter(it => it.fuente !== 'obra');
    const deObra = customVisibles.filter(it => it.fuente === 'obra');
    if (aComprar.length > 0) {
        lines.push('');
        lines.push(`*Comprar (${aComprar.length})*`);
        aComprar.forEach((it) => {
            lines.push(fmtCustom(it));
            pushCustomProgress(it);
            pushCustomRecibida(it);
            if (limpio(it.observacion)) lines.push(`   _${limpio(it.observacion)}_`);
            if (limpio(it.nota_aprobador)) lines.push(`   _Aprobador: ${limpio(it.nota_aprobador)}_`);
        });
    }
    if (deObra.length > 0) {
        lines.push('');
        lines.push(`*De otra obra (${deObra.length})*`);
        deObra.forEach((it) => {
            const origenObra = it.origen_obra_nombre ? ` → ${it.origen_obra_nombre}` : '';
            lines.push(`${fmtCustom(it)}${origenObra}`);
            pushCustomProgress(it);
            pushCustomRecibida(it);
            if (limpio(it.nota_aprobador)) lines.push(`   _${limpio(it.nota_aprobador)}_`);
            else if (limpio(it.observacion)) lines.push(`   _${limpio(it.observacion)}_`);
        });
    }

    const motivo = limpio(t.motivo);
    const nota = limpio(t.observaciones);
    if (motivo || nota || t.requiere_pionetas) lines.push('');
    if (motivo) lines.push(`*Motivo:* ${motivo}`);
    if (nota) lines.push(`*Nota:* ${nota}`);
    if (t.requiere_pionetas) lines.push(`⚠️ Requiere ${t.cantidad_pionetas ? `${t.cantidad_pionetas} ` : ''}pionetas`);

    if (t.solicitante_nombre || t.aprobador_nombre) lines.push('');
    if (t.solicitante_nombre) lines.push(`Solicitó: ${t.solicitante_nombre}`);
    if (t.aprobador_nombre) lines.push(`Aprobó: ${t.aprobador_nombre}`);

    if (enlace) lines.push('', enlace);

    return lines.join('\n');
}
