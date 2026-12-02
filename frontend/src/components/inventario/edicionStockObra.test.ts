import { payloadStock, porcentajeDescuento } from './edicionStockObra';

describe('edición de stock de una obra (celular y escritorio de StockUbicacionTable)', () => {
    test('cantidad: redondea al entero; arriendo: va como override con decimales', () => {
        expect(payloadStock('7.6', 'cantidad')).toEqual({ cantidad: 8 });
        expect(payloadStock('12', 'cantidad')).toEqual({ cantidad: 12 });
        expect(payloadStock('1500.5', 'valor_arriendo')).toEqual({ valor_arriendo_override: 1500.5 });
        expect(payloadStock('0', 'cantidad')).toEqual({ cantidad: 0 });
    });

    test('vacío, texto o negativo: no se guarda (null → se cancela la edición)', () => {
        expect(payloadStock('', 'cantidad')).toBeNull();
        expect(payloadStock('abc', 'valor_arriendo')).toBeNull();
        expect(payloadStock('-1', 'cantidad')).toBeNull();
    });

    test('descuento: 0 a 100; fuera de rango o no numérico → null', () => {
        expect(porcentajeDescuento('15')).toBe(15);
        expect(porcentajeDescuento('0')).toBe(0);
        expect(porcentajeDescuento('100')).toBe(100);
        expect(porcentajeDescuento('12.5')).toBe(12.5);
        expect(porcentajeDescuento('101')).toBeNull();
        expect(porcentajeDescuento('-3')).toBeNull();
        expect(porcentajeDescuento('')).toBeNull();
    });
});
