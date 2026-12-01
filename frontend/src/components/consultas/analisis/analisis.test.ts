import {
    destinoGrilla, filtrosActivos, filtrosIniciales, fmtDuracion, fmtPct, mesCorto, paramsApi, rangoActivo, rangoRapido,
    tablasDe, tablasCostoObras, textoRango, type CostosApi, type CostoObra, type CostoObrasApi, type DotacionApi, type PerfilApi,
    agregarReciente, buscarPersonas, CLAVE_RECIENTES, fechaCorta, guardarRecientes, indexarPersonas, leerRecientes,
    MAX_RECIENTES, nombreCompleto, trabajadorDesdeUrl, vistaDesdeUrl, type Persona, type TrabajadorApi,
} from './analisis';
import { construirLibroAnalisis, nombreHoja } from './excelAnalisis';

const HOY = '2026-11-27';
const FILTROS = { desde: '2025-12', hasta: '2026-11', fecha_desde: '2025-12-01', fecha_hasta: HOY, empresa_id: null, obra_id: null, cargo_id: null, categoria: null };

describe('Por trabajador: URL', () => {
    it('vista válida o Dotación; trabajador solo entero positivo', () => {
        expect(vistaDesdeUrl('trabajador')).toBe('trabajador');
        expect(vistaDesdeUrl('rotacion')).toBe('rotacion');
        expect(vistaDesdeUrl('basura')).toBe('dotacion');
        expect(vistaDesdeUrl(null)).toBe('dotacion');
        expect(trabajadorDesdeUrl('42')).toBe(42);
        expect(trabajadorDesdeUrl('0')).toBeNull();
        expect(trabajadorDesdeUrl('4.5')).toBeNull();
        expect(trabajadorDesdeUrl('abc')).toBeNull();
        expect(trabajadorDesdeUrl(null)).toBeNull();
    });
});

describe('Por trabajador: buscador', () => {
    const p = (id: number, nombres: string, ap: string, rut: string, activo = true, cargo = 'Jornal'): Persona =>
        ({ id, nombres, apellido_paterno: ap, apellido_materno: null, rut, activo, cargo, obra: 'Obra A', empresa: 'LOLS' });
    const indice = indexarPersonas([
        p(1, 'José', 'Muñoz', '12.345.678-9'),
        p(2, 'Ana', 'Pérez', '9.876.543-2', false),
        p(3, 'Anahí', 'Soto', '15.111.222-3'),
    ]);

    it('busca sin tildes y por RUT sin puntos', () => {
        expect(buscarPersonas(indice, 'jose munoz').map(x => x.id)).toEqual([1]);
        expect(buscarPersonas(indice, '12345678').map(x => x.id)).toEqual([1]);
        expect(buscarPersonas(indice, '')).toEqual([]);
    });

    it('incluye desvinculados; a igual puntaje van primero los activos', () => {
        // «ana» es prefijo de «Ana» (desvinculada) y de «Anahí» (activa): mismo puntaje → la activa primero.
        expect(buscarPersonas(indice, 'ana').map(x => x.id)).toEqual([3, 2]);
        expect(buscarPersonas(indice, 'perez')[0]).toMatchObject({ id: 2, activo: false });
    });

    it('respeta el máximo de sugerencias', () => {
        expect(buscarPersonas(indice, 'jornal', 2)).toHaveLength(2);
    });

    it('nombreCompleto y fechaCorta', () => {
        expect(nombreCompleto({ nombres: 'Ana', apellido_paterno: 'Pérez', apellido_materno: null })).toBe('Ana Pérez');
        expect(nombreCompleto({ nombres: null, apellido_paterno: null, apellido_materno: null })).toBe('Sin nombre');
        expect(fechaCorta('2026-11-27')).toBe('27-11-2026');
        expect(fechaCorta(null)).toBe('—');
    });
});

describe('Por trabajador: vistos recientemente', () => {
    const memoria = () => {
        const m = new Map<string, string>();
        return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
    };

    it('agrega al frente, sin repetir y con máximo', () => {
        let l = agregarReciente([], { id: 1, nombre: 'A', detalle: '' });
        l = agregarReciente(l, { id: 2, nombre: 'B', detalle: '' });
        l = agregarReciente(l, { id: 1, nombre: 'A', detalle: '' });
        expect(l.map(r => r.id)).toEqual([1, 2]);
        for (let i = 10; i < 30; i++) l = agregarReciente(l, { id: i, nombre: String(i), detalle: '' });
        expect(l).toHaveLength(MAX_RECIENTES);
    });

    it('guarda y lee por usuario; tolera storage roto o vacío', () => {
        const st = memoria();
        guardarRecientes(6, [{ id: 1, nombre: 'A', detalle: 'J' }], st);
        expect(leerRecientes(6, st)).toEqual([{ id: 1, nombre: 'A', detalle: 'J' }]);
        expect(leerRecientes(7, st)).toEqual([]);
        st.setItem(CLAVE_RECIENTES + 8, '{roto');
        expect(leerRecientes(8, st)).toEqual([]);
        st.setItem(CLAVE_RECIENTES + 9, JSON.stringify([{ id: 'x' }, { id: 3, nombre: 'C', detalle: '' }]));
        expect(leerRecientes(9, st).map(r => r.id)).toEqual([3]);
        expect(leerRecientes(null, st)).toEqual([]);
        expect(leerRecientes(6, null)).toEqual([]);
        const lanza = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('bloqueado'); } };
        expect(leerRecientes(6, lanza)).toEqual([]);
        expect(() => guardarRecientes(6, [], lanza)).not.toThrow();
    });
});

