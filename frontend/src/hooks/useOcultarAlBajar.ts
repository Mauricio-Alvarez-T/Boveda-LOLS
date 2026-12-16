import { useEffect } from 'react';
import type { RefObject } from 'react';
import { pasoBarraAlBajar, type EstadoBarra } from '../utils/movimiento';

/** Con menos recorrido que esto no vale la pena esconderla: se iría y volvería en el mismo gesto. */
const RECORRIDO_MINIMO_PX = 90;
/** Cada cuánto se revisa, solo mientras está escondida, si todavía hay algo que deslizar. */
const REVISAR_MS = 500;

/** ¿Es una lista principal (y no un cuadro de texto, un menú chico o una tabla que solo va de lado)? */
const esPanel = (el: HTMLElement) =>
    el.tagName !== 'TEXTAREA' && el.clientHeight >= window.innerHeight * 0.35 && el.scrollHeight > el.clientHeight;

/**
 * La barra de abajo del celular se esconde al bajar y vuelve al subir, como la de Facebook (Marcos 2026-12-16; diseno.md
 * §9.21). Deja la marca `data-barra="fuera"` en `<html>` y el CSS mueve la barra y lo que flota sobre ella
 * (`.barra-propia`, `.baja-con-barra`): deslizar no re-renderiza nada.
 *
 * - En Bóveda no se desliza la ventana sino un panel, y cada sección tiene el suyo: se escucha en `caja` en la fase de
 *   captura (el evento `scroll` no sube solo), así sirve cualquiera sin anotarlo.
 * - A lo más una medición por frame. La regla (umbrales, rebote de iPhone, final de la página) es pura y con tests:
 *   `utils/movimiento.ts`.
 * - Nunca queda perdida: escondida, se revisa cada medio segundo que el panel siga ahí y tenga recorrido (al abrir una
 *   ficha o filtrar, la lista se acorta o se va sin avisar).
 * - `reiniciarCon`: al cambiar (otra sección u otra pestaña) vuelve a verse. `fija`: no se esconde («Todo»).
 */
export function useOcultarAlBajar(caja: RefObject<HTMLElement | null>, reiniciarCon: string, fija: boolean): void {
    useEffect(() => {
        const raiz = document.documentElement;
        const zona = caja.current;
        if (!zona || fija) return;

        let panel: HTMLElement | null = null;
        let estado: EstadoBarra = { visible: true, ancla: 0 };
        let raf = 0;
        let reloj = 0;

        const mostrar = (visible: boolean) => {
            window.clearInterval(reloj);
            if (visible) delete raiz.dataset.barra;
            else {
                raiz.dataset.barra = 'fuera';
                reloj = window.setInterval(medir, REVISAR_MS);
            }
        };
        const medir = () => {
            raf = 0;
            if (!panel) return;
            const antes = estado.visible;
            estado = !panel.isConnected || panel.scrollHeight - panel.clientHeight < RECORRIDO_MINIMO_PX
                ? { visible: true, ancla: panel.scrollTop }
                : pasoBarraAlBajar(estado, panel.scrollTop, panel.scrollHeight, panel.clientHeight);
            if (estado.visible !== antes) mostrar(estado.visible);
        };
        const alDeslizar = (e: Event) => {
            const el = e.target;
            if (!(el instanceof HTMLElement)) return;
            if (el !== panel) {
                if (!esPanel(el)) return;
                panel = el;
                estado = { visible: estado.visible, ancla: el.scrollTop };
            }
            if (!raf) raf = requestAnimationFrame(medir);
        };

        zona.addEventListener('scroll', alDeslizar, { capture: true, passive: true });
        return () => {
            zona.removeEventListener('scroll', alDeslizar, { capture: true });
            if (raf) cancelAnimationFrame(raf);
            mostrar(true);
        };
    }, [caja, reiniciarCon, fija]);
}
