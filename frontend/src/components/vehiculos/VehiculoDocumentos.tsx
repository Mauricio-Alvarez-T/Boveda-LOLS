import React, { useEffect, useEffectEvent, useMemo, useState, useCallback, useRef } from 'react';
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
import { diasHastaVencimiento } from '../../utils/vencimientos';
import type { VehiculoDocumento, VehiculoRevision, VehiculoMantencion } from '../../types/entities';
import { fmtFechaBarras } from '../../utils/fechas';
import {
    EMPTY_FORM, TIPOS, camposDocumentoNuevo, datosValidos, filasDe, masReciente, payloadDatos, payloadDocumento, puedeRenovar, tipoAlEditar,
    type Fila, type FormDoc, type Tipo,
} from './vehiculoDocumentos.modelo';

// Tipos, filas de la lista, formularios y lo que se guarda: vehiculoDocumentos.modelo.ts (con tests).
// navegadorMuestraPdf / formatearTamano viven en utils/archivos.ts: los usan también los justificativos de
// asistencia, y los adjuntos se ven igual en todos lados.

/** Mensaje de error de la API con fallback — evita un `err: any` en cada catch. */
const apiError = (err: unknown, fallback: string) =>
    (err as { response?: { data?: { error?: string } } })?.response?.data?.error || fallback;

