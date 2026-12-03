jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn() } }));

import api from '../services/api';
import { crearStore, REFRESCO_MS } from './crearStoreContador';

const http = api as unknown as { get: jest.Mock };
const leerTotal = (d: unknown) => ({ total: Number((d as { total?: number } | null)?.total) || 0 });

describe('crearStore (contadores del menú: Ideas y Errores de Soporte)', () => {
    beforeEach(() => { jest.clearAllMocks(); jest.useRealTimers(); });

    test('carga, avisa a los suscritos y comparte una sola request en vuelo', async () => {
        http.get.mockResolvedValue({ data: { data: { total: 4 } } });
        const store = crearStore({ total: 0 }, '/x/count', leerTotal);
        const aviso = jest.fn();
        store.subscribe(aviso);
        const a = store.cargar();
        const b = store.cargar();
        expect(a).toBe(b);
        await a;
        expect(http.get).toHaveBeenCalledTimes(1);
        expect(http.get).toHaveBeenCalledWith('/x/count');
        expect(store.get()).toEqual({ total: 4 });
        expect(aviso).toHaveBeenCalledTimes(1);
    });

    test('si falla, se queda con el último valor y no avisa', async () => {
        const store = crearStore({ total: 0 }, '/x/count', leerTotal);
        http.get.mockResolvedValueOnce({ data: { data: { total: 2 } } });
        await store.cargar();
        http.get.mockRejectedValueOnce(new Error('sin red'));
        const aviso = jest.fn();
        store.subscribe(aviso);
        await store.cargar();
        expect(store.get()).toEqual({ total: 2 });
        expect(aviso).not.toHaveBeenCalled();
    });

    test('una respuesta sin `data` se lee como undefined (no rompe)', async () => {
        http.get.mockResolvedValue({});
        const store = crearStore({ total: 9 }, '/x/count', leerTotal);
        await store.cargar();
        expect(store.get()).toEqual({ total: 0 });
    });

    test('montar: el primero carga y arma el refresco de 5 min; el último en irse lo apaga', () => {
        jest.useFakeTimers();
        http.get.mockResolvedValue({ data: { data: { total: 1 } } });
        const store = crearStore({ total: 0 }, '/x/count', leerTotal);
        const soltarA = store.montar();
        const soltarB = store.montar();
        expect(http.get).toHaveBeenCalledTimes(1);
        soltarA();
        expect(jest.getTimerCount()).toBe(1);
        soltarB();
        expect(jest.getTimerCount()).toBe(0);
        expect(REFRESCO_MS).toBe(5 * 60 * 1000);
    });
});
