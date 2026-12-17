import { crearPilaPaginas, MARCA_PAGINA, type Historial } from './pilaPaginas';

/**
 * Historial de mentira. Como el del navegador, un `go()` del código no cambia de entrada en el acto: llega después, con
 * su `popstate` (aquí, al llamar `terminarTarea()`). El Atrás de la persona sí avisa en el acto.
 */
function montar() {
    const entradas: unknown[] = [{ ruta: '/asistencia' }];
    let i = 0;
    const saltos: number[] = [];
    const diferidas: Array<() => void> = [];
    const h: Historial = {
        get state() { return entradas[i]; },
        pushState(data) { entradas.splice(i + 1); entradas.push(data); i++; },
        go(delta) { saltos.push(delta); },
    };
    const pila = crearPilaPaginas(h, f => { diferidas.push(f); });
    const terminarTarea = () => {
        while (diferidas.length) diferidas.shift()!();
        while (saltos.length) { i = Math.max(0, i + saltos.shift()!); pila.alPop(); }
    };
    return {
        pila,
        terminarTarea,
        atras() { if (i > 0) { i--; pila.alPop(); } },
        navegar(ruta: string) { h.pushState({ ruta }, ''); },
        indice: () => i,
        estado: () => entradas[i] as Record<string, unknown>,
    };
}

describe('crearPilaPaginas', () => {
    it('abrir deja una entrada marcada, con lo que ya tenía la entrada de abajo', () => {
        const t = montar();
        t.pila.abrir(() => false);
        expect(t.indice()).toBe(1);
        expect(t.estado()[MARCA_PAGINA]).toBe(true);
        expect(t.estado().ruta).toBe('/asistencia');
    });

    it('Atrás de la persona: si la página se cierra, no se vuelve a poner la entrada', () => {
        const t = montar();
        const alAtras = jest.fn(() => false);
        const cerrar = t.pila.abrir(alAtras);
        t.atras();
        expect(alAtras).toHaveBeenCalledTimes(1);
        cerrar();          // al desmontarse: su entrada ya no está, no retrocede de nuevo
        t.terminarTarea();
        expect(t.indice()).toBe(0);
    });

    it('Atrás de la persona: si la página se queda (paso anterior o no quiso perder cambios), vuelve a poner la entrada', () => {
        const t = montar();
        t.pila.abrir(() => true);
        t.atras();
        expect(t.indice()).toBe(1);
        expect(t.estado()[MARCA_PAGINA]).toBe(true);
    });

    it('cerrar con un botón saca la entrada al terminar, y ese retroceso no se toma como Atrás', () => {
        const t = montar();
        const alAtras = jest.fn(() => false);
        const cerrar = t.pila.abrir(alAtras);
        cerrar();
        t.terminarTarea();
        expect(t.indice()).toBe(0);
        expect(alAtras).not.toHaveBeenCalled();
        expect(t.pila.abiertas).toBe(0);
    });

    it('con dos páginas, el Atrás es de la de arriba', () => {
        const t = montar();
        const ficha = jest.fn(() => false);
        const editar = jest.fn(() => false);
        t.pila.abrir(ficha);
        t.pila.abrir(editar);
        t.atras();
        expect(editar).toHaveBeenCalledTimes(1);
        expect(ficha).not.toHaveBeenCalled();
    });

    it('cerrar la de arriba con un botón no cierra la de abajo, y el Atrás siguiente es de la de abajo', () => {
        const t = montar();
        const ficha = jest.fn(() => false);
        t.pila.abrir(ficha);
        const cerrarEditar = t.pila.abrir(() => false);
        cerrarEditar();
        t.terminarTarea();
        expect(ficha).not.toHaveBeenCalled();
        expect(t.indice()).toBe(1);
        t.atras();
        expect(ficha).toHaveBeenCalledTimes(1);
    });

    it('cerrar una y abrir otra en el mismo instante (ficha → Editar): la nueva se queda con la entrada', () => {
        const t = montar();
        const cerrarFicha = t.pila.abrir(() => false);
        cerrarFicha();
        const editar = jest.fn(() => false);
        t.pila.abrir(editar);
        t.terminarTarea();
        expect(t.indice()).toBe(1);
        t.atras();
        expect(editar).toHaveBeenCalledTimes(1);
        expect(t.indice()).toBe(0);
    });

    it('si desde la página se navegó a otra sección, al cerrarse no retrocede', () => {
        const t = montar();
        const cerrar = t.pila.abrir(() => false);
        t.navegar('/consultas');
        cerrar();
        t.terminarTarea();
        expect(t.estado().ruta).toBe('/consultas');
    });

    it('si se navegó y se abrió otra página antes de sacar la entrada vieja, la nueva no pierde la suya', () => {
        const t = montar();
        const cerrar = t.pila.abrir(() => false);
        cerrar();
        t.navegar('/consultas');
        t.pila.abrir(() => false);
        t.terminarTarea();
        expect(t.estado()[MARCA_PAGINA]).toBe(true);
        expect(t.estado().ruta).toBe('/consultas');
    });

    it('un Atrás de la persona justo después de cerrar con un botón no retrocede dos veces', () => {
        const t = montar();
        t.navegar('/asistencia');
        const cerrar = t.pila.abrir(() => false);
        cerrar();
        t.atras();
        t.terminarTarea();
        expect(t.indice()).toBe(1);
    });

    it('un Atrás sin páginas abiertas no hace nada', () => {
        const t = montar();
        expect(() => t.pila.alPop()).not.toThrow();
    });
});
