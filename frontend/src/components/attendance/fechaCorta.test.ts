import { fechaCorta } from './fechaCorta';

describe('fecha corta de la isla del celular', () => {
    test('día de la semana + día-mes', () => {
        expect(fechaCorta('2026-12-15')).toBe('Mar 15-12');
        expect(fechaCorta('2026-12-04')).toBe('Vie 04-12');
        expect(fechaCorta('2027-01-03')).toBe('Dom 03-01');
    });

    test('lo que no es fecha se muestra tal cual', () => {
        expect(fechaCorta('')).toBe('');
        expect(fechaCorta('ayer')).toBe('ayer');
    });
});
