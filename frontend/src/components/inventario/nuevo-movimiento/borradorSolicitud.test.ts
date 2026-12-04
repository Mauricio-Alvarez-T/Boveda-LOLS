import {
    VIDA_MS, borrarBorrador, claveBorrador, contarItems, debeRetomar, guardarBorrador, leerBorrador, marcarCerrada,
    quitarInexistentes, tieneContenido, type Almacen, type EstadoSolicitud,
} from './borradorSolicitud';

const memoria = (): Almacen & { datos: Map<string, string> } => {
    const datos = new Map<string, string>();
    return { datos, getItem: k => datos.get(k) ?? null, setItem: (k, v) => { datos.set(k, v); }, removeItem: k => { datos.delete(k); } };
};

const vacio = (): EstadoSolicitud => ({
    paso: 0, origen: { tipo: 'central' }, destino: null, ordenGerencia: false,
    cart: [], customItems: [], motivo: '', observaciones: '', requierePionetas: false, cantidadPionetas: 0,
});

const armado = (): EstadoSolicitud => ({
    ...vacio(),
    paso: 1,
    destino: { tipo: 'obra', id: 17 },
    cart: [{ item_id: 3, cantidad: 40 }, { item_id: 9, cantidad: 12 }],
    // Una fila a medio escribir (sin cantidad) también se guarda: así está al volver.
    customItems: [{ descripcion: 'Arena', cantidad: 0.5, unidad: 'm³' }, { descripcion: 'Clav', cantidad: 0 }],
    observaciones: 'Para el lunes',
});

const T0 = new Date('2026-12-04T10:42:00Z');

describe('borrador de «Nueva solicitud» en el teléfono (la lista no se pierde si la app se cierra)', () => {
    test('se guarda por usuario y vuelve igual, con la hora y si la página estaba abierta', () => {
        const a = memoria();
        guardarBorrador(8, armado(), true, a, T0);
        expect([...a.datos.keys()]).toEqual([claveBorrador(8)]);
        const b = leerBorrador(8, a, T0);
        expect(b).not.toBeNull();
        expect(b!.cart).toEqual(armado().cart);
        expect(b!.customItems).toEqual(armado().customItems);
        expect(b!.paso).toBe(1);
        expect(b!.destino).toEqual({ tipo: 'obra', id: 17 });
        expect(b!.observaciones).toBe('Para el lunes');
        expect(b!.abierta).toBe(true);
        expect(b!.guardado_at).toBe(T0.toISOString());
        // Otro usuario en el mismo teléfono no lo ve.
        expect(leerBorrador(9, a, T0)).toBeNull();
    });

    test('vence a los 7 días: después ya no se ofrece y se borra', () => {
        const a = memoria();
        guardarBorrador(8, armado(), false, a, T0);
        expect(leerBorrador(8, a, new Date(T0.getTime() + VIDA_MS - 1000))).not.toBeNull();
        expect(leerBorrador(8, a, new Date(T0.getTime() + VIDA_MS + 1000))).toBeNull();
        expect(a.datos.size).toBe(0);
    });

    test('algo que no tiene la forma de hoy (otra versión, JSON roto, de otro usuario) no se ofrece', () => {
        const a = memoria();
        a.datos.set(claveBorrador(8), '{roto');
        expect(leerBorrador(8, a, T0)).toBeNull();
        a.datos.set(claveBorrador(8), JSON.stringify({ v: 99, usuario_id: 8, guardado_at: T0.toISOString(), cart: [] }));
        expect(leerBorrador(8, a, T0)).toBeNull();
        guardarBorrador(8, armado(), true, a, T0);
        const crudo = JSON.parse(a.datos.get(claveBorrador(8))!);
        a.datos.set(claveBorrador(8), JSON.stringify({ ...crudo, usuario_id: 5 }));
        expect(leerBorrador(8, a, T0)).toBeNull();
        a.datos.set(claveBorrador(8), JSON.stringify({ ...crudo, cart: 'no' }));
        expect(leerBorrador(8, a, T0)).toBeNull();
    });

    test('filas sueltas inválidas se descartan sin perder el resto; el paso queda entre 0 y 2', () => {
        const a = memoria();
        guardarBorrador(8, armado(), true, a, T0);
        const crudo = JSON.parse(a.datos.get(claveBorrador(8))!);
        a.datos.set(claveBorrador(8), JSON.stringify({
            ...crudo, paso: 7,
            cart: [...crudo.cart, { item_id: 'x', cantidad: 2 }, { item_id: 4, cantidad: -1 }, null],
            customItems: [...crudo.customItems, { cantidad: 3 }],
            origen: { tipo: 'marte' },
        }));
        const b = leerBorrador(8, a, T0)!;
        expect(b.cart).toEqual(armado().cart);
        expect(b.customItems).toEqual(armado().customItems);
        expect(b.paso).toBe(1);
        expect(b.origen).toEqual({ tipo: 'central' });
    });

    test('marcarCerrada deja la lista pero ya no vuelve sola al abrir la app', () => {
        const a = memoria();
        guardarBorrador(8, armado(), true, a, T0);
        expect(debeRetomar(8, a, T0)).toBe(true);
        marcarCerrada(8, a);
        expect(debeRetomar(8, a, T0)).toBe(false);
        expect(leerBorrador(8, a, T0)!.cart).toHaveLength(2);
        expect(leerBorrador(8, a, T0)!.guardado_at).toBe(T0.toISOString());
        borrarBorrador(8, a);
        expect(a.datos.size).toBe(0);
        marcarCerrada(8, a); // sin borrador: no crea nada
        expect(a.datos.size).toBe(0);
    });

    test('tieneContenido y contarItems: lo que vale la pena guardar y lo que se muestra', () => {
        expect(tieneContenido(vacio())).toBe(false);
        expect(tieneContenido({ ...vacio(), customItems: [{ descripcion: '  ', cantidad: 0 }] })).toBe(false);
        expect(tieneContenido({ ...vacio(), customItems: [{ descripcion: 'Arena', cantidad: 0 }] })).toBe(true);
        expect(tieneContenido({ ...vacio(), cart: [{ item_id: 1, cantidad: 1 }] })).toBe(true);
        expect(contarItems(armado())).toBe(4);
    });

    test('quitarInexistentes saca del carrito lo que ya no está en el catálogo', () => {
        const r = quitarInexistentes([{ item_id: 3, cantidad: 40 }, { item_id: 9, cantidad: 12 }], new Set([3, 5]));
        expect(r.cart).toEqual([{ item_id: 3, cantidad: 40 }]);
        expect(r.quitados).toBe(1);
        const igual = [{ item_id: 3, cantidad: 1 }];
        expect(quitarInexistentes(igual, new Set([3])).cart).toBe(igual);
    });

    test('si el almacenamiento falla (privado, sin espacio) nada se rompe', () => {
        const roto: Almacen = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { throw new Error('x'); } };
        expect(() => guardarBorrador(8, armado(), true, roto, T0)).not.toThrow();
        expect(leerBorrador(8, roto, T0)).toBeNull();
        expect(() => marcarCerrada(8, roto)).not.toThrow();
        expect(() => borrarBorrador(8, roto)).not.toThrow();
        expect(debeRetomar(8, null, T0)).toBe(false);
    });
});
