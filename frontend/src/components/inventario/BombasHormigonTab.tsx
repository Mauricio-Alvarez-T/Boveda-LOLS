import React, { useState, useEffect, useMemo } from 'react';
import { Building2, Truck, DollarSign, Calendar, MapPin, ChevronDown, ChevronRight, ChevronLeft, Search, X, Plus, Pencil, Trash2, Check, User } from 'lucide-react';
import { MixerTruck } from '../icons/MixerTruck';
import { toast } from 'sonner';
import api from '../../services/api';
import type { ApiResponse } from '../../types';
import type { RegistroBombaHormigon, Obra } from '../../types/entities';
import { cn } from '../../utils/cn';
import WhatsAppIcon from '../ui/WhatsAppIcon';
import { shareViaWhatsApp } from '../../utils/whatsappShare';
import { buildBombaHormigonWhatsappText, BOMBA_NO_SOLICITADA, esBombaNoSolicitada, ORIGEN_LABELS, origenLabel } from '../../utils/bombaHormigonWhatsApp';
import { useAuth } from '../../context/AuthContext';
import { Modal } from '../ui/Modal';
import { FieldError } from '../ui/FieldError';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { NumeroRodante } from '../ui/NumeroRodante';
import { fmtMoneyExacto } from '../../utils/format';
import { Cargando, Skeleton } from '../ui/Skeleton';
import { useFormDirtyProtection } from '../../hooks/useFormDirtyProtection';

interface Props {
    canCreate: boolean;
    /** Permite editar registros existentes (abrir la tarjeta). Default false. */
    canEdit?: boolean;
    /**
     * Permite eliminar registros. Separado de `canEdit` porque el DELETE del
     * backend exige `inventario.eliminar`: con el permiso de bombas se puede
     * editar pero NO borrar, y mostrar el tacho igual daría un 403.
     */
    canDelete?: boolean;
}

/** Shape del formulario de registro/edición de bomba. */
interface BombaFormState {
    obra_id: number | '';
    fecha: string;
    tipo_trabajo: string;
    tipo_bomba: string;
    hora_inicio: string;
    toma_muestras: boolean;
    traslado_bombas: boolean;
    vibradores_origen: string;
    vibradores_detalle: string;
    tipo_hormigon: string;
    cantidad_m3: string; // string para el input; se castea a number al enviar
    frecuencia: string;
    hidrofugo: boolean;
    permiso_calzada: boolean;
    es_externa: boolean;
    observaciones: string;
}

// Tipos de bomba de hormigón. Si más adelante hay que administrarlos desde la UI,
// conviene moverlos a un catálogo en BD (como las empresas de flota).
// `BOMBA_NO_SOLICITADA` no es un tipo de bomba: marca el hormigonado SIN bomba
// (se guarda en `tipo_bomba` para no agregar columna) y va último en la lista.
const TIPOS_BOMBA = ['Estacionaria', 'Telescópica', BOMBA_NO_SOLICITADA];

const emptyForm = (): BombaFormState => ({
    obra_id: '',
    fecha: new Date().toISOString().slice(0, 10),
    tipo_trabajo: '',
    tipo_bomba: '',
    hora_inicio: '',
    toma_muestras: false,
    traslado_bombas: false,
    vibradores_origen: '',
    vibradores_detalle: '',
    tipo_hormigon: '',
    cantidad_m3: '',
    frecuencia: '',
    hidrofugo: false,
    permiso_calzada: false,
    es_externa: false,
    observaciones: '',
});

const fmtMoney = fmtMoneyExacto;
const fmtDateShort = (d: string) => new Date(d).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' });

