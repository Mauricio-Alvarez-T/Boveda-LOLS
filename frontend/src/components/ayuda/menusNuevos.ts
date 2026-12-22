import type { Menus } from './journey/journeysVisibles';

/**
 * ¿Esta versión de la página trae los menús nuevos del celular? Cuatro videos mandan a tocar sus botones y se muestran
 * recién cuando están (22-12-2026). Se mira al compilar si el archivo de cada menú existe: así esos videos aparecen
 * solos el día que el menú llegue a la página, sin acordarse de nada.
 */
export const MENUS_NUEVOS: Menus = {
    barra: Object.keys(import.meta.glob('../layout/NavegacionMovil.tsx')).length > 0,
    isla: Object.keys(import.meta.glob('../attendance/ui/MenuIslaMovil.tsx')).length > 0,
};
