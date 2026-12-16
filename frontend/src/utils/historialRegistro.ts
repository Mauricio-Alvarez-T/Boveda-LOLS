/**
 * Textos del Historial de Actividad (sección «Historial» del menú; antes en Configuración → Sistema & Correo).
 *
 * Objetivo (2026-12-16): que cada registro se identifique de un vistazo —QUÉ pasó (con el verbo
 * real), SOBRE QUÉ o QUIÉN, QUIÉN lo hizo y CUÁNDO— y que la lista se pueda recorrer en orden.
 *
 * Funciones puras (sin React) para poder probarlas con los payloads reales de `logs_actividad`:
 *  - `logs_actividad.accion` es un ENUM cerrado (CREATE/UPDATE/DELETE/LOGIN/UPLOAD/EMAIL): una
 *    descarga se guarda como UPDATE. El verbo real viaja en `detalle.evento` y se lee de ahí.
 *  - Las filas viejas no se reescriben: los textos legados («Eliminado recurso ID: 7», «Nuevo
 *    registro» en un UPDATE) se traducen al mostrarlos.
 */
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { getLabel, getModuloLabel } from './logNormalizer';

/* ─────────────────────────── Acción ─────────────────────────── */

type Tono = 'crear' | 'editar' | 'borrar' | 'leer' | 'acceso' | 'otro';

export interface AccionVisible {
    /** Etiqueta corta del badge («DESCARGAR»). */
    etiqueta: string;
    /** Verbo en pasado para la frase del detalle («Descargó»). */
    verbo: string;
    tono: Tono;
}

/** Clases del badge por tono. Leer/consultar va en gris: no cambió nada. */
export const CLASES_TONO: Record<Tono, string> = {
    crear: 'bg-brand-accent/10 text-brand-accent',
    editar: 'bg-warning/10 text-warning',
    borrar: 'bg-destructive/10 text-destructive',
    leer: 'bg-muted text-muted-foreground',
    acceso: 'bg-brand-primary/10 text-brand-primary',
    otro: 'bg-muted text-muted-foreground',
};

const POR_ACCION: Record<string, AccionVisible> = {
    CREATE: { etiqueta: 'CREAR', verbo: 'Creó', tono: 'crear' },
    UPDATE: { etiqueta: 'EDITAR', verbo: 'Editó', tono: 'editar' },
    DELETE: { etiqueta: 'BORRAR', verbo: 'Eliminó', tono: 'borrar' },
    LOGIN: { etiqueta: 'ACCESO', verbo: 'Inició sesión', tono: 'acceso' },
    UPLOAD: { etiqueta: 'SUBIR', verbo: 'Subió', tono: 'crear' },
    EMAIL: { etiqueta: 'CORREO', verbo: 'Envió un correo', tono: 'otro' },
};

/** Eventos que los services guardan en `detalle.evento` (grep `evento: '` en backend/src). */
const POR_EVENTO: Record<string, AccionVisible> = {
    documento_emitido: { etiqueta: 'EMITIR', verbo: 'Emitió', tono: 'crear' },
    documento_descargado: { etiqueta: 'DESCARGAR', verbo: 'Descargó', tono: 'leer' },
    documento_impreso: { etiqueta: 'IMPRIMIR', verbo: 'Imprimió', tono: 'leer' },
    documento_eliminado: { etiqueta: 'BORRAR', verbo: 'Eliminó', tono: 'borrar' },
    solicitud_actualizada: { etiqueta: 'EDITAR', verbo: 'Actualizó', tono: 'editar' },
    solicitud_aprobada: { etiqueta: 'APROBAR', verbo: 'Aprobó', tono: 'crear' },
    solicitud_descargada: { etiqueta: 'DESCARGAR', verbo: 'Descargó', tono: 'leer' },
    trabajador_desvinculado: { etiqueta: 'DESVINCULAR', verbo: 'Desvinculó', tono: 'borrar' },
    trabajador_reingresado: { etiqueta: 'REINGRESAR', verbo: 'Reingresó', tono: 'crear' },
    lote_creado: { etiqueta: 'CREAR', verbo: 'Creó', tono: 'crear' },
    lote_retirado: { etiqueta: 'RETIRAR', verbo: 'Registró el retiro de', tono: 'editar' },
    lote_recepcion: { etiqueta: 'RECIBIR', verbo: 'Registró la recepción de', tono: 'editar' },
    lote_anulado: { etiqueta: 'ANULAR', verbo: 'Anuló', tono: 'borrar' },
    permisos_rol: { etiqueta: 'PERMISOS', verbo: 'Cambió los permisos de', tono: 'editar' },
    overrides_usuario: { etiqueta: 'PERMISOS', verbo: 'Cambió los permisos de', tono: 'editar' },
    sueldo_cargo_actualizado: { etiqueta: 'EDITAR', verbo: 'Actualizó el sueldo de', tono: 'editar' },
    ver_como: { etiqueta: 'VER COMO', verbo: 'Vio la app como', tono: 'acceso' },
};

