/**
 * Fecha de nacimiento creíble — espejo de backend/src/utils/fechaNacimiento.js (mismos topes y textos):
 * el servidor rechaza lo mismo, esto solo lo avisa antes y lo muestra legible.
 *
 * Caso real (2026-12-14): dos solicitudes llenadas desde un Android llegaron con el día y el mes bien y el
 * AÑO EN CURSO (12-03-2026 en vez de 1985): el calendario del celular abre en la fecha de hoy y nadie cambió
 * el año. Por eso bajo el campo se escribe la fecha con palabras y la edad: «0 años» salta a la vista.
 */
import { hoyChile } from './fechaChile';

/**
 * Decisión de RR.HH. (2026-12-15): mínimo 18 años; SOLO el cargo de practicante (alumnos en práctica de
 * liceo, 15 a 17 años) baja a 15. 80 atrapa un 1926 escrito por 1996.
 */
export const EDAD_MINIMA = 18;
export const EDAD_MINIMA_PRACTICANTE = 15;
export const EDAD_MAXIMA = 80;

export interface OpcionesEdad {
    /** El cargo es de practicante → se acepta desde 15 años. */
    practicante?: boolean;
}

/**
 * ¿El cargo es de practicante? Por NOMBRE (en prod «PRACTICANTES»; el id cambia entre entornos): sin
 * tildes ni mayúsculas, cualquier cargo que diga «practicante».
 */
export function esCargoPracticante(nombre: string | null | undefined): boolean {
    if (nombre == null) return false;
    return /PRACTICANTE/.test(String(nombre).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase());
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

interface Partes { y: number; m: number; d: number; s: string }

/** 'YYYY-MM-DD' (o ISO con hora) de un día real → partes; si no, null. */
function partes(v: string | null | undefined): Partes | null {
    if (!v) return null;
    const s = String(v).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const [y, m, d] = s.split('-').map(Number);
    if (new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) !== s) return null;
    return { y, m, d, s };
}

/** Años cumplidos en `ref` para quien nació en `nac`; null si alguna fecha no es válida. */
export function edadEn(nac: string | null | undefined, ref: string): number | null {
    const a = partes(nac);
    const b = partes(ref);
    if (!a || !b) return null;
    let edad = b.y - a.y;
    if (b.m < a.m || (b.m === a.m && b.d < a.d)) edad -= 1;
    return edad;
}

const dmy = (p: Partes) => `${String(p.d).padStart(2, '0')}-${String(p.m).padStart(2, '0')}-${p.y}`;

/** null si sirve (o está vacía: es opcional en la ficha); si no, el mensaje — mismo texto que el servidor. */
export function problemaFechaNacimiento(
    nac: string | null | undefined,
    hoy: string = hoyChile(),
    { practicante = false }: OpcionesEdad = {}
): string | null {
    if (nac == null || String(nac).trim() === '') return null;
    const p = partes(nac);
    if (!p) return 'La fecha de nacimiento no es una fecha válida (usa el calendario o AAAA-MM-DD).';
    if (p.s > hoy) return `La fecha de nacimiento ${dmy(p)} es una fecha futura: revisa el año.`;
    const edad = edadEn(p.s, hoy) ?? 0;
    if (edad < EDAD_MINIMA_PRACTICANTE) {
        const minima = practicante ? EDAD_MINIMA_PRACTICANTE : EDAD_MINIMA;
        return `Con la fecha de nacimiento ${dmy(p)} tendría ${edad} ${edad === 1 ? 'año' : 'años'}: revisa el año (la edad mínima es ${minima}).`;
    }
    if (edad < EDAD_MINIMA && !practicante) {
        return `Con la fecha de nacimiento ${dmy(p)} tendría ${edad} años: es menor de edad. Solo con el cargo de practicante se puede ingresar a un menor de 18; si no lo es, revisa el año.`;
    }
    if (edad > EDAD_MAXIMA) return `Con la fecha de nacimiento ${dmy(p)} tendría ${edad} años: revisa el año.`;
    return null;
}

export interface LecturaFechaNacimiento {
    /** «12 de marzo de 1985» — como lo imprime el contrato. */
    texto: string;
    edad: number;
    /** Mensaje si la fecha no sirve (el campo lo muestra en rojo y el formulario no guarda). */
    problema: string | null;
    /** Practicante de 15 a 17 años: se acepta; bajo el campo se dice que es menor (sin alarma). */
    menor: boolean;
}

/** Cómo leer la fecha escrita bajo el campo. null = vacío o incompleto (todavía no hay nada que leer). */
export function leerFechaNacimiento(
    nac: string | null | undefined,
    hoy: string = hoyChile(),
    opciones: OpcionesEdad = {}
): LecturaFechaNacimiento | null {
    const p = partes(nac);
    if (!p) return nac && String(nac).trim() ? { texto: '', edad: 0, problema: problemaFechaNacimiento(nac, hoy, opciones), menor: false } : null;
    const edad = edadEn(p.s, hoy) ?? 0;
    const problema = problemaFechaNacimiento(p.s, hoy, opciones);
    return { texto: `${p.d} de ${MESES[p.m - 1]} de ${p.y}`, edad, problema, menor: !problema && edad < EDAD_MINIMA };
}
