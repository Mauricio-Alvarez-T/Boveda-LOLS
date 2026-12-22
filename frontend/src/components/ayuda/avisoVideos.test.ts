import { CLAVE_AVISO, claveLocal, listaSecciones, tituloAviso, yaEsHora, yaLeSalio } from './avisoVideos';

describe('aviso «Videos nuevos»', () => {
    test('en la página real sale desde el 23-12-2026, no antes', () => {
        expect(yaEsHora('2026-12-22', false)).toBe(false);
        expect(yaEsHora('2026-12-23', false)).toBe(true);
        expect(yaEsHora('2027-01-04', false)).toBe(true);
    });

    test('en test sale desde ya, para probarlo', () => {
        expect(yaEsHora('2026-12-22', true)).toBe(true);
    });

    test('una sola vez: si quedó anotado en su cuenta, no vuelve a salir', () => {
        expect(yaLeSalio([])).toBe(false);
        expect(yaLeSalio(undefined)).toBe(false);
        expect(yaLeSalio([{ tutorial_id: 'asistencia' }])).toBe(false);
        expect(yaLeSalio([{ tutorial_id: 'asistencia' }, { tutorial_id: CLAVE_AVISO }])).toBe(true);
    });

    test('la clave cabe en la regla del servidor (minúsculas, números y guiones, hasta 64)', () => {
        expect(CLAVE_AVISO).toMatch(/^[a-z0-9-]{1,64}$/);
    });

    test('la marca del teléfono es de cada persona', () => {
        expect(claveLocal(7)).not.toBe(claveLocal(8));
    });

    test('las secciones se leen como se dicen', () => {
        expect(listaSecciones([])).toBe('');
        expect(listaSecciones(['Ideas'])).toBe('Ideas');
        expect(listaSecciones(['Asistencia', 'Inventario'])).toBe('Asistencia e Inventario');
        expect(listaSecciones(['Asistencia', 'Gestiones', 'Inventario', 'Ideas'])).toBe('Asistencia, Gestiones, Inventario e Ideas');
        expect(listaSecciones(['Inventario', 'Gestiones'])).toBe('Inventario y Gestiones');
    });

    test('el título dice cuántos', () => {
        expect(tituloAviso(1)).toBe('Hay un video nuevo para ti');
        expect(tituloAviso(17)).toBe('Hay 17 videos nuevos para ti');
    });
});
