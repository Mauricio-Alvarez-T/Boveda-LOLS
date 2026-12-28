import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Pencil, FileText, Calendar, Building2, Briefcase, MapPin, Clock, Loader2, Phone, Mail, Download, ArrowLeft, FilePlus, Save, Eye, CalendarCheck, CalendarOff, AlertTriangle, IdCard, FolderOpen, BarChart3, GraduationCap } from 'lucide-react';
import { toast } from 'sonner';
import api from '../../services/api';
import { fmtFecha } from '../../utils/format';
import { DesvinculacionInfo } from './DesvinculacionInfo';
import { etiquetaBaja, type UltimaDesvinculacion } from './desvinculacionSchema';
import { esCargoPracticante } from '../../utils/fechaNacimiento';
import { listarDatosPersonales } from '../consultas/solicitudIngresoSchema';
import { IconButton } from '../ui/IconButton';
import { Chip } from '../ui/Chip';
import { Cargando, Skeleton } from '../ui/Skeleton';
import { cn } from '../../utils/cn';
import { PestanasElasticas } from '../ui/PestanasElasticas';
import { WorkerCalendarModal } from '../attendance/WorkerCalendarModal';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { WorkerForm } from './WorkerForm';
import { DocumentUploader } from '../documents/DocumentUploader';
import { DocumentList } from '../documents/DocumentList';
import { DocumentosGeneradosList } from '../documents/DocumentosGeneradosList';
import { contarObligatorios, docsSubidos, faltanDatosContrato } from '../documents/documentosLaborales';
import { DATOS_PERSONALES_LABELS } from '../consultas/solicitudIngresoSchema';
import { descargarArchivo } from '../../utils/descargarArchivo';
import { antiguedad, porcentajeDocs, terminoContrato, type TerminoContrato } from './fichaTrabajador';
import { esDocDePeriodoAnterior, inicioDocsPeriodoActual, type PeriodoLaboral } from '../../utils/periodosLaborales';
import { useAuth } from '../../context/AuthContext';
import { SeccionVacaciones } from '../vacaciones/SeccionVacaciones';
import { useArrastreHoja } from '../../hooks/useArrastreHoja';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useAtrasDelTelefono } from '../../hooks/useAtrasDelTelefono';
import { CabeceraPagina } from '../ui/PaginaMovil';
import { ENTRADA_PAGINA } from '../../utils/movimiento';
import type { Trabajador, EstadoAsistencia } from '../../types/entities';

/** Color del aviso bajo la fecha de término: rojo vencido, ámbar en 30 días o menos, gris si falta. */
const TONO_TERMINO: Record<TerminoContrato['estado'], string> = {
    vencido: 'text-red-600 dark:text-red-400',
    por_vencer: 'text-amber-600 dark:text-amber-400',
    vigente: 'text-muted-foreground',
};

interface WorkerData {
    id: number;
    rut: string;
    nombres: string;
    apellido_paterno: string;
    apellido_materno: string | null;
    empresa_id: number | null;
    obra_id: number | null;
    cargo_id: number | null;
    empresa_nombre: string | null;
    obra_nombre: string | null;
    cargo_nombre: string | null;
    email: string | null;
    telefono: string | null;
    fecha_ingreso: string | null;
    /** Fin del contrato a plazo fijo (mig 138); null = indefinido o sin dato. */
    fecha_termino_contrato?: string | null;
    fecha_desvinculacion: string | null;
    categoria_reporte: string;
    activo: boolean;
    // Datos personales (ficha de ingreso digital, mig 108) — opcionales, solo lectura acá.
    fecha_nacimiento?: string | null;
    estado_civil?: string | null;
    direccion?: string | null;
    comuna?: string | null;
    afp?: string | null;
    salud?: string | null;
    nacionalidad?: string | null;
    cargas_familiares?: number | null;
    talla_calzado?: number | null;
    talla_pantalon?: number | null;
    talla_polera?: string | null;
    cuenta_rut?: boolean | null;
    banco?: string | null;
    tipo_cuenta?: string | null;
    numero_cuenta?: string | null;
}

/** GET /trabajadores/:id/resumen — stats de contrato/asistencia para la ficha. */
interface ResumenData {
    fecha_ingreso: string | null;
    fecha_desvinculacion: string | null;
    activo: boolean;
    dias_trabajados: number;
    faltas: number;
    dias_presente: number;
    dias_vacaciones: number;
    dias_licencia: number;
    dias_registrados: number;
    /** Reingreso (mig 152): los campos de arriba son del PERÍODO ACTUAL; `total` suma todos los períodos. */
    total?: { dias_trabajados: number; faltas: number; dias_vacaciones: number; dias_licencia: number };
    /** Períodos laborales anteriores (cerrados por un reingreso), sin detalle interno. */
    periodos_laborales?: PeriodoLaboral[];
    /** Última desvinculación (resumida, sin detalle) — solo viene si el trabajador está inactivo (mig 112). */
    ultima_desvinculacion?: UltimaDesvinculacion | null;
}

interface DocInfo {
    id?: number;
    tipo_nombre: string;
    nombre_archivo: string;
    fecha_vencimiento: string | null;
    fecha_subida?: string | null;
    fecha_generacion?: string | null;
    activo?: boolean;
    // Mig 110 (plan Gestiones B2): los generados van en su propia lista; los restringidos se bajan por /documentos-laborales.
    origen?: 'subido' | 'generado';
    restringido?: boolean | number;
    tipo_obligatorio?: boolean | number | null;
    tipo_documento_id?: number;
}

