import { estadoCierre, ordenarVentas, contarSinCerrar, PUNTOS_CIERRE } from './ventaCierre.modelo';

describe('cierre de la venta (mig 165)', () => {
    test('cuatro puntos, en el orden pedido', () => {
        expect(PUNTOS_CIERRE.map(p => p.clave)).toEqual(['comprobante', 'seguro', 'tag', 'gps']);
    });

    test('estado: hechos de 4 y si está cerrada', () => {
        expect(estadoCierre({ faltantes: ['comprobante', 'gps'] })).toEqual({ disponible: true, hechos: 2, total: 4, completa: false });
        expect(estadoCierre({ faltantes: [] })).toEqual({ disponible: true, hechos: 4, total: 4, completa: true });
    });

    test('sin la mig 165 (faltantes null): no disponible y no cuenta como sin cerrar', () => {
        expect(estadoCierre({ faltantes: null }).disponible).toBe(false);
        expect(contarSinCerrar([{ faltantes: null }, { faltantes: ['tag'] }, { faltantes: [] }])).toBe(1);
    });

    test('las sin cerrar primero, sin cambiar el orden dentro de cada grupo', () => {
        const v = [
            { id: 1, faltantes: [] },
            { id: 2, faltantes: ['gps'] },
            { id: 3, faltantes: null },
            { id: 4, faltantes: ['comprobante'] },
        ] as { id: number; faltantes: ('gps' | 'comprobante')[] | null }[];
        expect(ordenarVentas(v).map(x => x.id)).toEqual([2, 4, 1, 3]);
    });
});
