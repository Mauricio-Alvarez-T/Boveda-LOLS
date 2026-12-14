import { obrasParaAgregar } from './obrasParaAgregar';

const OBRAS = [
    { id: 3, nombre: 'DOMEYKO' },
    { id: 10, nombre: 'EW 195' },
    { id: 14, nombre: 'OFICINA' },
];

describe('obrasParaAgregar', () => {
    it('al armar la lista esconde la obra de la lista', () => {
        expect(obrasParaAgregar(OBRAS, 10, false).map(o => o.id)).toEqual([3, 14]);
    });

    it('al registrar la asistencia ofrece también la obra de la lista, primera', () => {
        expect(obrasParaAgregar(OBRAS, 10, true).map(o => o.id)).toEqual([10, 3, 14]);
    });

    it('si la obra de la lista no viene entre las obras (inactiva), ofrece solo las otras', () => {
        expect(obrasParaAgregar(OBRAS, 99, true).map(o => o.id)).toEqual([3, 10, 14]);
    });
});