describe('Por trabajador: tablas del Excel', () => {
    const d: TrabajadorApi = {
        filtros: FILTROS, generado_en: '',
        trabajador: {
            id: 7, rut: '1-9', nombres: 'Ana', apellido_paterno: 'Pérez', apellido_materno: null, activo: true,
            cargo_id: 3, cargo: 'Jornal', obra_id: 5, obra: 'Obra A', obra_finalizada: false, empresa_id: 1, empresa: 'E',
            categoria: 'obra', fecha_ingreso: '2026-06-01', fecha_desvinculacion: null, fecha_termino_contrato: null,
            no_recontratar: false, causal_actual: null,
        },
        historial: {
            periodos: [
                { desde: '2025-01-01', hasta: '2025-03-31', causal: 'Renuncia', no_recontratar: false, volvio: true, obra: 'B', cargo: 'Jornal', empresa: 'E', actual: false },
                { desde: '2026-06-01', hasta: null, causal: null, no_recontratar: false, volvio: false, obra: 'Obra A', cargo: 'Jornal', empresa: 'E', actual: true },
            ],
            antiguedad_actual_dias: 179, antiguedad_total_dias: 268, reingresos: 1, salidas: 1,
        },
        asistencia: {
            registros: 4, ausencias: 2, faltas: 2, licencias: 0, vacaciones: 1, otras: 0, ausentismo: 50,
            ausentismo_obra: 5, ausentismo_cargo: 6,
            serie: [{ mes: '2026-11', registros: 4, ausencias: 2, faltas: 2, licencias: 0, vacaciones: 1, otras: 0, ausentismo: 50 }],
            estados: [], faltas_por_dia: [{ etiqueta: 'Lunes', n: 1 }, { etiqueta: 'Viernes', n: 1 }],
            racha_faltas: { dias: 2, desde: '2026-11-20', hasta: '2026-11-23' }, ultima_falta: '2026-11-23', horas_extra: null,
        },
        papeles: {
            obligatorios: 4, obligatorios_cargados: 3, vencidos: 1, por_vencer: 0, dias_por_vencer: 30,
            ficha_incompleta: { contrato: false, pago: true, tallas: false },
            emitidos: [{ codigo: 'AMONESTACION', nombre: 'Amonestación', total: 2, firmados: 1, en_rango: 1, ultimo: '2026-11-10' }],
            amonestaciones: 2, amonestaciones_rango: 1,
        },
        costo: null,
    };

    it('resumen, asistencia mensual, días, historial y documentos; sin horas extra ni costo si no vienen', () => {
        const t = tablasDe('trabajador', d);
        expect(t.map(x => x.nombre)).toEqual(['Resumen', 'Asistencia mensual', 'Faltas por día', 'Historial laboral', 'Documentos emitidos']);
        expect(t[0].filas).toContainEqual(['Trabajador', 'Ana Pérez']);
        expect(t[0].filas).toContainEqual(['Racha más larga de faltas (días hábiles)', 2]);
        expect(t[0].filas.some(f => String(f[0]).startsWith('Horas extra') || String(f[0]).startsWith('Costo'))).toBe(false);
        expect(t[1].columnas).not.toContain('Horas extra');
        expect(t[3].filas[1]).toEqual(['01-06-2026', 'En curso', 'Obra A', 'Jornal', 'E', null, '']);
        expect(t[4].filas[0]).toEqual(['Amonestación', 2, 1, 1, '10-11-2026']);
    });

    it('con horas extra y costo los suma', () => {
        const con: TrabajadorApi = {
            ...d,
            asistencia: { ...d.asistencia, horas_extra: 3, serie: d.asistencia.serie.map(m => ({ ...m, horas_extra: 3 })) },
            costo: { estimado: true, sueldo_base: 600000, bono_colacion: 50000, bono_movilizacion: 50000, total_mensual: 700000, sin_dato: false },
        };
        const t = tablasDe('trabajador', con);
        expect(t[0].filas).toContainEqual(['Horas extra del rango', 3]);
        expect(t[0].filas).toContainEqual(['Costo mensual estimado del cargo', 700000]);
        expect(t[1].columnas[t[1].columnas.length - 1]).toBe('Horas extra');
        expect(construirLibroAnalisis(t, { titulo: 'Métricas de Ana Pérez', subtitulo: 'x' }).getWorksheet('Resumen')).toBeTruthy();
    });
});

