import {
    MAXIMO, VIDA_MS, anotarCambio, aplicarParches, borrarLista, claveDia, claveLista, firmaDia, leerLista,
    type Almacen, type FilaGuardada,
} from './borradorLista';

const memoria = (): Almacen & { datos: Map<string, string> } => {
    const datos = new Map<string, string>();
    return { datos, getItem: k => datos.get(k) ?? null, setItem: (k, v) => { datos.set(k, v); }, removeItem: k => { datos.delete(k); } };
};

const IDS = [11, 12, 13];
const GUARDADAS: FilaGuardada[] = [{ trabajador_id: 12, id: 900, estado_id: 1, hora_entrada: '08:00', horas_extra: '0.00' }];
const FIRMA = firmaDia(GUARDADAS, IDS);
const DIA = claveDia(53, '2026-12-04');
const T0 = new Date('2026-12-04T11:00:00Z');

describe('borrador de la lista del día en el teléfono (no se pierde si la app se cierra antes de «Guardar»)', () => {
    test('los cambios se suman por trabajador y vuelven para el mismo día, obra y usuario', () => {
        const a = memoria();
        anotarCambio(8, DIA, FIRMA, 11, { estado_id: 3 }, a, T0);
        anotarCambio(8, DIA, FIRMA, 11, { observacion: 'Llegó tarde', hora_entrada: '09:15' }, a, T0);
        anotarCambio(8, DIA, FIRMA, 13, { horas_extra: 1.5 }, a, new Date(T0.getTime() + 60_000));
        expect([...a.datos.keys()]).toEqual([claveLista(8)]);
        const b = leerLista(8, DIA, FIRMA, IDS, a, T0)!;
        expect(b.parches).toEqual({ 11: { estado_id: 3, observacion: 'Llegó tarde', hora_entrada: '09:15' }, 13: { horas_extra: 1.5 } });
        expect(b.guardado_at).toBe(new Date(T0.getTime() + 60_000).toISOString());
        expect(leerLista(8, claveDia(53, '2026-12-03'), FIRMA, IDS, a, T0)).toBeNull(); // otro día
        expect(leerLista(8, claveDia(54, '2026-12-04'), FIRMA, IDS, a, T0)).toBeNull(); // otra obra
        expect(leerLista(9, DIA, FIRMA, IDS, a, T0)).toBeNull(); // otro usuario en el mismo teléfono
        expect(claveDia(null, '2026-12-04')).toBe('ALL_2026-12-04');
    });

    test('si alguien guardó la lista o cambió quién está, el borrador se descarta ENTERO', () => {
        const casos: [FilaGuardada[], number[]][] = [
            [[...GUARDADAS, { trabajador_id: 11, id: 901, estado_id: 1 }], IDS], // alguien más guardó una fila
            [[{ ...GUARDADAS[0], estado_id: 2 }], IDS], // cambió una fila guardada
            [[{ ...GUARDADAS[0], horas_extra: 2 }], IDS],
            [GUARDADAS, [11, 12, 13, 14]], // entró un trabajador
            [GUARDADAS, [11, 12]], // salió uno
        ];
        for (const [guardadas, ids] of casos) {
            const a = memoria();
            anotarCambio(8, DIA, FIRMA, 11, { estado_id: 3 }, a, T0);
            const firmaHoy = firmaDia(guardadas, ids);
            expect(firmaHoy).not.toBe(FIRMA);
            expect(leerLista(8, DIA, firmaHoy, ids, a, T0)).toBeNull();
            expect(a.datos.size).toBe(0);
        }
        // El orden en que llegan las filas o los ids no cambia la firma; «0.00» y 0 horas extra son lo mismo.
        expect(firmaDia([{ ...GUARDADAS[0], horas_extra: 0 }], [13, 11, 12])).toBe(FIRMA);
    });

    test('un cambio anotado con otra firma parte de cero (no arrastra cambios de una lista que ya cambió)', () => {
        const a = memoria();
        anotarCambio(8, DIA, FIRMA, 11, { estado_id: 3 }, a, T0);
        const nueva = firmaDia([], IDS);
        anotarCambio(8, DIA, nueva, 12, { estado_id: 2 }, a, T0);
        expect(leerLista(8, DIA, nueva, IDS, a, T0)!.parches).toEqual({ 12: { estado_id: 2 } });
    });

    test('vence a los 7 días; datos rotos, campos desconocidos o un trabajador que no está no se ofrecen', () => {
        const a = memoria();
        anotarCambio(8, DIA, FIRMA, 11, { estado_id: 3 }, a, T0);
        expect(leerLista(8, DIA, FIRMA, IDS, a, new Date(T0.getTime() + VIDA_MS - 1000))).not.toBeNull();
        expect(leerLista(8, DIA, FIRMA, IDS, a, new Date(T0.getTime() + VIDA_MS + 1000))).toBeNull();
        expect(a.datos.size).toBe(0);
        a.datos.set(claveLista(8), '{roto');
        expect(leerLista(8, DIA, FIRMA, IDS, a, T0)).toBeNull();
        anotarCambio(8, DIA, FIRMA, 11, { estado_id: 3, rut: 'x', registrado_por: 5 } as never, a, T0);
        expect(leerLista(8, DIA, FIRMA, IDS, a, T0)!.parches).toEqual({ 11: { estado_id: 3 } });
        anotarCambio(8, DIA, FIRMA, 77, { estado_id: 3 }, a, T0);
        expect(leerLista(8, DIA, FIRMA, IDS, a, T0)).toBeNull();
        anotarCambio(8, DIA, FIRMA, 11, { estado_id: 'A' } as never, a, T0); // nada válido: no se anota
        expect(a.datos.size).toBe(0);
    });

    test('borrar quita solo ese día; como mucho MAXIMO días por usuario', () => {
        const a = memoria();
        anotarCambio(8, DIA, FIRMA, 11, { estado_id: 3 }, a, T0);
        anotarCambio(8, claveDia(53, '2026-12-03'), FIRMA, 11, { estado_id: 3 }, a, T0);
        borrarLista(8, DIA, a);
        expect(leerLista(8, DIA, FIRMA, IDS, a, T0)).toBeNull();
        expect(leerLista(8, claveDia(53, '2026-12-03'), FIRMA, IDS, a, T0)).not.toBeNull();
        for (let i = 0; i < MAXIMO + 2; i++) anotarCambio(8, claveDia(100 + i, '2026-12-04'), FIRMA, 11, { estado_id: 1 }, a, new Date(T0.getTime() + (i + 1) * 1000));
        expect(Object.keys(JSON.parse(a.datos.get(claveLista(8))!))).toHaveLength(MAXIMO);
        expect(leerLista(8, claveDia(100 + MAXIMO + 1, '2026-12-04'), FIRMA, IDS, a, T0)).not.toBeNull();
    });

    test('aplicarParches pisa solo lo cambiado y no toca la lista original', () => {
        const lista = { 11: { estado_id: 1, hora_entrada: '08:00', observacion: '' }, 12: { estado_id: 1, hora_entrada: '08:00', observacion: '' } };
        const r = aplicarParches(lista, { 11: { estado_id: 3, hora_entrada: null }, 99: { estado_id: 2 } });
        expect(r[11]).toEqual({ estado_id: 3, hora_entrada: null, observacion: '' });
        expect(r[12]).toBe(lista[12]);
        expect(r[99]).toBeUndefined();
        expect(lista[11].estado_id).toBe(1);
    });

    test('si el almacenamiento falla (privado, sin espacio) nada se rompe', () => {
        const roto: Almacen = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { throw new Error('x'); } };
        expect(() => anotarCambio(8, DIA, FIRMA, 11, { estado_id: 3 }, roto, T0)).not.toThrow();
        expect(leerLista(8, DIA, FIRMA, IDS, roto, T0)).toBeNull();
        expect(() => borrarLista(8, DIA, roto)).not.toThrow();
        expect(leerLista(8, DIA, FIRMA, IDS, null, T0)).toBeNull();
    });
});
