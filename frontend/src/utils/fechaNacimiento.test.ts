import { problemaFechaNacimiento, leerFechaNacimiento, edadEn, EDAD_MINIMA, EDAD_MAXIMA } from './fechaNacimiento';

// Espejo de backend/tests/fecha_nacimiento.test.js: mismos casos, mismos textos.
const HOY = '2026-12-15';

describe('fechaNacimiento', () => {
    it('el caso real: 12-03-2026 («tendría 0 años»); la corregida pasa', () => {
        expect(problemaFechaNacimiento('2026-03-12', HOY)).toBe('Con la fecha de nacimiento 12-03-2026 tendría 0 años: revisa el año (la edad mínima es 15).');
        expect(problemaFechaNacimiento('1985-03-12', HOY)).toBeNull();
        expect(problemaFechaNacimiento('1985-03-12T03:00:00.000Z', HOY)).toBeNull();
    });

    it('topes: futura, menos de 15, más de 80; vacío y 17 años pasan', () => {
        expect(problemaFechaNacimiento('2026-12-20', HOY)).toMatch(/es una fecha futura/);
        expect(problemaFechaNacimiento('2011-12-16', HOY)).toMatch(/tendría 14 años/);
        expect(problemaFechaNacimiento('2011-12-15', HOY)).toBeNull();
        expect(problemaFechaNacimiento('2009-03-20', HOY)).toBeNull();
        expect(problemaFechaNacimiento('1926-01-01', HOY)).toMatch(/tendría 100 años/);
        expect(problemaFechaNacimiento('', HOY)).toBeNull();
        expect(problemaFechaNacimiento(undefined, HOY)).toBeNull();
        expect(problemaFechaNacimiento('1980-02-30', HOY)).toMatch(/no es una fecha válida/);
        expect([EDAD_MINIMA, EDAD_MAXIMA]).toEqual([15, 80]);
    });

    it('leerFechaNacimiento: la fecha con palabras y la edad; menor de edad se marca', () => {
        expect(leerFechaNacimiento('1985-03-12', HOY)).toEqual({ texto: '12 de marzo de 1985', edad: 41, problema: null, menor: false });
        expect(leerFechaNacimiento('2026-03-12', HOY)).toMatchObject({ texto: '12 de marzo de 2026', edad: 0, menor: false });
        expect(leerFechaNacimiento('2026-03-12', HOY)?.problema).toMatch(/revisa el año/);
        expect(leerFechaNacimiento('2009-03-20', HOY)).toMatchObject({ edad: 17, problema: null, menor: true });
        expect(leerFechaNacimiento('', HOY)).toBeNull();
        expect(leerFechaNacimiento(null, HOY)).toBeNull();
    });

    it('edadEn cuenta el cumpleaños', () => {
        expect(edadEn('1985-03-12', '2026-03-11')).toBe(40);
        expect(edadEn('1985-03-12', '2026-03-12')).toBe(41);
    });
});
