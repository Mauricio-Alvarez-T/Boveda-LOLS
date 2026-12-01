import React, { useEffect, useEffectEvent, useState, useCallback, useRef } from 'react';
import { ScrollText, Plus, Eye, Trash2, Loader2, X, Upload, FileText, Save, Bell, Pencil, ExternalLink, Download, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { compressImage } from '../../utils/compressImage';
import { cn } from '../../utils/cn';
import { navegadorMuestraPdf, formatearTamano } from '../../utils/archivos';
import { EstadoVencimiento } from './EstadoVencimiento';
import { diasHastaVencimiento, estadoVencimiento } from '../../utils/vencimientos';
import type { VehiculoDocumento, VehiculoDocumentoCategoria, VehiculoRevision, VehiculoMantencion } from '../../types/entities';
import { fmtFechaBarras } from '../../utils/fechas';

// navegadorMuestraPdf / formatearTamano viven en utils/archivos.ts: los usan
// también los justificativos de asistencia, y los adjuntos se ven igual en todos lados.

// Tipos del apartado:
//  · "file" → suben un archivo (foto/PDF) y, opcionalmente, fecha, vencimiento y
//    observaciones (mig 100). NO llevan alerta por email: su aviso es el contador
//    de vencimientos del menú lateral.
//  · "data" → formulario completo (lugar, fecha, vencimiento, observaciones y
//    alerta por email) guardado en las tablas de revisiones/mantenciones.
type Tipo =
    | { value: VehiculoDocumentoCategoria; label: string; kind: 'file'; soloFecha?: boolean }
    | { value: 'revision_tecnica' | 'revision_gases'; label: string; kind: 'data'; endpoint: 'revisiones'; revTipo: 'tecnica' | 'gases' }
    | { value: 'mantencion'; label: string; kind: 'data'; endpoint: 'mantenciones' };

const TIPOS: Tipo[] = [
    { value: 'permiso_circulacion', label: 'Permiso de circulación', kind: 'file' },
    { value: 'seguro_terceros', label: 'Seguro contra terceros', kind: 'file' },
    // soloFecha: las inscripciones no vencen — se registra únicamente cuándo se
    // ingresó el documento (pedido jefatura 2026-08-27); sin vencimiento no hay
    // nada que avisar, así que tampoco se muestra el checkbox de 30 días.
    { value: 'primera_inscripcion', label: 'Primera inscripción (padrón)', kind: 'file', soloFecha: true },
    { value: 'certificado_primera_inscripcion', label: 'Certificado de primera inscripción', kind: 'file', soloFecha: true },
    // "(seguro)" aclara de qué póliza se trata; el VALOR guardado sigue siendo 'poliza'.
    { value: 'poliza', label: 'Póliza (seguro)', kind: 'file' },
    { value: 'revision_tecnica', label: 'Revisión técnica', kind: 'data', endpoint: 'revisiones', revTipo: 'tecnica' },
    { value: 'revision_gases', label: 'Revisión de gases', kind: 'data', endpoint: 'revisiones', revTipo: 'gases' },
    { value: 'mantencion', label: 'Mantención', kind: 'data', endpoint: 'mantenciones' },
];

const labelFile = (c: string) => TIPOS.find(t => t.value === c)?.label || c;

/** El de vencimiento más lejano (el vigente si hay duplicados viejos); los sin fecha, al final. */
const masReciente = <T,>(lista: T[], fecha: (x: T) => string | null | undefined): T | undefined =>
    [...lista].sort((a, b) => String(fecha(b) ?? '').localeCompare(String(fecha(a) ?? '')))[0];

/** Mensaje de error de la API con fallback — evita un `err: any` en cada catch. */
const apiError = (err: unknown, fallback: string) =>
    (err as { response?: { data?: { error?: string } } })?.response?.data?.error || fallback;
const fmtFecha = (s?: string | null) => fmtFechaBarras(s, '—');

const EMPTY_FORM = { lugar: '', fecha: '', vencimiento: '', observaciones: '', diasAlerta: '30', emailAlerta: '', horaAlerta: '08:00', avisar30d: true };

// Opciones de anticipación del aviso. El valor es "días antes del vencimiento";
// 0 = el mismo día. Se eligen de una lista para que quede claro (en vez de tipear).
const PRESETS_DIAS: { value: number; label: string }[] = [
    { value: 30, label: '30 días antes' },
    { value: 15, label: '15 días antes' },
    { value: 3,  label: '3 días antes' },
    { value: 0,  label: 'El mismo día' },
];

interface Props {
    vehiculoId: number;
    /**
     * Se llama al crear/editar/eliminar algo con vencimiento. La página lo usa
     * para refrescar los contadores: sin esto, agregas un documento que vence en
     * 10 días y el número del menú sigue igual hasta el refresco automático.
     */
    onCambio?: () => void;
    /**
     * Abierto desde un enlace (Inicio → «Subir el nuevo», 2026-10-22): tras la primera carga, una sola vez,
     * «Renovar» sobre el más reciente de ese tipo si ya hay uno (y se puede editar), o «Agregar» con ese tipo
     * si no hay (y se puede crear). Sin permiso no hace nada.
     */
    abrir?: Tipo['value'];
    /** Ya se usó `abrir`: la página lo olvida, para que volver a este vehículo no lo reabra. */
    onAbierto?: () => void;
}

export const VehiculoDocumentos: React.FC<Props> = ({ vehiculoId, onCambio, abrir, onAbierto }) => {
    const { hasPermission } = useAuth();
    const canCreate = hasPermission('vehiculos.crear');
    const canEdit = hasPermission('vehiculos.editar');
    const canDelete = hasPermission('vehiculos.eliminar');

    const [docs, setDocs] = useState<VehiculoDocumento[]>([]);
    const [revisiones, setRevisiones] = useState<VehiculoRevision[]>([]);
    const [mantenciones, setMantenciones] = useState<VehiculoMantencion[]>([]);
    const [showAdd, setShowAdd] = useState(false);
    const [tipoValue, setTipoValue] = useState<string>('permiso_circulacion');
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [form, setForm] = useState({ ...EMPTY_FORM });
    const [editing, setEditing] = useState<{ kind: 'revision' | 'mantencion' | 'documento'; id: number } | null>(null);
    // Al editar (2026-10-21): el archivo que ya tiene el registro, para verlo o cambiarlo por otro (se
    // sobrescribe). `renovando` = se entró por «Renovar» (vencido o por vencer): el formulario viene con las
    // fechas en blanco y pide el archivo nuevo, que reemplaza al viejo — un vencido no sirve, no se guarda aparte.
    const [adjunto, setAdjunto] = useState<{ nombre: string; url: string; clave: string } | null>(null);
    const [renovando, setRenovando] = useState(false);
    const [busy, setBusy] = useState(false);
    // Clave del archivo que se está abriendo ('doc_3', 'rev_7'…): los adjuntos ya
    // no son solo de documentos, así que un id numérico no alcanza para saber cuál.
    const [viewingId, setViewingId] = useState<string | null>(null);
    const [viewer, setViewer] = useState<{ url: string; mime: string; name: string; size: number } | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    // Para `abrir`: de qué vehículo ya están cargados los registros, el panel (¿se ve?) y lo que ya se abrió.
    const [cargadoDe, setCargadoDe] = useState<number | null>(null);
    const seccionRef = useRef<HTMLElement>(null);
    const abiertoRef = useRef<string | null>(null);

    const tipo = TIPOS.find(t => t.value === tipoValue)!;
    const isData = tipo.kind === 'data';
    // Editando un documento ya cargado: se corrigen sus datos y, si se elige otro, se cambia el archivo.
    const editandoDoc = editing?.kind === 'documento';
    // Obligatorios para guardar: lugar ≥ 4, fecha, vencimiento y email ≥ 5 caracteres.
    const dataValido = form.lugar.trim().length >= 4 && !!form.fecha && !!form.vencimiento && form.emailAlerta.trim().length >= 5;
    // En los documentos de archivo lo ÚNICO obligatorio es el archivo: fecha y
    // vencimiento son opcionales porque hay documentos que no vencen (padrón).
    // Al editar un documento basta con guardar; al RENOVARLO falta el archivo nuevo.
    const listoParaGuardar = isData ? dataValido : (editandoDoc ? !(renovando && !file) : !!file);
    // Agregar uno de un tipo que el vehículo ya tiene: el nuevo reemplaza al vigente (uno por tipo, backend).
    const yaExiste = !editing ? (isData
        ? (tipo.endpoint === 'revisiones' ? revisiones.find(r => r.tipo === tipo.revTipo) : mantenciones[0])
        : docs.find(d => d.categoria === tipoValue)) : undefined;

    const fetchAll = useCallback(async () => {
        try {
            const [d, r, m] = await Promise.all([
                api.get<{ data: VehiculoDocumento[] }>(`/vehiculos/${vehiculoId}/documentos`),
                api.get<{ data: VehiculoRevision[] }>(`/vehiculos/${vehiculoId}/revisiones`),
                api.get<{ data: VehiculoMantencion[] }>(`/vehiculos/${vehiculoId}/mantenciones`),
            ]);
            setDocs(d.data.data || []);
            setRevisiones(r.data.data || []);
            setMantenciones(m.data.data || []);
            setCargadoDe(vehiculoId);
            onCambio?.();
        } catch { /* silencioso */ }
    }, [vehiculoId, onCambio]);

    useEffect(() => { fetchAll(); }, [fetchAll]);

    const handleFileChange = (f: File | null) => {
        setPreview(prev => { if (prev) window.URL.revokeObjectURL(prev); return null; });
        setFile(f);
        // Vista previa para imágenes y PDF (el PDF se muestra embebido en un visor).
        if (f && (f.type.startsWith('image/') || f.type === 'application/pdf')) {
            setPreview(window.URL.createObjectURL(f));
        }
    };

    const resetForm = () => {
        setShowAdd(false);
        setFile(null);
        setPreview(prev => { if (prev) window.URL.revokeObjectURL(prev); return null; });
        setForm({ ...EMPTY_FORM });
        setTipoValue('permiso_circulacion');
        setEditing(null);
        setAdjunto(null);
        setRenovando(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    /** Descarta el archivo nuevo elegido y vuelve al actual. */
    const deshacerArchivo = () => {
        handleFileChange(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    /** «Renovar»: lo mismo que editar, con las fechas en blanco y pidiendo el archivo nuevo (sobrescribe). */
    const renovar = (abrirEdicion: () => void) => {
        abrirEdicion();
        setRenovando(true);
        setForm(f => ({ ...f, fecha: '', vencimiento: '' }));
    };

    const toDateInput = (s?: string | null) => s ? String(s).split('T')[0] : '';
    const toTimeInput = (s?: string | null) => s ? String(s).slice(0, 5) : '08:00';

    // Abre el formulario en modo edición pre-cargado con los datos del registro.
    const handleEditRevision = (r: VehiculoRevision) => {
        setTipoValue(r.tipo === 'gases' ? 'revision_gases' : 'revision_tecnica');
        setForm({
            lugar: r.planta || '', fecha: toDateInput(r.fecha), vencimiento: toDateInput(r.fecha_vencimiento),
            observaciones: r.observaciones || '', diasAlerta: r.dias_alerta != null ? String(r.dias_alerta) : '30',
            emailAlerta: r.email_alerta || '', horaAlerta: toTimeInput(r.hora_alerta),
            avisar30d: r.avisar_30d == null ? true : !!Number(r.avisar_30d),
        });
        setEditing({ kind: 'revision', id: r.id });
        setAdjunto(r.nombre_archivo ? { nombre: r.nombre_archivo, url: `/vehiculos/${vehiculoId}/revisiones/${r.id}/archivo`, clave: `rev_${r.id}` } : null);
        setRenovando(false);
        handleFileChange(null);
        setShowAdd(true);
    };
    // Documentos de archivo: se editan los datos (fecha/vencimiento/observaciones) y se puede cambiar el archivo.
    const handleEditDocumento = (d: VehiculoDocumento) => {
        setTipoValue(d.categoria);
        setForm({
            ...EMPTY_FORM,
            fecha: toDateInput(d.fecha), vencimiento: toDateInput(d.fecha_vencimiento),
            observaciones: d.observaciones || '',
            avisar30d: d.avisar_30d == null ? true : !!Number(d.avisar_30d),
        });
        handleFileChange(null);
        setEditing({ kind: 'documento', id: d.id });
        setAdjunto({ nombre: d.nombre_archivo, url: `/vehiculos/${vehiculoId}/documentos/${d.id}/download`, clave: `doc_${d.id}` });
        setRenovando(false);
        setShowAdd(true);
    };
    const handleEditMantencion = (m: VehiculoMantencion) => {
        setTipoValue('mantencion');
        setForm({
            lugar: m.taller || '', fecha: toDateInput(m.fecha), vencimiento: toDateInput(m.fecha_proxima),
            observaciones: m.descripcion || '', diasAlerta: m.dias_alerta != null ? String(m.dias_alerta) : '30',
            emailAlerta: m.email_alerta || '', horaAlerta: toTimeInput(m.hora_alerta),
            avisar30d: m.avisar_30d == null ? true : !!Number(m.avisar_30d),
        });
        setEditing({ kind: 'mantencion', id: m.id });
        setAdjunto(m.nombre_archivo ? { nombre: m.nombre_archivo, url: `/vehiculos/${vehiculoId}/mantenciones/${m.id}/archivo`, clave: `man_${m.id}` } : null);
        setRenovando(false);
        handleFileChange(null);
        setShowAdd(true);
    };

    // `abrir`: con lo recién cargado, «Renovar» el más reciente de ese tipo o, si no hay, «Agregar» con ese tipo.
    // Igual que el botón, «Renovar» solo si está vencido o por vencer (si ya se renovó entretanto, no lo toca).
    const abrirPorEnlace = useEffectEvent((valor: Tipo['value']) => {
        const t = TIPOS.find(x => x.value === valor);
        if (!t) return;
        if (t.kind === 'file') {
            const doc = masReciente(docs.filter(d => d.categoria === t.value), d => d.fecha_vencimiento);
            if (doc) { if (canEdit && puedeRenovar(doc.fecha_vencimiento)) renovar(() => handleEditDocumento(doc)); return; }
        } else if (t.endpoint === 'revisiones') {
            const rev = masReciente(revisiones.filter(r => r.tipo === t.revTipo), r => r.fecha_vencimiento);
            if (rev) { if (canEdit && puedeRenovar(rev.fecha_vencimiento)) renovar(() => handleEditRevision(rev)); return; }
        } else {
            const man = masReciente(mantenciones, x => x.fecha_proxima);
            if (man) { if (canEdit && puedeRenovar(man.fecha_proxima)) renovar(() => handleEditMantencion(man)); return; }
        }
        if (canCreate) { setTipoValue(t.value); setShowAdd(true); }
    });
    useEffect(() => {
        if (!abrir || cargadoDe !== vehiculoId) return;
        // La página monta este panel dos veces (vista de escritorio y de celular, una oculta): abre el que se ve.
        if (!seccionRef.current?.getClientRects().length) return;
        const clave = `${vehiculoId}|${abrir}`;
        if (abiertoRef.current === clave) return;
        abiertoRef.current = clave;
        abrirPorEnlace(abrir);
        onAbierto?.();
    }, [abrir, cargadoDe, vehiculoId, onAbierto]);

    // Subir archivo (tipos "file"). Si estamos editando: los datos van por PUT y, si se eligió otro archivo,
    // ese reemplaza al actual en una segunda llamada (multipart).
    const handleUpload = async () => {
        if (editandoDoc) {
            if (renovando && !file) { toast.error('Sube el documento nuevo'); return; }
            setBusy(true);
            try {
                let archivoNuevo: File | null = null;
                if (file) {
                    archivoNuevo = await compressImage(file, { maxBytes: 500 * 1024 });
                    if (archivoNuevo.size > 10 * 1024 * 1024) {
                        toast.error('El archivo supera los 10 MB incluso comprimido. Sube un PDF más liviano.');
                        setBusy(false); return;
                    }
                }
                await api.put(`/vehiculos/${vehiculoId}/documentos/${editing!.id}`, {
                    fecha: form.fecha || null,
                    fecha_vencimiento: form.vencimiento || null,
                    observaciones: form.observaciones.trim() || null,
                    avisar_30d: form.avisar30d ? 1 : 0,
                });
                if (archivoNuevo) {
                    const fd = new FormData();
                    fd.append('archivo', archivoNuevo);
                    await api.put(`/vehiculos/${vehiculoId}/documentos/${editing!.id}/archivo`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
                }
                toast.success(renovando ? 'Documento renovado' : archivoNuevo ? 'Documento actualizado con el archivo nuevo' : 'Documento actualizado');
                resetForm();
                fetchAll();
            } catch (err) {
                toast.error(apiError(err, 'Error al actualizar el documento'));
            } finally { setBusy(false); }
            return;
        }
        if (!file) { toast.error('Selecciona un archivo (PDF o imagen)'); return; }
        setBusy(true);
        try {
            const archivo = await compressImage(file, { maxBytes: 500 * 1024 });
            if (archivo.size > 10 * 1024 * 1024) {
                toast.error('El archivo supera los 10 MB incluso comprimido. Sube un PDF más liviano.');
                setBusy(false); return;
            }
            const fd = new FormData();
            fd.append('archivo', archivo);
            fd.append('categoria', tipoValue);
            // Opcionales: si el usuario no los llenó van vacíos y el backend guarda NULL.
            fd.append('fecha', form.fecha);
            fd.append('fecha_vencimiento', tipo.kind === 'file' && tipo.soloFecha ? '' : form.vencimiento);
            fd.append('observaciones', form.observaciones.trim());
            fd.append('avisar_30d', form.avisar30d ? '1' : '0');
            await api.post(`/vehiculos/${vehiculoId}/documentos`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
            toast.success(yaExiste ? 'Documento agregado: reemplazó al anterior' : 'Documento agregado');
            resetForm();
            fetchAll();
        } catch (err) {
            toast.error(apiError(err, 'Error al subir el documento'));
        } finally { setBusy(false); }
    };

    // Guardar registro de datos (revisión técnica / gases / mantención)
    const handleSaveData = async () => {
        if (tipo.kind !== 'data') return;
        if (!dataValido) { toast.error('Completa lugar (mín. 4), fecha, vencimiento y email de alerta (mín. 5)'); return; }
        setBusy(true);
        try {
            const dias_alerta = form.diasAlerta ? Number(form.diasAlerta) : null;
            const email_alerta = form.emailAlerta.trim() || null;
            const hora_alerta = form.horaAlerta || null;
            const observaciones = form.observaciones.trim() || null;
            // El archivo va en una segunda llamada: el registro se guarda como JSON y
            // el adjunto por multipart, para no convertir todo el endpoint en form-data.
            let registroId: number | null = null;
            if (tipo.endpoint === 'revisiones') {
                const payload = {
                    tipo: tipo.revTipo, fecha: form.fecha, fecha_vencimiento: form.vencimiento,
                    planta: form.lugar.trim(), observaciones, resultado: 'aprobado', dias_alerta, email_alerta, hora_alerta,
                    avisar_30d: form.avisar30d ? 1 : 0,
                };
                if (editing?.kind === 'revision') { await api.put(`/vehiculos/${vehiculoId}/revisiones/${editing.id}`, payload); registroId = editing.id; }
                else { const res = await api.post(`/vehiculos/${vehiculoId}/revisiones`, payload); registroId = res.data?.data?.id ?? null; }
            } else {
                const payload = {
                    fecha: form.fecha, tipo: 'Mantención', km_al_realizar: 0,
                    taller: form.lugar.trim(), descripcion: observaciones, fecha_proxima: form.vencimiento,
                    dias_alerta, email_alerta, hora_alerta,
                    avisar_30d: form.avisar30d ? 1 : 0,
                };
                if (editing?.kind === 'mantencion') { await api.put(`/vehiculos/${vehiculoId}/mantenciones/${editing.id}`, payload); registroId = editing.id; }
                else { const res = await api.post(`/vehiculos/${vehiculoId}/mantenciones`, payload); registroId = res.data?.data?.id ?? null; }
            }

            if (file && registroId != null) {
                // Misma compresión que los documentos: una foto de celular de 6 MB
                // queda en cientos de KB antes de salir del navegador.
                const archivo = await compressImage(file, { maxBytes: 500 * 1024 });
                if (archivo.size > 10 * 1024 * 1024) {
                    toast.error('El registro se guardó, pero el archivo supera los 10 MB. Adjunta un PDF más liviano.');
                } else {
                    const fd = new FormData();
                    fd.append('archivo', archivo);
                    await api.post(`/vehiculos/${vehiculoId}/${tipo.endpoint}/${registroId}/archivo`, fd,
                        { headers: { 'Content-Type': 'multipart/form-data' } });
                }
            }
            toast.success(renovando ? 'Registro renovado' : editing ? 'Registro actualizado' : yaExiste ? 'Registro guardado: reemplazó al anterior' : 'Registro guardado');
            resetForm();
            fetchAll();
        } catch (err) {
            toast.error(apiError(err, 'Error al guardar el registro'));
        } finally { setBusy(false); }
    };

    const handleView = (doc: VehiculoDocumento) =>
        abrirArchivo(`doc_${doc.id}`, `/vehiculos/${vehiculoId}/documentos/${doc.id}/download`, doc.nombre_archivo);

    /** Descarga el archivo y lo muestra en el visor del modal (imagen o PDF embebido). */
    const abrirArchivo = async (key: string, url: string, nombreArchivo: string) => {
        setViewingId(key);
        try {
            const res = await api.get(url, { responseType: 'blob' });
            const ext = (nombreArchivo.split('.').pop() || '').toLowerCase();
            const mimeByExt: Record<string, string> = {
                jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
                webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf',
            };
            const mime = mimeByExt[ext] || res.headers['content-type'] || 'application/octet-stream';
            const blob = new Blob([res.data], { type: mime });
            const blobUrl = window.URL.createObjectURL(blob);
            setViewer(prev => { if (prev) window.URL.revokeObjectURL(prev.url); return { url: blobUrl, mime, name: nombreArchivo, size: blob.size }; });
        } catch {
            toast.error('No se pudo abrir el documento');
        } finally { setViewingId(null); }
    };

    const closeViewer = () => setViewer(prev => { if (prev) window.URL.revokeObjectURL(prev.url); return null; });

    const handleDeleteDoc = async (doc: VehiculoDocumento) => {
        if (!window.confirm(`¿Eliminar "${doc.nombre_archivo}"?`)) return;
        try { await api.delete(`/vehiculos/${vehiculoId}/documentos/${doc.id}`); toast.success('Documento eliminado'); fetchAll(); }
        catch { toast.error('Error al eliminar el documento'); }
    };
    const handleDeleteRevision = async (r: VehiculoRevision) => {
        if (!window.confirm('¿Eliminar este registro?')) return;
        try { await api.delete(`/vehiculos/${vehiculoId}/revisiones/${r.id}`); toast.success('Registro eliminado'); fetchAll(); }
        catch { toast.error('Error al eliminar el registro'); }
    };
    const handleDeleteMantencion = async (m: VehiculoMantencion) => {
        if (!window.confirm('¿Eliminar este registro?')) return;
        try { await api.delete(`/vehiculos/${vehiculoId}/mantenciones/${m.id}`); toast.success('Registro eliminado'); fetchAll(); }
        catch { toast.error('Error al eliminar el registro'); }
    };

    /** Vencido o por vencer (≤ 30 días): ahí aparece «Renovar». */
    const puedeRenovar = (fecha?: string | null) => {
        const e = estadoVencimiento(diasHastaVencimiento(fecha));
        return e === 'vencido' || e === 'por_vencer';
    };

    const vacio = docs.length === 0 && revisiones.length === 0 && mantenciones.length === 0;

    const AlertaBadge = ({ dias, email }: { dias?: number | null; email?: string | null }) =>
        (email && dias != null) ? (
            <span className="inline-flex items-center gap-1 text-micro font-bold text-brand-primary bg-brand-primary/10 border border-brand-primary/20 px-1.5 py-0.5 rounded-md w-fit mt-0.5">
                <Bell className="h-2.5 w-2.5" /> {dias === 0 ? 'Avisa el mismo día' : `Avisa ${dias}d antes`}
            </span>
        ) : null;

    return (
        <>
        <section ref={seccionRef}>
            <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-black text-brand-dark/50 uppercase tracking-widest flex items-center gap-1.5">
                    <ScrollText className="h-3.5 w-3.5" /> Documentos
                </span>
                {canCreate && !showAdd && (
                    <Button variant="ghost" size="sm" onClick={() => setShowAdd(true)}
                        leftIcon={<Plus className="h-3 w-3" />}
                        className="text-brand-primary hover:text-brand-primary hover:bg-brand-primary/5">
                        Agregar
                    </Button>
                )}
            </div>

            {/* Formulario inline */}
            {showAdd && (
                <div className="mb-2 p-3 rounded-xl border border-border bg-muted/40 space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="text-caption font-bold text-muted-foreground uppercase tracking-wide">{renovando ? 'Renovar' : editing ? 'Editar registro' : 'Nuevo registro'}</span>
                        <div className="flex items-center gap-2">
                            {/* Gris (plomo) hasta estar listo; verde cuando se puede guardar */}
                            <Button size="sm" aria-label={isData || editandoDoc ? 'Guardar registro' : 'Subir documento'} title={isData || editandoDoc ? 'Guardar registro' : 'Subir documento'}
                                onClick={isData ? handleSaveData : handleUpload} disabled={busy || !listoParaGuardar}
                                variant={listoParaGuardar ? 'primary' : 'secondary'}
                                leftIcon={busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : (isData || editandoDoc ? <Save className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />)}
                                className="h-9 px-3 text-xs font-bold">
                                {isData || editandoDoc ? 'GUARDAR' : 'SUBIR'}
                            </Button>
                            <IconButton size="sm" aria-label="Cancelar" title="Cancelar" onClick={resetForm}
                                className="h-9 w-9" icon={<X className="h-4 w-4" />} />
                        </div>
                    </div>

                    <select value={tipoValue} onChange={e => setTipoValue(e.target.value)} disabled={!!editing}
                        className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-brand-dark focus:outline-none focus:ring-2 focus:ring-brand-primary/30 disabled:opacity-60">
                        {TIPOS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>

                    {/* Archivo. En los tipos "data" (revisión/mantención) es OPCIONAL: el certificado o la boleta.
                        Al editar se ve el archivo actual con Ver / Cambiar / Quitar (Marcos 2026-10-21). */}
                    {editing && adjunto && !renovando && !file && (
                        <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                                <FileText className="h-4 w-4 text-muted-foreground" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="text-micro font-bold uppercase text-muted-foreground">Archivo actual</p>
                                <p className="truncate text-xs font-semibold text-brand-dark" title={adjunto.nombre}>{adjunto.nombre}</p>
                            </div>
                            <IconButton size="sm" aria-label="Ver el archivo actual" title="Ver"
                                onClick={() => abrirArchivo(adjunto.clave, adjunto.url, adjunto.nombre)} disabled={viewingId === adjunto.clave}
                                icon={viewingId === adjunto.clave ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />} />
                            <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}
                                leftIcon={<RefreshCw className="h-3.5 w-3.5" />} className="h-8 px-2.5 text-xs">
                                Cambiar
                            </Button>
                        </div>
                    )}
                    {renovando && !file && (
                        <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-brand-dark">
                            {editandoDoc ? 'Sube el documento nuevo' : 'Pon las fechas nuevas y, si lo tienes, el certificado'}
                            {adjunto ? <>: reemplaza a <span className="font-semibold">«{adjunto.nombre}»</span></> : ''}. El vencido no se guarda aparte.
                        </p>
                    )}
                    {yaExiste && (
                        <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-brand-dark">
                            Este vehículo ya tiene {tipo.label.toLowerCase()}
                            {(() => {
                                const v = 'fecha_vencimiento' in yaExiste ? yaExiste.fecha_vencimiento : ('fecha_proxima' in yaExiste ? yaExiste.fecha_proxima : null);
                                if (!v) return '';
                                return (diasHastaVencimiento(v) ?? 0) < 0 ? ` (venció el ${fmtFecha(v)})` : ` (vence el ${fmtFecha(v)})`;
                            })()}:
                            {' '}el nuevo lo reemplaza y queda uno solo.
                        </p>
                    )}
                    {editing && adjunto && file && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
                            <p className="min-w-0 text-xs text-brand-dark">
                                Al guardar, <span className="font-semibold">«{file.name}»</span> reemplaza a <span className="font-semibold">«{adjunto.nombre}»</span>.
                            </p>
                            <Button size="sm" variant="ghost" onClick={deshacerArchivo} className="h-8 shrink-0 px-2 text-xs">Deshacer</Button>
                        </div>
                    )}
                    {/* Selector (oculto mientras se ve el archivo actual: lo abre «Cambiar»). */}
                        <>
                            <input ref={fileInputRef} type="file" accept=".pdf,image/*"
                                onChange={e => handleFileChange(e.target.files?.[0] || null)}
                                className={cn('w-full text-xs text-muted-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-brand-primary/10 file:text-brand-primary file:text-xs file:font-semibold hover:file:bg-brand-primary/20',
                                    // Con el archivo actual a la vista, el selector se abre desde «Cambiar».
                                    editing && adjunto && !renovando && !file && 'hidden')} />
                            {file && (
                                preview ? (
                                    <div className="rounded-lg border border-border bg-card p-2 flex flex-col items-center gap-1">
                                        {file.type === 'application/pdf' ? (
                                            /* Mismo caso que el visor: en móvil el iframe de PDF
                                               solo pinta el recuadro gris del navegador. Ahí basta
                                               con confirmar qué archivo se va a subir y cuánto pesa. */
                                            navegadorMuestraPdf() ? (
                                                <iframe src={preview} title="Vista previa" className="w-full h-64 rounded-md border border-border bg-white" />
                                            ) : (
                                                <div className="w-full rounded-md border border-border bg-background px-3 py-4 flex items-center gap-3">
                                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                                                        <FileText className="h-5 w-5 text-muted-foreground" />
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-semibold text-foreground truncate" title={file.name}>{file.name}</p>
                                                        <p className="text-micro text-muted-foreground">PDF · {formatearTamano(file.size)}</p>
                                                    </div>
                                                </div>
                                            )
                                        ) : (
                                            <img src={preview} alt="Vista previa" className="max-h-48 w-auto rounded-md object-contain" />
                                        )}
                                        <span className="text-micro text-muted-foreground truncate max-w-full" title={file.name}>{file.name}</span>
                                    </div>
                                ) : (
                                    <div className="rounded-lg border border-border bg-card p-3 flex items-center gap-2">
                                        <FileText className="h-5 w-5 text-brand-primary shrink-0" />
                                        <span className="text-xs text-brand-dark truncate" title={file.name}>{file.name}</span>
                                    </div>
                                )
                            )}
                            <p className="text-micro text-muted-foreground/70">
                                {isData ? 'Adjunto opcional (certificado, boleta). ' : ''}
                                PDF o imagen. Las imágenes se comprimen automáticamente (objetivo ≤ 500 KB); los PDF se suben tal cual.
                            </p>
                        </>

                    {/* FILE: fecha (y vencimiento salvo tipos soloFecha) — OPCIONALES.
                        Observaciones se retiró del form a pedido (2026-08-27); el estado
                        se conserva oculto para no pisar lo guardado al editar. Sin bloque
                        de alerta por email: el aviso es el contador del menú. */}
                    {!isData && (
                        <div className="space-y-2">
                            <div className={cn('grid gap-2', tipo.kind === 'file' && tipo.soloFecha ? 'grid-cols-1' : 'grid-cols-2')}>
                                <label className="flex flex-col gap-0.5">
                                    <span className="text-micro font-bold text-muted-foreground uppercase">
                                        {tipo.kind === 'file' && tipo.soloFecha ? 'Fecha de ingreso' : 'Fecha'} <span className="font-normal normal-case">(opcional)</span>
                                    </span>
                                    <input type="date" value={form.fecha} onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))}
                                        className="w-full px-2 py-1.5 rounded-lg border border-border bg-card text-sm text-brand-dark focus:outline-none focus:ring-2 focus:ring-brand-primary/30" />
                                </label>
                                {!(tipo.kind === 'file' && tipo.soloFecha) && (
                                    <label className="flex flex-col gap-0.5">
                                        <span className="text-micro font-bold text-muted-foreground uppercase">Vencimiento <span className="font-normal normal-case">(opcional)</span></span>
                                        <input type="date" value={form.vencimiento} onChange={e => setForm(f => ({ ...f, vencimiento: e.target.value }))}
                                            className="w-full px-2 py-1.5 rounded-lg border border-border bg-card text-sm text-brand-dark focus:outline-none focus:ring-2 focus:ring-brand-primary/30" />
                                    </label>
                                )}
                            </div>
                            {!(tipo.kind === 'file' && tipo.soloFecha) && (
                            <label className="flex items-center gap-2.5 cursor-pointer select-none rounded-lg border border-border bg-card px-3 py-2">
                                <input type="checkbox" checked={form.avisar30d}
                                    onChange={e => setForm(f => ({ ...f, avisar30d: e.target.checked }))}
                                    className="h-4 w-4 rounded border-border text-brand-primary focus:ring-brand-primary" />
                                <span className="flex flex-col">
                                    <span className="text-xs font-semibold text-brand-dark">Avisar 30 días antes</span>
                                    <span className="text-micro text-muted-foreground leading-snug">
                                        Cuenta en el número del menú Vehículos (y en la bandeja del Inicio) cuando falten 30 días o menos.
                                    </span>
                                </span>
                            </label>
                            )}
                        </div>
                    )}

                    {/* DATA: formulario lugar/fecha/vencimiento/observaciones + alerta */}
                    {isData && (
                        <div className="space-y-2">
                            <input type="text" value={form.lugar} onChange={e => setForm(f => ({ ...f, lugar: e.target.value }))}
                                placeholder={tipo.endpoint === 'mantenciones' ? 'Taller / lugar' : 'Planta / lugar de la revisión'}
                                className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-brand-dark focus:outline-none focus:ring-2 focus:ring-brand-primary/30" />
                            <div className="grid grid-cols-2 gap-2">
                                <label className="flex flex-col gap-0.5">
                                    <span className="text-micro font-bold text-muted-foreground uppercase">Fecha</span>
                                    <input type="date" value={form.fecha} onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))}
                                        className="w-full px-2 py-1.5 rounded-lg border border-border bg-card text-sm text-brand-dark focus:outline-none focus:ring-2 focus:ring-brand-primary/30" />
                                </label>
                                <label className="flex flex-col gap-0.5">
                                    <span className="text-micro font-bold text-muted-foreground uppercase">Vencimiento</span>
                                    <input type="date" value={form.vencimiento} onChange={e => setForm(f => ({ ...f, vencimiento: e.target.value }))}
                                        className="w-full px-2 py-1.5 rounded-lg border border-border bg-card text-sm text-brand-dark focus:outline-none focus:ring-2 focus:ring-brand-primary/30" />
                                </label>
                            </div>
                            <textarea value={form.observaciones} onChange={e => setForm(f => ({ ...f, observaciones: e.target.value }))}
                                rows={2} placeholder="Observaciones (opcional)"
                                className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-brand-dark resize-none focus:outline-none focus:ring-2 focus:ring-brand-primary/30" />
                            <label className="flex items-center gap-2.5 cursor-pointer select-none rounded-lg border border-border bg-card px-3 py-2">
                                <input type="checkbox" checked={form.avisar30d}
                                    onChange={e => setForm(f => ({ ...f, avisar30d: e.target.checked }))}
                                    className="h-4 w-4 rounded border-border text-brand-primary focus:ring-brand-primary" />
                                <span className="flex flex-col">
                                    <span className="text-xs font-semibold text-brand-dark">Avisar 30 días antes</span>
                                    <span className="text-micro text-muted-foreground leading-snug">
                                        Cuenta en el número del menú Vehículos (y en la bandeja del Inicio) cuando falten 30 días o menos.
                                    </span>
                                </span>
                            </label>
                            <div className="rounded-lg border border-border bg-card p-2.5 space-y-1.5">
                                <span className="text-micro font-bold text-muted-foreground uppercase flex items-center gap-1"><Bell className="h-3 w-3 text-brand-primary" /> Alerta de vencimiento (correo)</span>
                                <div className="grid grid-cols-2 gap-2">
                                    <label className="flex flex-col gap-0.5">
                                        <span className="text-micro text-muted-foreground">Anticipación del aviso</span>
                                        <select value={form.diasAlerta} onChange={e => setForm(f => ({ ...f, diasAlerta: e.target.value }))}
                                            className="w-full px-2 py-1.5 rounded-lg border border-border bg-card text-sm text-brand-dark focus:outline-none focus:ring-2 focus:ring-brand-primary/30">
                                            {/* Conserva un valor antiguo no estándar (ej. registros con 7 días) como opción extra */}
                                            {form.diasAlerta !== '' && !PRESETS_DIAS.some(p => String(p.value) === String(form.diasAlerta)) && (
                                                <option value={form.diasAlerta}>{form.diasAlerta} días antes</option>
                                            )}
                                            {PRESETS_DIAS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                                        </select>
                                    </label>
                                    <label className="flex flex-col gap-0.5">
                                        <span className="text-micro text-muted-foreground">Hora del aviso</span>
                                        <input type="time" value={form.horaAlerta} onChange={e => setForm(f => ({ ...f, horaAlerta: e.target.value }))}
                                            className="w-full px-2 py-1.5 rounded-lg border border-border bg-card text-sm text-brand-dark focus:outline-none focus:ring-2 focus:ring-brand-primary/30" />
                                    </label>
                                    <label className="flex flex-col gap-0.5 col-span-2">
                                        <span className="text-micro text-muted-foreground">Email alerta <span className="text-destructive">*</span></span>
                                        <input type="email" value={form.emailAlerta} onChange={e => setForm(f => ({ ...f, emailAlerta: e.target.value }))}
                                            placeholder="correo@empresa.cl" required
                                            className="w-full px-2 py-1.5 rounded-lg border border-border bg-card text-sm text-brand-dark focus:outline-none focus:ring-2 focus:ring-brand-primary/30" />
                                    </label>
                                </div>
                                <p className="text-micro text-muted-foreground/70">Obligatorio: lugar (mín. 4), fecha, vencimiento y email (mín. 5). Avisa por correo según la anticipación elegida, a la hora indicada.</p>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Listado: documentos (archivo) + revisiones + mantenciones (datos) */}
            <div className="space-y-1.5">
                {vacio ? (
                    <p className="text-xs text-muted-foreground py-1 pl-1 italic">Sin registros cargados</p>
                ) : (
                    <>
                        {docs.map(doc => (
                            <div key={`doc_${doc.id}`} className="flex items-start justify-between gap-2 p-3 rounded-xl bg-muted/40 border border-border">
                                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                                    <span className="text-xs font-bold text-brand-dark">{labelFile(doc.categoria)}</span>
                                    <span className="text-caption text-muted-foreground truncate" title={doc.nombre_archivo}>{doc.nombre_archivo}</span>
                                    {(doc.fecha || doc.fecha_vencimiento) && (
                                        <span className="text-caption text-muted-foreground">
                                            {doc.fecha ? fmtFecha(doc.fecha) : 'Sin fecha'}
                                            {doc.fecha_vencimiento ? ` → vence ${fmtFecha(doc.fecha_vencimiento)}` : ''}
                                        </span>
                                    )}
                                    {doc.observaciones && <span className="text-micro text-muted-foreground/70 italic">{doc.observaciones}</span>}
                                    <EstadoVencimiento fecha={doc.fecha_vencimiento} />
                                    {canEdit && puedeRenovar(doc.fecha_vencimiento) && (
                                        <Button size="sm" variant="outline" onClick={() => renovar(() => handleEditDocumento(doc))}
                                            leftIcon={<RefreshCw className="h-3.5 w-3.5" />} className="mt-1 h-8 w-fit px-2.5 text-xs">
                                            Renovar
                                        </Button>
                                    )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                                    <IconButton size="sm" aria-label="Ver documento" title="Ver documento" onClick={() => handleView(doc)}
                                        disabled={viewingId === `doc_${doc.id}`}
                                        className="h-10 w-10 sm:h-8 sm:w-8 hover:bg-brand-primary/10 hover:text-brand-primary"
                                        icon={viewingId === `doc_${doc.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />} />
                                    {canEdit && (
                                        <IconButton size="sm" aria-label="Editar documento" title="Editar fechas o cambiar el archivo"
                                            onClick={() => handleEditDocumento(doc)}
                                            className="h-10 w-10 sm:h-8 sm:w-8 hover:bg-brand-primary/10 hover:text-brand-primary" icon={<Pencil className="h-4 w-4" />} />
                                    )}
                                    {canDelete && (
                                        <IconButton size="sm" variant="danger" aria-label="Eliminar documento" title="Eliminar"
                                            onClick={() => handleDeleteDoc(doc)} className="h-10 w-10 sm:h-8 sm:w-8" icon={<Trash2 className="h-4 w-4" />} />
                                    )}
                                </div>
                            </div>
                        ))}

                        {revisiones.map(r => (
                            <div key={`rev_${r.id}`} className="flex items-start justify-between gap-2 p-3 rounded-xl bg-muted/40 border border-border">
                                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                                    <span className="text-xs font-bold text-brand-dark">{r.tipo === 'gases' ? 'Revisión de gases' : 'Revisión técnica'}</span>
                                    <span className="text-caption text-muted-foreground">
                                        {r.planta ? `${r.planta} · ` : ''}{fmtFecha(r.fecha)} → vence {fmtFecha(r.fecha_vencimiento)}
                                    </span>
                                    {r.observaciones && <span className="text-micro text-muted-foreground/70 italic">{r.observaciones}</span>}
                                    <EstadoVencimiento fecha={r.fecha_vencimiento} />
                                    {canEdit && puedeRenovar(r.fecha_vencimiento) && (
                                        <Button size="sm" variant="outline" onClick={() => renovar(() => handleEditRevision(r))}
                                            leftIcon={<RefreshCw className="h-3.5 w-3.5" />} className="mt-1 h-8 w-fit px-2.5 text-xs">
                                            Renovar
                                        </Button>
                                    )}
                                    <AlertaBadge dias={r.dias_alerta} email={r.email_alerta} />
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                                    {r.nombre_archivo && (
                                        <IconButton size="sm" aria-label="Ver archivo adjunto" title={`Ver ${r.nombre_archivo}`}
                                            onClick={() => abrirArchivo(`rev_${r.id}`, `/vehiculos/${vehiculoId}/revisiones/${r.id}/archivo`, r.nombre_archivo!)}
                                            disabled={viewingId === `rev_${r.id}`}
                                            className="h-10 w-10 sm:h-8 sm:w-8 hover:bg-brand-primary/10 hover:text-brand-primary"
                                            icon={viewingId === `rev_${r.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />} />
                                    )}
                                    {canEdit && (
                                        <IconButton size="sm" aria-label="Editar registro" title="Editar" onClick={() => handleEditRevision(r)}
                                            className="h-10 w-10 sm:h-8 sm:w-8 hover:bg-brand-primary/10 hover:text-brand-primary" icon={<Pencil className="h-4 w-4" />} />
                                    )}
                                    {canDelete && (
                                        <IconButton size="sm" variant="danger" aria-label="Eliminar registro" title="Eliminar"
                                            onClick={() => handleDeleteRevision(r)} className="h-10 w-10 sm:h-8 sm:w-8" icon={<Trash2 className="h-4 w-4" />} />
                                    )}
                                </div>
                            </div>
                        ))}

                        {mantenciones.map(m => (
                            <div key={`man_${m.id}`} className="flex items-start justify-between gap-2 p-3 rounded-xl bg-muted/40 border border-border">
                                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                                    <span className="text-xs font-bold text-brand-dark">Mantención</span>
                                    <span className="text-caption text-muted-foreground">
                                        {m.taller ? `${m.taller} · ` : ''}{fmtFecha(m.fecha)}{m.fecha_proxima ? ` → vence ${fmtFecha(m.fecha_proxima)}` : ''}
                                    </span>
                                    {m.descripcion && <span className="text-micro text-muted-foreground/70 italic">{m.descripcion}</span>}
                                    <EstadoVencimiento fecha={m.fecha_proxima} />
                                    {canEdit && puedeRenovar(m.fecha_proxima) && (
                                        <Button size="sm" variant="outline" onClick={() => renovar(() => handleEditMantencion(m))}
                                            leftIcon={<RefreshCw className="h-3.5 w-3.5" />} className="mt-1 h-8 w-fit px-2.5 text-xs">
                                            Renovar
                                        </Button>
                                    )}
                                    <AlertaBadge dias={m.dias_alerta} email={m.email_alerta} />
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                                    {m.nombre_archivo && (
                                        <IconButton size="sm" aria-label="Ver archivo adjunto" title={`Ver ${m.nombre_archivo}`}
                                            onClick={() => abrirArchivo(`man_${m.id}`, `/vehiculos/${vehiculoId}/mantenciones/${m.id}/archivo`, m.nombre_archivo!)}
                                            disabled={viewingId === `man_${m.id}`}
                                            className="h-10 w-10 sm:h-8 sm:w-8 hover:bg-brand-primary/10 hover:text-brand-primary"
                                            icon={viewingId === `man_${m.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />} />
                                    )}
                                    {canEdit && (
                                        <IconButton size="sm" aria-label="Editar registro" title="Editar" onClick={() => handleEditMantencion(m)}
                                            className="h-10 w-10 sm:h-8 sm:w-8 hover:bg-brand-primary/10 hover:text-brand-primary" icon={<Pencil className="h-4 w-4" />} />
                                    )}
                                    {canDelete && (
                                        <IconButton size="sm" variant="danger" aria-label="Eliminar registro" title="Eliminar"
                                            onClick={() => handleDeleteMantencion(m)} className="h-10 w-10 sm:h-8 sm:w-8" icon={<Trash2 className="h-4 w-4" />} />
                                    )}
                                </div>
                            </div>
                        ))}
                    </>
                )}
            </div>
        </section>

        {/* Visor de documento en modal (misma página) */}
        {viewer && (
            <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={closeViewer}>
                <div className="relative bg-card rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
                    <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border shrink-0">
                        <span className="text-sm font-semibold text-brand-dark truncate" title={viewer.name}>{viewer.name}</span>
                        <IconButton size="sm" aria-label="Cerrar" title="Cerrar" onClick={closeViewer}
                            className="h-10 w-10 sm:h-8 sm:w-8" icon={<X className="h-5 w-5 sm:h-4 sm:w-4" />} />
                    </div>
                    <div className="flex-1 min-h-0 overflow-auto bg-muted/40 flex items-center justify-center">
                        {viewer.mime.startsWith('image/') ? (
                            <img src={viewer.url} alt={viewer.name} className="max-w-full max-h-[80vh] object-contain" />
                        ) : navegadorMuestraPdf() ? (
                            <iframe src={viewer.url} title={viewer.name} className="w-full h-[80vh] border-0" />
                        ) : (
                            /* Móvil: el navegador no pinta PDF embebido. En vez de dejar que
                               muestre su recuadro gris con el id del blob, se da una ficha con
                               el nombre real del documento y los dos botones que sí funcionan. */
                            <div className="flex flex-col items-center justify-center gap-4 px-6 py-12 text-center">
                                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-muted">
                                    <FileText className="h-8 w-8 text-muted-foreground" />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold text-foreground break-all">{viewer.name}</p>
                                    {viewer.size > 0 && (
                                        <p className="text-caption text-muted-foreground mt-1">{formatearTamano(viewer.size)}</p>
                                    )}
                                </div>
                                <p className="text-caption text-muted-foreground max-w-xs">
                                    Este teléfono no muestra los PDF dentro de la página. Ábrelo con el visor
                                    del teléfono o descárgalo.
                                </p>
                                <div className="flex flex-wrap items-center justify-center gap-2">
                                    <a href={viewer.url} target="_blank" rel="noopener noreferrer"
                                        className={cn('inline-flex items-center justify-center gap-1.5 h-11 px-5 rounded-full',
                                            'text-base font-medium transition-all duration-200 ease-apple',
                                            'bg-brand-primary text-white shadow-sm hover:bg-[#027A3B]')}>
                                        <ExternalLink className="h-4 w-4" />
                                        Abrir
                                    </a>
                                    <a href={viewer.url} download={viewer.name}
                                        className={cn('inline-flex items-center justify-center gap-1.5 h-11 px-5 rounded-full',
                                            'text-base font-medium transition-all duration-200 ease-apple',
                                            'bg-muted text-brand-dark hover:bg-border')}>
                                        <Download className="h-4 w-4" />
                                        Descargar
                                    </a>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        )}
        </>
    );
};
