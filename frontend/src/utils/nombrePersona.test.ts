import { nombreEnMayusculas, PROPS_INPUT_NOMBRE } from './nombrePersona';

describe('nombreEnMayusculas (nombres y apellidos SIEMPRE en mayúscula, 2026-12-15)', () => {
    it('pasa a mayúscula con tildes y ñ', () => {
        expect(nombreEnMayusculas('josé ñuñez')).toBe('JOSÉ ÑUÑEZ');
        expect(nombreEnMayusculas('María Inés')).toBe('MARÍA INÉS');
    });

    it('quita espacios de sobra', () => {
        expect(nombreEnMayusculas('  juan   andrés ')).toBe('JUAN ANDRÉS');
    });

    it('deja pasar null / undefined (apellido materno opcional)', () => {
        expect(nombreEnMayusculas(null)).toBeNull();
        expect(nombreEnMayusculas(undefined)).toBeUndefined();
    });

    it('los campos se ven en mayúscula al escribir y el teclado del celular parte en mayúscula', () => {
        expect(PROPS_INPUT_NOMBRE.className).toContain('uppercase');
        expect(PROPS_INPUT_NOMBRE.autoCapitalize).toBe('characters');
    });
});
