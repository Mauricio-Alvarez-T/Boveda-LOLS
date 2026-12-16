/**
 * La «isla blanca» de abajo de «Pasar lista» en el celular (Marcos 2026-12-15, vista 2 del lienzo «6 vistas para
 * Guardar y WhatsApp»). Lógica pura, sin DOM: arma lo que muestra la isla a partir de la barra (`barraGuardar.ts`,
 * que sigue decidiendo los textos de fallo, día cerrado, etc.).
 *
 * Lo que pidió (03 y 15-12): que un toque sin querer no guarde (se DESLIZA para guardar), que no se pueda mandar el
 * WhatsApp de una obra cuya lista no se guardó (el botón queda con candado hasta guardar), que se pueda corregir
 * después de guardar («Guardada · Corregir») y la lupa al lado del WhatsApp. Guardada, la lista queda bloqueada en el
 * celular hasta tocar «Corregir».
 *
 * Desde la opción 9A (Marcos 2026-12-15, «la mayor cantidad de espacio vertical») la pantalla va sin barra arriba y la
 * isla es la única salida: lleva también el menú (fecha, contadores, obra, avisos…) y por eso está SIEMPRE, incluso
 * mientras carga el día o si la obra no tiene trabajadores.
 */
import type { Barra } from './barraGuardar';
import type { EstadoBotonGuardar } from './listaGuardada';

/** Cuánto hay que llevar el botón (0 a 1 del recorrido) para que guarde al soltarlo. */
export const UMBRAL_DESLIZAR = 0.92;

export const AVISO_DESLIZAR = 'Desliza el botón hasta el final para guardar.';
export const AVISO_LISTA_BLOQUEADA = 'La lista ya está guardada y bloqueada. Para cambiarla, toca «Corregir».';
export const AVISO_CORREGIR = 'Lista abierta para corregir. Al terminar, guarda de nuevo y vuelve a enviar.';
export const AVISO_SIN_CAMBIOS = 'No cambiaste nada: la lista sigue guardada.';

export type WhatsAppIsla =
    | { estado: 'oculto' }
    | { estado: 'activo' }
    /** Gris con candado: al tocarlo la isla se sacude y dice por qué. */
    | { estado: 'bloqueado'; aviso: string };

export type Isla =
    /** `corto`: lo mismo en una palabra, para los celulares angostos donde la frase no cabe en el riel. */
    | { tipo: 'deslizar'; texto: string; corto: string; fallo: { titulo: string; detalle: string } | null; whatsapp: WhatsAppIsla }
    | { tipo: 'guardando'; whatsapp: WhatsAppIsla }
    /** Todavía no llega la lista del día: no hay nada que deslizar. */
    | { tipo: 'cargando'; whatsapp: WhatsAppIsla }
    | { tipo: 'guardada'; hora: string | null; whatsapp: WhatsAppIsla }
    | { tipo: 'info'; titulo: string; candado: boolean; whatsapp: WhatsAppIsla };

export interface EntradaIsla {
    barra: Barra;
    /** La lista del día aún no llega. */
    cargando: boolean;
    /** La obra no tiene a nadie asignado. */
    sinTrabajadores: boolean;
    /** Tocó «Corregir»: la lista se abrió de nuevo (hasta guardar, cambiar de día o de obra). */
    corrigiendo: boolean;
    /** Puede enviar el WhatsApp (permiso y obra elegida). */
    puedeWhatsApp: boolean;
    listaGuardada: boolean;
    hayCambios: boolean;
    noLaboral: boolean;
    /** Hora (HH:MM) del «Guardar» de esta sesión; null si la lista ya venía guardada. */
    horaGuardada: string | null;
}

const DESLIZAR = { texto: 'Desliza para guardar', corto: 'Guardar' };
const REINTENTAR = { texto: 'Desliza para reintentar', corto: 'Reintentar' };
const PRIMERO_GUARDA = 'Primero guarda la lista de esta obra: WhatsApp se activa al guardar.';