interface WorkerQuickViewProps {
    workerId: number | null;
    onClose: () => void;
    onEditWorker?: (id: number) => void;
    onViewDocuments?: (id: number) => void;
    onViewAttendance?: (id: number) => void;
    onUpdate?: () => void;
    /**
     * Abre Gestiones → Análisis → «Por trabajador» de esta persona. El botón «Métricas» aparece solo si se pasa y
     * el usuario tiene `trabajadores.analisis.ver`.
     */
    onVerMetricas?: (id: number) => void;
}

/**
 * Ficha rápida del trabajador (rediseño 2026-09-15). Antes era un scroll único de ~8 bloques con las
 * acciones al final: había que bajar toda la ficha para llegar a "Editar". Ahora:
 *  - Cabecera fija con la identidad (avatar, nombre, RUT, estado) y la línea cargo · empresa · obra.
 *  - Acciones arriba y siempre visibles (Editar / Asistencia).
 *  - Tres pestañas: Resumen (contrato, antigüedad, asistencia, contacto), Documentos (completitud,
 *    subidos y los generados por Bóveda) y Datos (ficha personal + lo que le falta al contrato).
 * La lógica de carga, permisos y modales no cambia.
 */
const WorkerQuickView: React.FC<WorkerQuickViewProps> = ({
    workerId, onClose, onEditWorker, onViewDocuments, onViewAttendance, onUpdate, onVerMetricas
}) => {
    const arrastre = useArrastreHoja();
    const [worker, setWorker] = useState<WorkerData | null>(null);
    const [resumen, setResumen] = useState<ResumenData | null>(null);
    const [docs, setDocs] = useState<DocInfo[]>([]);
    const [totalRequired, setTotalRequired] = useState(0);
    const [loading, setLoading] = useState(false);
    const [showCalendar, setShowCalendar] = useState(false);
    const [estados, setEstados] = useState<EstadoAsistencia[]>([]);
    const [modalType, setModalType] = useState<'form' | 'docs' | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const [viewingDocId, setViewingDocId] = useState<number | null>(null);
    const [tab, setTab] = useState<'resumen' | 'documentos' | 'datos'>('resumen');
    // Trabajador cuya pestaña ya se fijó: recargar (emitir un kit, actualizar la Solicitud…) no la cambia.
    const tabDeTrabajador = useRef<number | null>(null);
    const [isMobile, setIsMobile] = useState(() =>
        typeof window !== 'undefined' ? window.innerWidth < 1024 : false
    );
    const { hasPermission } = useAuth();

    useEffect(() => {
        const check = () => setIsMobile(window.innerWidth < 1024);
        check();
        window.addEventListener('resize', check);
        return () => window.removeEventListener('resize', check);
    }, []);

    /**
     * Abre un documento del trabajador: PDF, imagen y TXT en una pestaña; Word y el resto se guardan
     * con su nombre (`modoApertura` decide). Un tipo restringido (contrato/finiquito/anexo, mig 110)
     * va por /documentos-laborales, que exige documentos.laborales.descargar y muestra el 403 con el
     * nombre del permiso que falta.
     */
    const handleViewDoc = async (doc: any) => {
        if (!doc?.id) return;
        setViewingDocId(doc.id);
        const url = doc.restringido ? `/documentos-laborales/${doc.id}/download` : `/documentos/download/${doc.id}`;
        try {
            await descargarArchivo(api, url, { nombre: doc.nombre_archivo, fallbackError: 'No se pudo abrir el documento' });
        } finally {
            setViewingDocId(null);
        }
    };

    useEffect(() => {
        if (!workerId) { tabDeTrabajador.current = null; return; }   // al cerrar: reabrir al mismo vuelve a «Resumen»
        // ... (rest of search/data logic remains identical)

        setLoading(true);
        setWorker(null);
        setDocs([]);
        setResumen(null);
        // Cada trabajador abre en su resumen; una recarga del MISMO (refreshKey) deja la pestaña donde estaba,
        // si no, al actualizar la Solicitud o emitir un kit la ficha saltaba a «Resumen» (2026-12-15).
        if (tabDeTrabajador.current !== workerId) {
            tabDeTrabajador.current = workerId;
            setTab('resumen');
        }

        const p1 = api.get(`/trabajadores/${workerId}`)
            .then(res => {
                const d = (res.data as any).data || res.data;
                setWorker(d);
            })
            .catch(() => { });

        const p2 = api.get(`/documentos/trabajador/${workerId}`)
            .then(res => {
                const d = (res.data as any).data || res.data;
                setDocs(Array.isArray(d) ? d : []);
            })
            .catch(() => { });

        const p3 = api.get('/documentos/tipos')
            .then(res => {
                const tipos = (res.data as any).data || res.data;
                if (Array.isArray(tipos)) {
                    setTotalRequired(tipos.filter((t: any) => t.obligatorio && t.activo).length);
                }
            })
            .catch(() => { });

        // Fetch estados for the calendar modal
        const p4 = api.get('/asistencias/estados')
            .then(res => {
                const d = (res.data as any).data || res.data;
                if (Array.isArray(d)) setEstados(d);
            })
            .catch(() => { });

        // Ficha-resumen: contrato + stats de asistencia (días trabajados, faltas…).
        const p5 = api.get(`/trabajadores/${workerId}/resumen`)
            .then(res => {
                const d = (res.data as any).data || res.data;
                if (d && typeof d === 'object') setResumen(d as ResumenData);
            })
            .catch(() => { });

        Promise.all([p1, p2, p3, p4, p5]).finally(() => setLoading(false));
    }, [workerId, refreshKey]);

    const isOpen = workerId !== null;

    // En el teléfono (< 768 px) la ficha es página completa, como «Nueva solicitud»: era una hoja que en el iPhone se
    // cerraba con un gesto y se llevaba lo abierto encima (dueño 2026-12-17, docs/MAPA_VENTANAS_MOVIL.md). Entre 768 y
    // 1023 px sigue la hoja; desde 1024, el panel a la derecha.
    const comoPagina = useMediaQuery('(max-width: 767px)');
    const hoja = isMobile && !comoPagina;
    // Atrás del teléfono. Con el calendario, Editar o Documentos encima, el Atrás es de esas (son páginas también).
    useAtrasDelTelefono(isOpen && comoPagina, () => {
        onClose();
        return false;
    });
    const movimiento = comoPagina ? ENTRADA_PAGINA : {
        initial: isMobile ? { y: '100%', x: 0 } : { x: '100%', y: 0 },
        animate: { x: 0, y: 0 },
        exit: isMobile ? { y: '100%', x: 0 } : { x: '100%', y: 0 },
        transition: { type: 'spring' as const, damping: 25, stiffness: 200 },
    };

    // Solo tipos OBLIGATORIOS distintos: el kit generado (obligatorio=0) no infla la completitud (B2).
    const completedDocs = contarObligatorios(docs);
    const subidos = docsSubidos(docs);
    // Datos que el contrato imprime y la ficha no tiene: hoy los campos vacíos simplemente no se
    // muestran, así que nada distingue una ficha completa de una vacía (plan Gestiones B2b).
    const faltanContrato = worker && worker.activo !== false && hasPermission('trabajadores.editar')
        ? faltanDatosContrato(worker) : [];
    const docPct = porcentajeDocs(completedDocs, totalRequired);
    const initials = worker ? `${(worker.apellido_paterno || '')[0]}${worker.nombres[0]}` : '';
    // Solo los datos personales que existen (el teléfono ya se muestra en Contacto).
    const datosPersonales = listarDatosPersonales(worker).filter(d => d.key !== 'telefono');
    const practicante = esCargoPracticante(worker?.cargo_nombre);
    const anios = worker ? antiguedad(worker.fecha_ingreso, worker.activo ? null : worker.fecha_desvinculacion) : null;
    // Término del contrato a plazo fijo (mig 138): solo mientras está activo; la baja real manda sobre él.
    const termino = worker?.activo && !worker.fecha_desvinculacion ? terminoContrato(worker.fecha_termino_contrato) : null;
    // Reingreso (mig 152): períodos anteriores. Los documentos de antes del último reingreso no son del
    // contrato en curso → se muestran atenuados (fondo gris, texto apagado) con el rótulo «Período anterior».
    const periodosAnteriores = resumen?.periodos_laborales ?? [];
    const inicioDocsActual = inicioDocsPeriodoActual(periodosAnteriores);

    // El número de cada pestaña cuenta lo que FALTA, no lo que hay: «Documentos 7» se leía como
    // «tiene 7» (caso real: un trabajador sin ningún documento). El globito lleva ícono de alerta y
    // esta frase (title + lector de pantalla) para que no se confunda con un contador.
    const faltanDocs = totalRequired > 0 && docPct < 100 ? Math.max(totalRequired - completedDocs, 0) : 0;
    const TABS = [
        { id: 'resumen' as const, label: 'Resumen' },
        {
            id: 'documentos' as const, label: 'Documentos', badge: faltanDocs,
            pendiente: `Faltan ${faltanDocs} documento${faltanDocs === 1 ? '' : 's'} obligatorio${faltanDocs === 1 ? '' : 's'}`,
        },
        {
            id: 'datos' as const, label: 'Datos', badge: faltanContrato.length,
            pendiente: `Faltan ${faltanContrato.length} dato${faltanContrato.length === 1 ? '' : 's'} para el contrato`,
        },
    ];

    /** Dato con rótulo pequeño arriba y valor abajo (sin caja: la caja es la sección). */
    const dato = (label: string, valor: React.ReactNode, icon?: React.ReactNode) => (
        <div className="min-w-0">
            <p className="flex items-center gap-1 text-micro font-bold uppercase tracking-wide text-muted-foreground">{icon}{label}</p>
            <p className="mt-0.5 text-sm font-semibold text-brand-dark break-words">{valor}</p>
        </div>
    );

    const ficha = (
            <AnimatePresence>
                {isOpen && (
                    <>
                        {/* Backdrop (la página completa no lleva: tapa todo) */}
                        {!comoPagina && (
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[60]"
                                onClick={onClose}
                            />
                        )}

                        {/* Panel */}
                        <motion.div
                            {...(comoPagina ? { role: 'dialog', 'aria-modal': true, 'aria-label': 'Ficha del trabajador' } : {})}
                            drag={hoja ? "y" : false}
                            dragListener={false}
                            dragControls={arrastre.controls}
                            dragConstraints={{ top: 0 }}
                            dragElastic={0.1}
                            onDragEnd={(_, info) => {
                                if (hoja && (info.offset.y > 150 || info.velocity.y > 500)) {
                                    onClose();
                                }
                            }}
                            {...movimiento}
                            className={cn(
                                "fixed bg-card flex flex-col",
                                comoPagina
                                    ? "inset-0 z-[1000]"
                                    : isMobile
                                        ? "z-[61] shadow-2xl bottom-0 left-0 right-0 w-full max-h-[92dvh] rounded-t-[32px]"
                                        : "z-[61] shadow-2xl inset-y-0 right-0 w-[440px] xl:w-[500px] rounded-l-3xl"
                            )}
                        >
                            {/* Página completa: «← Volver» arriba, como «Nueva solicitud». Ningún gesto la cierra. */}
                            {comoPagina && <CabeceraPagina onVolver={onClose} titulo="Ficha del trabajador" />}

                            {/* Barrita + cabecera: lo único que arrastra la hoja en el celular (useArrastreHoja); tocarla no cierra. */}
                            {hoja && (
                                <div className="pt-3 pb-1 flex justify-center shrink-0 touch-none" onPointerDown={arrastre.empezar} aria-hidden="true">
                                    <div className="w-12 h-1.5 rounded-full bg-muted mb-1" />
                                </div>
                            )}

                            {loading ? (
                                // Silueta de la ficha: misma cabecera (identidad, acciones, pestañas en «Resumen») y las
                                // secciones del resumen con sus títulos de verdad. Cerrar sigue disponible.
                                <div className="flex min-h-0 flex-1 flex-col">
                                    <div className={cn('shrink-0 border-b border-border px-5 pt-4', hoja && 'rounded-t-[32px] pt-2 touch-none')} onPointerDown={hoja ? arrastre.empezar : undefined}>
                                        <div className="flex items-start gap-3">
                                            <Skeleton className="h-12 w-12 shrink-0 rounded-2xl" />
                                            <div className="min-w-0 flex-1 space-y-2 pt-0.5" aria-hidden="true">
                                                <Skeleton className="h-6 w-56 max-w-full" />
                                                <Skeleton className="h-3 w-24" />
                                            </div>
                                            {!comoPagina && (
                                                <IconButton
                                                    variant="ghost"
                                                    aria-label="Cerrar ficha"
                                                    onClick={onClose}
                                                    className="-mr-1 -mt-1 shrink-0"
                                                    icon={<X className="h-5 w-5" />}
                                                />
                                            )}
                                        </div>
                                        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground" aria-hidden="true">
                                            {[Briefcase, MapPin, Building2].map((Icono, i) => (
                                                <span key={i} className="flex items-center gap-1.5"><Icono className="h-3.5 w-3.5 shrink-0" /><Skeleton className="h-3 w-20" /></span>
                                            ))}
                                        </div>
                                        {/* Los botones de verdad, desactivados: su texto no depende de datos. */}
                                        <div className="mt-3 flex gap-2" aria-hidden="true">
                                            <Button size="sm" variant="glass" className="flex-1" leftIcon={<Pencil className="h-4 w-4" />} disabled tabIndex={-1}>Editar</Button>
                                            <Button size="sm" variant="glass" className="flex-1" leftIcon={<Calendar className="h-4 w-4" />} disabled tabIndex={-1}>Asistencia</Button>
                                        </div>
                                        {/* Pestañas dibujadas quietas: la ficha siempre abre en «Resumen». */}
                                        <div className="mt-3 flex gap-1 rounded-2xl bg-muted p-1" aria-hidden="true">
                                            {TABS.map(t => (
                                                <span key={t.id} className={cn('flex h-9 flex-1 items-center justify-center rounded-xl text-section font-semibold',
                                                    t.id === 'resumen' ? 'bg-brand-primary text-white' : 'text-muted-foreground')}>{t.label}</span>
                                            ))}
                                        </div>
                                    </div>
                                    {/* La región que anuncia la carga va aquí y no en toda la ficha: así «Cerrar» queda fuera de ella. */}
                                    <Cargando que="la ficha del trabajador" className="flex-1 space-y-4 overflow-hidden p-5">
                                        <section className="rounded-2xl border border-border bg-background p-4" aria-hidden="true">
                                            <p className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">Contrato</p>
                                            <div className="mt-2.5 grid grid-cols-2 gap-3">
                                                {['Inicio', 'Término', 'Antigüedad'].map(l => (
                                                    <div key={l} className="min-w-0">
                                                        <p className="text-micro font-bold uppercase tracking-wide text-muted-foreground">{l}</p>
                                                        <Skeleton className="mt-1.5 h-3.5 w-24 max-w-full" />
                                                    </div>
                                                ))}
                                            </div>
                                        </section>
                                        <section className="rounded-2xl border border-border bg-background p-4" aria-hidden="true">
                                            <p className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">Asistencia registrada</p>
                                            <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-3">
                                                {['Días trabajados', 'Faltas'].map(l => (
                                                    <div key={l}>
                                                        <Skeleton className="h-6 w-12" />
                                                        <p className="mt-1 text-micro font-bold uppercase tracking-wide text-muted-foreground">{l}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        </section>
                                    </Cargando>
                                </div>
                            ) : worker ? (<>
                                {/* ── Cabecera fija: identidad + acciones + pestañas ── */}
                                <div className={cn('shrink-0 border-b border-border px-5 pt-4', hoja && 'rounded-t-[32px] pt-2 touch-none')} onPointerDown={hoja ? arrastre.empezar : undefined}>
                                    <div className="flex items-start gap-3">
                                        <div className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-lg font-bold',
                                            worker.activo ? 'bg-brand-primary text-white' : 'bg-muted text-muted-foreground')}>
                                            {initials}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <h2 className="text-title-sm font-bold text-brand-dark leading-tight">
                                                {worker.apellido_paterno} {worker.apellido_materno || ''} {worker.nombres}
                                            </h2>
                                            <p className="text-caption text-muted-foreground tabular-nums">{worker.rut}</p>
                                        </div>
                                        {!comoPagina && (
                                            <IconButton
                                                variant="ghost"
                                                aria-label="Cerrar ficha"
                                                onClick={onClose}
                                                className="-mr-1 -mt-1 shrink-0"
                                                icon={<X className="h-5 w-5" />}
                                            />
                                        )}
                                    </div>

                                    {(practicante || !worker.activo) && (
                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                            {practicante && <Chip tone="info" icon={<GraduationCap className="h-3 w-3" />} label="Practicante" />}
                                            {!worker.activo && <Chip tone={practicante ? 'neutral' : 'danger'} icon={<CalendarOff className="h-3 w-3" />}
                                                label={`${etiquetaBaja(practicante)}${worker.fecha_desvinculacion ? ` · ${fmtFecha(worker.fecha_desvinculacion)}` : ''}`} />}
                                        </div>
                                    )}

                                    <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted-foreground">
                                        <span className="flex items-center gap-1.5 min-w-0"><Briefcase className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{worker.cargo_nombre || 'Sin cargo'}</span></span>
                                        <span className="flex items-center gap-1.5 min-w-0"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{worker.obra_nombre || 'Sin obra'}</span></span>
                                        <span className="flex items-center gap-1.5 min-w-0"><Building2 className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{worker.empresa_nombre || 'Sin empresa'}</span></span>
                                    </p>

                                    {/* Acciones arriba: antes estaban al final de todo el scroll. */}
                                    <div className="mt-3 flex gap-2">
                                        <Button size="sm" variant="glass" className="flex-1" leftIcon={<Pencil className="h-4 w-4" />}
                                            disabled={!hasPermission('trabajadores.editar')}
                                            onClick={() => { if (onEditWorker) onEditWorker(worker.id); else setModalType('form'); }}>
                                            Editar
                                        </Button>
                                        <Button size="sm" variant="glass" className="flex-1" leftIcon={<Calendar className="h-4 w-4" />}
                                            onClick={() => setShowCalendar(true)}>
                                            Asistencia
                                        </Button>
                                        {onVerMetricas && hasPermission('trabajadores.analisis.ver') && (
                                            <Button size="sm" variant="glass" className="flex-1" leftIcon={<BarChart3 className="h-4 w-4" />}
                                                title="Todas sus métricas en Gestiones → Análisis" onClick={() => onVerMetricas(worker.id)}>
                                                Métricas
                                            </Button>
                                        )}
                                    </div>

                                    <div className="mt-3 flex rounded-2xl bg-muted p-1">
                                        <PestanasElasticas
                                            opciones={TABS.map(t => ({ ...t, key: t.id }))}
                                            activa={tab}
                                            onCambiar={setTab}
                                            aria-label="Secciones de la ficha"
                                            claseFila="gap-1 w-full"
                                            claseOpcion="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl text-section font-semibold"
                                            claseInactiva="text-muted-foreground hover:text-brand-dark"
                                            render={(t, sobreIndicador) => (
                                                <>
                                                    {t.label}
                                                    {!!t.badge && t.badge > 0 && (
                                                        <span
                                                            title={t.pendiente}
                                                            className={cn('flex h-4 min-w-4 px-1 gap-0.5 items-center justify-center rounded-full text-micro font-bold tabular-nums',
                                                                sobreIndicador ? 'bg-white text-amber-700' : 'bg-warning text-warning-foreground')}
                                                        >
                                                            <AlertTriangle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                                            <span aria-hidden="true">{t.badge}</span>
                                                            <span className="sr-only">{t.pendiente}</span>
                                                        </span>
                                                    )}
                                                </>
                                            )}
                                        />
                                    </div>
                                </div>

                                {/* ── Contenido ── */}
                                <div className={cn('flex-1 overflow-y-auto custom-scrollbar p-5 space-y-4', comoPagina && 'overscroll-contain pb-[max(1.25rem,env(safe-area-inset-bottom))]')}>
                                    {tab === 'resumen' && (<>
                                        <section className="rounded-2xl border border-border bg-background p-4">
                                            <p className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">Contrato</p>
                                            <div className="mt-2.5 grid grid-cols-2 gap-3">
                                                {dato('Inicio', worker.fecha_ingreso ? fmtFecha(worker.fecha_ingreso) : '—', <CalendarCheck className="h-3 w-3 text-brand-primary" />)}
                                                {dato('Término', worker.fecha_desvinculacion ? fmtFecha(worker.fecha_desvinculacion) : !worker.activo ? '—' : termino ? (
                                                    <>
                                                        {fmtFecha(termino.fecha)}
                                                        <span className={cn('block text-xs font-medium', TONO_TERMINO[termino.estado])}>{termino.aviso}</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        Vigente
                                                        <span className="block text-xs font-medium text-muted-foreground">sin fecha de término</span>
                                                    </>
                                                ), <CalendarOff className="h-3 w-3 text-muted-foreground" />)}
                                                {anios && dato('Antigüedad', (
                                                    <span className={cn(anios.porCumplir10Meses && worker.activo && 'text-amber-600 dark:text-amber-400')}>
                                                        {anios.texto}{anios.porCumplir10Meses && worker.activo ? ' · renovación cerca' : ''}
                                                    </span>
                                                ), <Clock className="h-3 w-3 text-muted-foreground" />)}
                                            </div>
                                        </section>

                                        {/* Desvinculación (mig 112): causal, fecha, marca — solo con trabajadores.ver */}
                                        {!worker.activo && resumen?.ultima_desvinculacion && hasPermission('trabajadores.ver') && (
                                            <DesvinculacionInfo ultima={resumen.ultima_desvinculacion} />
                                        )}

                                        {resumen && (
                                            <section className="rounded-2xl border border-border bg-background p-4">
                                                <p className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">
                                                    {periodosAnteriores.length ? 'Asistencia de este período' : 'Asistencia registrada'}
                                                </p>
                                                <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-3">
                                                    <div>
                                                        <p className="text-title-sm font-bold tabular-nums leading-none text-brand-dark">{resumen.dias_trabajados}</p>
                                                        <p className="mt-1 text-micro font-bold uppercase tracking-wide text-muted-foreground">Días trabajados</p>
                                                    </div>
                                                    <div>
                                                        <p className={cn('text-title-sm font-bold tabular-nums leading-none', resumen.faltas > 0 ? 'text-red-600 dark:text-red-400' : 'text-brand-dark')}>{resumen.faltas}</p>
                                                        <p className="mt-1 text-micro font-bold uppercase tracking-wide text-muted-foreground">Faltas</p>
                                                    </div>
                                                    {resumen.dias_vacaciones > 0 && dato('Vacaciones', `${resumen.dias_vacaciones} días corridos`)}
                                                    {resumen.dias_licencia > 0 && dato('Licencia médica', `${resumen.dias_licencia} días`)}
                                                </div>
                                                {periodosAnteriores.length > 0 && resumen.total && (
                                                    <p className="mt-3 border-t border-border pt-2.5 text-caption text-muted-foreground">
                                                        Total histórico: {resumen.total.dias_trabajados} días trabajados y {resumen.total.faltas} faltas en {periodosAnteriores.length + 1} períodos.
                                                    </p>
                                                )}
                                            </section>
                                        )}

                                        {/* Saldo de vacaciones (mig 164): se carga solo; no aparece sin permiso. */}
                                        <SeccionVacaciones trabajadorId={worker.id} version={refreshKey} />

                                        {/* Reingreso (mig 152): períodos laborales anteriores, del más reciente al más antiguo. */}
                                        {periodosAnteriores.length > 0 && (
                                            <section className="rounded-2xl border border-border bg-background p-4">
                                                <p className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">Historial laboral</p>
                                                <ul className="mt-2 space-y-2">
                                                    {[...periodosAnteriores].reverse().map((p, i) => (
                                                        <li key={`${p.desde}-${p.hasta}-${i}`} className="text-sm">
                                                            <p className="font-medium text-brand-dark">
                                                                {p.desde ? fmtFecha(p.desde) : '¿?'} → {p.hasta ? fmtFecha(p.hasta) : '—'}
                                                            </p>
                                                            <p className="text-caption text-muted-foreground">
                                                                {[p.empresa_nombre, p.cargo_nombre, p.causal_nombre].filter(Boolean).join(' · ') || 'Período anterior'}
                                                            </p>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </section>
                                        )}

                                        {(worker.telefono || worker.email) && (
                                            <section className="rounded-2xl border border-border bg-background p-4">
                                                <p className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">Contacto</p>
                                                <div className="mt-2 flex flex-col gap-1">
                                                    {worker.telefono && (
                                                        <a href={`tel:${worker.telefono}`} className="flex items-center gap-2.5 rounded-xl px-2 py-2 text-sm text-brand-dark hover:bg-muted transition-colors">
                                                            <Phone className="h-4 w-4 shrink-0 text-brand-primary" />{worker.telefono}
                                                        </a>
                                                    )}
                                                    {worker.email && (
                                                        <a href={`mailto:${worker.email}`} className="flex items-center gap-2.5 rounded-xl px-2 py-2 text-sm text-brand-dark hover:bg-muted transition-colors">
                                                            <Mail className="h-4 w-4 shrink-0 text-brand-primary" /><span className="truncate">{worker.email}</span>
                                                        </a>
                                                    )}
                                                </div>
                                            </section>
                                        )}
                                    </>)}

                                    {tab === 'documentos' && (<>
                                        <section className="rounded-2xl border border-border bg-background p-4">
                                            <div className="flex items-center justify-between gap-3">
                                                <p className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">Documentación obligatoria</p>
                                                <span className={cn('text-sm font-bold tabular-nums',
                                                    docPct === 100 ? 'text-brand-primary' : docPct > 50 ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400')}>
                                                    {completedDocs}/{totalRequired}
                                                </span>
                                            </div>
                                            <div className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden">
                                                <motion.div
                                                    initial={{ width: 0 }}
                                                    animate={{ width: `${docPct}%` }}
                                                    transition={{ duration: 0.6, ease: 'easeOut' }}
                                                    className={cn('h-full rounded-full', docPct === 100 ? 'bg-brand-primary' : docPct > 50 ? 'bg-amber-500' : 'bg-red-500')}
                                                />
                                            </div>
                                            <div className="mt-2.5 flex items-center justify-between gap-3">
                                                <p className="text-caption text-muted-foreground">
                                                    {docPct >= 100 ? 'Documentación completa' : `Faltan ${Math.max(totalRequired - completedDocs, 0)} documento${totalRequired - completedDocs === 1 ? '' : 's'}`}
                                                </p>
                                                <Button size="sm" variant="ghost" leftIcon={<FolderOpen className="h-4 w-4" />}
                                                    onClick={() => { if (onViewDocuments) onViewDocuments(worker.id); else setModalType('docs'); }}>
                                                    Abrir bóveda
                                                </Button>
                                            </div>
                                        </section>

                                        {subidos.length > 0 && (
                                            <section>
                                                <p className="mb-2 flex items-center gap-2 text-caption font-semibold uppercase tracking-wider text-muted-foreground">
                                                    <FileText className="h-3.5 w-3.5" /> Documentos subidos
                                                </p>
                                                <div className="space-y-1.5">
                                                    {subidos.slice(0, 5).map((doc: any, i: number) => {
                                                        const anterior = esDocDePeriodoAnterior(doc, inicioDocsActual);
                                                        return (
                                                        <div key={i}
                                                            onClick={() => handleViewDoc(doc)}
                                                            className={cn('flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5 hover:border-brand-primary/30 transition-colors cursor-pointer',
                                                                anterior ? 'bg-muted' : 'bg-card')}
                                                            title="Ver documento">
                                                            <div className="min-w-0 flex-1">
                                                                <p className={cn('text-section font-semibold truncate', anterior ? 'text-muted-foreground' : 'text-brand-dark')}>{doc.tipo_nombre || doc.nombre_archivo}</p>
                                                                {anterior && (
                                                                    <p className="mt-0.5 text-caption font-medium text-muted-foreground">Período anterior</p>
                                                                )}
                                                                {doc.fecha_vencimiento && (
                                                                    <p className="mt-0.5 flex items-center gap-1 text-caption text-muted-foreground">
                                                                        <Clock className="h-3 w-3" />
                                                                        Vence: {new Date(doc.fecha_vencimiento).toLocaleDateString('es-CL')}
                                                                    </p>
                                                                )}
                                                            </div>
                                                            <IconButton size="sm" aria-label="Ver documento"
                                                                disabled={viewingDocId === doc.id}
                                                                onClick={(e) => { e.stopPropagation(); handleViewDoc(doc); }}
                                                                className="hover:bg-brand-primary/10 hover:text-brand-primary shrink-0"
                                                                icon={viewingDocId === doc.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />} />
                                                        </div>
                                                        );
                                                    })}
                                                    {subidos.length > 5 && (
                                                        <Button variant="ghost" size="sm" className="w-full text-muted-foreground"
                                                            onClick={() => { if (onViewDocuments) onViewDocuments(worker.id); else setModalType('docs'); }}>
                                                            Ver los {subidos.length - 5} restantes
                                                        </Button>
                                                    )}
                                                </div>
                                            </section>
                                        )}

                                        {/* ── Documentos generados por Bóveda (plan Gestiones B2) ── */}
                                        {hasPermission('documentos.ver') && (
                                            <DocumentosGeneradosList
                                                trabajadorId={worker.id}
                                                worker={worker}
                                                refreshKey={refreshKey}
                                                onCambio={() => setRefreshKey(prev => prev + 1)}
                                                // undefined mientras el resumen carga: el modal de finiquito lo pide él mismo si hace falta.
                                                ultimaDesvinculacion={resumen ? (resumen.ultima_desvinculacion ?? null) : undefined}
                                                inicioPeriodoActual={inicioDocsActual}
                                            />
                                        )}
                                    </>)}

                                    {tab === 'datos' && (<>
                                        {faltanContrato.length > 0 && (
                                            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-caption text-amber-800 dark:border-amber-800/60 dark:bg-amber-500/10 dark:text-amber-300">
                                                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                                                <span>
                                                    <span className="font-bold">Faltan datos que el contrato necesita:</span>{' '}
                                                    {faltanContrato.map(c => DATOS_PERSONALES_LABELS[c]).join(', ')}. Complétalos en Editar, o al emitir el kit de ingreso.
                                                </span>
                                            </div>
                                        )}
                                        {datosPersonales.length > 0 ? (
                                            <section className="rounded-2xl border border-border bg-background p-4">
                                                <p className="flex items-center gap-1.5 text-caption font-semibold uppercase tracking-wider text-muted-foreground">
                                                    <IdCard className="h-3.5 w-3.5" /> Datos personales
                                                </p>
                                                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3">
                                                    {datosPersonales.map(d => (
                                                        <div key={d.key} className={cn('min-w-0', d.key === 'direccion' && 'col-span-2')}>
                                                            <dt className="text-micro font-bold uppercase tracking-wide text-muted-foreground">{d.label}</dt>
                                                            <dd className="mt-0.5 text-sm font-semibold text-brand-dark break-words">{d.value}</dd>
                                                        </div>
                                                    ))}
                                                </dl>
                                            </section>
                                        ) : faltanContrato.length === 0 && (
                                            <p className="py-8 text-center text-sm text-muted-foreground">
                                                Esta ficha no tiene datos personales cargados. Se completan en <b>Editar</b> o al aprobar la ficha de ingreso.
                                            </p>
                                        )}
                                    </>)}
                                </div>
                            </>) : null}
                        </motion.div>
                    </>
                )}
            </AnimatePresence>
    );

    return (
        <>
            {/* La página va al body, como los Modal: los que se abren encima después (Editar, Documentos) quedan arriba. */}
            {comoPagina ? createPortal(ficha, document.body) : ficha}

            {/* Calendar Modal */}
            <WorkerCalendarModal
                isOpen={showCalendar}
                onClose={() => setShowCalendar(false)}
                worker={worker as any}
                estados={estados}
                obraId={(worker as any)?.obra_id ?? undefined}
                onSuccess={() => {
                    setRefreshKey(prev => prev + 1);
                    if (onUpdate) onUpdate();
                }}
            />

            {/* Action Modal (Edit/Docs) */}
            <Modal
                isOpen={modalType !== null}
                onClose={() => {
                    setModalType(null);
                    setIsUploading(false);
                }}
                title={modalType === 'form' ? 'Editar trabajador' : 'Bóveda de documentos'}
                description={worker ? `${worker.apellido_paterno} ${worker.apellido_materno || ''} ${worker.nombres} · ${worker.rut}`.replace(/\s+/g, ' ') : undefined}
                icon={modalType === 'form' ? Pencil : FolderOpen}
                size={modalType === 'docs' ? 'dynamic' : 'md'}
                movil="pagina"
                headerAction={
                    modalType === 'form' ? (
                        <Button type="submit" form="worker-form" size="sm" leftIcon={<Save className="h-3.5 w-3.5" />}>
                            Guardar
                        </Button>
                    ) : undefined
                }
            >
                {modalType === 'form' && worker && (
                    <WorkerForm
                        initialData={worker as unknown as Trabajador}
                        onCancel={() => setModalType(null)}
                        onSuccess={() => {
                            setModalType(null);
                            onUpdate?.();
                            // Re-fetch data for the quick view itself
                            setRefreshKey(prev => prev + 1);
                        }}
                    />
                )}

                {modalType === 'docs' && worker && (
                    <div className="space-y-4">
                        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 rounded-2xl border border-border bg-background p-3 md:p-4">
                            <div className="hidden sm:block">
                                <p className="text-section font-semibold text-brand-dark">{worker.obra_nombre || 'Sin obra'} · {worker.cargo_nombre || 'Sin cargo'}</p>
                                <p className="text-caption text-muted-foreground">Sube y gestiona los archivos de este trabajador.</p>
                            </div>
                            <div className="flex gap-2 w-full sm:w-auto">
                                {!isUploading && (
                                    <Button
                                        size="sm"
                                        variant="glass"
                                        onClick={async () => {
                                            // El ZIP omite los laborales restringidos (mig 110): el helper avisa
                                            // cuántos quedaron fuera y muestra el mensaje del backend si falla.
                                            const nid = toast.loading('Generando ZIP...');
                                            const ok = await descargarArchivo(api, `/documentos/download-all/${worker.id}`, {
                                                nombre: `Documentos_${worker.apellido_paterno}_${worker.nombres}.zip`,
                                                modo: 'download',
                                                fallbackError: 'No se pudo descargar la documentación',
                                            });
                                            toast.dismiss(nid);
                                            if (ok) toast.success('Descarga iniciada');
                                        }}
                                        className="flex-1 sm:flex-initial"
                                        leftIcon={<Download className="h-4 w-4" />}
                                    >
                                        <span className="hidden sm:inline">Descargar todo (.zip)</span>
                                        <span className="sm:hidden">Descargar</span>
                                    </Button>
                                )}
                                <Button
                                    size="sm"
                                    variant={isUploading ? 'glass' : 'primary'}
                                    disabled={!hasPermission('documentos.subir') && !isUploading}
                                    onClick={() => setIsUploading(!isUploading)}
                                    leftIcon={isUploading ? <ArrowLeft className="h-4 w-4" /> : <FilePlus className="h-4 w-4" />}
                                    className="flex-1 sm:flex-initial"
                                    title={(!hasPermission('documentos.subir') && !isUploading) ? "No tienes permisos" : (isUploading ? "Volver a la lista" : "Subir Documento")}
                                >
                                    <span className="hidden sm:inline">{isUploading ? 'Volver a la lista' : 'Subir documento'}</span>
                                    <span className="sm:hidden">{isUploading ? 'Volver a la lista' : 'Subir'}</span>
                                </Button>
                            </div>
                        </div>

                        {isUploading ? (
                            <DocumentUploader
                                trabajadorId={worker.id}
                                onCancel={() => setIsUploading(false)}
                                onSuccess={() => {
                                    setIsUploading(false);
                                    onUpdate?.();
                                    // Refresh quick view document list
                                    setRefreshKey(prev => prev + 1);
                                }}
                            />
                        ) : (
                            <DocumentList trabajadorId={worker.id} />
                        )}
                    </div>
                )}
            </Modal>
        </>
    );
};

export default WorkerQuickView;