/** Claves técnicas del detalle que nunca se muestran como campo. */
const CLAVES_INTERNAS = new Set(['type', 'resumen', 'datos', 'evento', 'ver_como_usuario_id', 'cambios']);

interface LogMinimo {
    id?: number;
    modulo?: string | null;
    accion: string;
    item_id?: string | number | null;
    entidad_tipo?: string | null;
    entidad_label?: string | null;
    created_at?: string;
}

/** Objeto del `detalle` ya parseado (JSON libre: cada service guarda su forma). */
type Detalle = Record<string, unknown>;

const comoObjeto = (v: unknown): Detalle | null =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Detalle) : null;

const eventoDe = (parsed: unknown): string | null => {
    const ev = comoObjeto(parsed)?.evento;
    return typeof ev === 'string' ? ev : null;
};

export const describirAccion = (log: LogMinimo, parsed: unknown): AccionVisible => {
    // «Ver como» de Soporte · usuarios: se guarda como LOGIN (ENUM cerrado) pero no es un inicio de sesión propio.
    if (log.modulo === 'soporte') return POR_EVENTO.ver_como;
    const ev = eventoDe(parsed);
    if (ev && POR_EVENTO[ev]) return POR_EVENTO[ev];
    return POR_ACCION[log.accion] || { etiqueta: log.accion, verbo: log.accion, tono: 'otro' };
};

/**
 * Nombres de los chips del filtro de acción (el valor sigue siendo el del ENUM). `DESCARGA` no es del ENUM:
 * el backend la traduce a los UPDATE de descargar/imprimir, y con ella «Editar» ya no los trae.
 */
export const etiquetaFiltroAccion = (accion: string): string =>
    ({ CREATE: 'Crear', UPDATE: 'Editar', DESCARGA: 'Descargar', DELETE: 'Borrar', LOGIN: 'Acceso', UPLOAD: 'Subir', EMAIL: 'Correo' } as Record<string, string>)[accion]
    || accion;

/* ─────────────────────────── Entidad ─────────────────────────── */

const TIPOS_ENTIDAD: Record<string, string> = {
    trabajador: 'Trabajador', obra: 'Obra', empresa: 'Empresa', cargo: 'Cargo', usuario: 'Usuario',
    rol: 'Rol', documento: 'Documento', lote_documentos: 'Lote de documentos',
    alerta_documentos: 'Alerta de documentos', solicitud_ingreso: 'Solicitud de ingreso',
    tipo_ausencia: 'Tipo de ausencia', estado_asistencia: 'Estado de asistencia',
    transferencia: 'Solicitud de materiales', item: 'Ítem de inventario', bodega: 'Bodega',
    actividad_sugerida: 'Actividades sugeridas', sabado_extra: 'Actividades sugeridas',
    factura: 'Factura', sitio_web: 'Sitio web',
};

const prettify = (s: string): string => {
    const t = String(s).replace(/[_-]+/g, ' ').trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : s;
};

export const etiquetaTipoEntidad = (tipo: string | null | undefined): string =>
    tipo ? (TIPOS_ENTIDAD[tipo] || prettify(tipo)) : '';

