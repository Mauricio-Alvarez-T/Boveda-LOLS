import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useForm, Controller, useWatch } from 'react-hook-form';
import * as z from 'zod';
import { toast } from 'sonner';
import { Loader2, XCircle, CheckCircle2, AlertTriangle } from 'lucide-react';

import { formatRut, validateRut } from '../../utils/rut';
import { nombreEnMayusculas, PROPS_INPUT_NOMBRE } from '../../utils/nombrePersona';

import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { SearchableSelect } from '../ui/SearchableSelect';
import type { SelectOption } from '../ui/Select';
import { useFormDirtyProtection } from '../../hooks/useFormDirtyProtection';
import api from '../../services/api';
import { avisoDesvinculacion, detalleDesvinculacion, type UltimaDesvinculacion } from './desvinculacionSchema';
import { cargarCatalogosFicha } from './catalogosFicha';
import { cn } from '../../utils/cn';
import type { Trabajador } from '../../types/entities';
import { DatosPersonalesFields, DatosPersonalesSilueta } from './DatosPersonalesFields';
import { CampoSilueta } from './CampoSilueta';
import { Cargando } from '../ui/Skeleton';
import {
    crearDatosPersonalesSchema, datosPersonalesDefaults, normalizarDatosPersonales, nombreDeCargo, resolverSegunCargo,
} from '../consultas/solicitudIngresoSchema';
import { esCargoPracticante } from '../../utils/fechaNacimiento';

// Extiende los "Datos personales" de la ficha de ingreso digital (mig 108): los
// mismos opcionales que llena terreno en la solicitud (datos personales, tallas y
// cuenta bancaria — mig 108/109) viven en la ficha del trabajador. Con cargo de practicante la fecha de
// nacimiento se acepta desde 15 años; con cualquier otro, desde 18 (RR.HH. 2026-12-15).
const crearWorkerSchema = (practicante = false) => crearDatosPersonalesSchema(practicante).extend({
    rut: z.string().min(1, 'El RUT es requerido').refine(validateRut, 'RUT inválido'),
    nombres: z.string().min(2, 'Suelen ser al menos 2 caracteres'),
    apellido_paterno: z.string().min(2, 'Requerido'),
    apellido_materno: z.string().optional(),
    email: z.string().email('Email inválido').optional().or(z.literal('')),
    telefono: z.string().optional(),
    // Los IDs vienen como 0 cuando no hay selección (default explícito) — así llegan al .min(1) y muestran el mensaje en español.
    empresa_id: z.coerce.number().min(1, 'Selecciona una empresa'),
    obra_id: z.coerce.number().min(1, 'Selecciona una obra'),
    cargo_id: z.coerce.number().min(1, 'Selecciona un cargo'),
    // El <Select> agrega una opción vacía; mensaje custom evita el "Invalid input" genérico.
    categoria_reporte: z.enum(['obra', 'operaciones', 'rotativo'], {
        error: () => ({ message: 'Selecciona una categoría de reporte' }),
    }),
    fecha_ingreso: z.string().optional(),
    // Mig 138: vacía = contrato indefinido. Si hay ingreso, no puede ser antes (el backend valida lo mismo).
    fecha_termino_contrato: z.string().optional(),
    es_prueba: z.boolean().optional(),
    licencia_conducir: z.string().optional(),
    licencia_vencimiento: z.string().optional(),
}).refine(
    d => !d.fecha_termino_contrato || !d.fecha_ingreso || d.fecha_termino_contrato >= d.fecha_ingreso,
    { path: ['fecha_termino_contrato'], message: 'No puede ser anterior a la fecha de ingreso' },
);
type WorkerFormData = z.infer<ReturnType<typeof crearWorkerSchema>>;

interface WorkerFormProps {
    initialData?: Trabajador | null;
    onSuccess: () => void;
    onCancel: () => void;
}

