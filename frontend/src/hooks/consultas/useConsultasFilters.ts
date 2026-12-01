import { useState, useCallback, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useObra } from '../../context/ObraContext';
import {
    leerFiltros, filtrosLimpios, conCambios, contarActivos, type FiltrosGrilla,
} from '../../components/consultas/filtrosGrilla';

/**
 * Filtros de la grilla de Trabajadores. Qué filtros hay, cómo se leen de la URL y cómo se cuentan vive en
 * `filtrosGrilla.ts` (puro, con test); acá está el estado: un objeto con todos los filtros y, aparte, el
 * texto del buscador.
 */
export const useConsultasFilters = () => {
    const { selectedObra } = useObra();
    // La obra del selector global: es el filtro de obra por defecto y no cuenta como filtro elegido.
    const obraContexto = selectedObra ? selectedObra.id.toString() : '';
    const [searchParams, setSearchParams] = useSearchParams();

    const [search, setSearch] = useState(searchParams.get('q') || '');
    // El buscador es dueño de su propio texto (ver BuscadorTrabajadores) para no perder teclas, así que
    // no se lo puede «resetear» pasándole un valor: se lo remonta cambiándole la `key`, que es la forma
    // que documenta React para reiniciar estado. Este contador es esa key.
    const [resetBusqueda, setResetBusqueda] = useState(0);

    // El buscador se DESMONTA en varios caminos que no desmontan la página: salir a la portada o a otra
    // sección (`esGrilla` pasa a false) y cruzar los 768px (cambia de sitio: header ↔ cuerpo). Al volver
    // tiene que re-leer el texto que el filtro está aplicando, o la caja aparece vacía sobre una lista
    // filtrada y el usuario no tiene cómo saber por qué ve 3 de 300.
    //
    // Va por un ref y no por una prop de valor a propósito: el elemento del buscador viaja al header
    // dentro de un `useMemo`, y meter `search` en sus deps recompondría el header en cada tecla. Un
    // getter con identidad estable da lo mismo sin ese costo. El componente lo llama UNA vez, en el
    // inicializador perezoso de su `useState`.
    const textoRef = useRef(searchParams.get('q') || '');
    const publicarBusqueda = useCallback((valor: string) => {
        textoRef.current = valor;
        setSearch(valor);
    }, []);
    const leerBusquedaInicial = useCallback(() => textoRef.current, []);

    // Todo lo que DEPENDE del texto usa el valor diferido, no el inmediato: así la tecla recién pulsada
    // solo repinta el input, y la lista, el contador de filtros y los ids de exportación se recalculan
    // juntos en el render de baja prioridad que React puede interrumpir. Si `activeFilterCount` usara
    // `search`, la primera letra lo movería de 0 a 1 en el render urgente y ese cambio de prop bastaría
    // para que la grilla memoizada se renderizara igual.
    const busquedaDiferida = useDeferredValue(search);

    // Se leen de la URL solo al montar (deep-links del Inicio: «Ver detalle» de una alerta, etc.).
    const [filtros, setFiltros] = useState<FiltrosGrilla>(() => leerFiltros(k => searchParams.get(k)));
    /** Cambia uno o varios filtros. Identidad estable: la reciben el panel y los atajos. */
    const cambiarFiltros = useCallback((cambios: Partial<FiltrosGrilla>) => setFiltros(f => conCambios(f, cambios)), []);

    // Aplicar filtro de obra contextual solo si no viene de la URL
    useEffect(() => {
        if (selectedObra && !searchParams.get('obra_id')) cambiarFiltros({ obra: selectedObra.id.toString() });
    }, [selectedObra, searchParams, cambiarFiltros]);

    const handleClearFilters = useCallback(() => {
        publicarBusqueda('');            // vacía el texto Y el ref del que lee el buscador al montar
        setResetBusqueda(n => n + 1);    // …y lo remonta, porque su texto es local y no se puede pisar
        cambiarFiltros(filtrosLimpios(obraContexto));
        // Limpia los filtros de la URL pero conserva la sección (B8): sin esto "Limpiar" saltaría a la portada.
        setSearchParams(prev => { const tab = new URLSearchParams(prev).get('tab'); const next = new URLSearchParams(); if (tab) next.set('tab', tab); return next; });
    }, [obraContexto, setSearchParams, publicarBusqueda, cambiarFiltros]);

    /**
     * Pone la grilla EXACTAMENTE en estos filtros (lo que no venga queda en su valor por defecto). Los filtros se leen
     * de la URL solo al montar la página; al saltar a la grilla desde otra sección de Gestiones (atajos de la portada,
     * «ir al detalle» del Análisis) la página ya estaba montada y la URL nueva no los tocaba: se veía la grilla con los
     * filtros de antes. `useSeccionGestiones.irA` escribe los mismos params en la URL (recargar da lo mismo).
     */
    const aplicarFiltros = useCallback((p: Record<string, string>) => {
        const q = p.q ?? '';
        if (q !== textoRef.current) { publicarBusqueda(q); setResetBusqueda(n => n + 1); }
        cambiarFiltros(leerFiltros(k => p[k], obraContexto));
    }, [obraContexto, publicarBusqueda, cambiarFiltros]);

    // Quita solo el filtro de aniversario (chip removible), limpiando también la URL.
    const clearAniversario10m = useCallback(() => {
        cambiarFiltros({ aniversario10m: '' });
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.delete('aniversario10m');
            return next;
        });
    }, [setSearchParams, cambiarFiltros]);

    const activeFilterCount = useMemo(
        () => contarActivos(filtros, busquedaDiferida, obraContexto),
        [filtros, busquedaDiferida, obraContexto]
    );

    return {
        busquedaDiferida, resetBusqueda, publicarBusqueda, leerBusquedaInicial,
        filtros, cambiarFiltros, obraContexto,
        clearAniversario10m,
        handleClearFilters,
        aplicarFiltros,
        activeFilterCount
    };
};
