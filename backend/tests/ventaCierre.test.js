const { faltantesDeVenta, ventaCompleta, textoFaltantes, PUNTOS } = require('../src/services/ventaCierre');

describe('ventaCierre', () => {
    const vacia = { comprobante_nombre: null, seguro_baja: 0, tag_devuelto: 0, gps_baja: 0 };
    const cerrada = { comprobante_nombre: 'venta.pdf', seguro_baja: 1, tag_devuelto: 1, gps_baja: 1 };

    test('una venta recién hecha le faltan los cuatro puntos, en orden', () => {
        expect(faltantesDeVenta(vacia)).toEqual(['comprobante', 'seguro', 'tag', 'gps']);
        expect(ventaCompleta(vacia)).toBe(false);
    });

    test('con comprobante y las tres casillas queda cerrada', () => {
        expect(faltantesDeVenta(cerrada)).toEqual([]);
        expect(ventaCompleta(cerrada)).toBe(true);
    });

    test('el comprobante del TAG no cuenta: solo la casilla', () => {
        expect(ventaCompleta({ ...cerrada, tag_comprobante_nombre: null })).toBe(true);
        expect(faltantesDeVenta({ ...cerrada, tag_devuelto: 0, tag_comprobante_nombre: 'tag.pdf' })).toEqual(['tag']);
    });

    test('las casillas llegan de MySQL como 0/1 (o true/false)', () => {
        expect(faltantesDeVenta({ ...cerrada, seguro_baja: '0' })).toEqual(['seguro']);
        expect(faltantesDeVenta({ ...cerrada, gps_baja: true })).toEqual([]);
    });

    test('sin venta: todo falta', () => {
        expect(faltantesDeVenta(null)).toEqual(PUNTOS.map(p => p.clave));
    });

    test('texto de lo que falta', () => {
        expect(textoFaltantes(['gps'])).toBe('baja del GPS');
        expect(textoFaltantes(['comprobante', 'gps'])).toBe('comprobante de venta y baja del GPS');
        expect(textoFaltantes(['comprobante', 'seguro', 'tag'])).toBe('comprobante de venta, baja del seguro y devolución del TAG');
        expect(textoFaltantes([])).toBe('');
    });
});
