import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { Loader2, AlertTriangle, CheckCircle2, Send } from 'lucide-react';

import { formatRut, validateRut } from '../../utils/rut';
import { PROPS_INPUT_NOMBRE } from '../../utils/nombrePersona';
import api from '../../services/api';
import { cargarCatalogosFicha } from '../workers/catalogosFicha';
import type { ApiResponse } from '../../types';
import type { SolicitudIngreso } from '../../types/entities';
import { Input } from '../ui/Input';
import { SearchableSelect } from '../ui/SearchableSelect';
import type { SelectOption } from '../ui/Select';
import { Button } from '../ui/Button';
import { MarcaEstado } from '../ui/MarcaEstado';
import { useFormDirtyProtection } from '../../hooks/useFormDirtyProtection';
import { showApiError } from '../../utils/toastUtils';
import { DatosPersonalesFields, DatosPersonalesSilueta } from '../workers/DatosPersonalesFields';
import { CampoSilueta } from '../workers/CampoSilueta';
import { Cargando } from '../ui/Skeleton';
import { avisoDesvinculacion, detalleDesvinculacion, type UltimaDesvinculacion } from '../workers/desvinculacionSchema';
import { cn } from '../../utils/cn';
import WhatsAppIcon from '../ui/WhatsAppIcon';
import { copyAndShare } from '../../utils/whatsappShare';
import { buildSolicitudIngresoMessage, fechaContratacion, nombreCompletoSolicitud } from './solicitudIngresoWhatsApp';
import {
    crearSolicitudIngresoSchema, buildSolicitudPayload, datosPersonalesDefaults, nombreDeCargo, resolverSegunCargo,
    avisoRutExiste, avisoRutReingreso, AVISO_SOLICITUD_PENDIENTE,
    type SolicitudIngresoFormValues,
} from './solicitudIngresoSchema';
import { esCargoPracticante } from '../../utils/fechaNacimiento';

/** Respuesta de GET /solicitudes-ingreso/check-rut/:rut (gate `trabajadores.solicitud.crear`). */
export interface CheckRutResponse {
    existe_trabajador: boolean;
    trabajador: { id: number; nombre: string; activo: boolean } | null;
    solicitud_pendiente: { id: number } | null;
    /** Antecedente de la última baja (mig 112/113): finiquitado o ficha depurada. Solo advierte. */
    ultima_desvinculacion?: UltimaDesvinculacion;
}

// 'reingreso' = RUT de un finiquitado (mig 153): NO bloquea, la solicitud viaja como reingreso.
type RutStatus = 'idle' | 'checking' | 'existe' | 'reingreso' | 'pendiente' | 'disponible';

interface Props {
    /** Se llama apenas el POST responde OK (el padre refresca badge y lista). El modal sigue abierto. */
    onEnviada: (solicitud: SolicitudIngreso) => void;
    /** Botón "Cerrar" de la pantalla de confirmación. */
    onClose: () => void;
    onCancel: () => void;
}

/**
 * Ficha de ingreso digital — la llena TERRENO (supervisor/prevencionista) y
 * llega a la oficina como solicitud pendiente. Reemplaza la ficha de papel.
 *
 * Anti-duplicados: el RUT es el PRIMER campo y se verifica en vivo (debounce
 * 400 ms) contra trabajadores existentes (activos o finiquitados) y solicitudes
 * pendientes. Si choca, aviso ámbar y el envío queda bloqueado.
 * Sin campo Empresa: la asigna administración al aprobar.
 */