/**
 * Opciones del filtro de módulo: los slugs que se muestran con el mismo nombre van juntos en una
 * opción (valor = slugs separados por coma, que el backend acepta). Antes salían «actividades-sugeridas»
 * y «sabados-extra» como dos opciones crudas.
 */
export const opcionesModulo = (slugs: string[]): { valor: string; etiqueta: string }[] => {
    const porEtiqueta = new Map<string, string[]>();
    for (const s of slugs) {
        const et = getModuloLabel(s);
        porEtiqueta.set(et, [...(porEtiqueta.get(et) || []), s]);
    }
    return [...porEtiqueta.entries()]
        .map(([etiqueta, ss]) => ({ etiqueta, valor: ss.join(',') }))
        .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
};

/* ─────────────────────────── Resumen ─────────────────────────── */

/** Mismo texto que `resumenBorrado` del backend (logger.js), para las filas guardadas antes. */
export const resumenBorrado = (label: string | null | undefined, itemId: string | number | null | undefined): string => {
    const ref = itemId !== null && itemId !== undefined && itemId !== '' ? `#${itemId}` : '';
    if (label) return ref ? `Eliminado: ${label} (${ref})` : `Eliminado: ${label}`;
    return ref ? `Eliminado el registro ${ref}` : 'Eliminado';
};

/**
 * Texto de una línea para la fila y la cabecera del detalle. Traduce los textos legados:
 *  - «Eliminado recurso ID: 7» → «Eliminado: JUAN PÉREZ (#7)».
 *  - «Nuevo registro» en un UPDATE (sub-acciones sin estado previo) → «Datos enviados: Seguro baja»
 *    (no «Cambió»: sin estado previo no se sabe si el valor era otro).
 */
export const resumenRegistro = (log: LogMinimo, valor: unknown): string => {
    if (!valor) return '';
    if (typeof valor === 'string') return valor.slice(0, 200);
    const parsed = comoObjeto(valor);
    if (!parsed) return String(valor);

    if (parsed.type === 'bulk_asistencia') {
        return `${parsed.obra_nombre || `Obra ${parsed.obra_id}`} · ${parsed.total} trabajadores`;
    }
    const resumen = typeof parsed.resumen === 'string' ? parsed.resumen.trim() : '';
    if (/^Eliminado recurso ID:/i.test(resumen)) return resumenBorrado(log.entidad_label, log.item_id);
    if (log.accion === 'UPDATE' && resumen === 'Nuevo registro') {
        const campos = Object.keys(comoObjeto(parsed.datos) || {}).slice(0, 4).map(getLabel);
        return campos.length ? `Datos enviados: ${campos.join(', ')}` : 'Actualización';
    }
    if (resumen) return resumen.slice(0, 200);

    const cambios = comoObjeto(parsed.cambios)
        || (parsed.type === 'diff' ? { ...comoObjeto(parsed.antes), ...comoObjeto(parsed.nuevo) } : null);
    if (cambios) {
        const keys = Object.keys(cambios).slice(0, 3).map(getLabel);
        return keys.length > 0 ? `Cambió: ${keys.join(', ')}` : '';
    }
    // Sin resumen (p. ej. desvinculación, permisos): los primeros campos legibles.
    return camposDetalle(parsed).principales.slice(0, 2).map(c => `${c.etiqueta}: ${c.valor}`).join(' · ');
};

/* ─────────────────────────── Campos del detalle ─────────────────────────── */

export interface Campo { clave: string; etiqueta: string; valor: string }

const esFecha = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const fmtFechaDato = (v: string) => v.split('-').reverse().join('/');

/**
 * Separa los campos del detalle en:
 *  - principales: lo que una persona lee (nombres, fechas, causales, cantidades).
 *  - referencias: ids internos y códigos («Trabajador #640», «Código: DAS»), al pie y en gris.
 * Nunca devuelve las claves internas (`evento`, `type`, `resumen`) ni objetos anidados.
 */
