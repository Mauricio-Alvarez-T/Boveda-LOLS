import {
    initCustomEdits, buildNuevosPayload, customFaltaOrigen, contarAprobados,
    type CustomEdit, type CustomItemSrc, type CustomNuevo,
} from './customAprobacion';

const pedido = (extra: Partial<CustomItemSrc> = {}): CustomItemSrc => ({
    id: 81, descripcion: 'Cemento especial', cantidad: 2, unidad: 'un', ...extra,
});
const nuevo = (extra: Partial<CustomNuevo> = {}): CustomNuevo => ({
    _k: 1, descripcion: 'Arena', cantidad: 3, unidad: 'm3', observacion: '', fuente: 'comprar', origen_obra_id: null, ...extra,
});

describe('initCustomEdits', () => {
    it('ítem recién pedido: aprobado, se compra, con la cantidad pedida (lo que se envía al confirmar sin tocar nada)', () => {
        expect(initCustomEdits([pedido()])).toEqual([{
            id: 81, descripcion: 'Cemento especial', unidad: 'un', cantidad_aprobada: 2,
            aprobado: true, nota_aprobador: '', fuente: 'comprar', origen_obra_id: null,
        }]);
    });

    it('respeta lo ya decidido: cantidad aprobada (aunque sea 0), no aprobado, nota y origen', () => {
        const [e] = initCustomEdits([pedido({ cantidad_aprobada: 0, aprobado: false, nota_aprobador: 'sin stock', fuente: 'obra', origen_obra_id: 17 })]);
        expect(e).toMatchObject({ cantidad_aprobada: 0, aprobado: false, nota_aprobador: 'sin stock', fuente: 'obra', origen_obra_id: 17 });
    });

    it('sin unidad → vacío; cantidad inválida → 1; fuente desconocida → comprar', () => {
        const [e] = initCustomEdits([pedido({ unidad: null, cantidad: Number('x'), fuente: undefined })]);
        expect(e).toMatchObject({ unidad: '', cantidad_aprobada: 1, fuente: 'comprar' });
    });

    it('la cantidad aprobada que llega como texto (DECIMAL de MySQL) se pasa a número', () => {
        const [e] = initCustomEdits([pedido({ cantidad_aprobada: '1.5000' as unknown as number })]);
        expect(e.cantidad_aprobada).toBe(1.5);
    });
});

describe('buildNuevosPayload', () => {
    it('descarta filas sin descripción y recorta textos', () => {
        expect(buildNuevosPayload([nuevo({ descripcion: '  Arena  ', unidad: ' m3 ', observacion: ' fina ' }), nuevo({ _k: 2, descripcion: '   ' })]))
            .toEqual([{ descripcion: 'Arena', cantidad: 3, unidad: 'm3', observacion: 'fina', fuente: 'comprar', origen_obra_id: null }]);
    });

    it('unidad y observación vacías no viajan; cantidad inválida → 1', () => {
        expect(buildNuevosPayload([nuevo({ unidad: '', observacion: '  ', cantidad: 0 })]))
            .toEqual([{ descripcion: 'Arena', cantidad: 1, unidad: undefined, observacion: undefined, fuente: 'comprar', origen_obra_id: null }]);
    });

    it('la obra de origen solo viaja si se trae de obra', () => {
        expect(buildNuevosPayload([nuevo({ fuente: 'obra', origen_obra_id: 17 })])[0].origen_obra_id).toBe(17);
        expect(buildNuevosPayload([nuevo({ fuente: 'comprar', origen_obra_id: 17 })])[0].origen_obra_id).toBeNull();
    });
});

describe('customFaltaOrigen', () => {
    const edit = (extra: Partial<CustomEdit> = {}): CustomEdit => ({ ...initCustomEdits([pedido()])[0], ...extra });

    it('nada marcado «traer de obra» → no falta', () => {
        expect(customFaltaOrigen([edit()], [nuevo()])).toBe(false);
    });
    it('pedido aprobado a traer de obra sin obra elegida → falta', () => {
        expect(customFaltaOrigen([edit({ fuente: 'obra' })], [])).toBe(true);
        expect(customFaltaOrigen([edit({ fuente: 'obra', origen_obra_id: 17 })], [])).toBe(false);
    });
    it('un pedido quitado (no aprobado) no bloquea', () => {
        expect(customFaltaOrigen([edit({ fuente: 'obra', aprobado: false })], [])).toBe(false);
    });
    it('ítem nuevo a traer de obra sin obra → falta, salvo que esté sin descripción', () => {
        expect(customFaltaOrigen([], [nuevo({ fuente: 'obra' })])).toBe(true);
        expect(customFaltaOrigen([], [nuevo({ fuente: 'obra', descripcion: ' ' })])).toBe(false);
    });
});

describe('contarAprobados', () => {
    it('pedidos que siguen marcados + nuevos con descripción', () => {
        const edits = initCustomEdits([pedido(), pedido({ id: 82, aprobado: false })]);
        expect(contarAprobados(edits, [nuevo(), nuevo({ _k: 2, descripcion: '' })])).toBe(2);
        expect(contarAprobados([], [])).toBe(0);
    });
});
