import {
    MAXIMO, VIDA_MS, borrarRecepcion, claveRecepcion, filasCambiadas, guardarRecepcion, leerRecepcion, lineasIniciales,
    marcarRecepcion, pendientesCustom, tieneCambios, type Almacen, type EstadoRecepcion, type PendientesRecepcion,
} from './borradorRecepcion';

const memoria = (): Almacen & { datos: Map<string, string> } => {
    const datos = new Map<string, string>();
    return { datos, getItem: k => datos.get(k) ?? null, setItem: (k, v) => { datos.set(k, v); }, removeItem: k => { datos.delete(k); } };
};

const P: PendientesRecepcion = {
    items: [{ item_id: 3, pendiente: 40 }, { item_id: 9, pendiente: 12 }, { item_id: 5, pendiente: 2.5 }],
    custom: [{ id: 71, pendiente: 6 }],
};

const contado = (): EstadoRecepcion => {
    const lineas = lineasIniciales(P);
    lineas[0] = { ...lineas[0], cantidad_recibida: 38, observacion: '2 trizados' };
    lineas[2] = { ...lineas[2], cantidad_recibida: 0 };
    return { lineas, custom: { 71: 4 }, cierreFinal: false };
};

const T0 = new Date('2026-12-04T14:10:00Z');

