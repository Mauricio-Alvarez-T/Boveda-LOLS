import { sitioWebFotoConfig, sitioWebVideoConfig, statusDomains } from '../../../utils/statusConfig';

describe('estados de un video del sitio (bloque 6)', () => {
    it('tiene los mismos estados que una foto, en masculino', () => {
        expect(Object.keys(sitioWebVideoConfig).sort()).toEqual(Object.keys(sitioWebFotoConfig).sort());
        expect(sitioWebVideoConfig.rechazada.label).toBe('Rechazado');
        expect(sitioWebVideoConfig.aprobada.label).toBe('Aprobado');
        expect(statusDomains.sitioWebVideo).toBe(sitioWebVideoConfig);
    });
});