export function islaGuardar(e: EntradaIsla): Isla {
    const { barra } = e;
    const bloqueado = (aviso: string): WhatsAppIsla => (e.puedeWhatsApp ? { estado: 'bloqueado', aviso } : { estado: 'oculto' });

    if (e.cargando) return { tipo: 'cargando', whatsapp: bloqueado('Todavía está cargando la lista de este día.') };
    if (e.sinTrabajadores) return { tipo: 'info', titulo: 'Sin trabajadores', candado: false, whatsapp: bloqueado('Esta obra no tiene trabajadores: no hay lista que enviar.') };
    if (barra.tipo === 'guardando') return { tipo: 'guardando', whatsapp: bloqueado('Guardando la lista: WhatsApp se activa al terminar.') };
    if (barra.tipo === 'fallo') {
        return { tipo: 'deslizar', ...REINTENTAR, fallo: { titulo: barra.titulo, detalle: barra.detalle }, whatsapp: bloqueado(PRIMERO_GUARDA) };
    }
    if (barra.tipo === 'guardada') {
        if (e.corrigiendo) return { tipo: 'deslizar', ...DESLIZAR, fallo: null, whatsapp: bloqueado(PRIMERO_GUARDA) };
        return { tipo: 'guardada', hora: e.horaGuardada, whatsapp: e.puedeWhatsApp ? { estado: 'activo' } : { estado: 'oculto' } };
    }
    if (barra.tipo === 'guardar') return { tipo: 'deslizar', ...DESLIZAR, fallo: null, whatsapp: bloqueado(PRIMERO_GUARDA) };

    // Sin deslizar (día cerrado, fin de semana o feriado, o sin permiso de guardar): el WhatsApp sigue disponible si lo
    // que se ve es lo guardado; si no, con candado y la razón (quien no puede guardar no puede «guardar primero»).
    const guardadaSinCambios = e.listaGuardada && !e.hayCambios;
    const whatsapp: WhatsAppIsla = e.noLaboral
        ? bloqueado('Día no laboral: no hay lista que enviar.')
        : guardadaSinCambios && e.puedeWhatsApp
            ? { estado: 'activo' }
            : bloqueado(barra.candado
                ? 'Este día no tiene la lista guardada: no hay nada que enviar.'
                : 'La lista de este día aún no está guardada: quien pasa la lista tiene que guardarla primero.');
    // El porqué largo («Solo RR.HH. puede…», «Hoy es feriado…») ya está en la tarjeta de arriba de la lista: aquí cabe
    // solo el título, y debajo va la obra y la fecha.
    return { tipo: 'info', titulo: e.noLaboral ? 'Día no laboral' : barra.titulo, candado: !!barra.candado, whatsapp };
}

/**
 * ¿La página va sin la barra de arriba en el celular? Solo si la isla va a estar (obra que pasa lista, o «Todas las
 * obras» con permiso). En las otras pantallas de Asistencia —elegir obra, obra que no pasa lista— y en Actividades no hay
 * isla: ahí la barra se queda, o la persona no tendría cómo cambiar de obra ni abrir el menú.
 */
export function asistenciaSinBarra(p: { obra: { participa: boolean } | null; puedeGlobal: boolean }): boolean {
    return p.obra ? p.obra.participa : p.puedeGlobal;
}

/**
 * ¿La lista está bloqueada en el celular? Sí cuando lo que se ve es lo guardado y no se tocó «Corregir». Solo celular:
 * en el computador nada cambia.
 */
export function listaBloqueada(p: { esCelular: boolean; estado: EstadoBotonGuardar; corrigiendo: boolean }): boolean {
    return p.esCelular && p.estado === 'guardada' && !p.corrigiendo;
}

/**
 * Al soltar el botón de deslizar: guarda solo si se arrastró desde el botón (nunca un toque en el riel, que en un
 * deslizador común salta al final y guardaría de un toque) y llegó al final. Si no, vuelve y explica.
 */
export function alSoltarDeslizador(p: { desdeElBoton: boolean; avance: number }): 'guardar' | 'volver' {
    return p.desdeElBoton && p.avance >= UMBRAL_DESLIZAR ? 'guardar' : 'volver';
}
