import { alAbrir, alEntrar, claveVista, leerPasos, vistaDeParams } from './pasosHoja';

const vista = (q: string) => vistaDeParams(new URLSearchParams(q));

describe('vistaDeParams', () => {
    it('sin nada más, las listas del mes', () => {
        expect(vista('tab=actividades')).toEqual({ tipo: 'listas' });
    });
    it('abre una lista por su número, aunque también diga «nueva»', () => {
        expect(vista('tab=actividades&actividadId=12')).toEqual({ tipo: 'lista', id: 12 });
        expect(vista('actividadId=12&nueva=1')).toEqual({ tipo: 'lista', id: 12 });
    });
    it('lista nueva', () => {
        expect(vista('tab=actividades&nueva=1')).toEqual({ tipo: 'nueva' });
    });
    it('un número que no sirve cae en las listas', () => {
        for (const malo of ['abc', '0', '-3', '1.5', '']) expect(vista(`actividadId=${malo}`)).toEqual({ tipo: 'listas' });
    });
    it('cada lista es una pantalla distinta', () => {
        expect(claveVista({ tipo: 'lista', id: 1 })).not.toBe(claveVista({ tipo: 'lista', id: 2 }));
    });
});

describe('pasos para volver', () => {
    it('pasar lista → listas → una lista: cerrar retrocede dos y la flecha, una', () => {
        const listas = alAbrir();
        expect(listas).toEqual({ aPasarLista: 1, aListas: false });
        expect(alEntrar(listas)).toEqual({ aPasarLista: 2, aListas: true });
    });
    it('por un enlace directo no se sabe dónde quedó pasar lista, pero sí las listas', () => {
        const directo = leerPasos(null);
        expect(directo).toEqual({ aPasarLista: null, aListas: false });
        expect(alEntrar(directo)).toEqual({ aPasarLista: null, aListas: true });
    });
    it('lee el historial y no se cree lo que no entiende', () => {
        expect(leerPasos({ hoja: { aPasarLista: 2, aListas: true } })).toEqual({ aPasarLista: 2, aListas: true });
        expect(leerPasos({ otra: 'página' })).toEqual({ aPasarLista: null, aListas: false });
        expect(leerPasos({ hoja: { aPasarLista: 0, aListas: 'sí' } })).toEqual({ aPasarLista: null, aListas: false });
    });
});
