/**
 * Videos del sitio (bloque 6, docs/reglas/sitio-web.md § Videos del sitio): las reglas que la pantalla revisa ANTES de
 * subir, para no mandar 5 MB que el servidor va a rechazar. El servidor revisa lo mismo (y además el códec: H.264).
 */

/** Tope del MP4 que llega al sitio. La Bóveda no recomprime: el archivo subido pesa casi lo mismo que el publicado. */
export const VIDEO_MAX_BYTES = 5 * 1024 * 1024;
export const VIDEO_MIN_S = 2;
export const VIDEO_MAX_S = 60;

export interface MetaVideo {
    bytes: number;
    duracion: number;
    ancho: number;
    alto: number;
}

/** null si se puede subir; si no, qué hacer (en palabras de quien graba con el teléfono). */
export function problemaVideo(m: MetaVideo, anchoMin: number): string | null {
    if (m.bytes > VIDEO_MAX_BYTES) {
        const mb = (m.bytes / 1024 / 1024).toFixed(1).replace('.', ',');
        return `El video pesa ${mb} MB y el tope es 5 MB. Acórtalo (en el teléfono: Editar → recortar) o compártelo en tamaño «Mediano» / 720p.`;
    }
    if (!Number.isFinite(m.duracion) || m.duracion < VIDEO_MIN_S) return `El video dura muy poco: tiene que durar al menos ${VIDEO_MIN_S} segundos.`;
    if (m.duracion > VIDEO_MAX_S) return `El video dura ${Math.round(m.duracion)} s: el máximo es ${VIDEO_MAX_S} segundos. Acórtalo antes de subirlo.`;
    if (m.ancho < anchoMin) return `El video mide ${m.ancho}×${m.alto}: este lugar necesita al menos ${anchoMin} px de ancho (un video horizontal en 720p o más).`;
    return null;
}

/** «0:07», «1:00». */
/** Como lo muestran los reproductores (2,5 s → «0:02»), para que la Bóveda y el video digan lo mismo. */
export function fmtDuracion(segundos: number): string {
    const s = Math.max(0, Math.floor(segundos));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** El cuadro que se propone como portada al cargar: lejos del primero (suele ser negro o borroso). */
export const tiempoPortada = (duracion: number) => Math.min(Math.max(duracion * 0.25, 0.5), Math.max(duracion - 0.1, 0));

/** ¿La portada tiene la forma del video? (el servidor acepta ±3 %). */
export const mismaForma = (a: { ancho: number; alto: number }, b: { ancho: number; alto: number }) =>
    a.alto > 0 && b.alto > 0 && Math.abs((a.ancho / a.alto) / (b.ancho / b.alto) - 1) <= 0.03;
