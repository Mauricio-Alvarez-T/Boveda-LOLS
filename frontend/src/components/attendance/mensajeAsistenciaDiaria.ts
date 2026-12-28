import type { Trabajador, Asistencia, EstadoAsistencia } from '../../types/entities';

/**
 * Texto del WhatsApp de la asistencia diaria: obra y fecha, totales en una línea y SOLO quienes faltaron. Los cargos
 * de los presentes van en el Excel. Función pura (sin red): el hook `useAttendanceExport` trae los períodos y alertas.
 */
export interface PeriodoAusencia { trabajador_id: number; estado_id: number; fecha_inicio: string; fecha_fin: string }
export interface AlertaFaltas { nombres: string; apellido_paterno: string; fechas?: string[]; alertas?: unknown[] }

interface DatosMensaje {
    obra: string;
    /** YYYY-MM-DD */
    fecha: string;
    workers: Pick<Trabajador, 'id' | 'nombres' | 'apellido_paterno'>[];
    attendance: Record<number, Partial<Asistencia>>;
    estados: Pick<EstadoAsistencia, 'id' | 'codigo' | 'es_presente'>[];
    periodos?: PeriodoAusencia[];
    alertas?: AlertaFaltas[];
}

// Orden de los totales. Un código que no esté aquí igual sale, al final: la suma tiene que cuadrar con el Total.
const ORDEN_CODIGOS = ['A', 'F', 'JI', 'TO', 'V', 'LM', 'AL', 'FJ', 'NAC', 'DF', 'MT', 'PSG'];
// Estados que se piden por rango de fechas: sin período registrado se muestra «1 día» con la fecha del reporte.
const CODIGOS_CON_PERIODO = ['V', 'LM', 'AL', 'DF', 'NAC', 'MT', 'PSG'];

const conBarras = (iso: string) => iso.split('T')[0].split('-').reverse().join('/');

function textoDias(inicio: string, fin: string): string {
    const desde = inicio.split('T')[0];
    const hasta = fin.split('T')[0];
    const dias = Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000) + 1;
    return dias === 1 ? ` 1 día: ${conBarras(desde)}` : ` ${dias} días: ${conBarras(desde)} → ${conBarras(hasta)}`;
}

export function mensajeAsistenciaDiaria({ obra, fecha, workers, attendance, estados, periodos = [], alertas = [] }: DatosMensaje): string {
    const estadoDe = (id: number) => estados.find(e => e.id === attendance[id]?.estado_id);

    const cuenta: Record<string, number> = {};
    let sinEstado = 0;
    workers.forEach(w => {
        const est = estadoDe(w.id);
        if (!est) { sinEstado++; return; }
        // AT (atraso, código viejo) se cuenta como JI.
        const codigo = est.codigo === 'AT' ? 'JI' : est.codigo;
        cuenta[codigo] = (cuenta[codigo] ?? 0) + 1;
    });
    const otros = Object.keys(cuenta).filter(c => !ORDEN_CODIGOS.includes(c)).sort();
    const totales = [...ORDEN_CODIGOS, ...otros].filter(c => cuenta[c]).map(c => `${c} ${cuenta[c]}`);

    const bloques = [
        `*Asistencia ${obra}*\n${fecha.split('-').reverse().join('-')}`,
        [`Total ${workers.length}`, ...totales].join(' · '),
    ];

    const ausentes = workers.flatMap(w => {
        const est = estadoDe(w.id);
        return est && !est.es_presente ? [{ w, est }] : [];
    });
    if (ausentes.length > 0) {
        const lineas = ausentes.map(({ w, est }) => {
            const periodo = periodos.find(p => p.trabajador_id === w.id && p.estado_id === est.id);
            const dias = periodo ? textoDias(String(periodo.fecha_inicio), String(periodo.fecha_fin))
                : CODIGOS_CON_PERIODO.includes(est.codigo) ? textoDias(fecha, fecha) : '';
            return `- ${w.apellido_paterno} ${w.nombres} (${est.codigo})${dias}`;
        });
        bloques.push(`*Ausencias (${ausentes.length})*\n${lineas.join('\n')}`);
    } else if (workers.length > 0 && sinEstado === 0) {
        bloques.push('*Sin ausencias*');
    }

    // Faltas reiteradas (posible causal Art. 160 N°3): hay que verificar la asistencia de estas personas.
    const reiteradas = alertas.filter(a => (a.alertas?.length || 0) > 0);
    if (reiteradas.length > 0) {
        const lineas = reiteradas.map(a => `- ${a.apellido_paterno} ${a.nombres}: faltas el ${(a.fechas || []).map(conBarras).join(', ')}`);
        bloques.push(`⚠️ *VERIFICAR ASISTENCIA* (posibles faltas reiteradas)\n${lineas.join('\n')}`);
    }

    return bloques.join('\n\n');
}
