jest.mock('../../services/api', () => ({ __esModule: true, default: { put: jest.fn(), post: jest.fn() } }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

import { toast } from 'sonner';
import api from '../../services/api';
import { guardarCrud } from './guardarCrud';

const http = api as unknown as { put: jest.Mock; post: jest.Mock };
const avisos = toast as unknown as { success: jest.Mock; error: jest.Mock };
const TEXTOS: [string, string, string] = ['Cargo actualizado', 'Cargo creado', 'Error al guardar cargo'];

describe('guardarCrud', () => {
    beforeEach(() => jest.clearAllMocks());

    it('existente → PUT a endpoint/id, avisa «actualizado» y llama onSuccess', async () => {
        http.put.mockResolvedValue({});
        const ok = jest.fn();
        expect(await guardarCrud('/cargos', { id: 7 }, { nombre: 'Jornal' }, TEXTOS, ok)).toBe(true);
        expect(http.put).toHaveBeenCalledWith('/cargos/7', { nombre: 'Jornal' });
        expect(http.post).not.toHaveBeenCalled();
        expect(avisos.success).toHaveBeenCalledWith('Cargo actualizado');
        expect(ok).toHaveBeenCalledTimes(1);
    });

    it('nuevo → POST al endpoint y avisa «creado»', async () => {
        http.post.mockResolvedValue({});
        expect(await guardarCrud('/cargos', null, { nombre: 'Capataz' }, TEXTOS)).toBe(true);
        expect(http.post).toHaveBeenCalledWith('/cargos', { nombre: 'Capataz' });
        expect(avisos.success).toHaveBeenCalledWith('Cargo creado');
    });

    it('error → muestra el del backend (o el por defecto) y NO llama onSuccess', async () => {
        const ok = jest.fn();
        http.post.mockRejectedValueOnce({ response: { data: { error: 'Ya existe' } } });
        expect(await guardarCrud('/cargos', undefined, {}, TEXTOS, ok)).toBe(false);
        expect(avisos.error).toHaveBeenLastCalledWith('Ya existe');
        http.post.mockRejectedValueOnce(new Error('red'));
        await guardarCrud('/cargos', undefined, {}, TEXTOS, ok);
        expect(avisos.error).toHaveBeenLastCalledWith('Error al guardar cargo');
        expect(ok).not.toHaveBeenCalled();
    });
});
