import { estaEnTodo, GRUPOS_TODO, ponerEnPuesto, puestoBajoElDedo, puestosDe, seccionDeRuta, type ClaveModulo } from './puestosBarra';
import { SECCIONES_MENU, type ClaveMenu } from './menuLateral';

const TODAS = SECCIONES_MENU.map(s => s.clave);

describe('«Su barra» del celular', () => {
    test('sin nada elegido: lo que más se usa', () => {
        expect(puestosDe(null, TODAS)).toEqual(['asistencia', 'gestiones', 'inventario']);
    });

    test('respeta lo elegido y su orden', () => {
        expect(puestosDe(['soporte', 'vehiculos', 'asistencia'], TODAS)).toEqual(['soporte', 'vehiculos', 'asistencia']);
    });

    test('un módulo que ya no le toca (o un dato roto) se reemplaza, sin repetir', () => {
        const ve: ClaveMenu[] = ['inicio', 'asistencia', 'inventario', 'ayuda', 'gestiones'];
        expect(puestosDe(['soporte', 'inventario', 'inventario', 7, 'inicio'], ve)).toEqual(['inventario', 'asistencia', 'gestiones']);
        expect(puestosDe({ a: 1 }, ve)).toEqual(['asistencia', 'gestiones', 'inventario']);
        expect(puestosDe('asistencia', ve)).toEqual(['asistencia', 'gestiones', 'inventario']);
    });

    test('con pocos módulos hay menos puestos, nunca huecos', () => {
        expect(puestosDe(null, ['inicio', 'ayuda'])).toEqual(['ayuda']);
        expect(puestosDe(null, ['inicio'])).toEqual([]);
    });

    test('toda sección del menú puede quedar fija y está en un solo grupo de «Todo»', () => {
        const enGrupos = GRUPOS_TODO.flatMap(g => g.claves);
        expect([...enGrupos].sort()).toEqual(TODAS.filter(c => c !== 'inicio').sort());
        TODAS.filter(c => c !== 'inicio').forEach(c => expect(puestosDe(null, ['inicio', c])).toEqual([c]));
    });

    test('poner un módulo nuevo saca al que estaba; uno que ya estaba cambia de lugar', () => {
        const p: ClaveModulo[] = ['asistencia', 'gestiones', 'inventario'];
        expect(ponerEnPuesto(p, 'vehiculos', 1)).toEqual(['asistencia', 'vehiculos', 'inventario']);
        expect(ponerEnPuesto(p, 'inventario', 0)).toEqual(['inventario', 'gestiones', 'asistencia']);
        expect(ponerEnPuesto(p, 'gestiones', 1)).toEqual(p);
        expect(ponerEnPuesto(p, 'vehiculos', 3)).toEqual(p);
        expect(p).toEqual(['asistencia', 'gestiones', 'inventario']);
    });

    test('sección de una dirección', () => {
        expect(seccionDeRuta(SECCIONES_MENU, '/')?.clave).toBe('inicio');
        expect(seccionDeRuta(SECCIONES_MENU, '/consultas')?.clave).toBe('gestiones');
        expect(seccionDeRuta(SECCIONES_MENU, '/ideas')?.clave).toBe('revisar_ideas');
        expect(seccionDeRuta(SECCIONES_MENU, '/costos/12')?.clave).toBe('presupuestos');
        expect(seccionDeRuta(SECCIONES_MENU, '/no-existe')).toBeNull();
    });

    test('«Todo» abierto es una marca del historial', () => {
        expect(estaEnTodo({ todo: true })).toBe(true);
        expect(estaEnTodo({ abrirInicio: 'asistencia' })).toBe(false);
        expect(estaEnTodo(null)).toBe(false);
    });

    test('el dedo cae en un puesto cuando llega a la barra', () => {
        const cajas = [{ left: 80, right: 150, top: 780 }, { left: 155, right: 225, top: 780 }];
        expect(puestoBajoElDedo(cajas, 100, 600)).toBe(-1);
        expect(puestoBajoElDedo(cajas, 100, 760)).toBe(0);
        expect(puestoBajoElDedo(cajas, 200, 830)).toBe(1);
        expect(puestoBajoElDedo(cajas, 20, 800)).toBe(-1);
    });
});
