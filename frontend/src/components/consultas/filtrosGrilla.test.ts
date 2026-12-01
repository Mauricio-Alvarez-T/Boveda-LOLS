import {
    CAMPOS, PARAMS_URL, leerFiltros, filtrosLimpios, conCambios, queryApi, contarActivos, filtrosExcel, excelPideIds,
    type FiltrosGrilla,
} from './filtrosGrilla';

const LIMPIO: FiltrosGrilla = {
    obra: '', empresa: '', cargo: '', categoria: '', activo: 'true', completitud: '', ausentes: false,
    aniversario10m: '', ingresoDesde: '', ingresoHasta: '', faltaDato: '', docTipoFalta: '', docVigencia: '',
    salidaDesde: '', salidaHasta: '', noRecontratar: false, reingresoSinFecha: false, finiquito: '', soloPrueba: false,
};

/** Todo puesto a la vez. */
const LLENO: FiltrosGrilla = {
    obra: '7', empresa: '2', cargo: '15', categoria: 'obra', activo: 'false', completitud: 'faltantes', ausentes: true,
    aniversario10m: '2026-12', ingresoDesde: '2026-11-01', ingresoHasta: '2026-11-30', faltaDato: 'pago',
    docTipoFalta: '4', docVigencia: 'vencido', salidaDesde: '2026-10-01', salidaHasta: '2026-10-31',
    noRecontratar: true, reingresoSinFecha: true, finiquito: 'pendiente', soloPrueba: true,
};

/** Un caso por filtro (solo ese puesto), más combinaciones de las que salen de atajos y deep-links. */
const CASOS: FiltrosGrilla[] = [
    LIMPIO, LLENO,
    ...(Object.keys(LLENO) as (keyof FiltrosGrilla)[]).map(k => ({ ...LIMPIO, [k]: LLENO[k] })),
    { ...LIMPIO, activo: '' },                                                     // «Todos los estados»
    { ...LIMPIO, obra: '7' },                                                      // la obra del selector global
    { ...LIMPIO, ingresoDesde: '2026-12-01' },                                     // rango con un solo extremo
    { ...LIMPIO, activo: 'false', finiquito: 'pendiente', salidaDesde: '2026-10-02', salidaHasta: '2026-12-01' },
    { ...LIMPIO, activo: '', noRecontratar: true },
];

// ── La versión anterior, copiada tal cual de los hooks (useConsultasData / useConsultasFilters /
//    Consultas.tsx al 2026-12-01), como referencia: la tabla tiene que dar exactamente lo mismo. ──
function consultaAnterior(f: FiltrosGrilla): string {
    const urlParams = new URLSearchParams();
    if (f.obra) urlParams.append('obra_id', f.obra);
    if (f.empresa) urlParams.append('empresa_id', f.empresa);
    if (f.cargo) urlParams.append('cargo_id', f.cargo);
    if (f.categoria) urlParams.append('categoria_reporte', f.categoria);
    if (f.activo) urlParams.append('activo', f.activo);
    if (f.completitud) urlParams.append('completitud', f.completitud);
    if (f.ausentes) urlParams.append('ausentes', 'true');
    if (f.aniversario10m) urlParams.append('aniversario10m', f.aniversario10m);
    if (f.ingresoDesde) urlParams.append('fecha_ingreso_desde', f.ingresoDesde);
    if (f.ingresoHasta) urlParams.append('fecha_ingreso_hasta', f.ingresoHasta);
    if (f.faltaDato) urlParams.append('falta_dato', f.faltaDato);
    if (f.docTipoFalta) urlParams.append('doc_tipo_falta', f.docTipoFalta);
    if (f.docVigencia) urlParams.append('doc_vigencia', f.docVigencia);
    if (f.salidaDesde) urlParams.append('fecha_desvinc_desde', f.salidaDesde);
    if (f.salidaHasta) urlParams.append('fecha_desvinc_hasta', f.salidaHasta);
    if (f.noRecontratar) urlParams.append('no_recontratar', 'true');
    if (f.reingresoSinFecha) urlParams.append('reingreso_sin_fecha', 'true');
    if (f.finiquito) urlParams.append('finiquito', f.finiquito);
    if (f.soloPrueba) urlParams.append('solo_prueba', 'true');
    urlParams.append('incluir_prueba', 'true');
    urlParams.append('page', '1');
    urlParams.append('limit', '50');
    return urlParams.toString();
}
function conteoAnterior(f: FiltrosGrilla, busqueda: string, obraSeleccionada: string): number {
    return [
        !!busqueda,
        !!f.obra && f.obra !== (obraSeleccionada || ''),
        !!f.empresa, !!f.cargo, !!f.categoria,
        f.activo !== 'true',
        !!f.completitud, f.ausentes, !!f.aniversario10m,
        !!f.ingresoDesde || !!f.ingresoHasta,
        !!f.faltaDato, !!f.docTipoFalta, !!f.docVigencia,
        !!f.salidaDesde || !!f.salidaHasta,
        f.noRecontratar, f.reingresoSinFecha, !!f.finiquito, f.soloPrueba,
    ].filter(Boolean).length;
}
function excelPideIdsAnterior(f: FiltrosGrilla, busqueda: string): boolean {
    return !!(busqueda || f.ingresoDesde || f.ingresoHasta || f.completitud || f.ausentes
        || f.aniversario10m || f.faltaDato || f.docTipoFalta || f.docVigencia
        || f.salidaDesde || f.salidaHasta || f.noRecontratar || f.reingresoSinFecha || f.finiquito
        || f.soloPrueba);
}
function aplicarAnterior(p: Record<string, string>, obraSeleccionada: string): FiltrosGrilla {
    const g = (k: string) => p[k] ?? '';
    return {
        obra: p.obra_id ?? obraSeleccionada,
        empresa: g('empresa_id'), cargo: g('cargo_id'), categoria: g('categoria'),
        activo: p.activo ?? 'true',
        completitud: g('completitud'), ausentes: g('ausentes') === 'true', aniversario10m: g('aniversario10m'),
        ingresoDesde: g('ingreso_desde'), ingresoHasta: g('ingreso_hasta'),
        faltaDato: g('falta_dato'), docTipoFalta: g('doc_tipo_falta'), docVigencia: g('doc_vigencia'),
        salidaDesde: g('salida_desde'), salidaHasta: g('salida_hasta'),
        noRecontratar: g('no_recontratar') === 'true', reingresoSinFecha: g('reingreso_sin_fecha') === 'true',
        finiquito: g('finiquito'), soloPrueba: g('solo_prueba') === 'true',
    };
}
function urlInicialAnterior(sp: URLSearchParams): FiltrosGrilla {
    return {
        obra: sp.get('obra_id') || '', empresa: sp.get('empresa_id') || '', cargo: sp.get('cargo_id') || '',
        categoria: sp.get('categoria') || '', activo: sp.get('activo') ?? 'true',
        completitud: sp.get('completitud') || '', ausentes: sp.get('ausentes') === 'true',
        aniversario10m: sp.get('aniversario10m') || '',
        ingresoDesde: sp.get('ingreso_desde') || '', ingresoHasta: sp.get('ingreso_hasta') || '',
        faltaDato: sp.get('falta_dato') || '', docTipoFalta: sp.get('doc_tipo_falta') || '',
        docVigencia: sp.get('doc_vigencia') || '',
        salidaDesde: sp.get('salida_desde') || '', salidaHasta: sp.get('salida_hasta') || '',
        noRecontratar: sp.get('no_recontratar') === 'true', reingresoSinFecha: sp.get('reingreso_sin_fecha') === 'true',
        finiquito: sp.get('finiquito') || '', soloPrueba: sp.get('solo_prueba') === 'true',
    };
}

