import { llegaTodoEsteViaje, enviadosDeMenos } from './recepcionReglas';

describe('llegaTodoEsteViaje', () => {
    it('caso TRF-202610-0001: llegan 10 de 10 → llega todo (no quedan viajes)', () => {
        expect(llegaTodoEsteViaje([{ esteViaje: 10, pendiente: 10 }])).toBe(true);
    });

    it('llega menos de lo pendiente → quedan viajes', () => {
        expect(llegaTodoEsteViaje([{ esteViaje: 4, pendiente: 10 }])).toBe(false);
    });

    it('un ítem completo y otro no → quedan viajes', () => {
        expect(llegaTodoEsteViaje([{ esteViaje: 10, pendiente: 10 }, { esteViaje: 0, pendiente: 3 }])).toBe(false);
    });

    it('catálogo completo pero queda un personalizado → quedan viajes', () => {
        expect(llegaTodoEsteViaje([{ esteViaje: 10, pendiente: 10 }], [{ esteViaje: 0, pendiente: 5 }])).toBe(false);
    });

    it('declarar de más también completa', () => {
        expect(llegaTodoEsteViaje([{ esteViaje: 15, pendiente: 10 }])).toBe(true);
    });
});

describe('enviadosDeMenos', () => {
    it('pedido 50, enviado 10 → aparece con sus cantidades', () => {
        expect(enviadosDeMenos([
            { item_id: 1, item_descripcion: 'Camión pluma', unidad: 'U', cantidad_solicitada: 50, cantidad_enviada: 10 },
        ])).toEqual([{ descripcion: 'Camión pluma', unidad: 'U', pedida: 50, enviada: 10 }]);
    });

    it('enviado completo o sin enviada (no aprobado) → no aparece', () => {
        expect(enviadosDeMenos([
            { item_id: 1, cantidad_solicitada: 5, cantidad_enviada: 5 },
            { item_id: 2, cantidad_solicitada: 5, cantidad_enviada: null },
        ])).toEqual([]);
    });

    it('cantidades DECIMAL como string se comparan como número', () => {
        expect(enviadosDeMenos([{ item_id: 3, cantidad_solicitada: '10.0000', cantidad_enviada: '9.0000' }]))
            .toEqual([{ descripcion: 'Item #3', unidad: '', pedida: 10, enviada: 9 }]);
    });
});
