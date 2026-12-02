import { useEffect } from 'react';

/**
 * Planillas de edición masiva de Inventario (Maestro de ítems y Stock maestro): Ctrl/Cmd + S guarda, y con
 * cambios sin guardar el navegador avisa antes de salir o recargar. Antes estaba escrito igual en las dos.
 */
export function useGuardadoPlanilla(cambios: number, guardar: () => void) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                guardar();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [guardar]);

    useEffect(() => {
        if (cambios === 0) return;
        const onBefore = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', onBefore);
        return () => window.removeEventListener('beforeunload', onBefore);
    }, [cambios]);
}
