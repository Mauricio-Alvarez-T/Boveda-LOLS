import { useEffect } from 'react';

/**
 * Hook para proteger formularios no guardados (Dirty State).
 *
 * Previene que el usuario cierre el navegador accidentalmente o
 * informa al componente Modal global (mediante un atributo en el body)
 * que hay cambios pendientes para pedir confirmación antes de cerrar.
 *
 * Solo saca la marca que puso él (2026-12-17). Antes, un formulario sin cambios la borraba al montarse o al cambiar, aunque
 * otro la hubiera puesto: el calendario de asistencia queda montado (cerrado) y hubiera dejado sin aviso a la ventana de
 * encima.
 */
export function useFormDirtyProtection(isDirty: boolean) {
    useEffect(() => {
        if (!isDirty) return;
        // Evitar que recargue la página o vaya atrás en el navegador
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = ''; // Requerido por Chrome
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        // Avisar al ecosistema Modal que estamos sucios
        document.body.setAttribute('data-modal-dirty', 'true');
        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
            document.body.removeAttribute('data-modal-dirty');
        };
    }, [isDirty]);
}
