/**
 * Saldo de vacaciones (mig 164, docs/reglas/rrhh-trabajadores.md § Vacaciones): tipos de la API, formato
 * y lectura/plantilla del Excel de carga masiva. El cálculo vive en el backend (utils/vacacionesCalculos).
 */
import { aNumero } from '../costos/excelPresupuesto';

export interface SaldoVacaciones {
    ingreso: string;
    inicio_conteo: string;
    saldo_inicial: { fecha: string; dias: number } | null;
    ganado: number;
    tomados: number;
    programados: number;
    ajustes: number;
    disponible: number;
    despues_programado: number;
    derecho_desde: string | null;
    acumula: boolean;
    sin_saldo_inicial: boolean;
}

export interface MovimientoVacaciones {
    id: number;
    tipo: 'saldo_inicial' | 'ajuste';
    fecha: string;
    dias: number;
    motivo: string | null;
    creado_en: string;
    creado_por_nombre: string | null;
    /** ¿Entra hoy al saldo? (un saldo inicial reemplazado o un ajuste anterior a él, no). */
    cuenta: boolean;
}

export interface SaldoTrabajadorApi {
    trabajador: { id: number; nombre: string; activo: boolean; ingreso: string | null; egreso: string | null };
    saldo: SaldoVacaciones | null;
    movimientos: MovimientoVacaciones[];
}

export interface SimulacionApi {
    habiles: number;
    corridos: number;
    nuevos: number;
    saldo: SaldoVacaciones | null;
    queda: number | null;
}

export interface ProporcionalApi {
    fecha: string;
    dias_habiles: number;
    dias_corridos: number;
    monto: number | null;
    base: 'sueldo_base';
    sin_sueldo: boolean;
}

export interface PersonaPendiente {
    id: number;
    nombre: string;
    rut: string;
    cargo: string | null;
    obra: string | null;
    ingreso: string;
    disponible: number;
    programados: number;
}

export interface PendientesApi {
    tope: number;
    acumulan: PersonaPendiente[];
    sin_saldo: PersonaPendiente[];
}

export interface FilaPlantilla {
    id: number;
    rut: string;
    nombre: string;
    ingreso: string | null;
    obra: string | null;
    saldo_inicial: { fecha: string; dias: number } | null;
}

/** «12,5» (máximo 2 decimales, coma chilena, sin ceros de sobra). */
export function fmtNumDias(n: number): string {
    const r = Math.round(n * 100) / 100;
    return r.toLocaleString('es-CL', { maximumFractionDigits: 2 });
}

/** «12,5 días» · «1 día» · «−2 días». */
export function fmtDias(n: number): string {
    const txt = fmtNumDias(n).replace('-', '−');
    return `${txt} ${Math.abs(n) === 1 ? 'día' : 'días'}`;
}

/** Concepto de la línea del finiquito (se reconoce para no pisar lo que RRHH escribió). */
export const PREFIJO_FERIADO = 'Feriado proporcional';
export function conceptoFeriado(p: Pick<ProporcionalApi, 'dias_habiles' | 'dias_corridos'>): string {
    return `${PREFIJO_FERIADO} (${fmtNumDias(p.dias_habiles)} días hábiles = ${fmtNumDias(p.dias_corridos)} corridos, sobre sueldo base)`;
}

const RE_LINEA_FERIADO = /^Feriado proporcional \([\d.,]+ días hábiles = [\d.,]+ corridos, sobre sueldo base\)$/;

/**
 * Pone (o actualiza) la línea sugerida de feriado proporcional en los haberes del finiquito. Solo pisa
 * una línea que siga con el texto generado por Bóveda: si RRHH cambió el concepto, se respeta. Sin días
 * no agrega nada; con 10 líneas (el máximo) tampoco.
 */
export function aplicarLineaFeriado<T extends { concepto: string; monto: number }>(haberes: T[], p: ProporcionalApi | null, max = 10): T[] {
    if (!p || !(p.dias_habiles > 0)) return haberes;
    const linea = { concepto: conceptoFeriado(p), monto: p.monto ?? 0 } as T;
    const i = haberes.findIndex(l => RE_LINEA_FERIADO.test(l.concepto));
    if (i >= 0) return haberes.map((l, k) => (k === i ? { ...l, ...linea } : l));
    if (haberes.some(l => l.concepto.startsWith(PREFIJO_FERIADO))) return haberes; // RRHH ya escribió la suya
    if (haberes.length >= max) return haberes;
    return [...haberes, linea];
}

/** Texto de la simulación del período V: «Usa 5 días hábiles (de 7 corridos) · le quedan 8,75». */
export function textoSimulacion(s: SimulacionApi): string {
    const usa = `Usa ${s.habiles} ${s.habiles === 1 ? 'día hábil' : 'días hábiles'} (de ${s.corridos} corridos)`;
    const ya = s.nuevos < s.habiles ? ` · ${s.habiles - s.nuevos} ya estaban como vacaciones` : '';
    return s.queda === null ? `${usa}${ya}` : `${usa}${ya} · le quedan ${fmtDias(s.queda)}`;
}

// ── Excel de carga masiva ──────────────────────────────────────────────────────────────────────────

