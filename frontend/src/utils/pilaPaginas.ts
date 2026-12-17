/** Lo que se usa de `window.history` (en los tests, uno de mentira). */
export interface Historial {
    readonly state: unknown;
    pushState(data: unknown, unused: string): void;
    go(delta: number): void;
}

/** Marca de las entradas del historial que pone una página completa del celular. */
export const MARCA_PAGINA = 'paginaMovil';

interface Entrada {
    alAtras: () => boolean;
    /** Su entrada sigue en el historial (la saca el Atrás de la persona o, al cerrar con un botón, el código). */
    puesta: boolean;
}

/**
 * Páginas completas abiertas en el celular, de abajo hacia arriba, y el Atrás del teléfono (botón o gesto de Android,
 * deslizar desde el borde en iPhone con Safari). Cada página deja una entrada propia en el historial; el Atrás es SOLO de
 * la de más arriba: con la ficha del trabajador y «Editar trabajador» encima, cierra «Editar» y la ficha queda.
 *
 * `alAtras` decide: true = se queda (retrocedió un paso, o la persona no quiso perder los cambios) y se vuelve a poner la
 * entrada; false = se cerró. Al cerrar con un botón se saca la entrada que quedó, y ese retroceso del código no cuenta
 * como Atrás de nadie (si no, cerraría también la página de abajo).
 *
 * La entrada se saca al terminar la tarea (`diferir`), no en el acto: «Editar» en la ficha de Asistencia cierra la ficha
 * y abre «Editar trabajador» en el mismo instante, y retroceder y avanzar el historial a la vez lo enreda. Así la página
 * nueva se queda con la entrada de la que se cerró.
 *
 * Nació en «Nueva solicitud» (2026-12-04, `NuevoMovimientoWizard`) para una sola página; se generaliza el 2026-12-17
 * para todas (docs/MAPA_VENTANAS_MOVIL.md).
 */
export function crearPilaPaginas(historial: Historial, diferir: (f: () => void) => void = f => { setTimeout(f, 0); }) {
    const pila: Entrada[] = [];
    /** Retrocesos que hizo el código y cuyo `popstate` todavía no llega. */
    let propios = 0;
    /** Entradas de páginas cerradas con un botón, que se sacan al terminar la tarea. */
    let porSacar = 0;
    let programado = false;

    const marcada = () => {
        const s = historial.state;
        return !!s && typeof s === 'object' && !!(s as Record<string, unknown>)[MARCA_PAGINA];
    };
    const poner = () => {
        const s = historial.state;
        historial.pushState({ ...(s && typeof s === 'object' ? s : {}), [MARCA_PAGINA]: true }, '');
    };
    const sacar = () => {
        programado = false;
        const n = porSacar;
        porSacar = 0;
        // Si ya no es nuestra (se navegó a otra sección desde la página), no se toca el historial.
        if (n > 0 && marcada()) {
            propios++;
            historial.go(-n);
        }
    };

    return {
        /** Abre una página: pone su entrada. Devuelve la función que la cierra (al desmontarse). */
        abrir(alAtras: () => boolean): () => void {
            const entrada: Entrada = { alAtras, puesta: true };
            pila.push(entrada);
            if (porSacar > 0 && marcada()) porSacar--;   // se queda con la entrada de la que se acaba de cerrar
            else { porSacar = 0; poner(); }
            return () => {
                const i = pila.indexOf(entrada);
                if (i >= 0) pila.splice(i, 1);
                if (!entrada.puesta) return;
                porSacar++;
                if (!programado) { programado = true; diferir(sacar); }
            };
        },
        /** `popstate`: un Atrás de la persona (o el eco de un retroceso del código, que se ignora). */
        alPop() {
            if (propios > 0) { propios--; return; }
            // La persona sacó una entrada que el código iba a sacar: ya no hay que hacerlo.
            if (porSacar > 0) { porSacar--; return; }
            const arriba = pila[pila.length - 1];
            if (!arriba) return;
            if (arriba.alAtras()) poner();
            else arriba.puesta = false;
        },
        get abiertas() { return pila.length; },
    };
}