/** Deep-links reales: alertas del Inicio, atajos de la portada, «ir al detalle» del Análisis. */
const DEEP_LINKS = [
    '',
    'tab=trabajadores',
    'doc_vigencia=vencido',
    'aniversario10m=2026-12',
    'activo=&no_recontratar=true',
    'activo=false&finiquito=pendiente&salida_desde=2026-10-02&salida_hasta=2026-12-01',
    'obra_id=7&cargo_id=15&ingreso_desde=2026-11-01&ingreso_hasta=2026-11-30',
    'obra_id=&activo=true&ausentes=true&solo_prueba=true&reingreso_sin_fecha=true',
    'q=perez&empresa_id=2&categoria=rotativo&completitud=faltantes&falta_dato=tallas&doc_tipo_falta=4',
    'ausentes=1&no_recontratar=TRUE',           // solo el literal 'true' enciende un booleano
];

describe('filtrosGrilla · tabla', () => {
    it('una fila por filtro, sin claves ni parámetros repetidos', () => {
        expect(CAMPOS.map(c => c.clave).sort()).toEqual(Object.keys(LIMPIO).sort());
        expect(new Set(CAMPOS.map(c => c.url)).size).toBe(CAMPOS.length);
        expect(new Set(CAMPOS.map(c => c.api)).size).toBe(CAMPOS.length);
    });

    it('los parámetros de la URL de la página son los de siempre, en su orden', () => {
        expect([...PARAMS_URL]).toEqual([
            'q', 'obra_id', 'empresa_id', 'cargo_id', 'categoria', 'activo', 'completitud', 'ausentes',
            'aniversario10m', 'ingreso_desde', 'ingreso_hasta',
            'falta_dato', 'doc_tipo_falta', 'doc_vigencia', 'salida_desde', 'salida_hasta',
            'no_recontratar', 'reingreso_sin_fecha', 'finiquito', 'solo_prueba',
        ]);
    });
});

