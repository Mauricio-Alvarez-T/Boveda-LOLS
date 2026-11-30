import {
    aplicarLineaFeriado, conceptoFeriado, fmtDias, fmtNumDias, interpretarSaldos, normalizarRut, textoSimulacion,
    type ProporcionalApi,
} from './vacaciones';

const prop = (o: Partial<ProporcionalApi> = {}): ProporcionalApi => ({
    fecha: '2026-06-30', dias_habiles: 7.5, dias_corridos: 9.5, monto: 190000, base: 'sueldo_base', sin_sueldo: false, ...o,
});

describe('formato', () => {
    test('días con coma chilena y singular', () => {
        expect(fmtNumDias(12.5)).toBe('12,5');
        expect(fmtNumDias(8.755)).toBe('8,76');
        expect(fmtDias(1)).toBe('1 día');
        expect(fmtDias(0)).toBe('0 días');
        expect(fmtDias(-2)).toBe('−2 días');
    });

    test('simulación del período V', () => {
        expect(textoSimulacion({ habiles: 5, corridos: 7, nuevos: 5, saldo: null, queda: 8.75 }))
            .toBe('Usa 5 días hábiles (de 7 corridos) · le quedan 8,75 días');
        expect(textoSimulacion({ habiles: 1, corridos: 1, nuevos: 0, saldo: null, queda: null }))
            .toBe('Usa 1 día hábil (de 1 corridos) · 1 ya estaban como vacaciones');
    });

    test('RUT normalizado', () => {
        expect(normalizarRut(' 11.111.111-k ')).toBe('11111111K');
    });
});

describe('línea de feriado proporcional en el finiquito', () => {
    const dias = { concepto: 'Días trabajados junio 2026', monto: 0 };

    test('agrega la línea con días y monto', () => {
        const r = aplicarLineaFeriado([dias], prop());
        expect(r).toHaveLength(2);
        expect(r[1]).toEqual({ concepto: conceptoFeriado(prop()), monto: 190000 });
        expect(r[1].concepto).toBe('Feriado proporcional (7,5 días hábiles = 9,5 corridos, sobre sueldo base)');
    });

    test('sin monto (sin permiso de sueldos) va en 0; sin días no agrega', () => {
        expect(aplicarLineaFeriado([dias], prop({ monto: null }))[1].monto).toBe(0);
        expect(aplicarLineaFeriado([dias], prop({ dias_habiles: 0 }))).toEqual([dias]);
        expect(aplicarLineaFeriado([dias], null)).toEqual([dias]);
    });

    test('actualiza la línea generada, pero respeta la que RRHH reescribió', () => {
        const generada = aplicarLineaFeriado([dias], prop());
        const otra = aplicarLineaFeriado(generada, prop({ dias_habiles: 10, dias_corridos: 14, monto: 280000 }));
        expect(otra).toHaveLength(2);
        expect(otra[1].monto).toBe(280000);
        const propia = [dias, { concepto: 'Feriado proporcional 2026', monto: 5000 }];
        expect(aplicarLineaFeriado(propia, prop())).toEqual(propia);
    });

    test('con 10 líneas no agrega', () => {
        const diez = Array.from({ length: 10 }, (_, i) => ({ concepto: `L${i}`, monto: 1 }));
        expect(aplicarLineaFeriado(diez, prop())).toHaveLength(10);
    });
});

describe('Excel de saldos', () => {
    test('encabezado de la plantilla, decimales con coma, vacías ignoradas', () => {
        const r = interpretarSaldos([
            ['RUT', 'Nombre', 'Obra', 'Ingreso', 'Saldo ya cargado', 'Saldo al corte (días hábiles)'],
            ['11.111.111-1', 'Ana', 'X', '2020-01-01', '', 12.5],
            ['22.222.222-2', 'Beto', 'X', '2021-01-01', '', '3,25'],
            ['33.333.333-3', 'Caro', 'X', '2022-01-01', '', null],
        ]);
        expect(r.filas).toEqual([
            { fila: 2, rut: '11.111.111-1', dias: 12.5 },
            { fila: 3, rut: '22.222.222-2', dias: 3.25 },
        ]);
        expect(r.vacias).toBe(1);
        expect(r.problemas).toEqual([]);
    });

    test('problemas: texto, fuera de rango y RUT repetido (con o sin puntos)', () => {
        const r = interpretarSaldos([
            ['rut', 'días'],
            ['1-9', 'abc'],
            ['2-7', 500],
            ['3-5', 1],
            ['3.5', 2],
        ]);
        expect(r.problemas.map(p => p.error)).toEqual(['El saldo no es un número', 'Saldo fuera de rango (−60 a 200)', 'RUT repetido en el archivo']);
        expect(r.filas).toHaveLength(1);
    });

    test('sin columnas reconocibles → error claro', () => {
        expect(() => interpretarSaldos([['Nombre', 'Cosa']])).toThrow(/RUT/);
    });
});
