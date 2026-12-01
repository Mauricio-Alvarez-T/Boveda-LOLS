/**
 * Filtros de la grilla de Trabajadores (Gestiones): UNA tabla con cada filtro, su parámetro en la URL de la
 * página y su parámetro en la API. De ella salen leer la URL, limpiar, contar, armar la consulta y decidir
 * qué viaja al Excel — antes cada filtro estaba escrito a mano en cada uno de esos sitios.
 *
 * El texto del buscador NO es un filtro de esta tabla: se filtra en el cliente y tiene su propio estado
 * (ver useConsultasFilters), para que teclear no recomponga nada de esto.
 */
import { totalActivos, type ValoresFiltros } from './filtrosPanel';

/** Los del panel (ValoresFiltros) más los que solo se encienden con atajos o deep-links. */
export interface FiltrosGrilla extends ValoresFiltros {
    /** «Cumplen 10 meses de contrato» en un mes objetivo (YYYY-MM). */
    aniversario10m: string;
    noRecontratar: boolean;
    /** Reingreso (mig 152): reactivados con el flujo viejo que conservan el ingreso del primer período. */
    reingresoSinFecha: boolean;
    finiquito: string;
    soloPrueba: boolean;
}

interface Campo {
    clave: keyof FiltrosGrilla;
    /** Parámetro en la URL de la página (/consultas?…): deep-links del Inicio, la portada y el Análisis. */
    url: string;
    /** Parámetro de GET /fiscalizacion/trabajadores-avanzado. */
    api: string;
    booleano?: true;
    /** Valor sin filtrar, si no es vacío. */
    defecto?: string;
}

/** El orden es el de la consulta a la API y el de PARAMS_GRILLA: no reordenar sin motivo. */
export const CAMPOS: readonly Campo[] = [
    { clave: 'obra', url: 'obra_id', api: 'obra_id' },
    { clave: 'empresa', url: 'empresa_id', api: 'empresa_id' },
    { clave: 'cargo', url: 'cargo_id', api: 'cargo_id' },
    { clave: 'categoria', url: 'categoria', api: 'categoria_reporte' },
    { clave: 'activo', url: 'activo', api: 'activo', defecto: 'true' },   // `activo=` (vacío) = todos
    { clave: 'completitud', url: 'completitud', api: 'completitud' },
    { clave: 'ausentes', url: 'ausentes', api: 'ausentes', booleano: true },
    { clave: 'aniversario10m', url: 'aniversario10m', api: 'aniversario10m' },
    { clave: 'ingresoDesde', url: 'ingreso_desde', api: 'fecha_ingreso_desde' },
    { clave: 'ingresoHasta', url: 'ingreso_hasta', api: 'fecha_ingreso_hasta' },
    // Qué dato bloquea una gestión: 'contrato', 'pago' o 'tallas'.
    { clave: 'faltaDato', url: 'falta_dato', api: 'falta_dato' },
    // A quién le falta UN documento obligatorio concreto (id del tipo).
    { clave: 'docTipoFalta', url: 'doc_tipo_falta', api: 'doc_tipo_falta' },
    // 'vencido' | '30' | '60' | '90'. Distinto de completitud: «¿está el papel?» y «¿sirve el papel?».
    { clave: 'docVigencia', url: 'doc_vigencia', api: 'doc_vigencia' },
    { clave: 'salidaDesde', url: 'salida_desde', api: 'fecha_desvinc_desde' },
    { clave: 'salidaHasta', url: 'salida_hasta', api: 'fecha_desvinc_hasta' },
    { clave: 'noRecontratar', url: 'no_recontratar', api: 'no_recontratar', booleano: true },
    { clave: 'reingresoSinFecha', url: 'reingreso_sin_fecha', api: 'reingreso_sin_fecha', booleano: true },
    { clave: 'finiquito', url: 'finiquito', api: 'finiquito' },
    { clave: 'soloPrueba', url: 'solo_prueba', api: 'solo_prueba', booleano: true },
];

