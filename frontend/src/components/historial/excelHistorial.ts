/**
 * Excel del Historial (2026-12-16): las mismas palabras que la pantalla —«Descargó», el nombre de la
 * persona o documento, el módulo legible y el resumen traducido— en vez del CSV crudo de antes (UPDATE,
 * slugs, «Eliminado recurso ID: 7»). Los textos salen de utils/historialRegistro.ts: una sola fuente.
 *
 * `filasExcelHistorial` y `construirLibroHistorial` son puras (test en node). Se importa perezoso desde la
 * pantalla: exceljs pesa ~900 kB y solo se usa al exportar.
 */
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { format } from 'date-fns';
import { normalizeLogDetail, getModuloLabel } from '../../utils/logNormalizer';
import { describirAccion, resumenRegistro, etiquetaTipoEntidad } from '../../utils/historialRegistro';
import type { LogHistorial } from './tipos';

const PIZARRA = 'FF1E293B';
const VERDE_LOLS = 'FF029E4D';
const BORDE = 'FFE2E8F0';
const GRIS_TEXTO = 'FF64748B';
const BLANCO = 'FFFFFFFF';

const fuente = (extra: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: 'Segoe UI', size: 10, ...extra });

export interface FilaExcelHistorial {
    fecha: string;
    hora: string;
    quien: string;
    accion: string;
    sobre: string;
    tipo: string;
    modulo: string;
    resumen: string;
    registro: number;
}

/** Cada registro en las palabras de la pantalla. Fecha y hora LOCALES (el CSV de antes iba en UTC). */
export const filasExcelHistorial = (logs: LogHistorial[]): FilaExcelHistorial[] => logs.map(log => {
    const parsed = normalizeLogDetail(log.detalle);
    const d = new Date(log.created_at);
    const valida = !Number.isNaN(d.getTime());
    return {
        fecha: valida ? format(d, 'dd/MM/yyyy') : '',
        hora: valida ? format(d, 'HH:mm') : '',
        quien: log.usuario_nombre || 'Sistema',
        accion: describirAccion(log, parsed).verbo,
        sobre: log.entidad_label || '',
        tipo: log.entidad_label ? etiquetaTipoEntidad(log.entidad_tipo) : '',
        modulo: getModuloLabel(log.modulo),
        resumen: resumenRegistro(log, parsed),
        registro: log.id,
    };
});

const COLUMNAS: { titulo: string; clave: keyof FilaExcelHistorial; ancho: number }[] = [
    { titulo: 'Fecha', clave: 'fecha', ancho: 12 },
    { titulo: 'Hora', clave: 'hora', ancho: 8 },
    { titulo: 'Quién', clave: 'quien', ancho: 26 },
    { titulo: 'Acción', clave: 'accion', ancho: 22 },
    { titulo: 'Sobre qué', clave: 'sobre', ancho: 36 },
    { titulo: 'Tipo', clave: 'tipo', ancho: 18 },
    { titulo: 'Módulo', clave: 'modulo', ancho: 20 },
    { titulo: 'Resumen', clave: 'resumen', ancho: 60 },
    { titulo: 'Registro N°', clave: 'registro', ancho: 12 },
];

export interface OpcionesLibroHistorial {
    /** Qué se exportó, en palabras: «Últimos 7 días · Persona: Juan Pérez». */
    subtitulo: string;
    /** Se cortó en `limite` filas (las más recientes). */
    truncado?: boolean;
    limite?: number;
}

export function construirLibroHistorial(filas: FilaExcelHistorial[], opts: OpcionesLibroHistorial): ExcelJS.Workbook {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Bóveda LOLS';
    const ws = wb.addWorksheet('Historial', { views: [{ state: 'frozen', ySplit: 4 }] });
    const ncol = COLUMNAS.length;

    ws.mergeCells(1, 1, 1, ncol);
    const titulo = ws.getCell(1, 1);
    titulo.value = 'Historial de actividad · Bóveda LOLS';
    titulo.font = fuente({ size: 16, bold: true, color: { argb: PIZARRA } });
    for (let c = 1; c <= ncol; c++) ws.getCell(1, c).border = { bottom: { style: 'thick', color: { argb: VERDE_LOLS } } };
    ws.getRow(1).height = 28;

    ws.mergeCells(2, 1, 2, ncol);
    const sub = ws.getCell(2, 1);
    const corte = opts.truncado && opts.limite ? ` · Solo los ${opts.limite.toLocaleString('es-CL')} más recientes: acota con filtros para ver el resto` : '';
    sub.value = `${opts.subtitulo} · ${filas.length.toLocaleString('es-CL')} registros · Generado el ${format(new Date(), 'dd/MM/yyyy HH:mm')}${corte}`;
    sub.font = fuente({ size: 9, italic: true, color: { argb: GRIS_TEXTO } });

    // Encabezado de tabla en verde con texto blanco, como las tablas de la Bóveda (diseno.md, regla 2).
    const cab = ws.getRow(4);
    COLUMNAS.forEach((col, i) => {
        const cell = cab.getCell(i + 1);
        cell.value = col.titulo;
        cell.font = fuente({ bold: true, color: { argb: BLANCO } });
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERDE_LOLS } };
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
        ws.getColumn(i + 1).width = col.ancho;
    });
    cab.height = 22;

    filas.forEach((fila, r) => {
        const row = ws.getRow(5 + r);
        COLUMNAS.forEach((col, c) => {
            const cell = row.getCell(c + 1);
            cell.value = fila[col.clave];
            cell.font = fuente();
            cell.alignment = { vertical: 'top', wrapText: col.clave === 'resumen' || col.clave === 'sobre' };
            cell.border = { bottom: { style: 'thin', color: { argb: BORDE } } };
        });
    });
    if (!filas.length) {
        ws.getCell(5, 1).value = 'Sin registros con estos filtros';
        ws.getCell(5, 1).font = fuente({ italic: true, color: { argb: GRIS_TEXTO } });
    }
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: ncol } };
    return wb;
}

export async function descargarExcelHistorial(logs: LogHistorial[], opts: OpcionesLibroHistorial): Promise<void> {
    const wb = construirLibroHistorial(filasExcelHistorial(logs), opts);
    const buffer = await wb.xlsx.writeBuffer();
    saveAs(
        new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        `Historial_${format(new Date(), 'yyyy-MM-dd')}.xlsx`,
    );
}