/** Comprime las imágenes (una foto de celular de 6 MB queda en cientos de KB); null = sigue pesando más de 10 MB. */
const preparar = async (f: File) => {
    const archivo = await compressImage(f, { maxBytes: 500 * 1024 });
    return archivo.size > 10 * 1024 * 1024 ? null : archivo;
};
/** Sube un archivo por multipart (el archivo primero; después los campos de texto). */
const subir = (metodo: 'post' | 'put', url: string, archivo: File, campos: Record<string, string> = {}) => {
    const fd = new FormData();
    fd.append('archivo', archivo);
    Object.entries(campos).forEach(([k, v]) => fd.append(k, v));
    return api[metodo](url, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
};

// Opciones de anticipación del aviso. El valor es "días antes del vencimiento";
// 0 = el mismo día. Se eligen de una lista para que quede claro (en vez de tipear).
const PRESETS_DIAS: { value: number; label: string }[] = [
    { value: 30, label: '30 días antes' },
    { value: 15, label: '15 días antes' },
    { value: 3,  label: '3 días antes' },
    { value: 0,  label: 'El mismo día' },
];

const CAMPO = 'w-full rounded-lg border border-border bg-card text-sm text-brand-dark focus:outline-none focus:ring-2 focus:ring-brand-primary/30';
const CAMPO_CH = `${CAMPO} px-2 py-1.5`;
const CAMPO_GR = `${CAMPO} px-3 py-2`;
const BTN_FILA = 'h-10 w-10 sm:h-8 sm:w-8';
const BTN_FILA_VERDE = `${BTN_FILA} hover:bg-brand-primary/10 hover:text-brand-primary`;
const AVISO = 'rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-brand-dark';

const AlertaBadge = ({ dias, email }: { dias?: number | null; email?: string | null }) =>
    (email && dias != null) ? (
        <span className="inline-flex items-center gap-1 text-micro font-bold text-brand-primary bg-brand-primary/10 border border-brand-primary/20 px-1.5 py-0.5 rounded-md w-fit mt-0.5">
            <Bell className="h-2.5 w-2.5" /> {dias === 0 ? 'Avisa el mismo día' : `Avisa ${dias}d antes`}
        </span>
    ) : null;

const CampoFecha = ({ etiqueta, opcional, value, onChange }: { etiqueta: string; opcional: boolean; value: string; onChange: React.ChangeEventHandler<HTMLInputElement> }) => (
    <label className="flex flex-col gap-0.5">
        <span className="text-micro font-bold text-muted-foreground uppercase">
            {etiqueta}{opcional && <> <span className="font-normal normal-case">(opcional)</span></>}
        </span>
        <input type="date" value={value} onChange={onChange} className={CAMPO_CH} />
    </label>
);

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
    const [form, setForm] = useState<FormDoc>({ ...EMPTY_FORM });
    // La fila que se edita; su `adjunto` es el archivo que ya tiene, para verlo o cambiarlo por otro (se sobrescribe,
    // 2026-10-21). `renovando` = se entró por «Renovar» (vencido o por vencer): el formulario viene con las fechas en
    // blanco y pide el archivo nuevo, que reemplaza al viejo — un vencido no sirve, no se guarda aparte.
    const [editing, setEditing] = useState<Fila | null>(null);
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

    const base = `/vehiculos/${vehiculoId}`;
    const filas = useMemo(() => filasDe(vehiculoId, docs, revisiones, mantenciones), [vehiculoId, docs, revisiones, mantenciones]);
    const tipo = TIPOS.find(t => t.value === tipoValue)!;
    const isData = tipo.kind === 'data';
    const soloFecha = tipo.kind === 'file' && !!tipo.soloFecha;
    const adjunto = editing?.adjunto ?? null;
    // Editando un documento ya cargado: se corrigen sus datos y, si se elige otro, se cambia el archivo.
    const editandoDoc = editing?.clase === 'documento';
    const dataValido = datosValidos(form);
    // En los documentos de archivo lo ÚNICO obligatorio es el archivo: fecha y
    // vencimiento son opcionales porque hay documentos que no vencen (padrón).
    // Al editar un documento basta con guardar; al RENOVARLO falta el archivo nuevo.
    const listoParaGuardar = isData ? dataValido : (editandoDoc ? !(renovando && !file) : !!file);
    // Agregar uno de un tipo que el vehículo ya tiene: el nuevo reemplaza al vigente (uno por tipo, backend).
    const yaExiste = editing ? undefined : filas.find(f => f.tipo === tipoValue);
    const guardaComoRegistro = isData || editandoDoc;
    const campo = (k: Exclude<keyof FormDoc, 'avisar30d'>) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
        setForm(f => ({ ...f, [k]: e.target.value }));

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

    /** Descarta el archivo nuevo elegido y vuelve al actual. */
    const deshacerArchivo = () => {
        handleFileChange(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    const resetForm = () => {
        setShowAdd(false);
        deshacerArchivo();
        setForm({ ...EMPTY_FORM });
        setTipoValue('permiso_circulacion');
        setEditing(null);
        setRenovando(false);
    };

    /**
     * Abre el formulario en modo edición con los datos de la fila. «Renovar» es lo mismo, con las fechas en blanco
     * y pidiendo el archivo nuevo (sobrescribe).
     */
    const editar = (f: Fila, renovar = false) => {
        setTipoValue(tipoAlEditar(f));
        setForm(renovar ? { ...f.form, fecha: '', vencimiento: '' } : f.form);
        setEditing(f);
        setRenovando(renovar);
        handleFileChange(null);
        setShowAdd(true);
    };

    // `abrir`: con lo recién cargado, «Renovar» el más reciente de ese tipo o, si no hay, «Agregar» con ese tipo.
    // Igual que el botón, «Renovar» solo si está vencido o por vencer (si ya se renovó entretanto, no lo toca).
    const abrirPorEnlace = useEffectEvent((valor: Tipo['value']) => {
        if (!TIPOS.some(t => t.value === valor)) return;
        const fila = masReciente(filas.filter(f => f.tipo === valor), f => f.vence);
        if (fila) { if (canEdit && puedeRenovar(fila.vence)) editar(fila, true); return; }
        if (canCreate) { setTipoValue(valor); setShowAdd(true); }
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

    /** Documento de archivo. Nuevo: una sola subida. Editado: los datos por PUT y, si se eligió otro archivo, ese reemplaza al actual. */
    const guardarDocumento = async () => {
        const archivo = file ? await preparar(file) : null;
        if (file && !archivo) { toast.error('El archivo supera los 10 MB incluso comprimido. Sube un PDF más liviano.'); return false; }
        if (editing) {
            await api.put(editing.ruta, payloadDocumento(form));
            if (archivo) await subir('put', `${editing.ruta}/archivo`, archivo);
            toast.success(renovando ? 'Documento renovado' : archivo ? 'Documento actualizado con el archivo nuevo' : 'Documento actualizado');
        } else {
            await subir('post', `${base}/documentos`, archivo!, camposDocumentoNuevo(tipo, form));
            toast.success(yaExiste ? 'Documento agregado: reemplazó al anterior' : 'Documento agregado');
        }
        return true;
    };

    /** Revisión técnica / de gases / mantención: el registro va como JSON y el adjunto, si hay, en una segunda llamada. */
    const guardarDatos = async (t: Extract<Tipo, { kind: 'data' }>) => {
        const payload = payloadDatos(t, form);
        let id: number | null;
        if (editing) { await api.put(editing.ruta, payload); id = editing.id; }
        else id = (await api.post(`${base}/${t.endpoint}`, payload)).data?.data?.id ?? null;
        if (file && id != null) {
            const archivo = await preparar(file);
            if (archivo) await subir('post', `${base}/${t.endpoint}/${id}/archivo`, archivo);
            else toast.error('El registro se guardó, pero el archivo supera los 10 MB. Adjunta un PDF más liviano.');
        }
        toast.success(renovando ? 'Registro renovado' : editing ? 'Registro actualizado' : yaExiste ? 'Registro guardado: reemplazó al anterior' : 'Registro guardado');
        return true;
    };

    const guardar = async () => {
        const falta = tipo.kind === 'data' ? (!dataValido && 'Completa lugar (mín. 4), fecha, vencimiento y email de alerta (mín. 5)')
            : editandoDoc ? (renovando && !file && 'Sube el documento nuevo')
            : (!file && 'Selecciona un archivo (PDF o imagen)');
        if (falta) { toast.error(falta); return; }
        setBusy(true);
        try {
            if (await (tipo.kind === 'data' ? guardarDatos(tipo) : guardarDocumento())) { resetForm(); fetchAll(); }
        } catch (err) {
            toast.error(apiError(err, isData ? 'Error al guardar el registro' : editandoDoc ? 'Error al actualizar el documento' : 'Error al subir el documento'));
        } finally { setBusy(false); }
    };

    /** Descarga el archivo y lo muestra en el visor del modal (imagen o PDF embebido). */
    const abrirArchivo = async ({ clave, url, nombre }: NonNullable<Fila['adjunto']>) => {
        setViewingId(clave);
        try {
            const res = await api.get(url, { responseType: 'blob' });
            const ext = (nombre.split('.').pop() || '').toLowerCase();
            const mimeByExt: Record<string, string> = {
                jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
                webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf',
            };
            const mime = mimeByExt[ext] || res.headers['content-type'] || 'application/octet-stream';
            const blob = new Blob([res.data], { type: mime });
            const blobUrl = window.URL.createObjectURL(blob);
            setViewer(prev => { if (prev) window.URL.revokeObjectURL(prev.url); return { url: blobUrl, mime, name: nombre, size: blob.size }; });
        } catch {
            toast.error('No se pudo abrir el documento');
        } finally { setViewingId(null); }
    };

    const closeViewer = () => setViewer(prev => { if (prev) window.URL.revokeObjectURL(prev.url); return null; });

    const eliminar = async (f: Fila) => {
        const esDoc = f.clase === 'documento';
        if (!window.confirm(esDoc ? `¿Eliminar "${f.archivoLinea}"?` : '¿Eliminar este registro?')) return;
        try { await api.delete(f.ruta); toast.success(esDoc ? 'Documento eliminado' : 'Registro eliminado'); fetchAll(); }
        catch { toast.error(esDoc ? 'Error al eliminar el documento' : 'Error al eliminar el registro'); }
    };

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
                            <Button size="sm" aria-label={guardaComoRegistro ? 'Guardar registro' : 'Subir documento'} title={guardaComoRegistro ? 'Guardar registro' : 'Subir documento'}
                                onClick={guardar} disabled={busy || !listoParaGuardar}
                                variant={listoParaGuardar ? 'primary' : 'secondary'}
                                leftIcon={busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : (guardaComoRegistro ? <Save className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />)}
                                className="h-9 px-3 text-xs font-bold">
                                {guardaComoRegistro ? 'GUARDAR' : 'SUBIR'}
                            </Button>
                            <IconButton size="sm" aria-label="Cancelar" title="Cancelar" onClick={resetForm}
                                className="h-9 w-9" icon={<X className="h-4 w-4" />} />
                        </div>
                    </div>

                    <select value={tipoValue} onChange={e => setTipoValue(e.target.value)} disabled={!!editing}
                        className={cn(CAMPO_GR, 'disabled:opacity-60')}>
                        {TIPOS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>

                    {/* Archivo. En los tipos "data" (revisión/mantención) es OPCIONAL: el certificado o la boleta.
                        Al editar se ve el archivo actual con Ver / Cambiar / Quitar (Marcos 2026-10-21). */}
                    {adjunto && !renovando && !file && (
                        <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                                <FileText className="h-4 w-4 text-muted-foreground" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="text-micro font-bold uppercase text-muted-foreground">Archivo actual</p>
                                <p className="truncate text-xs font-semibold text-brand-dark" title={adjunto.nombre}>{adjunto.nombre}</p>
                            </div>
                            <IconButton size="sm" aria-label="Ver el archivo actual" title="Ver"
                                onClick={() => abrirArchivo(adjunto)} disabled={viewingId === adjunto.clave}
                                icon={viewingId === adjunto.clave ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />} />
                            <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}
                                leftIcon={<RefreshCw className="h-3.5 w-3.5" />} className="h-8 px-2.5 text-xs">
                                Cambiar
                            </Button>
                        </div>
                    )}
                    {renovando && !file && (
                        <p className={AVISO}>
                            {editandoDoc ? 'Sube el documento nuevo' : 'Pon las fechas nuevas y, si lo tienes, el certificado'}
                            {adjunto ? <>: reemplaza a <span className="font-semibold">«{adjunto.nombre}»</span></> : ''}. El vencido no se guarda aparte.
                        </p>
                    )}
                    {yaExiste && (
                        <p className={AVISO}>
                            Este vehículo ya tiene {tipo.label.toLowerCase()}
                            {yaExiste.vence ? ` (${(diasHastaVencimiento(yaExiste.vence) ?? 0) < 0 ? 'venció' : 'vence'} el ${fmtFechaBarras(yaExiste.vence, '—')})` : ''}:
                            {' '}el nuevo lo reemplaza y queda uno solo.
                        </p>
                    )}
                    {adjunto && file && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
                            <p className="min-w-0 text-xs text-brand-dark">
                                Al guardar, <span className="font-semibold">«{file.name}»</span> reemplaza a <span className="font-semibold">«{adjunto.nombre}»</span>.
                            </p>
                            <Button size="sm" variant="ghost" onClick={deshacerArchivo} className="h-8 shrink-0 px-2 text-xs">Deshacer</Button>
                        </div>
                    )}
                    <input ref={fileInputRef} type="file" accept=".pdf,image/*"
                        onChange={e => handleFileChange(e.target.files?.[0] || null)}
                        className={cn('w-full text-xs text-muted-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-brand-primary/10 file:text-brand-primary file:text-xs file:font-semibold hover:file:bg-brand-primary/20',
                            // Con el archivo actual a la vista, el selector se abre desde «Cambiar».
                            adjunto && !renovando && !file && 'hidden')} />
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

                    {/* Archivo: fecha (y vencimiento salvo tipos soloFecha) — OPCIONALES; sin alerta por email (su aviso es
                        el contador del menú) y sin observaciones (retiradas del form a pedido, 2026-08-27; el estado se
                        conserva oculto para no pisar lo guardado al editar).
                        Datos: lugar, fecha, vencimiento, observaciones y alerta por correo — obligatorios. */}
                    <div className="space-y-2">
                        {tipo.kind === 'data' && (
                            <input type="text" value={form.lugar} onChange={campo('lugar')}
                                placeholder={tipo.endpoint === 'mantenciones' ? 'Taller / lugar' : 'Planta / lugar de la revisión'} className={CAMPO_GR} />
                        )}
                        <div className={cn('grid gap-2', soloFecha ? 'grid-cols-1' : 'grid-cols-2')}>
                            <CampoFecha etiqueta={soloFecha ? 'Fecha de ingreso' : 'Fecha'} opcional={!isData} value={form.fecha} onChange={campo('fecha')} />
                            {!soloFecha && <CampoFecha etiqueta="Vencimiento" opcional={!isData} value={form.vencimiento} onChange={campo('vencimiento')} />}
                        </div>
                        {isData && (
                            <textarea value={form.observaciones} onChange={campo('observaciones')}
                                rows={2} placeholder="Observaciones (opcional)" className={cn(CAMPO_GR, 'resize-none')} />
                        )}
                        {!soloFecha && (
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
                        {isData && (
                            <div className="rounded-lg border border-border bg-card p-2.5 space-y-1.5">
                                <span className="text-micro font-bold text-muted-foreground uppercase flex items-center gap-1"><Bell className="h-3 w-3 text-brand-primary" /> Alerta de vencimiento (correo)</span>
                                <div className="grid grid-cols-2 gap-2">
                                    <label className="flex flex-col gap-0.5">
                                        <span className="text-micro text-muted-foreground">Anticipación del aviso</span>
                                        <select value={form.diasAlerta} onChange={campo('diasAlerta')} className={CAMPO_CH}>
                                            {/* Conserva un valor antiguo no estándar (ej. registros con 7 días) como opción extra */}
                                            {form.diasAlerta !== '' && !PRESETS_DIAS.some(p => String(p.value) === String(form.diasAlerta)) && (
                                                <option value={form.diasAlerta}>{form.diasAlerta} días antes</option>
                                            )}
                                            {PRESETS_DIAS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                                        </select>
                                    </label>
                                    <label className="flex flex-col gap-0.5">
                                        <span className="text-micro text-muted-foreground">Hora del aviso</span>
                                        <input type="time" value={form.horaAlerta} onChange={campo('horaAlerta')} className={CAMPO_CH} />
                                    </label>
                                    <label className="flex flex-col gap-0.5 col-span-2">
                                        <span className="text-micro text-muted-foreground">Email alerta <span className="text-destructive">*</span></span>
                                        <input type="email" value={form.emailAlerta} onChange={campo('emailAlerta')}
                                            placeholder="correo@empresa.cl" required className={CAMPO_CH} />
                                    </label>
                                </div>
                                <p className="text-micro text-muted-foreground/70">Obligatorio: lugar (mín. 4), fecha, vencimiento y email (mín. 5). Avisa por correo según la anticipación elegida, a la hora indicada.</p>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Listado: documentos (archivo) + revisiones + mantenciones (datos) */}
            <div className="space-y-1.5">
                {filas.length === 0 && <p className="text-xs text-muted-foreground py-1 pl-1 italic">Sin registros cargados</p>}
                {filas.map(f => {
                    const esDoc = f.clase === 'documento';
                    return (
                        <div key={f.clave} className="flex items-start justify-between gap-2 p-3 rounded-xl bg-muted/40 border border-border">
                            <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                                <span className="text-xs font-bold text-brand-dark">{f.titulo}</span>
                                {f.archivoLinea && <span className="text-caption text-muted-foreground truncate" title={f.archivoLinea}>{f.archivoLinea}</span>}
                                {f.detalle && <span className="text-caption text-muted-foreground">{f.detalle}</span>}
                                {f.nota && <span className="text-micro text-muted-foreground/70 italic">{f.nota}</span>}
                                <EstadoVencimiento fecha={f.vence} />
                                {canEdit && puedeRenovar(f.vence) && (
                                    <Button size="sm" variant="outline" onClick={() => editar(f, true)}
                                        leftIcon={<RefreshCw className="h-3.5 w-3.5" />} className="mt-1 h-8 w-fit px-2.5 text-xs">
                                        Renovar
                                    </Button>
                                )}
                                {f.alerta && <AlertaBadge dias={f.alerta.dias} email={f.alerta.email} />}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                                {f.adjunto && (
                                    <IconButton size="sm" aria-label={esDoc ? 'Ver documento' : 'Ver archivo adjunto'} title={esDoc ? 'Ver documento' : `Ver ${f.adjunto.nombre}`}
                                        onClick={() => abrirArchivo(f.adjunto!)} disabled={viewingId === f.clave} className={BTN_FILA_VERDE}
                                        icon={viewingId === f.clave ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />} />
                                )}
                                {canEdit && (
                                    <IconButton size="sm" aria-label={esDoc ? 'Editar documento' : 'Editar registro'} title={esDoc ? 'Editar fechas o cambiar el archivo' : 'Editar'}
                                        onClick={() => editar(f)} className={BTN_FILA_VERDE} icon={<Pencil className="h-4 w-4" />} />
                                )}
                                {canDelete && (
                                    <IconButton size="sm" variant="danger" aria-label={esDoc ? 'Eliminar documento' : 'Eliminar registro'} title="Eliminar"
                                        onClick={() => eliminar(f)} className={BTN_FILA} icon={<Trash2 className="h-4 w-4" />} />
                                )}
                            </div>
                        </div>
                    );
                })}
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
