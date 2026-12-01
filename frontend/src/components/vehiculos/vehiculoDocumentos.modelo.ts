/**
 * Lógica pura del panel «Documentos» de un vehículo: tipos, una fila común para documentos (archivo), revisiones y
 * mantenciones (datos), el formulario que abre cada una y lo que se envía al guardar.
 */
import { diasHastaVencimiento, estadoVencimiento } from '../../utils/vencimientos';
import { fmtFechaBarras } from '../../utils/fechas';
import type { VehiculoDocumento, VehiculoDocumentoCategoria, VehiculoMantencion, VehiculoRevision } from '../../types/entities';

// Tipos del apartado:
//  · "file" → suben un archivo (foto/PDF) y, opcionalmente, fecha, vencimiento y observaciones (mig 100). Sin alerta
//    por email: su aviso es el contador de vencimientos del menú lateral.
//  · "data" → formulario completo (lugar, fecha, vencimiento, observaciones y alerta por email) guardado en las tablas
//    de revisiones/mantenciones.
export type Tipo =
    | { value: VehiculoDocumentoCategoria; label: string; kind: 'file'; soloFecha?: boolean }
    | { value: 'revision_tecnica' | 'revision_gases'; label: string; kind: 'data'; endpoint: 'revisiones'; revTipo: 'tecnica' | 'gases' }
    | { value: 'mantencion'; label: string; kind: 'data'; endpoint: 'mantenciones' };

export const TIPOS: Tipo[] = [
    { value: 'permiso_circulacion', label: 'Permiso de circulación', kind: 'file' },
    { value: 'seguro_terceros', label: 'Seguro contra terceros', kind: 'file' },
    // soloFecha: las inscripciones no vencen — solo se registra cuándo se ingresó (pedido jefatura 2026-08-27); sin
    // vencimiento no hay nada que avisar, así que tampoco va el checkbox de 30 días.
    { value: 'primera_inscripcion', label: 'Primera inscripción (padrón)', kind: 'file', soloFecha: true },
    { value: 'certificado_primera_inscripcion', label: 'Certificado de primera inscripción', kind: 'file', soloFecha: true },
    // "(seguro)" aclara de qué póliza se trata; el VALOR guardado sigue siendo 'poliza'.
    { value: 'poliza', label: 'Póliza (seguro)', kind: 'file' },
    { value: 'revision_tecnica', label: 'Revisión técnica', kind: 'data', endpoint: 'revisiones', revTipo: 'tecnica' },
    { value: 'revision_gases', label: 'Revisión de gases', kind: 'data', endpoint: 'revisiones', revTipo: 'gases' },
    { value: 'mantencion', label: 'Mantención', kind: 'data', endpoint: 'mantenciones' },
];

export const EMPTY_FORM = { lugar: '', fecha: '', vencimiento: '', observaciones: '', diasAlerta: '30', emailAlerta: '', horaAlerta: '08:00', avisar30d: true };
export type FormDoc = typeof EMPTY_FORM;
export type Clase = 'documento' | 'revision' | 'mantencion';
export interface Adjunto { nombre: string; url: string; clave: string }

/** Un registro de la lista, sea documento, revisión o mantención. */
export interface Fila {
    clave: string;
    clase: Clase;
    id: number;
    /** Valor del selector de tipo (categoría del documento, `revision_<tipo>` o `mantencion`). */
    tipo: string;
    titulo: string;
    /** Solo documentos: el nombre del archivo va como primera línea. */
    archivoLinea: string | null;
    /** Fechas (y lugar): «Planta · 01/02/2026 → vence 01/02/2027». null = no se muestra. */
    detalle: string | null;
    nota: string | null;
    vence: string | null | undefined;
    /** Aviso por correo (solo revisiones y mantenciones). */
    alerta: { dias?: number | null; email?: string | null } | null;
    /** Ruta del registro en la API (se borra con DELETE a esta ruta). */
    ruta: string;
    /** Archivo que se puede ver, si tiene. */
    adjunto: Adjunto | null;
    /** Formulario con el que se edita. */
    form: FormDoc;
}

const fmt = (s?: string | null) => fmtFechaBarras(s, '—');
const aFecha = (s?: string | null) => (s ? String(s).split('T')[0] : '');
const aHora = (s?: string | null) => (s ? String(s).slice(0, 5) : '08:00');
const avisar = (v?: boolean | number | null) => (v == null ? true : !!Number(v));
/** Formulario de un registro de datos (revisión o mantención). */
const formDatos = (x: VehiculoRevision | VehiculoMantencion, lugar?: string | null, vence?: string | null, obs?: string | null): FormDoc => ({
    lugar: lugar || '', fecha: aFecha(x.fecha), vencimiento: aFecha(vence), observaciones: obs || '',
    diasAlerta: x.dias_alerta != null ? String(x.dias_alerta) : '30', emailAlerta: x.email_alerta || '', horaAlerta: aHora(x.hora_alerta),
    avisar30d: avisar(x.avisar_30d),
});