export const SolicitudIngresoForm: React.FC<Props> = ({ onEnviada, onClose, onCancel }) => {
    const [loading, setLoading] = useState(false);
    // Solicitud ya creada → el modal pasa a la pantalla de confirmación (resumen + WhatsApp).
    const [enviada, setEnviada] = useState<SolicitudIngreso | null>(null);
    const [initializing, setInitializing] = useState(true);
    // Los catálogos dependen de obras.ver / cargos.ver (rutas CRUD): un rol que solo
    // tenga solicitud.crear recibe 403 → aviso explícito en vez de selects vacíos.
    const [errorCatalogos, setErrorCatalogos] = useState<string | null>(null);
    const [obras, setObras] = useState<SelectOption[]>([]);
    const [cargos, setCargos] = useState<SelectOption[]>([]);

    // ── Verificación en vivo del RUT (patrón de WorkerForm) ──
    const [rutStatus, setRutStatus] = useState<RutStatus>('idle');
    const [rutNombre, setRutNombre] = useState('');
    const [rutUltima, setRutUltima] = useState<UltimaDesvinculacion | null>(null);
    const rutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const rutSeq = useRef(0); // descarta respuestas viejas (race) al tipear rápido

    const checkRut = (formatted: string) => {
        if (rutTimer.current) clearTimeout(rutTimer.current);
        const seq = ++rutSeq.current; // invalida cualquier respuesta en vuelo
        if (!validateRut(formatted)) { setRutStatus('idle'); setRutNombre(''); setRutUltima(null); return; }

        setRutStatus('checking');
        rutTimer.current = setTimeout(async () => {
            try {
                const res = await api.get<ApiResponse<CheckRutResponse>>(
                    `/solicitudes-ingreso/check-rut/${encodeURIComponent(formatted)}`
                );
                if (seq !== rutSeq.current) return; // llegó tarde, ignorar
                const d = res.data.data;
                setRutUltima(d.ultima_desvinculacion ?? null);
                if (d.existe_trabajador && d.trabajador?.activo === false && !d.solicitud_pendiente) {
                    setRutStatus('reingreso');
                    setRutNombre(d.trabajador?.nombre || 'sin nombre');
                } else if (d.existe_trabajador) {
                    setRutStatus('existe');
                    setRutNombre(d.trabajador?.nombre || 'sin nombre');
                } else if (d.solicitud_pendiente) {
                    setRutStatus('pendiente');
                    setRutNombre('');
                } else {
                    setRutStatus('disponible');
                    setRutNombre('');
                }
            } catch {
                // Error de red → no bloquear acá: el backend re-valida al enviar (409).
                if (seq === rutSeq.current) setRutStatus('idle');
            }
        }, 400);
    };

    useEffect(() => () => { if (rutTimer.current) clearTimeout(rutTimer.current); }, []);

    // Fecha de nacimiento según el cargo elegido: practicante desde 15 años, el resto desde 18 (RR.HH. 2026-12-15).
    const resolver = useMemo(() => resolverSegunCargo(crearSolicitudIngresoSchema, id => nombreDeCargo(cargos, id)), [cargos]);

    const {
        register,
        handleSubmit,
        control,
        formState: { errors, isDirty },
    } = useForm<SolicitudIngresoFormValues>({
        resolver,
        // Defaults explícitos: garantizan el mensaje en español del schema (no "Invalid input").
        defaultValues: {
            rut: '',
            nombres: '',
            apellido_paterno: '',
            apellido_materno: '',
            cargo_id: 0,
            obra_id: 0,
            fecha_ingreso: '',
            observaciones: '',
            ...datosPersonalesDefaults(null),
        },
    });

    // Una vez enviada, ya no hay nada que perder: no bloquear el cierre.
    useFormDirtyProtection(isDirty && !enviada);
    const cargoId = useWatch({ control, name: 'cargo_id' });

    const handleWhatsApp = async () => {
        if (!enviada) return;
        // Dentro del click (gesto de usuario) para que window.open no sea bloqueado.
        const { copied, opened } = await copyAndShare(buildSolicitudIngresoMessage(enviada), 'Solicitud de ingreso');
        if (opened) toast.success('WhatsApp abierto', { description: copied ? 'El mensaje también quedó en tu portapapeles.' : undefined });
        else if (copied) toast.info('Mensaje copiado al portapapeles');
        else toast.error('No se pudo abrir WhatsApp ni copiar el mensaje');
    };

    useEffect(() => {
        const fetchData = async () => {
            try {
                const c = await cargarCatalogosFicha({ empresas: false });
                setObras(c.obras);
                setCargos(c.cargos);
            } catch (err) {
                const status = (err as { response?: { status?: number } })?.response?.status;
                setErrorCatalogos(status === 403
                    ? 'Tu rol no tiene permiso para ver obras y cargos (obras.ver y cargos.ver). Pide a administración que lo habilite para poder enviar la ficha.'
                    : 'No se pudieron cargar obras y cargos. Reintenta en unos segundos.');
            } finally {
                setInitializing(false);
            }
        };
        fetchData();
    }, []);

    const bloqueado = rutStatus === 'existe' || rutStatus === 'pendiente';

    const onSubmit = async (data: SolicitudIngresoFormValues) => {
        // Bloqueo defensivo (el botón ya está deshabilitado): el backend responde 409 igual.
        if (bloqueado) return;
        setLoading(true);
        try {
            const res = await api.post<ApiResponse<SolicitudIngreso>>('/solicitudes-ingreso', buildSolicitudPayload(data));
            setEnviada(res.data.data);
            onEnviada(res.data.data);
        } catch (err) {
            // 409 = RUT ya existe / solicitud pendiente (el backend re-valida); 400 = ficha inválida.
            showApiError(err, 'No se pudo enviar la solicitud');
        } finally {
            setLoading(false);
        }
    };

    if (enviada) {
        const resumen: [string, string][] = [
            ['Trabajador', nombreCompletoSolicitud(enviada)],
            ['RUT', enviada.rut],
            ['Obra', enviada.obra_nombre || '—'],
            ['Cargo', enviada.cargo_nombre || '—'],
            ['Fecha de ingreso', fechaContratacion(enviada.fecha_ingreso) || '—'],
        ];
        return (
            <div className="space-y-6" role="status">
                <div className="flex flex-col items-center text-center pt-2">
                    <MarcaEstado estado="listo" tamano="md" />
                    <h3 className="mt-3 text-lg font-semibold text-foreground">Solicitud enviada a administración</h3>
                    <p className="text-sm text-muted-foreground">Queda pendiente de revisión. Puedes avisar por WhatsApp.</p>
                </div>

                <dl className="rounded-xl border border-border bg-card divide-y divide-border">
                    {resumen.map(([k, v]) => (
                        <div key={k} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm">
                            <dt className="text-muted-foreground shrink-0">{k}</dt>
                            <dd className="font-medium text-foreground text-right">{v}</dd>
                        </div>
                    ))}
                </dl>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-border">
                    <Button type="button" variant="ghost" onClick={onClose}>
                        Cerrar
                    </Button>
                    <Button type="button" onClick={handleWhatsApp} leftIcon={<WhatsAppIcon className="h-4 w-4" />}>
                        Enviar por WhatsApp
                    </Button>
                </div>
            </div>
        );
    }

    // Silueta de la ficha (mismos rótulos y columnas) mientras llegan obras y cargos.
    if (initializing) {
        return (
            <Cargando que="la ficha de ingreso" className="space-y-6">
                <p className="text-xs text-muted-foreground" aria-hidden="true">
                    La ficha llega a administración, que la revisa y crea al trabajador. La empresa la asigna la oficina.
                </p>
                <CampoSilueta label="RUT" />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <CampoSilueta label="Nombres" />
                    <CampoSilueta label="Apellido paterno" />
                    <CampoSilueta label="Apellido materno" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <CampoSilueta label="Cargo" />
                    <CampoSilueta label="Obra" />
                    <CampoSilueta label="Fecha de ingreso" />
                </div>
                <div className="space-y-4 pt-2 border-t border-border">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground" aria-hidden="true">Datos personales</p>
                    <DatosPersonalesSilueta />
                </div>
            </Cargando>
        );
    }

    if (errorCatalogos) {
        return (
            <div className="space-y-4">
                <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <p>{errorCatalogos}</p>
                </div>
                <div className="flex justify-end">
                    <Button type="button" variant="outline" onClick={onCancel}>Cerrar</Button>
                </div>
            </div>
        );
    }

    return (
        <form id="solicitud-ingreso-form" onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <p className="text-xs text-muted-foreground">
                La ficha llega a administración, que la revisa y crea al trabajador. La empresa la asigna la oficina.
            </p>

            {/* ── Identificación: el RUT PRIMERO, verificado en vivo ── */}
            <Controller
                name="rut"
                control={control}
                render={({ field: { onChange, value, ref } }) => (
                    <div>
                        <Input
                            ref={ref}
                            label="RUT"
                            placeholder="12.345.678-9"
                            error={errors.rut?.message}
                            value={value || ''}
                            autoFocus
                            autoCapitalize="characters"
                            autoCorrect="off"
                            spellCheck={false}
                            inputMode="text"
                            onChange={(e) => {
                                const formatted = formatRut(e.target.value);
                                onChange(formatted);
                                checkRut(formatted);
                            }}
                        />
                        {!errors.rut && rutStatus === 'checking' && (
                            <p className="flex items-center gap-1 text-xs text-muted-foreground mt-1 ml-0.5">
                                <Loader2 className="h-3 w-3 animate-spin shrink-0" /> Verificando RUT...
                            </p>
                        )}
                        {!errors.rut && rutStatus === 'disponible' && (
                            <p className="flex items-center gap-1 text-xs text-green-700 dark:text-green-300 mt-1 ml-0.5">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> RUT disponible
                            </p>
                        )}
                        {/* Ficha depurada con antecedente (mig 113): el RUT está disponible pero se advierte. Rojo si marcado. */}
                        {!errors.rut && rutStatus === 'disponible' && rutUltima && (
                            <div role="alert" className={cn('mt-2 flex items-start gap-2 rounded-xl border p-3 text-sm',
                                rutUltima.no_recontratar
                                    ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/60 dark:bg-red-500/10 dark:text-red-300'
                                    : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-500/10 dark:text-amber-300')}>
                                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                                <span>
                                    Este RUT tiene antecedentes: {avisoDesvinculacion(rutUltima)}. Puedes continuar; administración verá el mismo aviso.
                                    {/* Detalle interno: el backend solo lo envía a quien puede desvincular/reactivar. */}
                                    {detalleDesvinculacion(rutUltima) && (
                                        <span className="block mt-1 font-normal italic">Motivo registrado: {detalleDesvinculacion(rutUltima)}</span>
                                    )}
                                </span>
                            </div>
                        )}
                        {/* Reingreso (mig 153): finiquitado que vuelve — avisa, no bloquea. Rojo si está marcado «No recontratar». */}
                        {!errors.rut && rutStatus === 'reingreso' && (
                            <div role="alert" className={cn('mt-2 flex items-start gap-2 rounded-xl border p-3 text-sm',
                                rutUltima?.no_recontratar
                                    ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/60 dark:bg-red-500/10 dark:text-red-300'
                                    : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-500/10 dark:text-amber-300')}>
                                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                                <span>
                                    {avisoRutReingreso(rutNombre)}
                                    {rutUltima && (
                                        <span className={cn('block mt-1', rutUltima.no_recontratar ? 'font-semibold' : 'font-medium')}>
                                            Antecedente: {avisoDesvinculacion(rutUltima)}.
                                            {detalleDesvinculacion(rutUltima) && (
                                                <span className="block mt-0.5 font-normal italic">Motivo registrado: {detalleDesvinculacion(rutUltima)}</span>
                                            )}
                                        </span>
                                    )}
                                </span>
                            </div>
                        )}
                        {/* Aviso ÁMBAR (precaución, no error): duplicado o solicitud ya en curso. */}
                        {bloqueado && (
                            <div
                                role="alert"
                                className="mt-2 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800/60 dark:bg-amber-500/10 dark:text-amber-300"
                            >
                                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                                <span>
                                    {rutStatus === 'existe' ? avisoRutExiste(rutNombre) : AVISO_SOLICITUD_PENDIENTE}
                                    {rutStatus === 'existe' && rutUltima && (
                                        <span className={cn('block mt-1', rutUltima.no_recontratar ? 'font-semibold text-red-700 dark:text-red-300' : 'font-medium')}>
                                            Antecedente: {avisoDesvinculacion(rutUltima)}.
                                            {detalleDesvinculacion(rutUltima) && (
                                                <span className="block mt-0.5 font-normal italic">Motivo registrado: {detalleDesvinculacion(rutUltima)}</span>
                                            )}
                                        </span>
                                    )}
                                </span>
                            </div>
                        )}
                    </div>
                )}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                    label="Nombres"
                    placeholder="Juan Andrés"
                    error={errors.nombres?.message}
                    {...PROPS_INPUT_NOMBRE}
                    {...register('nombres')}
                />
                <Input
                    label="Apellido paterno"
                    placeholder="Pérez"
                    error={errors.apellido_paterno?.message}
                    {...PROPS_INPUT_NOMBRE}
                    {...register('apellido_paterno')}
                />
                <Input
                    label="Apellido materno"
                    placeholder="Cotapos (opcional)"
                    error={errors.apellido_materno?.message}
                    {...PROPS_INPUT_NOMBRE}
                    {...register('apellido_materno')}
                />
            </div>

            {/* ── Puesto ── */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Controller
                    name="cargo_id"
                    control={control}
                    rules={{ deps: ['fecha_nacimiento'] }}
                    render={({ field: { onChange, value, ref } }) => (
                        <SearchableSelect
                            ref={ref}
                            label="Cargo"
                            options={cargos}
                            error={errors.cargo_id?.message}
                            placeholder="Buscar cargo..."
                            value={value}
                            onChange={(val) => onChange(val ? Number(val) : 0)}
                        />
                    )}
                />
                <Controller
                    name="obra_id"
                    control={control}
                    render={({ field: { onChange, value, ref } }) => (
                        <SearchableSelect
                            ref={ref}
                            label="Obra"
                            options={obras}
                            error={errors.obra_id?.message}
                            placeholder="Buscar obra..."
                            value={value}
                            onChange={(val) => onChange(val ? Number(val) : 0)}
                        />
                    )}
                />
                <Input
                    label="Fecha de ingreso"
                    type="date"
                    error={errors.fecha_ingreso?.message}
                    {...register('fecha_ingreso')}
                />
            </div>

            {/* ── Ficha completa, plana (pedido de oficina 2026-09-08): sin barra colapsable, todo visible.
                Siguen siendo opcionales — oficina completa lo que falte. Subtítulo neutro (DS: sin tinte). ── */}
            <div id="solicitud-datos-personales" className="space-y-4 pt-2 border-t border-border">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Datos personales</p>
                <DatosPersonalesFields register={register} errors={errors} control={control}
                    practicante={esCargoPracticante(nombreDeCargo(cargos, cargoId))} />
                <div className="w-full space-y-1.5">
                    <label htmlFor="solicitud-observaciones" className="text-sm font-medium text-muted-foreground ml-0.5">Observaciones</label>
                    <textarea
                        id="solicitud-observaciones"
                        rows={3}
                        placeholder="Cualquier antecedente útil para administración"
                        className="flex w-full rounded-xl border border-border bg-card px-4 py-2 text-base text-brand-dark placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/30 focus-visible:border-brand-primary transition-all resize-none"
                        {...register('observaciones')}
                    />
                </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-border">
                <Button type="button" variant="ghost" onClick={onCancel} disabled={loading}>
                    Cancelar
                </Button>
                <Button
                    type="submit"
                    isLoading={loading}
                    disabled={bloqueado || rutStatus === 'checking'}
                    leftIcon={<Send className="h-4 w-4" />}
                >
                    Enviar solicitud
                </Button>
            </div>
        </form>
    );
};
