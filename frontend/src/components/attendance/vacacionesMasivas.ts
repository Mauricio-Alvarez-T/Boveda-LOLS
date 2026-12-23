/** Vacaciones masivas (mig 175): lo que responde `POST /asistencias/periodos/vacaciones-masivas/revisar` y sus textos. */
import { fmtDias } from '../vacaciones/vacaciones';

export interface RevisionVacaciones {
    trabajador_id: number;
    /** Por qué no se le puede poner (ya tiene un período, finiquito…), o null. */
    bloqueo: string | null;
    habiles: number;
    queda: number | null;
    sin_saldo_inicial: boolean;
    dias_marcados: number;
}

export interface OmitidoVacaciones { trabajador_id: number; nombre: string; motivo: string }

/** El servidor recibe hasta 50 por vez: se manda de a tandas para que ninguna demore. */
export const TANDA = 25;
export const enTandas = <T,>(lista: T[], n = TANDA): T[][] =>
    Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, (i + 1) * n));

export type Tono = 'neutro' | 'aviso';

/** Lo que se lee a la derecha de cada trabajador que sí se puede marcar. */
export function notasDe(r: RevisionVacaciones): { texto: string; tono: Tono }[] {
    const notas: { texto: string; tono: Tono }[] = [];
    if (r.queda !== null) {
        notas.push(r.sin_saldo_inicial
            ? { texto: 'Saldo sin cargar', tono: 'neutro' }
            : { texto: r.queda < 0 ? `Queda debiendo ${fmtDias(-r.queda)}` : `Le quedan ${fmtDias(r.queda)}`, tono: r.queda < 0 ? 'aviso' : 'neutro' });
    }
    if (r.dias_marcados > 0) {
        notas.push({ texto: r.dias_marcados === 1 ? '1 día con asistencia guardada pasa a vacaciones' : `${r.dias_marcados} días con asistencia guardada pasan a vacaciones`, tono: 'aviso' });
    }
    return notas;
}
