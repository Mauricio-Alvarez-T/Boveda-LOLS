import React, { createContext, useCallback, useContext, useState, useEffect, useLayoutEffect } from 'react';
import type { ReactNode } from 'react';

export interface NotificationState {
    count: number;
    content: ReactNode;
}

interface PageHeaderState {
    title: ReactNode;
    actions: ReactNode;
    notifications?: NotificationState;
    /** Centro del encabezado en el celular (entre el menú y el selector de obra); null = vacío. */
    centroMovil: ReactNode;
    /** true = en el celular no se muestra el selector de obra (la página no depende de la obra). */
    ocultarObraMovil: boolean;
    /** true = en el celular la página no lleva barra de arriba: trae sus botones en otra parte (la isla de Asistencia). */
    sinBarraMovil: boolean;
    /** Menú lateral del celular abierto (lo abre la ☰ de la barra o el botón «Menú» de la isla de Asistencia). */
    menuMovil: boolean;
}

interface PageHeaderDispatch {
    setTitle: (title: ReactNode) => void;
    setActions: (actions: ReactNode) => void;
    setNotifications: (notifications: NotificationState | undefined) => void;
    setCentroMovil: (contenido: ReactNode) => void;
    setOcultarObraMovil: (ocultar: boolean) => void;
    setSinBarraMovil: (sinBarra: boolean) => void;
    setMenuMovil: (abierto: boolean) => void;
}

const PageHeaderStateContext = createContext<PageHeaderState | undefined>(undefined);
const PageHeaderDispatchContext = createContext<PageHeaderDispatch | undefined>(undefined);

export const PageHeaderProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [title, setTitle] = useState<ReactNode>(null);
    const [actions, setActions] = useState<ReactNode>(null);
    const [notifications, setNotifications] = useState<NotificationState | undefined>(undefined);
    const [centroMovil, setCentroMovil] = useState<ReactNode>(null);
    const [ocultarObraMovil, setOcultarObraMovil] = useState(false);
    const [sinBarraMovil, setSinBarraMovil] = useState(false);
    const [menuMovil, setMenuMovil] = useState(false);

    const dispatch = React.useMemo(() => ({
        setTitle, setActions, setNotifications, setCentroMovil, setOcultarObraMovil, setSinBarraMovil, setMenuMovil,
    }), []);
    const state = React.useMemo(() => ({ title, actions, notifications, centroMovil, ocultarObraMovil, sinBarraMovil, menuMovil }),
        [title, actions, notifications, centroMovil, ocultarObraMovil, sinBarraMovil, menuMovil]);

    return (
        <PageHeaderDispatchContext.Provider value={dispatch}>
            <PageHeaderStateContext.Provider value={state}>
                {children}
            </PageHeaderStateContext.Provider>
        </PageHeaderDispatchContext.Provider>
    );
};

export const usePageHeader = () => {
    const context = useContext(PageHeaderStateContext);
    if (context === undefined) {
        throw new Error('usePageHeader must be used within a PageHeaderProvider');
    }
    return context;
};

// Hook utility to set headers from page components without triggering re-renders on the page itself
export const useSetPageHeader = (title: ReactNode, actions?: ReactNode, notifications?: NotificationState) => {
    const dispatch = useContext(PageHeaderDispatchContext);

    if (dispatch === undefined) {
        throw new Error('useSetPageHeader must be used within a PageHeaderProvider');
    }

    useEffect(() => {
        dispatch.setTitle(title);
        dispatch.setActions(actions || null);
        dispatch.setNotifications(notifications);

        return () => {
            // Uncomment if you want cleanup on unmount, but often better to let next page overwrite 
            // dispatch.setTitle(null);
            // dispatch.setActions(null);
            // dispatch.setNotifications(undefined);
        };
    }, [title, actions, notifications, dispatch]);
};

/**
 * Pone algo en el CENTRO del encabezado del celular (entre el menú y el selector de obra) mientras la
 * página está montada, y lo quita al salir — a diferencia del título, que la página siguiente pisa. Lo usa
 * el Inicio para el módulo en curso (dueño 2026-10-20). Pasar un nodo memoizado.
 */
export const useSetCentroMovil = (contenido: ReactNode, { ocultarObra = false }: { ocultarObra?: boolean } = {}) => {
    const dispatch = useContext(PageHeaderDispatchContext);
    if (dispatch === undefined) {
        throw new Error('useSetCentroMovil must be used within a PageHeaderProvider');
    }
    useEffect(() => { dispatch.setCentroMovil(contenido); }, [contenido, dispatch]);
    // `ocultarObra`: la página no depende de la obra (Documentos físicos) y el centro necesita el ancho.
    useEffect(() => { dispatch.setOcultarObraMovil(ocultarObra); }, [ocultarObra, dispatch]);
    useEffect(() => () => { dispatch.setCentroMovil(null); dispatch.setOcultarObraMovil(false); }, [dispatch]);
};

/**
 * En el celular, la página va SIN la barra de arriba mientras `sinBarra` sea true (Asistencia, opción 9A del lienzo de
 * Marcos 2026-12-15: «la mayor cantidad de espacio vertical»). Quien la use tiene que ofrecer en otra parte lo que había
 * en la barra —menú, obra, campana— o la persona queda sin salida. Antes de pintar (layout effect): sin esto la barra se
 * vería un instante al entrar. Se repone sola al salir de la página.
 */
export const useSinBarraMovil = (sinBarra: boolean) => {
    const dispatch = useContext(PageHeaderDispatchContext);
    if (dispatch === undefined) {
        throw new Error('useSinBarraMovil must be used within a PageHeaderProvider');
    }
    useLayoutEffect(() => {
        dispatch.setSinBarraMovil(sinBarra);
        return () => dispatch.setSinBarraMovil(false);
    }, [sinBarra, dispatch]);
};

/** Abre el menú lateral del celular desde una página (la que va sin barra no tiene la ☰). */
export const useAbrirMenuMovil = () => {
    const dispatch = useContext(PageHeaderDispatchContext);
    if (dispatch === undefined) {
        throw new Error('useAbrirMenuMovil must be used within a PageHeaderProvider');
    }
    return useCallback(() => dispatch.setMenuMovil(true), [dispatch]);
};

/** Para el layout: abrir y cerrar el menú lateral del celular. */
export const useSetMenuMovil = () => {
    const dispatch = useContext(PageHeaderDispatchContext);
    if (dispatch === undefined) {
        throw new Error('useSetMenuMovil must be used within a PageHeaderProvider');
    }
    return dispatch.setMenuMovil;
};
