import { enTandas, notasDe, type RevisionVacaciones } from './vacacionesMasivas';

const base: RevisionVacaciones = { trabajador_id: 1, bloqueo: null, habiles: 5, queda: 10, sin_saldo_inicial: false, dias_marcados: 0 };

describe('vacaciones masivas', () => {
    test('tandas: no pierde ni repite a nadie', () => {
        const ids = Array.from({ length: 60 }, (_, i) => i);
        const t = enTandas(ids);
        expect(t.map(x => x.length)).toEqual([25, 25, 10]);
        expect(t.flat()).toEqual(ids);
        expect(enTandas([])).toEqual([]);
    });

    test('notas: saldo normal, debiendo, sin cargar y días ya marcados', () => {
        expect(notasDe(base)).toEqual([{ texto: 'Le quedan 10 días', tono: 'neutro' }]);
        expect(notasDe({ ...base, queda: -2 })).toEqual([{ texto: 'Queda debiendo 2 días', tono: 'aviso' }]);
        expect(notasDe({ ...base, sin_saldo_inicial: true })).toEqual([{ texto: 'Saldo sin cargar', tono: 'neutro' }]);
        expect(notasDe({ ...base, queda: null })).toEqual([]);
        expect(notasDe({ ...base, dias_marcados: 1 })[1]).toEqual({ texto: '1 día con asistencia guardada pasa a vacaciones', tono: 'aviso' });
    });
});
