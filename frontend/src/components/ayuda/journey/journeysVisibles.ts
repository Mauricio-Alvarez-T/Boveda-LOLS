import { esSuperAdmin } from '../../dashboard/widgets/inventarioPerfil/perfil';

type Tiene = (permiso: string) => boolean;
type Quien = { rol_id?: number | string | null } | null | undefined;

/**
 * Qué tutoriales ve cada persona en Ayuda (18-12-2026): los de su cargo, según sus permisos, agrupados por módulo como
 * siempre. Basta UNO de los `permisos` del tutorial (igual que el menú); sin `permisos` lo ven todos. El Super
 * Administrador (rol 1) ve todos; con «Ver como» el rol es el de la persona mirada, así se revisa lo que ve cada uno.
 * Quien tiene `ayuda.ver_todos` (RR.HH., mig 174) también ve todos, para responder las dudas de la gente.
 */
export function journeysVisibles<J extends { permisos?: readonly string[] }>(journeys: readonly J[], tiene: Tiene, user?: Quien): J[] {
    if (esSuperAdmin(user) || tiene('ayuda.ver_todos')) return [...journeys];
    return journeys.filter(j => !j.permisos || j.permisos.length === 0 || j.permisos.some(p => tiene(p)));
}

/** Los menús del celular que nombran algunos videos: la barra de abajo («Su barra») y el botón negro de Asistencia. */
export type Menus = { barra: boolean; isla: boolean };

/**
 * Los tutoriales con video listo, en el orden del catálogo (18-12-2026). El que manda a tocar un botón que esta página
 * todavía no tiene queda fuera hasta que lo tenga (22-12-2026): enseñar un botón que no está confunde más que ayudar.
 */
export function conVideo<J extends { video?: { necesita?: keyof Menus }; estado: string }>(journeys: readonly J[], hay: Menus): J[] {
    return journeys.filter(j => !!j.video && j.estado === 'disponible' && (!j.video.necesita || hay[j.video.necesita]));
}

/** Los que tienen recorrido para practicar sobre la app (los `soloVideo` no tienen): la grilla de abajo. */
export function practicables<J extends { soloVideo?: boolean }>(journeys: readonly J[]): J[] {
    return journeys.filter(j => !j.soloVideo);
}
