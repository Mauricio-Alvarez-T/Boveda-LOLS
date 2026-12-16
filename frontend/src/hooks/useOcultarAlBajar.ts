import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { pasoBarraAlBajar, type EstadoBarra } from '../utils/movimiento';

/**
 * Barra fija que se esconde al bajar y vuelve al subir, como la de Facebook (Marcos 2026-12-16; diseno.md §9.21).
 * Devuelve `visible`; quien la usa solo la desliza (`translate`) con una transición CSS.
 *
 * - En Bóveda NO se desliza la ventana sino el panel de contenido de `MainLayout`: se busca desde la propia barra con
 *   `closest('.overflow-y-auto')` (un `window.addEventListener('scroll')` no dispararía nunca).
 * - A lo más una medición por frame (`requestAnimationFrame`) y el estado solo cambia cuando la barra se da vuelta:
 *   deslizar no re-renderiza.
 * - `reiniciarCon`: al cambiar (otro módulo), la barra vuelve a verse y se empieza a medir desde donde quedó el panel,
 *   que sigue siendo el mismo entre secciones y puede no estar arriba.
 * - La regla (umbrales, rebote de iPhone, final de la página) es pura y con tests: `utils/movimiento.ts`.
 */
export function useOcultarAlBajar<T extends HTMLElement>(reiniciarCon?: unknown): { ref: RefObject<T | null>; visible: boolean } {
    const ref = useRef<T>(null);
    const [visible, setVisible] = useState(true);
    const [clave, setClave] = useState(reiniciarCon);
    if (clave !== reiniciarCon) {
        setClave(reiniciarCon);
        setVisible(true);
    }

    useEffect(() => {
        const barra = ref.current;
        const panel = barra?.closest<HTMLElement>('.overflow-y-auto');
        if (!barra || !panel) return;

        let estado: EstadoBarra = { visible: true, ancla: panel.scrollTop };
        let raf = 0;
        const medir = () => {
            raf = 0;
            if (!barra.offsetHeight) return; // no se muestra en este ancho (computador)
            estado = pasoBarraAlBajar(estado, panel.scrollTop, panel.scrollHeight, panel.clientHeight);
            setVisible(estado.visible); // mismo valor: React descarta el render
        };
        const programar = () => {
            if (!raf) raf = requestAnimationFrame(medir);
        };

        panel.addEventListener('scroll', programar, { passive: true });
        return () => {
            panel.removeEventListener('scroll', programar);
            if (raf) cancelAnimationFrame(raf);
        };
    }, [reiniciarCon]);

    return { ref, visible };
}
