/**
 * Qué dice y qué ofrece la barra de abajo de «Pasar lista» en el celular (propuesta A del lienzo «Pasar lista a pantalla
 * completa», elegida por el dueño 2026-12-04). Lógica pura, sin DOM.
 *
 * El botón de la barra es UNO y cambia de oficio: «Guardar» mientras falte guardar y «Enviar por WhatsApp» cuando lo que
 * se ve es lo que quedó guardado (pedido del dueño: «después de apretar guardar, ese botón se transforma en el botón de
 * enviar por WhatsApp»). El color del Guardar sigue la regla de Marcos (2026-11-27, `estadoBotonGuardar`): rojo mientras
 * no se guarde; la barra suma el texto de cuántos cambios faltan.
 */
import type { EstadoBotonGuardar } from './listaGuardada';

/** Por qué falló el último «Guardar» desde la barra: sin respuesta del servidor (sin señal) u otro rechazo. */
export type FalloGuardar = 'sin_senal' | 'rechazo' | null;

export type Barra =
    | { tipo: 'guardar'; titulo: string; detalle: string | null; rojo: boolean }
    | { tipo: 'guardando'; titulo: string; detalle: null }
    | { tipo: 'fallo'; titulo: string; detalle: string }
    | { tipo: 'guardada'; titulo: string; detalle: string; whatsapp: boolean }
    | { tipo: 'info'; titulo: string; detalle: string | null; candado?: true };

export interface EntradaBarra {
    estado: EstadoBotonGuardar;
    guardando: boolean;
    fallo: FalloGuardar;
    /** Trabajadores tocados desde que se cargó el día (0 si no hay cambios). */
    cambiados: number;
    hayCambios: boolean;
    listaGuardada: boolean;
    /** Hora (HH:MM) en que el último cambio quedó en el teléfono; null si el borrador no corre (Ver como, demo). */
    horaTelefono: string | null;
    /** Hora (HH:MM) del «Guardar» de esta sesión; null si la lista ya venía guardada. */
    horaGuardada: string | null;
    /** Puede enviar el WhatsApp (permiso y obra elegida). */
    puedeWhatsApp: boolean;
    /** Puede guardar este día (permiso, día no cerrado). */
    puedeGuardar: boolean;
    noLaboral: boolean;
    trabajadores: number;
}

const plural = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

export function barraGuardar(e: EntradaBarra): Barra {
    if (e.guardando) return { tipo: 'guardando', titulo: 'Guardando…', detalle: null };
    const lista = plural(e.trabajadores, 'trabajador', 'trabajadores');
    if (e.noLaboral) return { tipo: 'info', titulo: lista, detalle: 'Día no laboral' };
    if (e.estado === 'cerrado') return { tipo: 'info', titulo: 'Día cerrado', detalle: 'Solo RR.HH. puede marcarlo o corregirlo', candado: true };

    if (e.fallo && e.puedeGuardar) {
        const enTelefono = e.horaTelefono !== null;
        return e.fallo === 'sin_senal'
            ? {
                tipo: 'fallo', titulo: 'Sin señal: no se pudo guardar',
                detalle: enTelefono ? 'Tus cambios siguen a salvo en este teléfono. Reintenta cuando tengas señal.' : 'Reintenta cuando tengas señal.',
            }
            : {
                tipo: 'fallo', titulo: 'No se pudo guardar',
                detalle: enTelefono ? 'Tus cambios siguen a salvo en este teléfono.' : 'Revisa el mensaje y reintenta.',
            };
    }

    if (e.estado === 'guardada') {
        return { tipo: 'guardada', titulo: 'Lista guardada', detalle: e.horaGuardada ? `En Bóveda · ${e.horaGuardada}` : 'En Bóveda', whatsapp: e.puedeWhatsApp };
    }

    if (!e.puedeGuardar) return { tipo: 'info', titulo: lista, detalle: null };

    const conCambios = e.hayCambios && e.cambiados > 0;
    const titulo = conCambios
        ? `${plural(e.cambiados, 'cambio', 'cambios')} sin guardar`
        : e.hayCambios ? 'Cambios sin guardar'
            : e.estado === 'sin_guardar' ? 'Lista sin guardar' : lista;
    const detalle = e.hayCambios && e.horaTelefono
        ? `A salvo en este teléfono · ${e.horaTelefono}`
        : e.estado === 'sin_guardar' && !e.listaGuardada ? 'Las «A» son propuestas hasta que guardes' : null;
    return { tipo: 'guardar', titulo, detalle, rojo: e.estado === 'sin_guardar' };
}

/** Sin respuesta del servidor (sin señal, servidor caído) vs. un rechazo con mensaje (día cerrado, permiso…). */
export function motivoFallo(error: unknown): Exclude<FalloGuardar, null> {
    const e = error as { response?: unknown } | null | undefined;
    return e && typeof e === 'object' && e.response ? 'rechazo' : 'sin_senal';
}