describe('rangos y filtros', () => {
    it('rangos rápidos', () => {
        expect(rangoRapido('12m', HOY)).toEqual({ desde: '2025-12', hasta: '2026-11' });
        expect(rangoRapido('anio', HOY)).toEqual({ desde: '2026-01', hasta: '2026-11' });
        expect(rangoRapido('anio_pasado', HOY)).toEqual({ desde: '2025-01', hasta: '2025-12' });
        expect(rangoRapido('24m', HOY)).toEqual({ desde: '2024-12', hasta: '2026-11' });
    });

    it('rangoActivo reconoce el rápido y devuelve null si es a mano', () => {
        expect(rangoActivo(filtrosIniciales(HOY), HOY)).toBe('12m');
        expect(rangoActivo({ desde: '2026-03', hasta: '2026-05' }, HOY)).toBeNull();
    });

    it('paramsApi omite vacíos; filtrosActivos no cuenta el rango', () => {
        const f = { ...filtrosIniciales(HOY), obra_id: '7' };
        expect(paramsApi(f)).toEqual({ desde: '2025-12', hasta: '2026-11', obra_id: '7' });
        expect(filtrosActivos(f)).toBe(1);
        expect(filtrosActivos(filtrosIniciales(HOY))).toBe(0);
    });
});

describe('formatos', () => {
    it('mes, porcentaje, duración y rango', () => {
        expect(mesCorto('2026-03')).toBe('mar 26');
        expect(fmtPct(12.5)).toBe('12,5%');
        expect(fmtPct(null)).toBe('—');
        expect(fmtDuracion(20)).toBe('20 días');
        expect(fmtDuracion(91)).toBe('3 meses');
        expect(fmtDuracion(1095)).toBe('3 años');
        expect(textoRango('2026-11', '2026-11')).toBe('noviembre 2026');
        expect(textoRango('2025-12', '2026-11')).toBe('diciembre 2025 a noviembre 2026');
    });
});

describe('destinoGrilla (ir al detalle)', () => {
    it('activos de una obra; salidas del rango; sin id no hay destino', () => {
        expect(destinoGrilla('obra', 5)).toEqual({ obra_id: '5', activo: 'true' });
        expect(destinoGrilla('categoria', 'rotativo')).toEqual({ categoria: 'rotativo', activo: 'true' });
        expect(destinoGrilla('cargo', 3, { salidas: { desde: '2026-01-01', hasta: '2026-11-27' } }))
            .toEqual({ cargo_id: '3', activo: '', salida_desde: '2026-01-01', salida_hasta: '2026-11-27' });
        expect(destinoGrilla('obra', null)).toBeNull();
    });
});

