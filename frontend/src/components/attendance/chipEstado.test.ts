import { claseTextoSobreEstado, luminancia, nombreEstado } from './chipEstado';

const contraste = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

describe('luminancia', () => {
    it('blanco, negro y hex corto', () => {
        expect(luminancia('#FFFFFF')).toBeCloseTo(1);
        expect(luminancia('#000')).toBeCloseTo(0);
        expect(luminancia('#fff')).toBeCloseTo(1);
    });

    it('no adivina colores que no son hex', () => {
        expect(luminancia('rgb(0, 0, 0)')).toBeNull();
        expect(luminancia('verde')).toBeNull();
    });
});

describe('claseTextoSobreEstado', () => {
    it('pasa a texto oscuro donde el blanco no llega a 4.5:1', () => {
        // «A» y «F» de la base: con blanco daban 2.2:1 y 3.5:1.
        expect(claseTextoSobreEstado('#34C759')).toBe('text-neutral-950');
        expect(claseTextoSobreEstado('#FF3B30')).toBe('text-neutral-950');
        expect(claseTextoSobreEstado('#30D158')).toBe('text-neutral-950');
        expect(claseTextoSobreEstado('#029E4D')).toBe('text-neutral-950'); // 3.5:1 con blanco
    });

    it('deja el blanco sobre colores oscuros', () => {
        expect(claseTextoSobreEstado('#5856D6')).toBe('text-white');
        expect(claseTextoSobreEstado('#1D1D1F')).toBe('text-white');
    });

    it('lo que elige siempre llega a 4.5:1', () => {
        const negro = luminancia('#0A0A0A') as number;
        for (const color of ['#34C759', '#FF3B30', '#FF9F0A', '#007AFF', '#5856D6', '#AF52DE', '#8E8E93', '#22c55e', '#ef4444', '#f59e0b', '#06b6d4']) {
            const l = luminancia(color) as number;
            const texto = claseTextoSobreEstado(color) === 'text-white' ? 1 : negro;
            expect(contraste(l, texto)).toBeGreaterThanOrEqual(4.5);
        }
    });

    it('sin color o con un color raro, blanco como antes', () => {
        expect(claseTextoSobreEstado(null)).toBe('text-white');
        expect(claseTextoSobreEstado('var(--x)')).toBe('text-white');
    });
});

describe('nombreEstado', () => {
    it('agrega la sigla que se ve en el botón', () => {
        expect(nombreEstado({ nombre: 'Falta', codigo: 'F' })).toBe('Falta (F)');
    });

    it('no la repite si el nombre ya la trae', () => {
        expect(nombreEstado({ nombre: 'Jornada Incompleta (JI)', codigo: 'JI' })).toBe('Jornada Incompleta (JI)');
    });
});