const BombasHormigonTab: React.FC<Props> = ({ canCreate, canEdit = false, canDelete = false }) => {
    // Gate financiero: usuarios sin `inventario.bombas.ver_costos` no ven
    // el StatCard "Costo Total" ni la columna costo por registro (el backend
    // ya sanitiza `r.costo` → undefined, aquí cubrimos la parte UI).
    // `user` → nombre del solicitante en el mensaje de WhatsApp.
    const { hasPermission, user } = useAuth();
    const verCostos = hasPermission('inventario.bombas.ver_costos');

    const [registros, setRegistros] = useState<RegistroBombaHormigon[]>([]);
    // Obras filtradas por participa_bombas (selector + filtro). Fetch propio.
    const [obras, setObras] = useState<{ id: number; nombre: string }[]>([]);
    const [loading, setLoading] = useState(false);
    // ¿Las cifras de las StatCards vienen del servidor? Hasta la primera respuesta (y tras un error)
    // muestran «—»: un 0 de relleno que después "rueda" a N dramatiza un dato falso (diseno.md §9.4).
    // Cambiar de obra no lo apaga: `registros` no se vacía antes del refetch, así que N→M es real.
    const [cargado, setCargado] = useState(false);
    // Primera carga en curso: las cifras van en silueta (tras un error quedan en «—»).
    const primeraCarga = loading && !cargado;
    const [filterObraId, setFilterObraId] = useState<number | ''>('');
    const [searchQuery, setSearchQuery] = useState('');
    // Mes abierto en el historial (drill-down). null = vista de lista de meses.
    const [selectedMonth, setSelectedMonth] = useState<string | null>(null);

    // Modal de registro/edición
    const [showModal, setShowModal] = useState(false);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [form, setForm] = useState<BombaFormState>(emptyForm());
    const [submitting, setSubmitting] = useState(false);
    // Errores inline por campo (los mostramos con <FieldError> bajo cada input).
    const [formErrors, setFormErrors] = useState<{ obra_id?: string; fecha?: string; tipo_bomba?: string }>({});
    // Cómo estaba el formulario al abrirlo: con algo cambiado, «Volver» o el Atrás del teléfono preguntan antes de salir.
    const [formAlAbrir, setFormAlAbrir] = useState('');
    useFormDirtyProtection(showModal && JSON.stringify(form) !== formAlAbrir);

    const fetchData = async () => {
        setLoading(true);
        try {
            const params = filterObraId ? `?obra_id=${filterObraId}` : '';
            const res = await api.get(`/bombas-hormigon${params}`);
            setRegistros(res.data.data || []);
            setCargado(true);
        } catch { setRegistros([]); setCargado(false); }
        finally { setLoading(false); }
    };

    useEffect(() => { fetchData(); }, [filterObraId]);

    // Obras que participan en Bombas (independiente de inventario).
    useEffect(() => {
        api.get<ApiResponse<Obra[]>>('/obras?activo=true&participa_bombas=1&limit=500')
            .then(res => setObras((res.data.data || []).map(o => ({ id: o.id, nombre: o.nombre }))))
            .catch(() => setObras([]));
    }, []);

    // ── Abrir modal en modo crear ──
    const openCreate = () => {
        setEditingId(null);
        const vacio = emptyForm();
        setForm(vacio);
        setFormAlAbrir(JSON.stringify(vacio));
        setFormErrors({});
        setShowModal(true);
    };

    // ── Abrir modal en modo editar ──
    const openEdit = (r: RegistroBombaHormigon) => {
        setEditingId(r.id);
        const deLaFila: BombaFormState = {
            obra_id: r.obra_id,
            fecha: r.fecha ? new Date(r.fecha).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
            tipo_trabajo: r.tipo_trabajo || '',
            tipo_bomba: r.tipo_bomba || '',
            hora_inicio: r.hora_inicio ? String(r.hora_inicio).slice(0, 5) : '',
            toma_muestras: !!r.toma_muestras,
            traslado_bombas: !!r.traslado_bombas,
            vibradores_origen: r.vibradores_origen || '',
            vibradores_detalle: r.vibradores_detalle || '',
            tipo_hormigon: r.tipo_hormigon || '',
            cantidad_m3: r.cantidad_m3 != null ? String(r.cantidad_m3) : '',
            frecuencia: r.frecuencia || '',
            hidrofugo: !!r.hidrofugo,
            permiso_calzada: !!r.permiso_calzada,
            es_externa: !!r.es_externa,
            observaciones: r.observaciones || '',
        };
        setForm(deLaFila);
        setFormAlAbrir(JSON.stringify(deLaFila));
        setFormErrors({});
        setShowModal(true);
    };

    const closeModal = () => { setShowModal(false); setEditingId(null); setFormErrors({}); };

    // ── Guardar (crear o editar) ──
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        // Validación inline por campo (no toast): cada mensaje aparece bajo su input.
        const errs: typeof formErrors = {};
        if (!form.obra_id) errs.obra_id = 'Selecciona una obra';
        if (!form.fecha) errs.fecha = 'Indica la fecha';
        if (!form.tipo_bomba.trim()) errs.tipo_bomba = 'Indica el tipo de bomba';
        setFormErrors(errs);
        if (Object.keys(errs).length > 0) return;

        // Payload: costo solo se envía si el usuario tiene permiso financiero y
        // escribió un valor. El backend igual lo descarta si no tiene permiso.
        const payload: Record<string, unknown> = {
            obra_id: Number(form.obra_id),
            fecha: form.fecha,
            tipo_trabajo: form.tipo_trabajo.trim() || null,
            tipo_bomba: form.tipo_bomba.trim(),
            hora_inicio: form.hora_inicio || null,
            toma_muestras: form.toma_muestras,
            traslado_bombas: form.traslado_bombas,
            vibradores_origen: form.vibradores_origen || null,
            vibradores_detalle: form.vibradores_detalle.trim() || null,
            tipo_hormigon: form.tipo_hormigon.trim() || null,
            cantidad_m3: form.cantidad_m3.trim() !== '' ? Number(form.cantidad_m3) : null,
            frecuencia: form.frecuencia.trim() || null,
            hidrofugo: form.hidrofugo,
            permiso_calzada: form.permiso_calzada,
            es_externa: form.es_externa,
            observaciones: form.observaciones.trim() || null,
        };

        setSubmitting(true);
        try {
            if (editingId) {
                await api.put(`/bombas-hormigon/${editingId}`, payload);
                toast.success('Registro actualizado');
            } else {
                await api.post('/bombas-hormigon', payload);
                toast.success('Uso de bomba registrado');
            }
            closeModal();
            fetchData();
        } catch (err: any) {
            toast.error(err.response?.data?.error || 'Error al guardar el registro');
        } finally {
            setSubmitting(false);
        }
    };

    // ── Compartir por WhatsApp (mismo patrón que asistencia) ──
    // El armado del texto vive en utils/bombaHormigonWhatsApp.ts (función pura, testeable).
    const buildWhatsAppMessage = (): string => {
        const obraNombre = obras.find(o => o.id === form.obra_id)?.nombre || '—';
        return buildBombaHormigonWhatsappText(form, obraNombre, user?.nombre || '');
    };

    const handleShareWhatsApp = () => {
        if (!form.obra_id || !form.tipo_bomba.trim()) {
            toast.error('Completa al menos obra y tipo de bomba para compartir');
            return;
        }
        shareViaWhatsApp(buildWhatsAppMessage(), 'Programación de hormigón');
    };

    // ── Eliminar ──
    const handleDelete = async (r: RegistroBombaHormigon) => {
        if (!window.confirm(`¿Eliminar el registro de bomba de "${r.obra_nombre}" del ${fmtDateShort(r.fecha)}?`)) return;
        try {
            await api.delete(`/bombas-hormigon/${r.id}`);
            toast.success('Registro eliminado');
            fetchData();
        } catch (err: any) {
            toast.error(err.response?.data?.error || 'Error al eliminar');
        }
    };

    // Filter by search
    const filtered = useMemo(() => {
        if (!searchQuery) return registros;
        const q = searchQuery.toLowerCase();
        return registros.filter(r =>
            (r.obra_nombre || '').toLowerCase().includes(q) ||
            (r.tipo_bomba || '').toLowerCase().includes(q) ||
            (r.proveedor || '').toLowerCase().includes(q)
        );
    }, [registros, searchQuery]);

    // Agrupar por mes (más reciente primero). Dentro de cada mes los registros
    // ya vienen ordenados por fecha DESC (más reciente arriba) desde el backend.
    const grouped = useMemo(() => {
        const groups: Record<string, RegistroBombaHormigon[]> = {};
        for (const r of filtered) {
            const d = new Date(r.fecha);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            if (!groups[key]) groups[key] = [];
            groups[key].push(r);
        }
        const sorted = Object.entries(groups).sort(([a], [b]) => b.localeCompare(a));
        return sorted.map(([key, items]) => {
            const d = new Date(items[0].fecha);
            const label = d.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });
            // Los "sin bomba" (No solicitado) NO son propios ni externos: van aparte.
            const sinBomba = items.filter(r => esBombaNoSolicitada(r.tipo_bomba)).length;
            const externas = items.filter(r => r.es_externa && !esBombaNoSolicitada(r.tipo_bomba)).length;
            const propias = items.length - externas - sinBomba;
            return { key, label: label.charAt(0).toUpperCase() + label.slice(1), items, propias, externas, sinBomba };
        });
    }, [filtered]);

    // Mes abierto en el drill-down (null = lista de meses). Si el mes ya no existe
    // tras un filtro, cae a null → se muestra la lista de meses.
    const selectedGroup = selectedMonth ? (grouped.find(g => g.key === selectedMonth) ?? null) : null;

    // Stats del alcance visible: el mes abierto, o todo el historial filtrado.
    const scopeRecords = selectedGroup ? selectedGroup.items : filtered;
    const stats = useMemo(() => {
        const total = scopeRecords.length;
        // "No solicitado" (hormigonado sin bomba) no cuenta ni como propia ni como externa.
        const sinBomba = scopeRecords.filter(r => esBombaNoSolicitada(r.tipo_bomba)).length;
        const externas = scopeRecords.filter(r => r.es_externa && !esBombaNoSolicitada(r.tipo_bomba)).length;
        const propias = total - externas - sinBomba;
        const costoTotal = scopeRecords.reduce((sum, r) => sum + (Number(r.costo) || 0), 0);
        return { total, externas, propias, sinBomba, costoTotal };
    }, [scopeRecords]);

    return (
        <div className="flex flex-col flex-1 min-h-0">
            {/* Header + filters */}
            <div className="shrink-0 space-y-3 mb-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                    <h3 className="text-sm font-bold text-brand-dark">Bombas de Hormigón</h3>
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                        {canCreate && (
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={openCreate}
                                leftIcon={<Plus className="h-3.5 w-3.5" />}
                                title="Registrar uso"
                                aria-label="Registrar uso"
                                className="shrink-0 order-last sm:order-none"
                            >
                                <span className="hidden sm:inline">Registrar uso</span>
                            </Button>
                        )}
                        {/* Search */}
                        <div className="relative flex-1 min-w-0 max-w-xs">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder="Buscar obra, tipo, proveedor..."
                                className="w-full pl-8 pr-8 py-2.5 text-base sm:py-2 sm:text-xs border border-border rounded-xl bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none transition-all"
                            />
                            {searchQuery && (
                                <IconButton
                                    onClick={() => setSearchQuery('')}
                                    icon={<X className="h-3.5 w-3.5" />}
                                    variant="ghost"
                                    size="sm"
                                    aria-label="Limpiar búsqueda"
                                    title="Limpiar búsqueda"
                                    className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8"
                                />
                            )}
                        </div>
                        {/* Obra filter */}
                        <div className="relative">
                            <select
                                value={filterObraId}
                                onChange={e => setFilterObraId(e.target.value ? Number(e.target.value) : '')}
                                className="appearance-none pl-3 pr-8 py-2.5 text-base sm:py-2 sm:text-xs border border-border rounded-xl bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none cursor-pointer"
                            >
                                <option value="">Todas las obras</option>
                                {obras.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
                            </select>
                            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground pointer-events-none" />
                        </div>
                    </div>
                </div>

                {/* Stats cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <StatCard
                        icon={MixerTruck}
                        label="Total Bombeos"
                        value={cargado ? stats.total : '—'}
                        cargando={primeraCarga}
                        color="bg-muted text-muted-foreground"
                    />
                    <StatCard
                        icon={Building2}
                        label="Empresa"
                        value={cargado ? stats.propias : '—'}
                        cargando={primeraCarga}
                        color="bg-muted text-muted-foreground"
                    />
                    <StatCard
                        icon={Truck}
                        label="Externas"
                        value={cargado ? stats.externas : '—'}
                        cargando={primeraCarga}
                        color="bg-muted text-muted-foreground"
                    />
                    {verCostos && (
                        <StatCard
                            icon={DollarSign}
                            label="Costo Total"
                            value={stats.costoTotal > 0 ? fmtMoney(stats.costoTotal) : '—'}
                            cargando={primeraCarga}
                            color="bg-muted text-muted-foreground"
                        />
                    )}
                </div>
            </div>

            {/* List */}
            <div className="flex-1 min-h-0 overflow-y-auto aire-barra">
                {loading ? (
                    // Silueta de la lista de meses (la vista de entrada).
                    <Cargando que="los bombeos" className="space-y-2">
                        {[0, 1, 2, 3].map(i => (
                            <div key={i} className="flex items-center gap-3 p-3 rounded-xl border border-border bg-card" aria-hidden="true">
                                <div className="shrink-0 h-10 w-10 rounded-xl bg-muted flex items-center justify-center">
                                    <Calendar className="h-5 w-5 text-muted-foreground" />
                                </div>
                                <div className="flex-1 min-w-0 space-y-1.5">
                                    <Skeleton className="h-4 w-32 max-w-full" />
                                    <Skeleton className={i % 2 ? 'h-3 w-48 max-w-full' : 'h-3 w-56 max-w-full'} />
                                </div>
                                <ChevronRight className="shrink-0 h-4 w-4 text-muted-foreground/40" />
                            </div>
                        ))}
                    </Cargando>
                ) : filtered.length === 0 ? (
                    <div className="py-16 text-center text-muted-foreground">
                        <MixerTruck className="h-10 w-10 mx-auto opacity-20 mb-3" />
                        <p className="text-sm font-medium">Sin registros de bombas</p>
                        <p className="text-xs mt-1 text-muted-foreground/60">
                            {searchQuery ? 'No hay resultados para la búsqueda' : 'No se han registrado bombeos aún'}
                        </p>
                    </div>
                ) : selectedGroup ? (
                    /* ─── Detalle del mes: registros por día, más reciente primero ─── */
                    <div className="space-y-3">
                        <div className="flex items-center gap-2">
                            <Button variant="ghost" size="sm" onClick={() => setSelectedMonth(null)} leftIcon={<ChevronLeft className="h-4 w-4" />}>
                                Meses
                            </Button>
                            <span className="text-sm font-bold text-brand-dark capitalize">{selectedGroup.label}</span>
                            <span className="text-caption text-muted-foreground/50">({selectedGroup.items.length})</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {selectedGroup.items.map(r => (
                                <BombaCard
                                    key={r.id}
                                    registro={r}
                                    canEdit={canEdit}
                                    canDelete={canDelete}
                                    onEdit={() => openEdit(r)}
                                    onDelete={() => handleDelete(r)}
                                />
                            ))}
                        </div>
                    </div>
                ) : (
                    /* ─── Vista de meses: lista clickeable, más reciente arriba ─── */
                    <div className="space-y-2">
                        {grouped.map(group => (
                            /* eslint-disable-next-line no-restricted-syntax -- fila de mes clickeable (drill-down al detalle) */
                            <button
                                key={group.key}
                                type="button"
                                onClick={() => setSelectedMonth(group.key)}
                                className="w-full flex items-center gap-3 p-3 rounded-xl border border-border bg-card text-left transition-all hover:border-brand-primary/40 hover:bg-brand-primary/[0.03] active:scale-[0.99]"
                            >
                                <div className="shrink-0 h-10 w-10 rounded-xl bg-muted flex items-center justify-center">
                                    <Calendar className="h-5 w-5 text-muted-foreground" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="text-sm font-bold text-brand-dark capitalize">{group.label}</div>
                                    <div className="text-caption text-muted-foreground">
                                        {group.items.length} bombeo{group.items.length === 1 ? '' : 's'} · {group.propias} empresa · {group.externas} externa{group.externas === 1 ? '' : 's'}
                                        {group.sinBomba > 0 && ` · ${group.sinBomba} sin bomba`}
                                    </div>
                                </div>
                                <ChevronRight className="shrink-0 h-4 w-4 text-muted-foreground/40" />
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* ═══ MODAL REGISTRAR / EDITAR ═══ */}
            {/* Acciones arriba como iconos (sin texto): WhatsApp para compartir + Registrar (✓).
                La X del Modal hace de "Cancelar". */}
            <Modal
                isOpen={showModal}
                onClose={closeModal}
                title={
                    // flex-wrap: en la cabecera angosta de la página del celular «(* obligatorio)» baja a otra línea en
                    // vez de cortarse.
                    <span className="inline-flex flex-wrap items-baseline justify-center gap-x-2">
                        Hormigón
                        <span className="text-xs font-normal text-muted-foreground">
                            (<span className="text-red-500">*</span> obligatorio)
                        </span>
                    </span>
                }
                size="md"
                movil="pagina"
                headerAction={
                    <>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={handleShareWhatsApp}
                            title="Compartir por WhatsApp"
                            className="rounded-full h-8 w-8 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                        >
                            <WhatsAppIcon className="h-4 w-4" />
                            <span className="sr-only">Compartir por WhatsApp</span>
                        </Button>
                        <Button
                            type="submit"
                            form="bomba-form"
                            variant="primary"
                            size="sm"
                            disabled={submitting}
                            isLoading={submitting}
                            title={editingId ? 'Guardar cambios' : 'Registrar'}
                            leftIcon={<Check className="h-4 w-4" />}
                            className="rounded-full"
                        >
                            Guardar
                        </Button>
                    </>
                }
            >
                <form id="bomba-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
                    {/* Obra + Fecha (misma fila, también en móvil) */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-brand-dark mb-1 block">Obra <span className="text-red-500">*</span></label>
                            <select
                                value={form.obra_id}
                                onChange={e => { setForm(f => ({ ...f, obra_id: e.target.value ? Number(e.target.value) : '' })); if (formErrors.obra_id) setFormErrors(p => ({ ...p, obra_id: undefined })); }}
                                className={cn(
                                    "w-full px-3 py-2.5 text-base border rounded-xl bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none",
                                    formErrors.obra_id ? "border-destructive" : "border-border"
                                )}
                            >
                                <option value="">Seleccionar obra...</option>
                                {obras.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
                            </select>
                            <FieldError message={formErrors.obra_id} className="mt-1" />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-brand-dark mb-1 block">Fecha <span className="text-muted-foreground font-normal">(programar)</span> <span className="text-red-500">*</span></label>
                            <input
                                type="date"
                                value={form.fecha}
                                onChange={e => { setForm(f => ({ ...f, fecha: e.target.value })); if (formErrors.fecha) setFormErrors(p => ({ ...p, fecha: undefined })); }}
                                className={cn(
                                    "w-full px-3 py-2.5 text-base border rounded-xl focus:ring-2 focus:ring-brand-primary/20 outline-none",
                                    formErrors.fecha ? "border-destructive" : "border-border"
                                )}
                            />
                            <FieldError message={formErrors.fecha} className="mt-1" />
                        </div>
                    </div>

                    {/* Tipo de trabajo (texto libre): qué se hormigona — ej. "Coronación tapa" */}
                    <div>
                        <label className="text-xs font-bold text-brand-dark mb-1 block">
                            Tipo de trabajo <span className="text-muted-foreground font-normal">(opcional)</span>
                        </label>
                        <input
                            type="text"
                            value={form.tipo_trabajo}
                            onChange={e => setForm(f => ({ ...f, tipo_trabajo: e.target.value }))}
                            placeholder="Ej: Coronación tapa, Radier, Losa piso 3..."
                            className="w-full px-3 py-2.5 text-base border border-border rounded-xl focus:ring-2 focus:ring-brand-primary/20 outline-none"
                        />
                    </div>

                    {/* Tipo de bomba + origen (dropdown) — fila compacta */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-brand-dark mb-1 block">Tipo de bomba <span className="text-red-500">*</span></label>
                            <select
                                value={form.tipo_bomba}
                                onChange={e => {
                                    const tipo = e.target.value;
                                    // "No solicitado" no tiene origen: apagamos es_externa para que
                                    // el dropdown Origen (derivado) muestre "No solicitado" y no
                                    // "Empresa (propia)", que sería mentira.
                                    setForm(f => ({ ...f, tipo_bomba: tipo, es_externa: esBombaNoSolicitada(tipo) ? false : f.es_externa }));
                                    if (formErrors.tipo_bomba) setFormErrors(p => ({ ...p, tipo_bomba: undefined }));
                                }}
                                className={cn(
                                    "w-full px-3 py-2.5 text-base border rounded-xl bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none",
                                    formErrors.tipo_bomba ? "border-destructive" : "border-border"
                                )}
                            >
                                <option value="">Selecciona el tipo...</option>
                                {/* Conserva un valor antiguo no estándar (registros previos a texto libre) */}
                                {form.tipo_bomba && !TIPOS_BOMBA.includes(form.tipo_bomba) && (
                                    <option value={form.tipo_bomba}>{form.tipo_bomba}</option>
                                )}
                                {TIPOS_BOMBA.map(t => <option key={t} value={t}>{t}</option>)}
                            </select>
                            <FieldError message={formErrors.tipo_bomba} className="mt-1" />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-brand-dark mb-1 block">Origen de la bomba <span className="text-red-500">*</span></label>
                            <select
                                value={esBombaNoSolicitada(form.tipo_bomba) ? 'no_solicitado' : form.es_externa ? 'externa' : 'empresa'}
                                onChange={e => {
                                    const v = e.target.value;
                                    setForm(f => ({
                                        ...f,
                                        es_externa: v === 'externa',
                                        // Sincronía con "Tipo de bomba": son el MISMO hecho (no se pidió
                                        // bomba). Al volver a Empresa/Externa se limpia el tipo para que
                                        // se elija uno real — el campo es obligatorio.
                                        tipo_bomba: v === 'no_solicitado'
                                            ? BOMBA_NO_SOLICITADA
                                            : esBombaNoSolicitada(f.tipo_bomba) ? '' : f.tipo_bomba,
                                    }));
                                    // Con "No solicitado" el tipo ya es válido → sacamos el error inline.
                                    if (v === 'no_solicitado' && formErrors.tipo_bomba) setFormErrors(p => ({ ...p, tipo_bomba: undefined }));
                                }}
                                className="w-full px-3 py-2.5 text-base border border-border rounded-xl bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none"
                            >
                                <option value="empresa">Empresa (propia)</option>
                                <option value="externa">Externa (arriendo)</option>
                                <option value="no_solicitado">{BOMBA_NO_SOLICITADA}</option>
                            </select>
                        </div>
                    </div>

                    {/* Tipo de hormigón + cantidad (m³) — fila compacta */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-brand-dark mb-1 block">
                                Tipo de hormigón <span className="text-muted-foreground font-normal">(opcional)</span>
                            </label>
                            <input
                                type="text"
                                value={form.tipo_hormigon}
                                onChange={e => setForm(f => ({ ...f, tipo_hormigon: e.target.value }))}
                                placeholder="Ej: H-30..."
                                className="w-full px-3 py-2.5 text-base border border-border rounded-xl focus:ring-2 focus:ring-brand-primary/20 outline-none"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-brand-dark mb-1 block">
                                Cantidad <span className="text-muted-foreground font-normal">(m³)</span>
                            </label>
                            <input
                                type="number"
                                min={0}
                                step="any"
                                value={form.cantidad_m3}
                                onChange={e => setForm(f => ({ ...f, cantidad_m3: e.target.value }))}
                                placeholder="0"
                                className="w-full px-3 py-2.5 text-base border border-border rounded-xl focus:ring-2 focus:ring-brand-primary/20 outline-none"
                            />
                        </div>
                    </div>

                    {/* Hora de inicio + frecuencia */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-brand-dark mb-1 block">
                                Hora de inicio <span className="text-muted-foreground font-normal">(opcional)</span>
                            </label>
                            <input
                                type="time"
                                value={form.hora_inicio}
                                onChange={e => setForm(f => ({ ...f, hora_inicio: e.target.value }))}
                                className="w-full px-3 py-2.5 text-base border border-border rounded-xl bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-brand-dark mb-1 block">
                                Frecuencia <span className="text-muted-foreground font-normal">(opcional)</span>
                            </label>
                            <input
                                type="text"
                                value={form.frecuencia}
                                onChange={e => setForm(f => ({ ...f, frecuencia: e.target.value }))}
                                placeholder="Escribe la frecuencia..."
                                className="w-full px-3 py-2.5 text-base border border-border rounded-xl focus:ring-2 focus:ring-brand-primary/20 outline-none"
                            />
                        </div>
                    </div>

                    {/* Detalle de vibradores + vibradores (apilan en móvil) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-brand-dark mb-1 block">
                                Detalle de vibradores <span className="text-muted-foreground font-normal">(opcional)</span>
                            </label>
                            <input
                                type="text"
                                value={form.vibradores_detalle}
                                onChange={e => setForm(f => ({ ...f, vibradores_detalle: e.target.value }))}
                                placeholder="Ej: 3 vibradores con sonda de 45"
                                className="w-full px-3 py-2.5 text-base border border-border rounded-xl focus:ring-2 focus:ring-brand-primary/20 outline-none"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-brand-dark mb-1 block">Vibradores</label>
                            <select
                                value={form.vibradores_origen}
                                onChange={e => setForm(f => ({ ...f, vibradores_origen: e.target.value }))}
                                className="w-full px-3 py-2.5 text-base border border-border rounded-xl bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none"
                            >
                                <option value="">Seleccionar...</option>
                                {/* Conserva un valor antiguo (registros previos a Empresa/Externa) */}
                                {form.vibradores_origen && !['Empresa', 'Externa'].includes(form.vibradores_origen) && (
                                    <option value={form.vibradores_origen}>{form.vibradores_origen}</option>
                                )}
                                {/* El VALOR sigue siendo 'Empresa'/'Externa' (BD intacta); cambia la etiqueta. */}
                                <option value="Empresa">{ORIGEN_LABELS.Empresa}</option>
                                <option value="Externa">{ORIGEN_LABELS.Externa}</option>
                            </select>
                        </div>
                    </div>

                    {/* Los 4 checkboxes en 2 columnas (2x2) — compacto, también en móvil */}
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-xl border border-border bg-muted/30 px-3 py-2.5">
                        <label className="flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={form.toma_muestras}
                                onChange={e => setForm(f => ({ ...f, toma_muestras: e.target.checked }))}
                                className="h-4 w-4 rounded border-border text-brand-primary focus:ring-brand-primary"
                            />
                            <span className="text-sm text-brand-dark font-medium">Toma de muestras</span>
                        </label>
                        <label className="flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={form.traslado_bombas}
                                onChange={e => setForm(f => ({ ...f, traslado_bombas: e.target.checked }))}
                                className="h-4 w-4 rounded border-border text-brand-primary focus:ring-brand-primary"
                            />
                            <span className="text-sm text-brand-dark font-medium">Traslado de bombas</span>
                        </label>
                        <label className="flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={form.hidrofugo}
                                onChange={e => setForm(f => ({ ...f, hidrofugo: e.target.checked }))}
                                className="h-4 w-4 rounded border-border text-brand-primary focus:ring-brand-primary"
                            />
                            <span className="text-sm text-brand-dark font-medium">Hidrófugo</span>
                        </label>
                        <label className="flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={form.permiso_calzada}
                                onChange={e => setForm(f => ({ ...f, permiso_calzada: e.target.checked }))}
                                className="h-4 w-4 rounded border-border text-brand-primary focus:ring-brand-primary"
                            />
                            <span className="text-sm text-brand-dark font-medium">Permiso de la calzada</span>
                        </label>
                    </div>

                    {/* Observaciones */}
                    <div>
                        <label className="text-xs font-bold text-brand-dark mb-1 block">
                            Observaciones <span className="text-muted-foreground font-normal">(opcional)</span>
                        </label>
                        <textarea
                            value={form.observaciones}
                            onChange={e => setForm(f => ({ ...f, observaciones: e.target.value }))}
                            placeholder="Opcional..."
                            className="w-full px-3 py-2.5 text-base border border-border rounded-xl resize-none h-16 focus:ring-2 focus:ring-brand-primary/20 outline-none"
                        />
                    </div>
                </form>
            </Modal>
        </div>
    );
};

/* ─── Stat card ───
   Conteos (number) ruedan con NumeroRodante al filtrar; el dinero llega ya formateado
   (string) y queda estático: los montos nunca se animan (diseno.md §9). */
const StatCard: React.FC<{ icon: React.ElementType; label: string; value: string | number; color: string; cargando?: boolean }> = ({ icon: Icon, label, value, color, cargando = false }) => (
    <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-border bg-card">
        <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", color)}>
            <Icon className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0">
            <p className="text-caption text-muted-foreground leading-tight">{label}</p>
            {cargando
                ? <Skeleton className="mt-0.5 h-4 w-10" />
                : <p className="text-sm font-bold text-brand-dark leading-tight truncate">{typeof value === 'number' ? <NumeroRodante value={value} /> : value}</p>}
        </div>
    </div>
);

/* ─── Bomba card ─── */
const BombaCard: React.FC<{
    registro: RegistroBombaHormigon;
    canEdit?: boolean;
    canDelete?: boolean;
    onEdit?: () => void;
    onDelete?: () => void;
}> = ({ registro: r, canEdit = false, canDelete = false, onEdit, onDelete }) => {
    // Hormigonado SIN bomba: el origen (empresa/externa) no aplica → badge neutro.
    const noSolicitada = esBombaNoSolicitada(r.tipo_bomba);
    const isExterna = !noSolicitada && r.es_externa;
    // Toda la tarjeta abre la edición (no solo el lápiz). Solo si hay permiso de editar.
    const clickToEdit = canEdit && !!onEdit;

    return (
        <div
            role={clickToEdit ? 'button' : undefined}
            tabIndex={clickToEdit ? 0 : undefined}
            onClick={clickToEdit ? () => onEdit?.() : undefined}
            onKeyDown={clickToEdit ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEdit?.(); }
            } : undefined}
            title={clickToEdit ? 'Editar registro' : undefined}
            className={cn(
                "group flex flex-col px-3.5 py-3 rounded-xl border transition-colors",
                isExterna
                    ? "border-amber-200/70 bg-amber-50/30 hover:border-amber-300 dark:border-amber-900/60 dark:bg-amber-950/20 dark:hover:border-amber-700"
                    : "border-border bg-card hover:border-brand-primary/20",
                clickToEdit && "cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
            )}
        >
            {/* Top row: obra + badge + acciones */}
            <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                    <MapPin className="h-3 w-3 text-muted-foreground/50 shrink-0" />
                    <span className="text-label font-bold text-brand-dark truncate">{r.obra_nombre}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                    <span className={cn(
                        "text-micro font-bold px-2 py-0.5 rounded-full border whitespace-nowrap",
                        noSolicitada
                            // Neutro: "sin bomba" no es un estado bueno ni malo, es la ausencia del servicio.
                            ? "bg-muted text-muted-foreground border-border"
                            : isExterna
                                ? "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-800/60"
                                : "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-800/60"
                    )}>
                        {/* Mismo wording que el dropdown y que el mensaje de WhatsApp. */}
                        {noSolicitada ? 'NO SOLICITADO' : isExterna ? 'EXTERNA' : 'EMPRESA'}
                    </span>
                    {(canEdit || canDelete) && (
                        // Siempre visibles en móvil (táctil, sin hover); el hover queda para desktop.
                        <div className="flex items-center gap-1.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                            {canEdit && (
                                <IconButton
                                    onClick={(e) => { e.stopPropagation(); onEdit?.(); }}
                                    icon={<Pencil className="h-4 w-4 sm:h-3 sm:w-3" />}
                                    variant="ghost"
                                    size="sm"
                                    aria-label="Editar"
                                    title="Editar"
                                    className="h-9 w-9 sm:h-7 sm:w-7"
                                />
                            )}
                            {/* El tacho exige `inventario.eliminar`: sin él no se muestra,
                                porque el DELETE del backend devolvería 403. */}
                            {canDelete && (
                                <IconButton
                                    onClick={(e) => { e.stopPropagation(); onDelete?.(); }}
                                    icon={<Trash2 className="h-4 w-4 sm:h-3 sm:w-3" />}
                                    variant="danger"
                                    size="sm"
                                    aria-label="Eliminar"
                                    title="Eliminar"
                                    className="h-9 w-9 sm:h-7 sm:w-7"
                                />
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Type + date row. Con "No solicitado" se omite el tipo: ya lo dice el badge
                y repetirlo llena la tarjeta con el mismo texto dos veces. */}
            <div className="flex items-center gap-1.5 mb-1">
                <MixerTruck className="h-3 w-3 text-muted-foreground shrink-0" />
                {!noSolicitada && (
                    <>
                        <span className="text-xs text-brand-dark/80 font-medium">{r.tipo_bomba}</span>
                        <span className="text-caption text-muted-foreground/50 mx-0.5">&middot;</span>
                    </>
                )}
                <span className="text-caption text-muted-foreground">{fmtDateShort(r.fecha)}</span>
            </div>

            {/* Tipo de trabajo (qué se hormigona) */}
            {r.tipo_trabajo && (
                <div className="text-caption text-brand-dark/70 font-medium mb-1 truncate" title={r.tipo_trabajo}>
                    {r.tipo_trabajo}
                </div>
            )}

            {/* Detalles extra: hora de inicio, vibradores, muestras, traslado, hidrófugo */}
            {(r.hora_inicio || r.toma_muestras || r.traslado_bombas || r.vibradores_origen || r.hidrofugo || r.permiso_calzada) && (
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    {r.hora_inicio && (
                        <span className="text-micro font-medium text-brand-dark/70 bg-muted px-1.5 py-0.5 rounded-md">
                            Inicio {String(r.hora_inicio).slice(0, 5)}
                        </span>
                    )}
                    {r.vibradores_origen && (
                        <span className="text-micro font-medium text-brand-dark/70 bg-muted px-1.5 py-0.5 rounded-md">
                            {/* Mismo wording que el dropdown y el mensaje de WhatsApp. */}
                            Vibradores: {origenLabel(r.vibradores_origen)}
                        </span>
                    )}
                    {r.toma_muestras && (
                        <span className="text-micro font-medium text-brand-primary bg-brand-primary/10 px-1.5 py-0.5 rounded-md">Muestras</span>
                    )}
                    {r.hidrofugo && (
                        <span className="text-micro font-medium text-brand-primary bg-brand-primary/10 px-1.5 py-0.5 rounded-md">Hidrófugo</span>
                    )}
                    {r.permiso_calzada && (
                        <span className="text-micro font-medium text-brand-primary bg-brand-primary/10 px-1.5 py-0.5 rounded-md">Permiso calzada</span>
                    )}
                    {r.traslado_bombas && (
                        <span className="text-micro font-medium text-brand-primary bg-brand-primary/10 px-1.5 py-0.5 rounded-md">Traslado</span>
                    )}
                </div>
            )}

            {/* Bottom row: solicitante + proveedor + costo.
                El solicitante es `registrado_por` (quien creó la programación), el MISMO nombre que
                cierra el mensaje de WhatsApp — así la tarjeta y el mensaje enviado no se contradicen. */}
            {(r.registrado_por_nombre || r.proveedor || r.costo) && (
                <div className="flex items-center justify-between gap-2 mt-0.5 pt-1.5 border-t border-border/50">
                    <div className="flex items-center gap-1.5 min-w-0">
                        {r.registrado_por_nombre && (
                            <span
                                className="inline-flex items-center gap-1 min-w-0 text-caption text-muted-foreground"
                                title={`Solicitante: ${r.registrado_por_nombre}`}
                            >
                                <User className="h-3 w-3 shrink-0 text-muted-foreground/60" />
                                <span className="truncate">
                                    Solicitante: <span className="font-semibold text-brand-dark">{r.registrado_por_nombre}</span>
                                </span>
                            </span>
                        )}
                        {r.registrado_por_nombre && r.proveedor && (
                            <span className="text-caption text-muted-foreground/40 shrink-0">&middot;</span>
                        )}
                        {r.proveedor && (
                            <span className="text-caption text-muted-foreground truncate">{r.proveedor}</span>
                        )}
                    </div>
                    {r.costo && (
                        <span className="text-label font-bold text-brand-dark shrink-0">{fmtMoney(Number(r.costo))}</span>
                    )}
                </div>
            )}
        </div>
    );
};

export default BombasHormigonTab;