/** Documentos, luego revisiones, luego mantenciones: el orden en que se listan. */
export function filasDe(vehiculoId: number, docs: VehiculoDocumento[], revisiones: VehiculoRevision[], mantenciones: VehiculoMantencion[]): Fila[] {
    const base = `/vehiculos/${vehiculoId}`;
    return [
        ...docs.map((d): Fila => ({
            clave: `doc_${d.id}`, clase: 'documento', id: d.id, tipo: d.categoria,
            titulo: TIPOS.find(t => t.value === d.categoria)?.label || d.categoria,
            archivoLinea: d.nombre_archivo,
            detalle: d.fecha || d.fecha_vencimiento
                ? `${d.fecha ? fmt(d.fecha) : 'Sin fecha'}${d.fecha_vencimiento ? ` → vence ${fmt(d.fecha_vencimiento)}` : ''}` : null,
            nota: d.observaciones || null, vence: d.fecha_vencimiento, alerta: null,
            ruta: `${base}/documentos/${d.id}`,
            adjunto: { nombre: d.nombre_archivo, url: `${base}/documentos/${d.id}/download`, clave: `doc_${d.id}` },
            form: { ...EMPTY_FORM, fecha: aFecha(d.fecha), vencimiento: aFecha(d.fecha_vencimiento), observaciones: d.observaciones || '', avisar30d: avisar(d.avisar_30d) },
        })),
        ...revisiones.map((r): Fila => ({
            clave: `rev_${r.id}`, clase: 'revision', id: r.id, tipo: `revision_${r.tipo}`,
            titulo: r.tipo === 'gases' ? 'Revisión de gases' : 'Revisión técnica',
            archivoLinea: null,
            detalle: `${r.planta ? `${r.planta} · ` : ''}${fmt(r.fecha)} → vence ${fmt(r.fecha_vencimiento)}`,
            nota: r.observaciones || null, vence: r.fecha_vencimiento, alerta: { dias: r.dias_alerta, email: r.email_alerta },
            ruta: `${base}/revisiones/${r.id}`,
            adjunto: r.nombre_archivo ? { nombre: r.nombre_archivo, url: `${base}/revisiones/${r.id}/archivo`, clave: `rev_${r.id}` } : null,
            form: formDatos(r, r.planta, r.fecha_vencimiento, r.observaciones),
        })),
        ...mantenciones.map((m): Fila => ({
            clave: `man_${m.id}`, clase: 'mantencion', id: m.id, tipo: 'mantencion',
            titulo: 'Mantención',
            archivoLinea: null,
            detalle: `${m.taller ? `${m.taller} · ` : ''}${fmt(m.fecha)}${m.fecha_proxima ? ` → vence ${fmt(m.fecha_proxima)}` : ''}`,
            nota: m.descripcion || null, vence: m.fecha_proxima, alerta: { dias: m.dias_alerta, email: m.email_alerta },
            ruta: `${base}/mantenciones/${m.id}`,
            adjunto: m.nombre_archivo ? { nombre: m.nombre_archivo, url: `${base}/mantenciones/${m.id}/archivo`, clave: `man_${m.id}` } : null,
            form: formDatos(m, m.taller, m.fecha_proxima, m.descripcion),
        })),
    ];
}

/** Valor del selector al editar una fila (una revisión que no es de gases se edita como técnica). */
export const tipoAlEditar = (f: Fila): Tipo['value'] =>
    (f.clase === 'revision' ? (f.tipo === 'revision_gases' ? 'revision_gases' : 'revision_tecnica') : f.tipo as Tipo['value']);

/** El de vencimiento más lejano (el vigente si hay duplicados viejos); los sin fecha, al final. */
export const masReciente = <T,>(lista: T[], fecha: (x: T) => string | null | undefined): T | undefined =>
    [...lista].sort((a, b) => String(fecha(b) ?? '').localeCompare(String(fecha(a) ?? '')))[0];

/** Vencido o por vencer (≤ 30 días): ahí aparece «Renovar». */
export function puedeRenovar(fecha?: string | null, hoy?: Date): boolean {
    const e = estadoVencimiento(diasHastaVencimiento(fecha, hoy));
    return e === 'vencido' || e === 'por_vencer';
}

/** Obligatorios de un registro de datos: lugar ≥ 4, fecha, vencimiento y email ≥ 5 caracteres. */
export const datosValidos = (f: FormDoc) => f.lugar.trim().length >= 4 && !!f.fecha && !!f.vencimiento && f.emailAlerta.trim().length >= 5;

/** Lo que se envía al guardar una revisión o una mantención (JSON; el archivo va aparte). */
export function payloadDatos(tipo: Extract<Tipo, { kind: 'data' }>, f: FormDoc) {
    const alerta = { dias_alerta: f.diasAlerta ? Number(f.diasAlerta) : null, email_alerta: f.emailAlerta.trim() || null, hora_alerta: f.horaAlerta || null };
    const observaciones = f.observaciones.trim() || null;
    return tipo.endpoint === 'revisiones'
        ? { tipo: tipo.revTipo, fecha: f.fecha, fecha_vencimiento: f.vencimiento, planta: f.lugar.trim(), observaciones, resultado: 'aprobado', ...alerta, avisar_30d: f.avisar30d ? 1 : 0 }
        : { fecha: f.fecha, tipo: 'Mantención', km_al_realizar: 0, taller: f.lugar.trim(), descripcion: observaciones, fecha_proxima: f.vencimiento, ...alerta, avisar_30d: f.avisar30d ? 1 : 0 };
}

/** Lo que se envía al corregir los datos de un documento ya cargado. */
export const payloadDocumento = (f: FormDoc) => ({
    fecha: f.fecha || null, fecha_vencimiento: f.vencimiento || null, observaciones: f.observaciones.trim() || null, avisar_30d: f.avisar30d ? 1 : 0,
});

/** Campos del formulario multipart al subir un documento nuevo (los vacíos se guardan NULL en el backend). */
export const camposDocumentoNuevo = (tipo: Tipo, f: FormDoc): Record<string, string> => ({
    categoria: tipo.value, fecha: f.fecha, fecha_vencimiento: tipo.kind === 'file' && tipo.soloFecha ? '' : f.vencimiento,
    observaciones: f.observaciones.trim(), avisar_30d: f.avisar30d ? '1' : '0',
});