export const WorkerForm: React.FC<WorkerFormProps> = ({ initialData, onSuccess, onCancel }) => {
    const [loading, setLoading] = useState(false);
    const [initializing, setInitializing] = useState(true);

    const [empresas, setEmpresas] = useState<SelectOption[]>([]);
    const [obras, setObras] = useState<SelectOption[]>([]);
    const [cargos, setCargos] = useState<SelectOption[]>([]);

    // ── Verificación en vivo del RUT (solo al crear) ──
    // Avisa con una X + texto si el trabajador ya existe en la base de datos.
    const [rutStatus, setRutStatus] = useState<'idle' | 'checking' | 'exists' | 'available'>('idle');
    const [rutExistName, setRutExistName] = useState('');
    const [rutUltimaDesv, setRutUltimaDesv] = useState<UltimaDesvinculacion | null>(null);
    const rutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const rutSeq = useRef(0); // descarta respuestas viejas (race) al tipear rápido

    const checkRut = (formatted: string) => {
        if (rutTimer.current) clearTimeout(rutTimer.current);
        // Al editar no validamos duplicado: el propio RUT del trabajador "existe".
        if (initialData) { setRutStatus('idle'); return; }
        if (!validateRut(formatted)) { setRutStatus('idle'); setRutExistName(''); return; }

        setRutStatus('checking');
        const seq = ++rutSeq.current;
        rutTimer.current = setTimeout(async () => {
            try {
                const res = await api.get<{ exists: boolean; trabajador: { nombre: string; activo?: boolean } | null; ultima_desvinculacion?: UltimaDesvinculacion }>(
                    `/trabajadores/check-rut/${encodeURIComponent(formatted)}`
                );
                if (seq !== rutSeq.current) return; // llegó tarde, ignorar
                if (res.data.exists) {
                    setRutStatus('exists');
                    setRutExistName(res.data.trabajador?.nombre || '');
                    setRutUltimaDesv(res.data.ultima_desvinculacion ?? null);
                } else {
                    setRutStatus('available');
                    setRutExistName('');
                    setRutUltimaDesv(res.data.ultima_desvinculacion ?? null); // depurado con antecedente (mig 113)
                }
            } catch {
                if (seq === rutSeq.current) setRutStatus('idle'); // error de red → no bloquear
            }
        }, 400);
    };

    useEffect(() => () => { if (rutTimer.current) clearTimeout(rutTimer.current); }, []);

    // Nombre del cargo elegido (decide la edad mínima). Si el cargo de la ficha ya no está activo, no viene en
    // la lista: vale el nombre que trae la ficha.
    const nombreCargo = useCallback((id: unknown) => nombreDeCargo(cargos, id)
        ?? (initialData && Number(id) === initialData.cargo_id ? initialData.cargo_nombre ?? null : null), [cargos, initialData]);
    const resolver = useMemo(() => resolverSegunCargo(crearWorkerSchema, nombreCargo), [nombreCargo]);

    const {
        register,
        handleSubmit,
        control,
        formState: { errors, isDirty, dirtyFields },
    } = useForm<WorkerFormData>({
        resolver,
        defaultValues: initialData ? {
            ...datosPersonalesDefaults(initialData),
            rut: initialData.rut,
            nombres: initialData.nombres,
            apellido_paterno: initialData.apellido_paterno,
            apellido_materno: initialData.apellido_materno || '',
            email: initialData.email || '',
            telefono: initialData.telefono || '',
            empresa_id: initialData.empresa_id || 0,
            obra_id: initialData.obra_id || 0,
            cargo_id: initialData.cargo_id || 0,
            categoria_reporte: initialData.categoria_reporte || 'obra',
            fecha_ingreso: initialData.fecha_ingreso ? initialData.fecha_ingreso.split('T')[0] : '',
            fecha_termino_contrato: initialData.fecha_termino_contrato ? initialData.fecha_termino_contrato.split('T')[0] : '',
            es_prueba: initialData.es_prueba ?? false,
            licencia_conducir: initialData.licencia_conducir || '',
            licencia_vencimiento: initialData.licencia_vencimiento ? initialData.licencia_vencimiento.split('T')[0] : '',
        } : {
            // Defaults explícitos para trabajador nuevo: garantizan que la validación
            // dispare el mensaje en español del schema (no el genérico "Invalid input").
            ...datosPersonalesDefaults(null),
            rut: '',
            nombres: '',
            apellido_paterno: '',
            apellido_materno: '',
            email: '',
            telefono: '',
            empresa_id: 0,
            obra_id: 0,
            cargo_id: 0,
            categoria_reporte: undefined,
            fecha_ingreso: '',
            fecha_termino_contrato: '',
            es_prueba: false,
            licencia_conducir: '',
            licencia_vencimiento: '',
        },
    });

    useFormDirtyProtection(isDirty);
    const cargoId = useWatch({ control, name: 'cargo_id' });
    const practicante = esCargoPracticante(nombreCargo(cargoId));

    useEffect(() => {
        const fetchData = async () => {
            try {
                const c = await cargarCatalogosFicha();
                setEmpresas(c.empresas);
                setObras(c.obras);
                setCargos(c.cargos);
            } catch (err) {
                toast.error('Error al cargar datos base');
            } finally {
                setInitializing(false);
            }
        };
        fetchData();
    }, []);

    const onSubmit = async (data: WorkerFormData) => {
        // Bloqueo defensivo: no permitir crear si el RUT ya existe.
        if (!initialData && rutStatus === 'exists') {
            toast.error('Este trabajador ya existe en la base de datos');
            return;
        }
        setLoading(true);
        // Datos personales: '' → null y cargas a número (la API no quiere strings vacíos).
        const payload: Record<string, unknown> = {
            ...data, ...normalizarDatosPersonales(data),
            // Nombres y apellidos SIEMPRE en mayúscula (2026-12-15; el backend aplica la misma regla).
            nombres: nombreEnMayusculas(data.nombres),
            apellido_paterno: nombreEnMayusculas(data.apellido_paterno),
            apellido_materno: nombreEnMayusculas(data.apellido_materno),
        };
        // Fecha de término del contrato (mig 138): '' → null (indefinido). Al editar viaja SOLO si se tocó: el CRUD
        // escribe los null, y una ficha abierta desde una lista sin la columna no debe borrar la fecha guardada.
        if (initialData && !dirtyFields.fecha_termino_contrato) delete payload.fecha_termino_contrato;
        else payload.fecha_termino_contrato = data.fecha_termino_contrato || null;
        try {
            if (initialData) {
                await api.put(`/trabajadores/${initialData.id}`, payload);
                toast.success('Trabajador actualizado con éxito');
            } else {
                await api.post('/trabajadores', payload);
                toast.success('Trabajador registrado con éxito');
            }
            onSuccess();
        } catch (err: any) {
            toast.error(err.response?.data?.error || 'Error al guardar trabajador');
        } finally {
            setLoading(false);
        }
    };

    // Silueta del formulario (mismos rótulos y columnas) mientras llegan empresas, obras y cargos.
    if (initializing) {
        return (
            <Cargando que="el formulario" className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <CampoSilueta label="RUT" />
                    <CampoSilueta label="Nombres" />
                    <CampoSilueta label="Apellido Paterno" />
                    <CampoSilueta label="Apellido Materno" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <CampoSilueta label="Correo Electrónico" />
                    <CampoSilueta label="Teléfono" />
                </div>
                <div className="h-px bg-white/5 my-2" />
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <CampoSilueta label="Empresa" />
                    <CampoSilueta label="Obra" />
                    <CampoSilueta label="Cargo" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <CampoSilueta label="Categoría Reporte" />
                    <CampoSilueta label="Fecha Ingreso" />
                    <CampoSilueta label="Fecha de término del contrato" className="md:col-start-2" />
                </div>
                <div className="h-px bg-white/5 my-1" />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <CampoSilueta label="Clase de Licencia" />
                    <CampoSilueta label="Vencimiento Licencia" />
                </div>
                <div className="h-px bg-white/5 my-1" />
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground" aria-hidden="true">Datos personales</p>
                <DatosPersonalesSilueta incluirTelefono={false} />
            </Cargando>
        );
    }

    return (
        <form id="worker-form" onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                                autoCapitalize="characters"
                                autoCorrect="off"
                                spellCheck={false}
                                onChange={(e) => {
                                    const formatted = formatRut(e.target.value);
                                    onChange(formatted);
                                    checkRut(formatted);
                                }}
                            />
                            {/* Aviso en vivo de duplicado (solo al crear, RUT válido) */}
                            {!errors.rut && rutStatus === 'checking' && (
                                <p className="flex items-center gap-1 text-xs text-muted-foreground mt-1 ml-0.5">
                                    <Loader2 className="h-3 w-3 animate-spin shrink-0" /> Verificando RUT...
                                </p>
                            )}
                            {!errors.rut && rutStatus === 'exists' && (
                                <p className="flex items-center gap-1.5 text-xs font-medium text-destructive mt-1 ml-0.5">
                                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                                    Este trabajador ya existe en la base de datos
                                    {rutExistName ? ` (${rutExistName})` : ''}
                                </p>
                            )}
                            {/* Finiquitado: antecedente de la baja (mig 112). Solo advierte: para recontratar se REACTIVA en Gestiones. */}
                            {!errors.rut && (rutStatus === 'exists' || rutStatus === 'available') && rutUltimaDesv && (
                                <p className={cn('flex items-center gap-1.5 text-xs mt-1 ml-0.5', rutUltimaDesv.no_recontratar ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                    {avisoDesvinculacion(rutUltimaDesv)}{rutUltimaDesv.trabajador_depurado ? '' : ' — para recontratarlo, reingrésalo desde Gestiones (botón Reingresar de su fila).'}
                                </p>
                            )}
                            {/* Detalle interno de la baja: el backend solo lo envía con trabajadores.eliminar / .reactivar. */}
                            {!errors.rut && (rutStatus === 'exists' || rutStatus === 'available') && detalleDesvinculacion(rutUltimaDesv) && (
                                <p className="text-xs italic text-muted-foreground mt-0.5 ml-5">Motivo registrado: {detalleDesvinculacion(rutUltimaDesv)}</p>
                            )}
                            {!errors.rut && rutStatus === 'available' && (
                                <p className="flex items-center gap-1 text-xs text-green-600 dark:text-green-400 mt-1 ml-0.5">
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> RUT disponible
                                </p>
                            )}
                        </div>
                    )}
                />
                <Input
                    label="Nombres"
                    placeholder="Juan Andrés"
                    error={errors.nombres?.message}
                    {...PROPS_INPUT_NOMBRE}
                    {...register('nombres')}
                />
                <Input
                    label="Apellido Paterno"
                    placeholder="Pérez"
                    error={errors.apellido_paterno?.message}
                    {...PROPS_INPUT_NOMBRE}
                    {...register('apellido_paterno')}
                />
                <Input
                    label="Apellido Materno"
                    placeholder="Cotapos"
                    error={errors.apellido_materno?.message}
                    {...PROPS_INPUT_NOMBRE}
                    {...register('apellido_materno')}
                />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                    label="Correo Electrónico"
                    type="email"
                    autoCapitalize="none"
                    placeholder="juan.perez@empresa.cl"
                    error={errors.email?.message}
                    {...register('email')}
                />
                <Input
                    label="Teléfono"
                    type="tel"
                    inputMode="tel"
                    placeholder="+56 9 1234 5678"
                    error={errors.telefono?.message}
                    {...register('telefono')}
                />
            </div>

            <div className="h-px bg-white/5 my-2" />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Controller
                    name="empresa_id"
                    control={control}
                    render={({ field: { onChange, value, ref } }) => (
                        <SearchableSelect
                            ref={ref}
                            label="Empresa"
                            options={empresas}
                            error={errors.empresa_id?.message}
                            placeholder="Buscar empresa..."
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
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Select
                    label="Categoría Reporte"
                    options={[
                        { value: 'obra', label: 'Obra' },
                        { value: 'operaciones', label: 'Operaciones' },
                        { value: 'rotativo', label: 'Personal rotativo' }
                    ]}
                    error={errors.categoria_reporte?.message}
                    {...register('categoria_reporte')}
                />
                <Input
                    label="Fecha Ingreso"
                    type="date"
                    error={errors.fecha_ingreso?.message}
                    {...register('fecha_ingreso')}
                />
                {/* Mig 138: justo bajo la fecha de ingreso (segunda columna en computador). */}
                <div className="md:col-start-2">
                    <Input
                        label="Fecha de término del contrato"
                        type="date"
                        helperText="Déjala vacía si el contrato es indefinido"
                        error={errors.fecha_termino_contrato?.message}
                        {...register('fecha_termino_contrato')}
                    />
                </div>
            </div>

            {/* Licencia de conducir */}
            <div className="h-px bg-white/5 my-1" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                    label="Clase de Licencia"
                    placeholder="Ej: B, A2, D"
                    {...register('licencia_conducir')}
                />
                <Input
                    label="Vencimiento Licencia"
                    type="date"
                    {...register('licencia_vencimiento')}
                />
            </div>

            {/* Datos personales (ficha de ingreso digital, mig 108) — mismos controles que la
                solicitud de terreno. Teléfono ya está arriba, por eso incluirTelefono=false. */}
            <div className="h-px bg-white/5 my-1" />
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Datos personales</p>
            <DatosPersonalesFields register={register} errors={errors} control={control} incluirTelefono={false} practicante={practicante} />

            <div className="py-1">
                <label className="flex items-start gap-3 cursor-pointer rounded-xl border border-amber-300 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3">
                    <div className="pt-0.5">
                        <input
                            type="checkbox"
                            id="es_prueba"
                            {...register('es_prueba')}
                            className="h-5 w-5 rounded border-amber-400 text-amber-600 focus:ring-amber-500 cursor-pointer"
                        />
                    </div>
                    <div className="flex flex-col">
                        <span className="text-sm font-semibold text-amber-900 dark:text-amber-300">
                            🧪 Trabajador de prueba (aislar)
                        </span>
                        <span className="text-xs text-amber-800/80 dark:text-amber-400/80 mt-0.5">
                            Si está marcado, este trabajador queda EXCLUIDO de reportes, dashboard, KPIs, asistencia y
                            Gestiones. Solo visible en administración para revertirlo. Úsalo para datos de prueba.
                        </span>
                    </div>
                </label>
            </div>

            {/* Botón Guardar vive en el headerAction del Modal (al lado de la X).
                Usa form="worker-form" para disparar este submit desde fuera. */}
        </form >
    );
};
