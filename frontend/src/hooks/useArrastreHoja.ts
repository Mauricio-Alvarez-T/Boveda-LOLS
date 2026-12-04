import type React from 'react';
import { useDragControls } from 'framer-motion';

/**
 * Hoja inferior del celular que se arrastra SOLO desde su barrita y su cabecera (04-12-2026). Antes toda la hoja
 * era arrastrable y, al bajar por una lista larga, el dedo la cerraba y se perdía lo escrito (un jefe de obra perdió
 * así listas de ~50 materiales). Uso: en el `motion.div` de la hoja `drag="y" dragListener={false}
 * dragControls={controls}`, y en la barrita y la cabecera `onPointerDown={empezar}` + `touch-none` (para que el
 * navegador no se quede con el gesto). Los botones y campos de la cabecera se tocan, no arrastran.
 */
export function useArrastreHoja() {
    const controls = useDragControls();
    const empezar = (e: React.PointerEvent) => {
        if ((e.target as HTMLElement).closest('button, a, input, select, textarea, [role="button"]')) return;
        controls.start(e);
    };
    return { controls, empezar };
}