describe('tablas y Excel', () => {
    const dot: DotacionApi = {
        filtros: FILTROS, generado_en: '', activos: 3, variacion: { desde: 2, hasta: 3 }, en_obra_finalizada: 1,
        serie: [{ mes: '2026-10', dotacion: 2, ingresos: 1, reingresos: 0, parcial: false }, { mes: '2026-11', dotacion: 3, ingresos: 1, reingresos: 1, parcial: true }],
        por_obra: [{ id: 1, etiqueta: 'Obra A', n: 2 }, { id: 2, etiqueta: 'Obra B', n: 1, finalizada: true }],
        por_empresa: [], por_cargo: [], por_categoria: [{ id: 'obra', etiqueta: 'obra', n: 3 }],
    };

    it('dotación: serie con el mes en curso marcado, obra finalizada y categoría legible', () => {
        const t = tablasDe('dotacion', dot);
        expect(t.map(x => x.nombre)).toEqual(['Dotación mensual', 'Por obra', 'Por empresa', 'Por cargo', 'Por categoría']);
        expect(t[0].filas[1]).toEqual(['noviembre 2026 (en curso)', 3, 1, 1]);
        expect(t[1].filas[1]).toEqual(['Obra B', 1, 'Sí']);
        expect(t[4].filas[0]).toEqual(['Obra', 3]);
    });

    it('perfil: solo conteos (sin nombres)', () => {
        const p = {
            filtros: FILTROS, generado_en: '', activos: 1, edad: [{ etiqueta: '25 a 34', n: 1 }], antiguedad: [], nacionalidad: [], comunas: [],
            afp: [], salud: [], estado_civil: [], cargas: [], fichas_incompletas: { contrato: 0, pago: 1, tallas: 0 },
            documentos: { vencidos: 2, por_vencer: 1, dias_por_vencer: 30, obligatorios: 4, por_obra: [] },
            contratos_vencen: 0, solicitudes: { pendiente: 1, aprobada: 2, rechazada: 0, reingreso: 1, total: 3, horas_aprobacion: 20 },
        } satisfies PerfilApi;
        const t = tablasDe('perfil', p);
        expect(t.find(x => x.nombre === 'Papeles')?.filas).toContainEqual(['Documentos vencidos', 2]);
    });

    it('costos: montos con formato de pesos en el Excel', () => {
        const c: CostosApi = {
            filtros: FILTROS, generado_en: '', estimado: true, total_mensual: 1_400_000, sueldo_base_total: 1_200_000,
            trabajadores_con_sueldo: 2, promedio_por_trabajador: 700_000, sin_dato: 0, cargos_sin_dato: [],
            por_cargo: [{ id: 1, etiqueta: 'Jornal', trabajadores: 2, monto: 1_400_000 }], por_obra: [], por_empresa: [],
        };
        const wb = construirLibroAnalisis(tablasDe('costos', c), { titulo: 'Análisis', subtitulo: 'filtros' });
        const ws = wb.getWorksheet('Por cargo')!;
        expect(ws.getCell(1, 1).value).toBe('Análisis · Por cargo');
        expect(ws.getCell(5, 1).value).toBe('Jornal');
        expect(ws.getCell(5, 3).value).toBe(1_400_000);
        expect(ws.getCell(5, 3).numFmt).toBe('"$"#,##0');
        // Tabla vacía → aviso en vez de hoja en blanco.
        expect(wb.getWorksheet('Por obra')!.getCell(5, 1).value).toBe('Sin datos con estos filtros');
    });

    it('costo de cada obra: columnas según permisos, hoja por mes y arriendo ocioso', () => {
        const obra: CostoObra = {
            obra_id: 7, nombre: 'Obra A', empresa_id: 1, finalizada: false, inicio: '2026-10-01', fin: '2026-12-01', meses: 3,
            sueldos: 1_000_000, dias_persona: 40, dias_sin_sueldo: 0, arriendo: 30_000, arriendo_mensual_hoy: 10_000, arriendo_desde: null,
            otros: null, total: 1_030_000, presupuesto: null, pct_presupuesto: null, costo_mes: 343_333, costo_persona_dia: 25_750,
            ritmo_mensual: 500_000, meses_para_agotar: null, mes_agota: null, total_al_termino: null, fecha_termino_prevista: null,
            ocioso: null,
            serie: [{ mes: '2026-11', sueldos: 1_000_000, arriendo: 30_000, otros: null, total: 1_030_000, acumulado: 1_030_000 }],
        };
        const d: CostoObrasApi = {
            generado_en: '', hoy: '2026-12-01', ver_arriendo: true, ver_costos: false,
            totales: { gastado_en_curso: 1_030_000, obras_en_curso: 1, obras_finalizadas: 0, arriendo_ocioso_mensual: 0, obras_sobre_90: null, costo_persona_dia: 25_750, dias_sin_sueldo: 0 },
            obras: [obra],
            ociosas: [{ obra_id: 8, nombre: 'Obra B', motivo: 'sin_asistencia', dias: 45, arriendo_mensual: 5_000 }],
        };
        const t = tablasCostoObras(d);
        expect(t.map(x => x.nombre)).toEqual(['Costo por obra', 'Costo por obra y mes', 'Arriendo ocioso']);
        expect(t[0].columnas).toContain('Arriendo');
        expect(t[0].columnas).not.toContain('Presupuesto');
        expect(t[0].filas[0]).toEqual(['Obra A', 'En curso', '2026-10-01', '2026-12-01', 3, 1_000_000, 30_000, 1_030_000, 40, 25_750, 500_000]);
        expect(t[1].filas[0]).toEqual(['Obra A', '2026-11', 1_000_000, 30_000, 1_030_000, 1_030_000]);
        expect(t[2].filas[0]).toEqual(['Obra B', 'Sin asistencia hace 45 días', 5_000]);
        const wb = construirLibroAnalisis(t, { titulo: 'Análisis', subtitulo: 'filtros' });
        expect(wb.getWorksheet('Costo por obra')!.getCell(5, 8).numFmt).toBe('"$"#,##0');
    });

    it('nombreHoja: sin caracteres prohibidos, máx. 31 y sin repetir', () => {
        const usados = new Set<string>();
        expect(nombreHoja('Por obra', usados)).toBe('Por obra');
        expect(nombreHoja('Por obra', usados)).toBe('Por obra 2');
        expect(nombreHoja('A/B: [x]', usados)).toBe('A B   x');
        expect(nombreHoja('x'.repeat(40), usados)).toHaveLength(31);
    });
});