describe('filtrosGrilla · leer y limpiar', () => {
    it('sin nada en la URL: solo activos y lo demás vacío', () => {
        expect(leerFiltros(() => null)).toEqual(LIMPIO);
        expect(filtrosLimpios()).toEqual(LIMPIO);
    });

    it('limpiar deja la obra del selector global', () => {
        expect(filtrosLimpios('7')).toEqual({ ...LIMPIO, obra: '7' });
    });

    it.each(DEEP_LINKS)('URL al montar «%s» = lectura anterior', (qs) => {
        const sp = new URLSearchParams(qs);
        expect(leerFiltros(k => sp.get(k))).toEqual(urlInicialAnterior(sp));
    });

    it.each(DEEP_LINKS)('salto interno «%s» = aplicarFiltros anterior (con y sin obra elegida)', (qs) => {
        const p = Object.fromEntries(new URLSearchParams(qs));
        expect(leerFiltros(k => p[k], '')).toEqual(aplicarAnterior(p, ''));
        expect(leerFiltros(k => p[k], '9')).toEqual(aplicarAnterior(p, '9'));
    });

    it('`activo=` vacío significa todos; sin el parámetro, solo activos', () => {
        expect(leerFiltros(k => new URLSearchParams('activo=').get(k)).activo).toBe('');
        expect(leerFiltros(() => undefined).activo).toBe('true');
    });
});

describe('filtrosGrilla · conCambios', () => {
    it('cambia lo pedido en un objeto nuevo', () => {
        const f = conCambios(LIMPIO, { ingresoDesde: '2026-12-01', ingresoHasta: '2026-12-31' });
        expect(f).toEqual({ ...LIMPIO, ingresoDesde: '2026-12-01', ingresoHasta: '2026-12-31' });
        expect(f).not.toBe(LIMPIO);
    });

    it('si nada cambia devuelve el mismo objeto (no se repite la búsqueda)', () => {
        expect(conCambios(LLENO, { obra: '7', ausentes: true })).toBe(LLENO);
        expect(conCambios(LIMPIO, filtrosLimpios())).toBe(LIMPIO);
        expect(conCambios(LIMPIO, {})).toBe(LIMPIO);
    });
});

describe('filtrosGrilla · consulta a la API', () => {
    it('sin filtros', () => {
        expect(queryApi(LIMPIO)).toBe('activo=true&incluir_prueba=true&page=1&limit=50');
    });

    it('con todo puesto: nombres de la API (no los de la URL de la página) y en orden', () => {
        expect(queryApi(LLENO)).toBe(
            'obra_id=7&empresa_id=2&cargo_id=15&categoria_reporte=obra&activo=false&completitud=faltantes&ausentes=true'
            + '&aniversario10m=2026-12&fecha_ingreso_desde=2026-11-01&fecha_ingreso_hasta=2026-11-30&falta_dato=pago'
            + '&doc_tipo_falta=4&doc_vigencia=vencido&fecha_desvinc_desde=2026-10-01&fecha_desvinc_hasta=2026-10-31'
            + '&no_recontratar=true&reingreso_sin_fecha=true&finiquito=pendiente&solo_prueba=true'
            + '&incluir_prueba=true&page=1&limit=50');
    });

    it.each(CASOS.map((f, i) => [i, f] as const))('caso %i = consulta anterior', (_i, f) => {
        expect(queryApi(f)).toBe(consultaAnterior(f));
    });
});

describe('filtrosGrilla · contador del botón Filtros', () => {
    it('limpio = 0; el texto cuenta 1; un rango cuenta 1', () => {
        expect(contarActivos(LIMPIO, '')).toBe(0);
        expect(contarActivos(LIMPIO, 'perez')).toBe(1);
        expect(contarActivos({ ...LIMPIO, ingresoDesde: '2026-11-01', ingresoHasta: '2026-11-30' }, '')).toBe(1);
        expect(contarActivos(LLENO, 'perez')).toBe(18);
    });

    it('la obra del selector global no cuenta; otra obra sí', () => {
        expect(contarActivos({ ...LIMPIO, obra: '7' }, '', '7')).toBe(0);
        expect(contarActivos({ ...LIMPIO, obra: '8' }, '', '7')).toBe(1);
    });

    it.each(CASOS.map((f, i) => [i, f] as const))('caso %i = conteo anterior', (_i, f) => {
        for (const busqueda of ['', 'perez']) for (const obra of ['', '7', '9']) {
            expect(contarActivos(f, busqueda, obra)).toBe(conteoAnterior(f, busqueda, obra));
        }
    });
});

describe('filtrosGrilla · Excel y correo', () => {
    it('al Excel viajan cinco filtros, con nombres de la API', () => {
        expect(filtrosExcel(LLENO)).toEqual({ obra_id: '7', empresa_id: '2', cargo_id: '15', categoria_reporte: 'obra', activo: 'false' });
    });

    it('con solo esos cinco no hacen falta ids; con texto o cualquier otro filtro, sí', () => {
        expect(excelPideIds({ ...LIMPIO, obra: '7', empresa: '2', cargo: '15', categoria: 'obra', activo: '' }, '')).toBe(false);
        expect(excelPideIds(LIMPIO, 'perez')).toBe(true);
        expect(excelPideIds({ ...LIMPIO, docVigencia: '30' }, '')).toBe(true);
    });

    it.each(CASOS.map((f, i) => [i, f] as const))('caso %i = regla anterior', (_i, f) => {
        expect(excelPideIds(f, '')).toBe(excelPideIdsAnterior(f, ''));
        expect(excelPideIds(f, 'perez')).toBe(excelPideIdsAnterior(f, 'perez'));
    });
});
