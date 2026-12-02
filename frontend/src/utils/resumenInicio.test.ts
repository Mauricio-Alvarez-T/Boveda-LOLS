import { fechaDelDia, resumenDelDia, type EstadoObraHoy } from './resumenInicio';

const VIERNES = 5;
const SABADO = 6;
const DOMINGO = 0;

const estado = (pares: [number, string, boolean][]): Record<string, EstadoObraHoy> =>
    Object.fromEntries(pares.map(([id, nombre, guardada]) => [String(id), { nombre, guardada }]));

const staging = estado([
    [38, 'Obra Demo Centro', true],
    [39, 'Obra Demo Sur', false],
    [10, 'EW 195', false],
    [22, 'Domeyko', false],
]);

describe('resumenDelDia (detalle de Asistencia del Inicio)', () => {
    test('cuenta obras, guardadas y las que faltan en orden alfabético', () => {
        expect(resumenDelDia(staging, VIERNES)).toEqual({
            total: 4, guardadas: 1, sinGuardar: ['Domeyko', 'EW 195', 'Obra Demo Sur'], finDeSemana: false,
        });
    });

    test('todas guardadas: nada sin guardar', () => {
        expect(resumenDelDia(estado([[1, 'A', true], [2, 'B', true]]), VIERNES))
            .toEqual({ total: 2, guardadas: 2, sinGuardar: [], finDeSemana: false });
    });

    test('fin de semana: lo marca (la asistencia no se cobra como pendiente)', () => {
        for (const dia of [SABADO, DOMINGO]) expect(resumenDelDia(staging, dia).finDeSemana).toBe(true);
    });

    test('sin permiso de asistencia (sin obras): todo en cero', () => {
        expect(resumenDelDia({}, VIERNES)).toEqual({ total: 0, guardadas: 0, sinGuardar: [], finDeSemana: false });
    });

    test('limpia espacios de los nombres (el backend trae "HAWKINS ")', () => {
        expect(resumenDelDia(estado([[1, 'HAWKINS ', false], [2, 'Abate 80', true]]), VIERNES).sinGuardar).toEqual(['HAWKINS']);
    });

    test('fechaDelDia: día y mes en castellano, sin coma ni año', () => {
        expect(fechaDelDia(new Date(2026, 9, 16, 12))).toBe('Viernes 16 de octubre');
        expect(fechaDelDia(new Date(2026, 0, 4, 12))).toBe('Domingo 4 de enero');
    });
});