export const camposDetalle = (valor: unknown): { principales: Campo[]; referencias: Campo[] } => {
    const principales: Campo[] = [];
    const referencias: Campo[] = [];
    const parsed = comoObjeto(valor);
    if (!parsed) return { principales, referencias };
    const datos = comoObjeto(parsed.datos);
    const fuente: Detalle = parsed.type === 'summary' ? (datos || {}) : (datos ? { ...parsed, ...datos } : parsed);
    const resumen = typeof parsed.resumen === 'string' ? parsed.resumen.trim() : '';

    for (const [clave, v] of Object.entries(fuente)) {
        if (CLAVES_INTERNAS.has(clave)) continue;
        if (v === null || v === undefined || v === '') continue;
        if (typeof v === 'object' && !Array.isArray(v)) continue;
        const etiqueta = getLabel(clave);

        // ids internos: «Trabajador #640». El nombre ya está en la cabecera (entidad) o en el resumen.
        if ((/_id$/.test(clave) || clave === 'id') && (typeof v === 'number' || /^\d+$/.test(String(v)))) {
            referencias.push({ clave, etiqueta, valor: `#${v}` });
            continue;
        }
        // Códigos en mayúsculas (tipo de documento «DAS», causal «NECESIDADES_EMPRESA»): el nombre legible
        // ya va en el resumen, la entidad o el campo hermano (`causal`).
        if ((clave === 'tipo' || /_codigo$/.test(clave)) && typeof v === 'string' && /^[A-Z0-9_]+$/.test(v)) {
            referencias.push({ clave, etiqueta: 'Código', valor: v });
            continue;
        }
        let valor: string;
        if (Array.isArray(v)) valor = `${v.length} ${etiqueta.toLowerCase()}`;
        else if (v === true) valor = 'Sí';
        else if (v === false) valor = 'No';
        else valor = esFecha(String(v)) ? fmtFechaDato(String(v)) : String(v);

        if (resumen && valor === resumen) continue;   // no repetir el resumen como campo
        principales.push({ clave, etiqueta, valor });
    }
    return { principales, referencias };
};

/* ─────────────────────────── Fechas y orden ─────────────────────────── */

const claveDia = (d: Date) => format(d, 'yyyy-MM-dd');

/** «martes 16 de diciembre de 2026, 09:45» — el detalle no mostraba la fecha. */
export const fechaHoraCompleta = (raw: string): string => {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? raw : format(d, "EEEE d 'de' MMMM 'de' yyyy, HH:mm", { locale: es });
};

/** Encabezado de un día en la lista: «Hoy · martes 16 de diciembre», «Ayer · …», «viernes 12 de diciembre». */
export const tituloDia = (d: Date, ahora: Date = new Date()): string => {
    const ayer = new Date(ahora);
    ayer.setDate(ahora.getDate() - 1);
    const fecha = format(d, d.getFullYear() === ahora.getFullYear() ? "EEEE d 'de' MMMM" : "EEEE d 'de' MMMM 'de' yyyy", { locale: es });
    if (claveDia(d) === claveDia(ahora)) return `Hoy · ${fecha}`;
    if (claveDia(d) === claveDia(ayer)) return `Ayer · ${fecha}`;
    return fecha.charAt(0).toUpperCase() + fecha.slice(1);
};

/** Agrupa (en el orden recibido, ya DESC por fecha) los registros por día local. */
export const agruparPorDia = <T extends { created_at: string }>(logs: T[], ahora: Date = new Date()) => {
    const grupos: { clave: string; titulo: string; logs: T[] }[] = [];
    for (const log of logs) {
        const d = new Date(log.created_at);
        const clave = Number.isNaN(d.getTime()) ? 'sin-fecha' : claveDia(d);
        const ultimo = grupos[grupos.length - 1];
        if (ultimo && ultimo.clave === clave) ultimo.logs.push(log);
        else grupos.push({ clave, titulo: clave === 'sin-fecha' ? 'Sin fecha' : tituloDia(d, ahora), logs: [log] });
    }
    return grupos;
};

/** «Chrome · Windows» desde el user agent (el detalle lo mostraba crudo o nada). */
export const equipoLegible = (ua: string | null | undefined): string => {
    if (!ua) return '';
    const nav = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome'
        : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
    const so = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Windows/.test(ua) ? 'Windows'
        : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    return [nav, so].filter(Boolean).join(' · ') || ua.slice(0, 60);
};
