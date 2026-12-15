import {
    problemaFechaNacimiento, leerFechaNacimiento, edadEn, esCargoPracticante, EDAD_MINIMA, EDAD_MINIMA_PRACTICANTE, EDAD_MAXIMA,
} from './fechaNacimiento';

// Espejo de backend/tests/fecha_nacimiento.test.js: mismos casos, mismos textos.
const HOY = '2026-12-15';

describe('fechaNacimiento', () => {
    it('el caso real: 12-03-2026 («tendría 0 años»); la corregida pasa', () => {
        expect(problemaFechaNacimiento('2026-03-12', HOY)).toBe('Con la fecha de nacimiento 12-03-2026 tendría 0 años: revisa el año (la edad mínima es 18).');
        expect(problemaFechaNacimiento('2026-03-12', HOY, { practicante: true })).toBe('Con la fecha de nacimiento 12-03-2026 tendría 0 años: revisa el año (la edad mínima es 15).');
        expect(problemaFechaNacimiento('1985-03-12', HOY)).toBeNull();
        expect(problemaFechaNacimiento('1985-03-12T03:00:00.000Z', HOY)).toBeNull();
    });

    it('topes: futura, menor de 18, más de 80; vacío y 18 cumplidos pasan', () => {
        expect(problemaFechaNacimiento('2026-12-20', HOY)).toMatch(/es una fecha futura/);
        expect(problemaFechaNacimiento('2008-12-16', HOY)).toBe('Con la fecha de nacimiento 16-12-2008 tendría 17 años: es menor de edad. Solo con el cargo de practicante se puede ingresar a un menor de 18; si no lo es, revisa el año.');
        expect(problemaFechaNacimiento('2008-12-15', HOY)).toBeNull();
        expect(problemaFechaNacimiento('2011-12-16', HOY)).toMatch(/tendría 14 años: revisa el año \(la edad mínima es 18\)/);
        expect(problemaFechaNacimiento('1926-01-01', HOY)).toMatch(/tendría 100 años/);
        expect(problemaFechaNacimiento('', HOY)).toBeNull();
        expect(problemaFechaNacimiento(undefined, HOY)).toBeNull();
        expect(problemaFechaNacimiento('1980-02-30', HOY)).toMatch(/no es una fecha válida/);
        expect([EDAD_MINIMA, EDAD_MINIMA_PRACTICANTE, EDAD_MAXIMA]).toEqual([18, 15, 80]);
    });

    it('practicante: de 15 a 17 pasa; menos de 15, futura o más de 80 no', () => {
        const P = { practicante: true };
        expect(problemaFechaNacimiento('2009-06-01', HOY, P)).toBeNull();
        expect(problemaFechaNacimiento('2011-12-15', HOY, P)).toBeNull();
        expect(problemaFechaNacimiento('2011-12-16', HOY, P)).toMatch(/tendría 14 años: revisa el año \(la edad mínima es 15\)/);
        expect(problemaFechaNacimiento('2026-12-20', HOY, P)).toMatch(/es una fecha futura/);
        expect(problemaFechaNacimiento('1926-01-01', HOY, P)).toMatch(/tendría 100 años/);
    });

    it('esCargoPracticante: por nombre, sin mayúsculas ni tildes', () => {
        expect(['PRACTICANTES', 'Practicante', 'practicante eléctrico', 'PRÁCTICANTE'].map(esCargoPracticante)).toEqual([true, true, true, true]);
        expect(['Jornal', 'Maestro', '', null, undefined].map(esCargoPracticante)).toEqual([false, false, false, false, false]);
    });

    it('leerFechaNacimiento: la fecha con palabras y la edad; el practicante menor se marca', () => {
        expect(leerFechaNacimiento('1985-03-12', HOY)).toEqual({ texto: '12 de marzo de 1985', edad: 41, problema: null, menor: false });
        expect(leerFechaNacimiento('2026-03-12', HOY)).toMatchObject({ texto: '12 de marzo de 2026', edad: 0, menor: false });
        expect(leerFechaNacimiento('2026-03-12', HOY)?.problema).toMatch(/revisa el año/);
        expect(leerFechaNacimiento('2009-06-01', HOY, { practicante: true })).toMatchObject({ texto: '1 de junio de 2009', edad: 17, problema: null, menor: true });
        expect(leerFechaNacimiento('2009-06-01', HOY)).toMatchObject({ edad: 17, menor: false });
        expect(leerFechaNacimiento('2009-06-01', HOY)?.problema).toMatch(/es menor de edad/);
        expect(leerFechaNacimiento('', HOY)).toBeNull();
        expect(leerFechaNacimiento(null, HOY)).toBeNull();
    });

    it('edadEn cuenta el cumpleaños', () => {
        expect(edadEn('1985-03-12', '2026-03-11')).toBe(40);
        expect(edadEn('1985-03-12', '2026-03-12')).toBe(41);
    });
});
