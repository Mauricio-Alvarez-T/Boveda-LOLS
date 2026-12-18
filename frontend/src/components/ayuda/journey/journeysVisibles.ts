import { esSuperAdmin } from '../../dashboard/widgets/inventarioPerfil/perfil';

type Tiene = (permiso: string) => boolean;
type Quien = { rol_id?: number | string | null } | null | undefined;

/**
 * Qué tutoriales ve cada persona en Ayuda (18-12-2026): los de su cargo, según sus permisos, agrupados por módulo como
 * siempre. Basta UNO de los `permisos` del tutorial (igual que el menú); sin `permisos` lo ven todos. El Super
 * Administrador (rol 1) ve todos; con «Ver como» el rol es el de la persona mirada, así se revisa lo que ve cada uno.
 */
export function journeysVisibles<J extends { permisos?: readonly string[] }>(journeys: readonly J[], tiene: Tiene, user?: Quien): J[] {
    if (esSuperAdmin(user)) return [...journeys];
    return journeys.filter(j => !j.permisos || j.permisos.length === 0 || j.permisos.some(p => tiene(p)));
}
