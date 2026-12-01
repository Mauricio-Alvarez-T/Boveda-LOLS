import { useCallback, useEffect, useState } from 'react';

/**
 * Dato del Inicio que se pide aparte del resumen y solo con permiso. Sin permiso, o si la petición falla, queda en
 * `vacio`: la tarjeta sigue funcionando sin él, sin aviso de error. Devuelve el dato y la función para volver a pedirlo
 * (botón «Actualizar»). `vacio` y `pedir` tienen que ser estables (una constante y un useCallback).
 */
export function useCargaInicio<T>(habilitado: boolean, vacio: T, pedir: () => Promise<T>): [T, () => Promise<void>] {
    const [dato, setDato] = useState<T>(vacio);
    const cargar = useCallback(async () => {
        if (!habilitado) { setDato(vacio); return; }
        try {
            setDato(await pedir());
        } catch {
            setDato(vacio);
        }
    }, [habilitado, vacio, pedir]);
    useEffect(() => { cargar(); }, [cargar]);
    return [dato, cargar];
}
