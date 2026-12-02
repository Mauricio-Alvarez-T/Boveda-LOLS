jest.mock('../../services/api', () => ({ __esModule: true, default: { get: jest.fn() } }));

import api from '../../services/api';
import { cargarCatalogosFicha } from './catalogosFicha';

const http = api as unknown as { get: jest.Mock };
const resp = (data: unknown) => ({ data: { data } });

const EMPRESAS = [{ id: 1, razon_social: 'LOLS SpA', rut: '76.000.000-0' }];
const OBRAS = [{ id: 10, nombre: 'Domeyko' }];
const CARGOS = [{ id: 5, nombre: 'Jornal' }];

const responder = (falla?: string) => http.get.mockImplementation(async (url: string) => {
    if (falla && url.startsWith(falla)) throw Object.assign(new Error('x'), { response: { status: 403 } });
    if (url.startsWith('/empresas')) return resp(EMPRESAS);
    if (url.startsWith('/obras')) return resp(OBRAS);
    if (url.startsWith('/cargos')) return resp(CARGOS);
    throw new Error(url);
});

describe('cargarCatalogosFicha (empresas, obras y cargos de las fichas de trabajador)', () => {
    beforeEach(() => jest.clearAllMocks());

    test('pide las mismas URLs de siempre (activos; obras también de prueba) y arma las opciones', async () => {
        responder();
        expect(await cargarCatalogosFicha()).toEqual({
            empresas: [{ value: 1, label: 'LOLS SpA (76.000.000-0)' }],
            obras: [{ value: 10, label: 'Domeyko' }],
            cargos: [{ value: 5, label: 'Jornal' }],
        });
        expect(http.get.mock.calls.map(c => c[0])).toEqual([
            '/empresas?activo=true', '/obras?activo=true&incluir_prueba=true', '/cargos?activo=true',
        ]);
    });

    test('sin empresas: no las pide (la ficha de ingreso solo usa obras y cargos)', async () => {
        responder();
        expect(await cargarCatalogosFicha({ empresas: false })).toEqual({
            empresas: [], obras: [{ value: 10, label: 'Domeyko' }], cargos: [{ value: 5, label: 'Jornal' }],
        });
        expect(http.get.mock.calls.map(c => c[0])).toEqual(['/obras?activo=true&incluir_prueba=true', '/cargos?activo=true']);
    });

    test('empresa sin RUT en la etiqueta (reingreso)', async () => {
        responder();
        expect((await cargarCatalogosFicha({ empresaConRut: false })).empresas).toEqual([{ value: 1, label: 'LOLS SpA' }]);
    });

    test('por defecto, si una falla, falla todo (cada formulario muestra su propio error)', async () => {
        responder('/cargos');
        await expect(cargarCatalogosFicha()).rejects.toMatchObject({ response: { status: 403 } });
    });

    test('tolerante: la que falla queda vacía y las demás llegan (reingreso)', async () => {
        responder('/obras');
        expect(await cargarCatalogosFicha({ tolerante: true })).toEqual({
            empresas: [{ value: 1, label: 'LOLS SpA (76.000.000-0)' }], obras: [], cargos: [{ value: 5, label: 'Jornal' }],
        });
    });
});
