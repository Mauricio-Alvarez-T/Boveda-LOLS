import { useEffect, useRef } from 'react';
import { crearPilaPaginas } from '../utils/pilaPaginas';

/** Una sola pila para toda la app: el Atrás es de la página de más arriba. */
const pila = typeof window === 'undefined' ? null : crearPilaPaginas(window.history);
let escuchando = false;

/**
 * El Atrás del teléfono (botón o gesto de Android, deslizar desde el borde en iPhone con Safari) mientras una página
 * completa del celular está abierta (`ui/PaginaMovil`, `Modal` con `movil="pagina"`). `alAtras` decide: true = se queda
 * (retrocedió un paso, o la persona no quiso perder los cambios); false = se cerró. Lógica y tests en
 * `utils/pilaPaginas.ts`.
 */
export function useAtrasDelTelefono(activo: boolean, alAtras: () => boolean) {
    const ref = useRef(alAtras);
    useEffect(() => { ref.current = alAtras; });
    useEffect(() => {
        if (!activo || !pila) return;
        if (!escuchando) {
            window.addEventListener('popstate', pila.alPop);
            escuchando = true;
        }
        return pila.abrir(() => ref.current());
    }, [activo]);
}
