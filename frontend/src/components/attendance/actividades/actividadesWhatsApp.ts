import type { ActividadSugeridaDetalle, ActividadSugeridaTrabajador } from '../../../types/actividadesSugeridas';
import { flagOn, flagOff } from '../../../utils/flags';
import { fmtSemana } from '../../../utils/semanas';

/**
 * Builders de los mensajes WhatsApp de la "Lista de trabajadores en actividades
 * sugeridas". Funciones PURAS (sin efectos): el envío lo hace utils/whatsappShare.ts.
 *
 * Reglas:
 *   - Jefatura 2026-09-21: sin referencia a un día; la cabecera lleva la SEMANA
 *     ("Semana lun 21/09 – vie 25/09").
 *   - Jefatura 2026-08-17: en la lista, la actividad de cada rubro va DEBAJO de su
 *     grupo; la observación global al final; sin horas.
 *   - 2026-12-28: el de asistencia nombra solo a quienes NO fueron.
 *   - *bold*, _italic_, viñetas con "-", footer "_Generado con Bóveda LOLS_",
 *     sin emojis (encoding entre dispositivos).
 */

export const TITULO_LISTA = 'Lista de trabajadores en actividades sugeridas';

function agruparPorCargo<T extends { cargo_nombre: string | null; cargo_id: number | null }>(
    items: T[]
): Array<{ cargo: string; items: T[] }> {
    const map: Record<string, T[]> = {};
    items.forEach(it => {
        const c = it.cargo_nombre || 'Sin Cargo';
        (map[c] = map[c] || []).push(it);
    });
    return Object.keys(map)
        .sort((a, b) => a.localeCompare(b, 'es'))
        .map(cargo => ({ cargo, items: map[cargo] }));
}

/** Actividad del cargo: lookup en observaciones_por_cargo por el cargo_id del grupo. */
function actividadDelCargo(
    obs: Record<string, string> | null | undefined,
    items: Array<{ cargo_id: number | null }>
): string | null {
    const cargoId = items[0]?.cargo_id ?? null;
    if (cargoId === null || !obs) return null;
    return obs[String(cargoId)] || null;
}

const nombreLinea = (w: { apellido_paterno: string; apellido_materno: string | null; nombres: string }) =>
    `- ${w.apellido_paterno}${w.apellido_materno ? ` ${w.apellido_materno}` : ''} ${w.nombres}`;

/**
 * Mensaje de la LISTA (se envía al armarla).
 *
 *   Buenos días
 *   *Lista de trabajadores en actividades sugeridas*
 *   Semana lun 21/09 – vie 25/09 — Obra X
 *
 *   Total: N
 *
 *   *Cargo A* (3)
 *   _Actividad: lo que escribió quien armó la lista para ese cargo_
 *   - Apellido Nombre
 *
 *   Observación global (si hay)
 *
 *   Saludos cordiales
 *   _Generado con Bóveda LOLS_
 */
export function buildListaMessage(s: ActividadSugeridaDetalle): string {
    const obs = s.observaciones_por_cargo || {};
    const lines: string[] = [];
    lines.push('Buenos días');
    lines.push(`*${TITULO_LISTA}*`);
    lines.push(`${fmtSemana(s.semana)} — Obra ${s.obra_nombre}`);
    lines.push('');
    lines.push(`Total: ${s.trabajadores.length}`);
    lines.push('');

    agruparPorCargo(s.trabajadores).forEach(({ cargo, items }) => {
        lines.push(`*${cargo}* (${items.length})`);
        const actividad = actividadDelCargo(obs, items);
        if (actividad) lines.push(`_Actividad: ${actividad}_`);
        items.forEach(w => lines.push(nombreLinea(w)));
        lines.push('');
    });

    if (s.observaciones_globales) {
        lines.push(s.observaciones_globales);
        lines.push('');
    }

    lines.push('Saludos cordiales');
    lines.push('');
    lines.push('_Generado con Bóveda LOLS_');
    return lines.join('\n');
}

/**
 * Mensaje de ASISTENCIA (al cerrar la lista).
 *
 * Nombra SOLO a quienes no fueron (2026-12-28): a los demás se les paga
 * todo y el mensaje quedaba muy largo. El detalle de los que sí asistieron está
 * en el Excel del informe.
 *
 *   *Asistencia a actividades sugeridas*
 *   Obra X — Semana lun 21/09 – vie 25/09
 *
 *   Asistieron: N/M
 *
 *   *No asistieron:* N          (o "No faltó nadie." si asistieron todos)
 *   - Apellido Nombre _observación_
 *
 *   *Sin registrar:* N          (solo si a alguien no se le marcó ni sí ni no)
 *   - Apellido Nombre
 *
 *   Observación global (si hay)
 *
 *   _Generado con Bóveda LOLS_
 */
export function buildAsistenciaMessage(s: ActividadSugeridaDetalle): string {
    const total = s.trabajadores.length;
    const asistieron = s.trabajadores.filter(w => flagOn(w.asistio));
    const noAsistieron = s.trabajadores.filter(w => flagOff(w.asistio));
    // asistio null = nadie lo marcó: no es una ausencia, va aparte.
    const sinRegistrar = s.trabajadores.filter(w => !flagOn(w.asistio) && !flagOff(w.asistio));

    const lines: string[] = [];
    lines.push('*Asistencia a actividades sugeridas*');
    lines.push(`Obra ${s.obra_nombre} — ${fmtSemana(s.semana)}`);
    lines.push('');
    lines.push(`Asistieron: ${asistieron.length}/${total}`);
    lines.push('');

    const seccion = (titulo: string, items: ActividadSugeridaTrabajador[]) => {
        if (items.length === 0) return;
        lines.push(`*${titulo}:* ${items.length}`);
        items.forEach(w => lines.push(nombreLinea(w) + (w.observacion ? ` _${w.observacion}_` : '')));
        lines.push('');
    };
    seccion('No asistieron', noAsistieron);
    seccion('Sin registrar', sinRegistrar);

    if (total > 0 && asistieron.length === total) {
        lines.push('No faltó nadie.');
        lines.push('');
    }

    if (s.observaciones_globales) {
        lines.push(s.observaciones_globales);
        lines.push('');
    }

    lines.push('_Generado con Bóveda LOLS_');
    return lines.join('\n');
}
