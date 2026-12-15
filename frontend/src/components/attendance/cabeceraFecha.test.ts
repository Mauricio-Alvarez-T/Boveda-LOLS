import { BAJADA_PARA_PLEGAR, fechaCorta, plegarAlBajar } from './cabeceraFecha';

describe('cabecera de fecha del celular', () => {
    test('fechaCorta: día de la semana + día-mes', () => {
        expect(fechaCorta('2026-12-15')).toBe('Mar 15-12');
        expect(fechaCorta('2026-12-04')).toBe('Vie 04-12');
        expect(fechaCorta('2027-01-03')).toBe('Dom 03-01');
    });

    test('fechaCorta: lo que no es fecha se muestra tal cual', () => {
        expect(fechaCorta('')).toBe('');
        expect(fechaCorta('ayer')).toBe('ayer');
    });

    test('bajar la lista más del umbral pliega el selector', () => {
        expect(plegarAlBajar(0, BAJADA_PARA_PLEGAR).plegar).toBe(false);
        expect(plegarAlBajar(0, BAJADA_PARA_PLEGAR + 1).plegar).toBe(true);
    });

    test('abierto con la lista ya bajada: se cuenta desde ahí, no desde arriba', () => {
        expect(plegarAlBajar(400, 400).plegar).toBe(false);
        expect(plegarAlBajar(400, 440).plegar).toBe(false);
        expect(plegarAlBajar(400, 457).plegar).toBe(true);
    });

    test('subir no pliega, y el conteo parte de nuevo desde lo más alto', () => {
        expect(plegarAlBajar(400, 120)).toEqual({ plegar: false, desde: 120 });
        // Al cambiar de día la lista vuelve a cero: el primer píxel no lo cierra.
        expect(plegarAlBajar(400, 1)).toEqual({ plegar: false, desde: 1 });
    });
});