/** Query params de la página que pertenecen a la grilla (`q` = texto del buscador). */
export const PARAMS_URL: readonly string[] = ['q', ...CAMPOS.map(c => c.url)];

/**
 * Lee los filtros de un origen de parámetros con nombres de URL (la barra de direcciones o un salto interno).
 * Lo que no venga queda sin filtrar; la obra que no venga, en `obraPorDefecto`.
 */
export function leerFiltros(leer: (param: string) => string | null | undefined, obraPorDefecto = ''): FiltrosGrilla {
    const f: Record<string, string | boolean> = {};
    for (const c of CAMPOS) {
        const v = leer(c.url);
        f[c.clave] = c.booleano ? v === 'true' : v ?? (c.clave === 'obra' ? obraPorDefecto : c.defecto ?? '');
    }
    return f as unknown as FiltrosGrilla;
}

/** Sin filtros: solo activos, en la obra del selector global si hay una. */
export const filtrosLimpios = (obraContexto = ''): FiltrosGrilla => leerFiltros(() => null, obraContexto);

/** Aplica cambios. Devuelve EL MISMO objeto si nada cambia: su identidad es la que dispara la búsqueda. */
export function conCambios(f: FiltrosGrilla, cambios: Partial<FiltrosGrilla>): FiltrosGrilla {
    const claves = Object.keys(cambios) as (keyof FiltrosGrilla)[];
    return claves.some(k => cambios[k] !== f[k]) ? { ...f, ...cambios } : f;
}

/**
 * Query de GET /fiscalizacion/trabajadores-avanzado. Siempre incluye las fichas de prueba (Gestiones las
 * administra; se ven con badge). El backend IGNORA page/limit —no pagina, devuelve el set completo—; se
 * mandan igual que siempre.
 */
export function queryApi(f: FiltrosGrilla): string {
    const p = new URLSearchParams();
    for (const c of CAMPOS) {
        const v = f[c.clave];
        if (v) p.append(c.api, v === true ? 'true' : v);
    }
    p.append('incluir_prueba', 'true');
    p.append('page', '1');
    p.append('limit', '50');
    return p.toString();
}

/** Los atajos y deep-links que no tienen control en el panel (el panel cuenta los suyos en filtrosPanel.ts). */
const FUERA_DEL_PANEL = ['aniversario10m', 'noRecontratar', 'reingresoSinFecha', 'finiquito', 'soloPrueba'] as const;

/**
 * Cuántos filtros hay puestos (el número del botón Filtros). El texto del buscador cuenta como uno, un rango
 * de fechas también, y la obra del selector global no cuenta: no la eligió el usuario acá.
 */
export function contarActivos(f: FiltrosGrilla, busqueda: string, obraContexto = ''): number {
    return totalActivos(f, { obraContexto })
        + (busqueda ? 1 : 0)
        + FUERA_DEL_PANEL.filter(k => !!f[k]).length;
}

/** Lo único que entiende el Excel de asistencia (y el correo que lo adjunta): con nombres de la API. */
export function filtrosExcel(f: FiltrosGrilla) {
    return { obra_id: f.obra, empresa_id: f.empresa, cargo_id: f.cargo, categoria_reporte: f.categoria, activo: f.activo };
}
const EN_EXCEL: readonly string[] = ['obra', 'empresa', 'cargo', 'categoria', 'activo'];

/**
 * ¿Hay algo puesto que el Excel no sabe filtrar (el texto o cualquier otro filtro)? Entonces se le mandan los
 * ids que se ven en pantalla, para que el archivo coincida con la lista.
 */
export function excelPideIds(f: FiltrosGrilla, busqueda: string): boolean {
    return !!busqueda || CAMPOS.some(c => !EN_EXCEL.includes(c.clave) && !!f[c.clave]);
}
