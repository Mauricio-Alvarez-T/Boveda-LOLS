import type { Trabajador, Asistencia, EstadoAsistencia } from '../../types/entities';

/**
 * Texto del WhatsApp de la asistencia diaria: totales por estado en una línea, quienes faltaron con nombre y fechas, y
 * cuántos asistieron por cargo. Primero lo que hay que revisar: WhatsApp corta los mensajes largos con «Leer más».
 * Función pura (sin red): el hook `useAttendanceExport` trae los períodos y alertas.
 */
export interface PeriodoAusencia { trabajador_id: number; estado_id: number; fecha_inicio: string; fecha_fin: string }
export interface AlertaFaltas { nombres: string; apellido_paterno: string; fechas?: string[]; alertas?: unknown[] }

interface DatosMensaje {
    obra: string;
    /** YYYY-MM-DD */
    fecha: string;
    workers: Pick<Trabajador, 'id' | 'nombres' | 'apellido_paterno' | 'cargo_nombre' | 'categoria_reporte'>[];
    attendance: Record<number, Partial<Asistencia>>;
    estados: Pick<EstadoAsistencia, 'id' | 'codigo' | 'es_presente'>[];
    periodos?: PeriodoAusencia[];
    alertas?: AlertaFaltas[];
}

// Los fijos salen siempre, aunque estén en 0; los demás solo con registros. Un código que no esté en ninguna lista igual
// sale, al final: la suma tiene que cuadrar con el Total.
const CODIGOS_FIJOS = ['A', 'F', 'JI', 'TO', 'V', 'LM'];
const CODIGOS_OPCIONALES = ['AL', 'FJ', 'NAC', 'DF', 'MT', 'PSG'];
const CATEGORIAS = [
    { clave: 'obra', nombre: 'Obra' },
    { clave: 'operaciones', nombre: 'Operaciones' },
    { clave: 'rotativo', nombre: 'Personal rotativo' },
];
// Estados que se piden por rango de fechas: sin período registrado se muestra «1 día» con la fecha del reporte.
const CODIGOS_CON_PERIODO = ['V', 'LM', 'AL', 'DF', 'NAC', 'MT', 'PSG'];

const conBarras = (iso: string) => iso.split('T')[0].split('-').reverse().join('/');

function textoDias(inicio: string, fin: string): string {
    const desde = inicio.split('T')[0];
    const hasta = fin.split('T')[0];
    const dias = Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000) + 1;
    return dias === 1 ? ` 1 día: ${conBarras(desde)}` : ` ${dias} días: ${conBarras(desde)} → ${conBarras(hasta)}`;
}

/** «4 JORNAL», una línea por cargo: los más numerosos primero y, a igual cantidad, por nombre. */
function lineasPorCargo(personas: { cargo_nombre?: string }[]): string {
    const cuenta = new Map<string, number>();
    personas.forEach(p => {
        const cargo = (p.cargo_nombre || '').replace(/\s+/g, ' ').trim() || 'Sin cargo';
        cuenta.set(cargo, (cuenta.get(cargo) ?? 0) + 1);
    });
    return [...cuenta]
        .sort(([a, n], [b, m]) => m - n || a.localeCompare(b, 'es'))
        .map(([cargo, n]) => `${n} ${cargo}`)
        .join('\n');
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
    const otros = Object.keys(cuenta).filter(c => !CODIGOS_FIJOS.includes(c) && !CODIGOS_OPCIONALES.includes(c)).sort();
    const totales = [...CODIGOS_FIJOS, ...[...CODIGOS_OPCIONALES, ...otros].filter(c => cuenta[c])].map(c => `${c} ${cuenta[c] ?? 0}`);

    const bloques = [
        `*Asistencia ${obra}*\n${fecha.split('-').reverse().join('-')}`,
        `*Total ${workers.length}*\n${totales.join(' · ')}`,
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
        bloques.push(`*Ausencias y movimientos (${ausentes.length})*\n${lineas.join('\n')}`);
    } else if (workers.length > 0 && sinEstado === 0) {
        bloques.push('*Sin ausencias*');
    }

    // Faltas reiteradas (posible causal Art. 160 N°3): hay que verificar la asistencia de estas personas.
    const reiteradas = alertas.filter(a => (a.alertas?.length || 0) > 0);
    if (reiteradas.length > 0) {
        const lineas = reiteradas.map(a => `- ${a.apellido_paterno} ${a.nombres}: faltas el ${(a.fechas || []).map(conBarras).join(', ')}`);
        bloques.push(`⚠️ *VERIFICAR ASISTENCIA* (posibles faltas reiteradas)\n${lineas.join('\n')}`);
    }

    const presentes = workers.filter(w => estadoDe(w.id)?.es_presente);
    if (presentes.length > 0) {
        const grupos = CATEGORIAS
            .map(c => ({ ...c, personas: presentes.filter(w => (w.categoria_reporte || 'obra') === c.clave) }))
            .filter(g => g.personas.length > 0);
        // Con un solo grupo de obra sobra el subtítulo: es lo normal.
        const conSubtitulo = grupos.length > 1 || grupos[0]?.clave !== 'obra';
        const detalle = grupos.map(g =>
            `${conSubtitulo ? `_${g.nombre} (${g.personas.length})_\n` : ''}${lineasPorCargo(g.personas)}`);
        bloques.push(`*Asistieron (${presentes.length})*\n${detalle.join('\n\n')}`);
    }

    return bloques.join('\n\n');
}