export interface FilaSaldo { fila: number; rut: string; dias: number }
export interface LecturaSaldos { filas: FilaSaldo[]; problemas: { fila: number; rut: string; error: string }[]; vacias: number }

const normalizar = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
export const normalizarRut = (r: unknown) => String(r ?? '').replace(/[.\s-]/g, '').toUpperCase();

/**
 * Interpreta la hoja (filas como arreglos de valores): busca el encabezado con «RUT» y una columna de
 * saldo («saldo» o «días»). Las filas con RUT pero sin saldo se ignoran (el trabajador queda como está).
 */
export function interpretarSaldos(filas: unknown[][]): LecturaSaldos {
    let filaEnc = -1;
    let colRut = -1;
    let colDias = -1;
    for (let i = 0; i < Math.min(20, filas.length) && filaEnc < 0; i++) {
        const enc = filas[i].map(normalizar);
        const r = enc.findIndex(t => t === 'rut');
        // «Saldo al corte» manda; la columna informativa «Saldo ya cargado» de la plantilla nunca se lee.
        const alCorte = enc.findIndex(t => t.startsWith('saldo al corte'));
        const d = alCorte >= 0 ? alCorte
            : enc.findIndex(t => (t.startsWith('saldo') && !t.includes('cargado')) || t.startsWith('dias'));
        if (r >= 0 && d >= 0) { filaEnc = i; colRut = r; colDias = d; }
    }
    if (filaEnc < 0) throw new Error('No encontré las columnas «RUT» y «Saldo al corte». Usa la plantilla.');
    const res: LecturaSaldos = { filas: [], problemas: [], vacias: 0 };
    const vistos = new Set<string>();
    filas.slice(filaEnc + 1).forEach((f, k) => {
        const fila = filaEnc + k + 2; // número de fila de Excel (1-indexado + encabezado)
        const rut = String(f[colRut] ?? '').trim();
        const bruto = f[colDias];
        if (!rut) return;
        if (bruto === null || bruto === undefined || String(bruto).trim() === '') { res.vacias += 1; return; }
        const dias = typeof bruto === 'number' ? bruto : aNumero(bruto);
        const clave = normalizarRut(rut);
        if (dias === null || !Number.isFinite(dias)) { res.problemas.push({ fila, rut, error: 'El saldo no es un número' }); return; }
        if (dias < -60 || dias > 200) { res.problemas.push({ fila, rut, error: 'Saldo fuera de rango (−60 a 200)' }); return; }
        if (vistos.has(clave)) { res.problemas.push({ fila, rut, error: 'RUT repetido en el archivo' }); return; }
        vistos.add(clave);
        res.filas.push({ fila, rut, dias: Math.round(dias * 100) / 100 });
    });
    return res;
}

function valorCelda(c: unknown): unknown {
    if (c === null || c === undefined) return null;
    if (typeof c === 'object') {
        const o = c as { result?: unknown; richText?: { text: string }[]; text?: string };
        if ('result' in o) return o.result ?? null;
        if (Array.isArray(o.richText)) return o.richText.map(r => r.text).join('');
        if (typeof o.text === 'string') return o.text;
    }
    return c;
}

export async function leerSaldosExcel(archivo: File): Promise<LecturaSaldos> {
    const ExcelJS = (await import('exceljs')).default;
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(await archivo.arrayBuffer());
    const hoja = libro.worksheets.find(h => h.rowCount > 0);
    if (!hoja) throw new Error('El archivo no tiene hojas con datos.');
    const filas: unknown[][] = [];
    hoja.eachRow({ includeEmpty: false }, fila => {
        filas.push((fila.values as unknown[]).slice(1).map(valorCelda));
    });
    return interpretarSaldos(filas);
}

/** Plantilla con los activos: RUT, nombre, obra, ingreso, saldo cargado (si hay) y la columna a llenar. */
export async function descargarPlantillaSaldos(lista: FilaPlantilla[]): Promise<void> {
    const ExcelJS = (await import('exceljs')).default;
    const { saveAs } = await import('file-saver');
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet('Saldos');
    hoja.columns = [
        { header: 'RUT', key: 'rut', width: 14 },
        { header: 'Nombre', key: 'nombre', width: 34 },
        { header: 'Obra', key: 'obra', width: 24 },
        { header: 'Ingreso', key: 'ingreso', width: 12 },
        { header: 'Saldo ya cargado', key: 'previo', width: 18 },
        { header: 'Saldo al corte (días hábiles)', key: 'saldo', width: 28 },
    ];
    for (const p of lista) {
        hoja.addRow({
            rut: p.rut, nombre: p.nombre, obra: p.obra ?? '', ingreso: p.ingreso ?? '',
            previo: p.saldo_inicial ? `${fmtNumDias(p.saldo_inicial.dias)} al ${p.saldo_inicial.fecha}` : '',
            saldo: null,
        });
    }
    hoja.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    hoja.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF029E4D' } };
    hoja.getColumn('saldo').numFmt = '0.00';
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
    const buf = await libro.xlsx.writeBuffer();
    saveAs(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'saldos-vacaciones.xlsx');
}
