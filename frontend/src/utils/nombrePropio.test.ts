import { nombrePropio } from './nombrePropio';

describe('nombrePropio', () => {
    it('pone la mayúscula inicial a un nombre en mayúsculas o minúsculas', () => {
        expect(nombrePropio('ANA')).toBe('Ana');
        expect(nombrePropio('carla')).toBe('Carla');
    });

    it('respeta tildes y eñes', () => {
        expect(nombrePropio('MARÍA JOSÉ')).toBe('María José');
        expect(nombrePropio('ÑUSTA ÁNGEL')).toBe('Ñusta Ángel');
        expect(nombrePropio('IVÁN')).toBe('Iván');
    });

    it('deja en minúscula las partículas, salvo al comienzo', () => {
        expect(nombrePropio('MARÍA DE LOS ÁNGELES')).toBe('María de los Ángeles');
        expect(nombrePropio('DEL CARMEN')).toBe('Del Carmen');
    });

    it('sigue después de guion y apóstrofo', () => {
        expect(nombrePropio('ANA-MARÍA')).toBe('Ana-María');
        expect(nombrePropio("D'ARCY")).toBe("D'Arcy");
    });

    it('limpia espacios de más y tolera vacíos', () => {
        expect(nombrePropio('  juan   pablo ')).toBe('Juan Pablo');
        expect(nombrePropio('')).toBe('');
        expect(nombrePropio(null)).toBe('');
        expect(nombrePropio(undefined)).toBe('');
    });
});