describe('borrador de «Registrar entrega» en el teléfono (el conteo no se pierde si la app se cierra)', () => {
    test('se guarda por usuario y solicitud, y vuelve alineado con los ítems de hoy', () => {
        const a = memoria();
        guardarRecepcion(8, 85, contado(), P, true, a, T0);
        expect([...a.datos.keys()]).toEqual([claveRecepcion(8)]);
        // Los ítems pueden venir en otro orden: se alinea por item_id, no por posición.
        const otroOrden: PendientesRecepcion = { ...P, items: [P.items[2], P.items[0], P.items[1]] };
        const b = leerRecepcion(8, 85, otroOrden, a, T0)!;
        expect(b.lineas.map(l => [l.item_id, l.cantidad_recibida])).toEqual([[5, 0], [3, 38], [9, 12]]);
        expect(b.lineas[1].observacion).toBe('2 trizados');
        expect(b.custom).toEqual({ 71: 4 });
        expect(b.abierta).toBe(true);
        expect(b.guardado_at).toBe(T0.toISOString());
        expect(leerRecepcion(8, 86, P, a, T0)).toBeNull(); // otra solicitud
        expect(leerRecepcion(9, 85, P, a, T0)).toBeNull(); // otro usuario en el mismo teléfono
    });

    test('igual a lo prellenado no se guarda (ni deja un «Retomamos» falso); si vuelve a lo prellenado se borra', () => {
        const a = memoria();
        const inicial: EstadoRecepcion = { lineas: lineasIniciales(P), custom: {}, cierreFinal: false };
        expect(tieneCambios(inicial, P)).toBe(false);
        guardarRecepcion(8, 85, inicial, P, true, a, T0);
        expect(a.datos.size).toBe(0);
        guardarRecepcion(8, 85, contado(), P, true, a, T0);
        expect(a.datos.size).toBe(1);
        guardarRecepcion(8, 85, inicial, P, true, a, T0);
        expect(a.datos.size).toBe(0);
        expect(tieneCambios({ ...inicial, cierreFinal: true }, P)).toBe(true);
        expect(tieneCambios({ ...inicial, custom: { 71: 1 } }, P)).toBe(true);
        expect(filasCambiadas(contado(), P)).toBe(3);
    });

    test('si cambió un pendiente (otro viaje registrado) o los ítems, se descarta ENTERO', () => {
        const casos: PendientesRecepcion[] = [
            { ...P, items: [{ item_id: 3, pendiente: 30 }, P.items[1], P.items[2]] },
            { ...P, items: [P.items[0], P.items[1]] },
            { ...P, items: [...P.items, { item_id: 77, pendiente: 1 }] },
            { ...P, custom: [{ id: 71, pendiente: 2 }] },
            { ...P, custom: [] },
        ];
        for (const hoy of casos) {
            const a = memoria();
            guardarRecepcion(8, 85, contado(), P, true, a, T0);
            expect(leerRecepcion(8, 85, hoy, a, T0)).toBeNull();
            expect(a.datos.size).toBe(0);
        }
    });

    test('vence a los 7 días; algo roto o de otra forma no se ofrece', () => {
        const a = memoria();
        guardarRecepcion(8, 85, contado(), P, false, a, T0);
        expect(leerRecepcion(8, 85, P, a, new Date(T0.getTime() + VIDA_MS - 1000))).not.toBeNull();
        expect(leerRecepcion(8, 85, P, a, new Date(T0.getTime() + VIDA_MS + 1000))).toBeNull();
        expect(a.datos.size).toBe(0);
        a.datos.set(claveRecepcion(8), '{roto');
        expect(leerRecepcion(8, 85, P, a, T0)).toBeNull();
        guardarRecepcion(8, 85, contado(), P, true, a, T0);
        const m = JSON.parse(a.datos.get(claveRecepcion(8))!);
        m[85].items[0].cantidad_recibida = 'x';
        a.datos.set(claveRecepcion(8), JSON.stringify(m));
        expect(leerRecepcion(8, 85, P, a, T0)).toBeNull();
    });

    test('marcar cerrada/abierta deja el conteo pero ya no abre el formulario solo; borrar lo quita', () => {
        const a = memoria();
        guardarRecepcion(8, 85, contado(), P, true, a, T0);
        guardarRecepcion(8, 90, contado(), P, true, a, T0);
        marcarRecepcion(8, 85, false, a);
        expect(leerRecepcion(8, 85, P, a, T0)!.abierta).toBe(false);
        expect(leerRecepcion(8, 85, P, a, T0)!.guardado_at).toBe(T0.toISOString());
        marcarRecepcion(8, 85, true, a);
        expect(leerRecepcion(8, 85, P, a, T0)!.abierta).toBe(true);
        marcarRecepcion(8, 85, false, a);
        expect(leerRecepcion(8, 90, P, a, T0)!.abierta).toBe(true);
        borrarRecepcion(8, 85, a);
        expect(leerRecepcion(8, 85, P, a, T0)).toBeNull();
        expect(leerRecepcion(8, 90, P, a, T0)).not.toBeNull();
        borrarRecepcion(8, 90, a);
        expect(a.datos.size).toBe(0);
        marcarRecepcion(8, 85, true, a); // sin borrador: no crea nada
        expect(a.datos.size).toBe(0);
    });

    test(`como mucho ${MAXIMO} solicitudes por usuario: se descartan las más antiguas y las vencidas`, () => {
        const a = memoria();
        guardarRecepcion(8, 1, contado(), P, false, a, new Date(T0.getTime() - VIDA_MS - 1000));
        for (let i = 0; i < MAXIMO + 2; i++) guardarRecepcion(8, 100 + i, contado(), P, false, a, new Date(T0.getTime() + i * 1000));
        const m = JSON.parse(a.datos.get(claveRecepcion(8))!);
        expect(Object.keys(m)).toHaveLength(MAXIMO);
        expect(m[1]).toBeUndefined();
        expect(m[100]).toBeUndefined();
        expect(m[101]).toBeUndefined();
        expect(m[100 + MAXIMO + 1]).toBeDefined();
    });

    test('pendientesCustom: aprobada (o pedida) menos lo ya recibido; los quitados por el aprobador no cuentan', () => {
        expect(pendientesCustom([
            { id: 1, cantidad: 10, cantidad_aprobada: 8, cantidad_recibida: 3 },
            { id: 2, cantidad: 5 },
            { id: 3, cantidad: 4, aprobado: false },
            { id: 4, cantidad: 2, cantidad_recibida: 9 },
        ])).toEqual([{ id: 1, aprob: 8, pendiente: 5 }, { id: 2, aprob: 5, pendiente: 5 }, { id: 4, aprob: 2, pendiente: 0 }]);
    });

    test('si el almacenamiento falla (privado, sin espacio) nada se rompe', () => {
        const roto: Almacen = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { throw new Error('x'); } };
        expect(() => guardarRecepcion(8, 85, contado(), P, true, roto, T0)).not.toThrow();
        expect(leerRecepcion(8, 85, P, roto, T0)).toBeNull();
        expect(() => marcarRecepcion(8, 85, false, roto)).not.toThrow();
        expect(() => borrarRecepcion(8, 85, roto)).not.toThrow();
        expect(leerRecepcion(8, 85, P, null, T0)).toBeNull();
    });
});
