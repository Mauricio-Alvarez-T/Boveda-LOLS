/**
 * El aviso «Videos nuevos» (Marcos 22-12-2026): a quién y cuándo le sale. Funciones puras, con test; la ventana es
 * `AvisoVideosNuevos.tsx`.
 */

/**
 * Con esta clave queda anotado en la cuenta de la persona que ya le salió (tabla `tutorial_progreso`, la misma de los
 * videos vistos): así sale UNA vez aunque cambie de teléfono o entre también por el computador. Para avisar de otra
 * tanda de videos: clave y fecha nuevas.
 */
export const CLAVE_AVISO = 'aviso-videos-2026-12';

/** Primer día en que sale (Marcos: «mañana cuando inicien sesión»), en hora de Chile. En test sale desde ya, para probarlo. */
export const DESDE = '2026-12-23';

export const claveLocal = (usuarioId: number | string) => `boveda-${CLAVE_AVISO}:${usuarioId}`;

export const yaEsHora = (hoy: string, esTest: boolean): boolean => esTest || hoy >= DESDE;

/** ¿Ya le salió? Según lo anotado en su cuenta (lo que responde `GET /tutoriales-progreso`). */
export const yaLeSalio = (progreso: readonly { tutorial_id: string }[] | null | undefined): boolean =>
    (progreso ?? []).some(r => r.tutorial_id === CLAVE_AVISO);

/** «Asistencia, Inventario e Ideas» (con «e» antes del sonido i). */
export function listaSecciones(nombres: readonly string[]): string {
    if (nombres.length <= 1) return nombres.join('');
    const ultima = nombres[nombres.length - 1];
    return `${nombres.slice(0, -1).join(', ')} ${/^h?i(?![aeou])/i.test(ultima) ? 'e' : 'y'} ${ultima}`;
}

export const tituloAviso = (n: number): string => (n === 1 ? 'Hay un video nuevo para ti' : `Hay ${n} videos nuevos para ti`);
