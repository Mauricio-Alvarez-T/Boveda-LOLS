/**
 * Estado de la asistencia de hoy por obra para el detalle de Asistencia del Inicio (total / guardadas /
 * sinGuardar / finDeSemana). Pura y sin DOM para poder testearla. La frase de la tarjeta verde del
 * 2026-10-16 (título + detalle) se quitó el 2026-12-02: nadie la mostraba desde el 2026-10-20.
 *
 * Cuenta TODAS las obras activas que lista el backend (`attendanceStatus`), igual que la Bandeja de antes.
 */

export interface EstadoObraHoy {
    nombre: string;
    guardada: boolean;
}

export interface ResumenDia {
    /** Obras activas con asistencia exigible hoy (las que lista el backend). */
    total: number;
    guardadas: number;
    /** Obras que aún no guardan la asistencia de hoy, en orden alfabético. */
    sinGuardar: string[];
    /** Sábado o domingo: la asistencia no se marca, así que no se cobra como pendiente. */
    finDeSemana: boolean;
}

/** `diaSemana` = `Date#getDay()` de hoy: 0 = domingo, 6 = sábado. */
export function resumenDelDia(estado: Record<string, EstadoObraHoy>, diaSemana: number): ResumenDia {
    const obras = Object.values(estado);
    return {
        total: obras.length,
        guardadas: obras.filter(o => o.guardada).length,
        sinGuardar: obras
            .filter(o => !o.guardada)
            .map(o => o.nombre.trim())
            .sort((a, b) => a.localeCompare(b, 'es')),
        finDeSemana: diaSemana === 0 || diaSemana === 6,
    };
}

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «Viernes 16 de octubre» (fecha local del equipo, sin depender del locale del navegador). */
export function fechaDelDia(d: Date): string {
    return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
}
