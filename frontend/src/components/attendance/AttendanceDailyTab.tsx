import React, { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    CheckSquare, Users, CalendarDays, CalendarRange, ChevronDown,
    AlertTriangle, FileDown, Search, X, Save, Lock, ClipboardX, RotateCcw
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

import { Button } from '../ui/Button';
import { showConfirmToast } from '../../utils/toastUtils';
import { EmptyState } from '../ui/EmptyState';
import { TimeStepperInput } from '../ui/TimeStepperInput';
import { WorkerCalendarModal } from './WorkerCalendarModal';
import { TrasladoObraModal } from './TrasladoObraModal';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { WorkerForm } from '../workers/WorkerForm';
import WorkerLink from '../workers/WorkerLink';
import { EmpresaBadge } from './ui/EmpresaBadge';
import WorkerQuickView from '../workers/WorkerQuickView';

import { cn } from '../../utils/cn';
import { nombrePropio } from '../../utils/nombrePropio';
import { claseTextoSobreEstado, nombreEstado } from './chipEstado';
import { useObra } from '../../context/ObraContext';
import { flagOff } from '../../utils/flags';
import { useSetPageHeader } from '../../context/PageHeaderContext';
import { useAuth } from '../../context/AuthContext';
import { WorkerDocsContent } from './modals/WorkerDocsContent';
import { BorrarAsistenciaModal } from './modals/BorrarAsistenciaModal';
import { VacacionesMasivasModal } from './modals/VacacionesMasivasModal';
import { AvisoAsistenciaNoGuardada, type MotivoSinGuardar } from './modals/AvisoAsistenciaNoGuardada';
import { estadoBotonGuardar } from './listaGuardada';
import { barraGuardar } from './barraGuardar';
import { AVISO_CORREGIR, AVISO_LISTA_BLOQUEADA, AVISO_SIN_CAMBIOS, islaGuardar, listaBloqueada } from './islaGuardar';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { RecordatorioListaOlvidada } from './RecordatorioListaOlvidada';
import { AvisoObraEnPreparacion } from './AvisoObraEnPreparacion';
import { toast } from 'sonner';
import api from '../../services/api';

// Nuevos hooks y componentes modulares
import { useAttendanceData, useAttendanceActions, useAttendanceExport } from '../../hooks/attendance';
import { AttendanceHeaderActions, AttendanceSummaryRow, IslaGuardarMovil, SiluetaRegistroDiario, type AvisoIsla } from './ui';

import type { Trabajador, Asistencia } from '../../types/entities';
import { conDuracion } from '../../utils/avisos';
import { fueraDePeriodo, periodosDe, tituloFuera } from '../../utils/periodosLaborales';
import { diaCerradoPara, esDiaPasado, PERMISO_DIAS_DEL_MES, PERMISO_DIAS_PASADOS } from '../../utils/fechaChile';
import { fmtFechaBarras } from '../../utils/fechas';

const horaCorta = (iso: string): string => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
};

/**
 * Tab "Asistencia Diaria" — contiene toda la funcionalidad original de la
 * página Attendance.tsx antes del refactor a tabs (commit 03c1a7d). Sin
 * cambios funcionales: solo se relocó como sub-componente para permitir
 * la coexistencia con la pestaña "Actividades sugeridas".
 */
interface DailyTabProps {
    /** Si se pasa, muestra el ícono de Actividades sugeridas en la barra de búsqueda. */
    onGoActividades?: () => void;
    /**
     * En el celular la página va sin la barra de arriba (9A, Marcos 2026-12-15): la isla trae también los
     * avisos de la campana, y la lista llega hasta el borde. Sin esto (tutorial de la Ayuda) la barra
     * sigue ahí y la isla no los repite.
     */
    sinBarra?: boolean;
}

const AttendanceDailyTab: React.FC<DailyTabProps> = ({ onGoActividades, sinBarra = false }) => {
    const { selectedObra, obras, setSelectedObra } = useObra();
    // Picker propio de Asistencia: solo obras con participa_asistencia (mig 075).
    const obrasAsistencia = useMemo(() => obras.filter(o => !flagOff(o.participa_asistencia)), [obras]);
    const { hasPermission } = useAuth();
    const navigate = useNavigate();
    const canTakeGlobal = hasPermission('asistencia.tomar.global');
    // Gate financiero: HE es insumo de pago. Sin este permiso se ocultan los
    // 3 inputs de horas extra (compact lg, compact md, expanded detail).
    const verHorasExtra = hasPermission('asistencia.horas_extra.ver');

    // Hooks Segregados
    const attendanceData = useAttendanceData();
    const {
        date, setDate, navigateDate, loading, workers, filteredWorkers, availableEmpresas,
        attendance, updateAttendance, horariosObra, estados, feriadoActual,
        searchQuery, setSearchQuery, selectedEmpresaId, setSelectedEmpresaId,
        statusFilter, setStatusFilter, alertasFaltas, periodosMap,
        reportMonth, setReportMonth, reportYear, setReportYear, fetchAttendanceInfo,
        summary, contadores, isSaturday, isSunday, registrosGuardados, listaGuardada, hayCambios,
        retomada, setRetomada, descartarCambios, borradorGuardado, cambiados, cambioEnTelefonoAt,
    } = attendanceData;

    // Día cerrado (Marcos 2026-11-18): un día anterior a hoy (hora de Chile) lo marca o corrige RR.HH.
    // (`asistencia.dias_pasados`, cualquier día) y el jefe de obra dentro del mes en curso
    // (`asistencia.dias_pasados_mes`, confirmado por Daphne). Los demás lo ven, sin poder cambiarlo. El servidor lo
    // hace cumplir igual (middleware/diaCerrado.js).
    const diaPasado = esDiaPasado(date);
    const { cerrado: diaCerrado, motivo: motivoCierre } = diaCerradoPara(date, hasPermission);
    // El jefe de obra que puede marcar días del mes (no RR.HH.): se le dice hasta cuándo.
    const hastaFinDeMes = !hasPermission(PERMISO_DIAS_PASADOS) && hasPermission(PERMISO_DIAS_DEL_MES);
    const puedeGuardar = hasPermission('asistencia.guardar') && !diaCerrado;
    const noLaboral = !!feriadoActual || isSunday || isSaturday;
    const noEditable = noLaboral || diaCerrado;
    // A los botones de arriba (Guardar, Repetir, Borrar) se les dice que no hay «Guardar» en un día cerrado.
    const permisoDelDia = useCallback(
        (clave: string) => (clave === 'asistencia.guardar' && diaCerrado ? false : hasPermission(clave)),
        [diaCerrado, hasPermission]
    );

    const { handleSave, saving, saveStatus, falloGuardar, horaGuardada, toggleFeriado, repetirDiaAnterior, repeating } = useAttendanceActions({
        date, workers, attendance, feriadoActual, fetchAttendanceInfo, updateAttendance, alGuardar: borradorGuardado,
    });

    const { handleExportExcel, handleShareWhatsApp } = useAttendanceExport({
        date, workers, attendance, estados, reportMonth, reportYear
    });

    // Color del Guardar (Marcos 2026-11-27): rojo mientras no se guarde, verde al guardar, gris con candado en un día
    // cerrado. Es el único recordatorio en pantalla: nada de franjas fijas («que no esté todo el tiempo molestando»).
    const estadoGuardar = estadoBotonGuardar({
        conObra: !!selectedObra, cargando: loading, hayTrabajadores: workers.length > 0, noLaboral,
        diaCerrado, puedeGuardar, listaGuardada, hayCambios,
    });

    // Isla del celular (Marcos 2026-12-15): guardada, la lista queda bloqueada hasta tocar «Corregir». «Corregir» vale
    // para ese día y esa obra: al cambiar cualquiera de los dos se cierra (ajuste de estado en el render, sin efecto).
    const esCelular = useMediaQuery('(max-width: 767.98px)');
    const [corrigiendo, setCorrigiendo] = useState(false);
    const claveDia = `${selectedObra?.id ?? 'global'}|${date}`;
    const [claveCorregir, setClaveCorregir] = useState(claveDia);
    if (claveCorregir !== claveDia) {
        setClaveCorregir(claveDia);
        setCorrigiendo(false);
    }
    const bloqueada = listaBloqueada({ esCelular, estado: estadoGuardar, corrigiendo });
    const [avisoIsla, setAvisoIsla] = useState<AvisoIsla | null>(null);
    const avisarIsla = useCallback((texto: string) => setAvisoIsla(a => ({ texto, n: (a?.n ?? 0) + 1 })), []);
    const cerrarAvisoIsla = useCallback(() => setAvisoIsla(null), []);

    // Advertencia del WhatsApp (Marcos 2026-11-27): lo que no está guardado (día sin lista —las filas de licencias y
    // vacaciones solas no cuentan— o cambios sin guardar, el botón en rojo) no se envía como si estuviera guardado.
    // Sale solo al tocar WhatsApp. Fines de semana y feriados siguen igual.
    const [avisoNoGuardada, setAvisoNoGuardada] = useState(false);
    const [guardandoParaEnviar, setGuardandoParaEnviar] = useState(false);
    const motivoSinGuardar: MotivoSinGuardar = !hasPermission('asistencia.guardar') ? 'permiso'
        : diaCerrado ? (motivoCierre === 'mes' ? 'mes' : 'dia') : null;
    /** Solo hay cambios sin guardar (la lista sí estaba guardada): otro texto en el cartel y en el mensaje. */
    const soloCambios = listaGuardada && hayCambios;
    const pedirWhatsApp = useCallback(() => {
        if (selectedObra && !loading && workers.length > 0 && !noLaboral && (!listaGuardada || hayCambios)) {
            setAvisoNoGuardada(true);
            return;
        }
        void handleShareWhatsApp();
    }, [selectedObra, loading, workers.length, noLaboral, listaGuardada, hayCambios, handleShareWhatsApp]);
    const guardarYEnviar = async () => {
        setGuardandoParaEnviar(true);
        const guardada = await handleSave();
        setGuardandoParaEnviar(false);
        // Si no se guardó, el error ya salió en pantalla y la advertencia sigue abierta.
        if (!guardada) return;
        setAvisoNoGuardada(false);
        void handleShareWhatsApp();
    };
    const enviarSinGuardar = () => {
        setAvisoNoGuardada(false);
        void handleShareWhatsApp({ noGuardada: soloCambios ? 'cambios' : 'lista' });
    };

    // Estados Locales de UI
    const [expandedWorkerId, setExpandedWorkerId] = useState<number | null>(null);
    const [calendarWorker, setCalendarWorker] = useState<Trabajador | null>(null);
    const [quickViewId, setQuickViewId] = useState<number | null>(null);
    const [modalType, setModalType] = useState<'form' | 'docs' | null>(null);
    const [selectedWorker, setSelectedWorker] = useState<Trabajador | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [markedRows, setMarkedRows] = useState<Set<number>>(new Set());
    // Goma de borrar: borrado correctivo de la asistencia guardada del día.
    const [showBorrar, setShowBorrar] = useState(false);
    const [borrando, setBorrando] = useState(false);
    const [showVacaciones, setShowVacaciones] = useState(false);

    // La lista de borrables la carga el propio modal desde GET /asistencias/borrables:
    // la grilla NO sirve como fuente (deja invisibles registros en otras obras,
    // finiquitados y obras finalizadas — caso real TOESCA 2026-08-27).
    const handleBorrarAsistencia = async (trabajadorIds: number[]) => {
        setBorrando(true);
        try {
            const res = await api.post<{ data: { borrados: number; trabajadores: number; con_periodo: number; traslados_restantes: number } }>('/asistencias/borrar-dia', {
                fecha: date,
                trabajador_ids: trabajadorIds,
                // Con obra seleccionada solo se borra ESA obra; en Reporte Global, el día completo.
                ...(selectedObra ? { obra_id: selectedObra.id } : {}),
            });
            const { borrados, trabajadores, con_periodo, traslados_restantes } = res.data.data;
            if (borrados > 0) {
                // La grilla rehidrata defaults 'A' al recargar: sin este texto el día
                // borrado luce IGUAL que antes y parece que la goma no hizo nada.
                toast.success(
                    `Se borró la asistencia de ${trabajadores} trabajador(es) (${borrados} registro(s)). La vista vuelve a proponer "A" por defecto: el día queda SIN registros hasta que vuelvas a Guardar.`,
                    { ...conDuracion(9000) }
                );
            } else {
                toast.info('No había registros guardados que borrar');
            }
            if (con_periodo > 0) {
                toast.warning(
                    `${con_periodo} trabajador(es) tienen un PERÍODO activo (vacaciones/licencia) que cubre este día: su estado va a reaparecer. Para quitarlo, elimina el período desde el calendario del trabajador.`,
                    { ...conDuracion(12000) }
                );
            }
            if (traslados_restantes > 0) {
                toast.warning(
                    `Ojo: ${traslados_restantes} traslado(s) de obra (TO) de ese día siguen vivos en otra obra y cuentan día trabajado. Bórralos desde la obra de origen o desde el Reporte Global.`,
                    { ...conDuracion(12000) }
                );
            }
            setShowBorrar(false);
            fetchAttendanceInfo();
        } catch (err) {
            toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Error al borrar la asistencia');
        } finally { setBorrando(false); }
    };
    const [trasladoWorker, setTrasladoWorker] = useState<Trabajador | null>(null);
    const [showSearchBox, setShowSearchBox] = useState(false);
    // El buscador del celular se abre con la lupa de la isla de abajo (2026-12-15) y sale arriba, donde el teclado no lo tapa.
    const alternarBusqueda = useCallback(() => {
        if (showSearchBox) setSearchQuery('');
        setShowSearchBox(!showSearchBox);
    }, [showSearchBox, setSearchQuery]);
    // Isla de abajo del celular: deslizar para guardar → «Guardada · Corregir» + Enviar (barraGuardar.ts + islaGuardar.ts).
    const barra = barraGuardar({
        estado: estadoGuardar,
        guardando: saving,
        fallo: falloGuardar,
        cambiados,
        hayCambios,
        listaGuardada,
        horaTelefono: cambioEnTelefonoAt ? horaCorta(cambioEnTelefonoAt) || null : null,
        horaGuardada,
        puedeWhatsApp: !!selectedObra && hasPermission('asistencia.enviar_whatsapp'),
        puedeGuardar: puedeGuardar && (!!selectedObra || canTakeGlobal),
        noLaboral,
        trabajadores: filteredWorkers.length,
    });
    /** Sin estados el hook aún no pide los trabajadores (`loading` sigue en false): también es carga, no «sin trabajadores». */
    const cargandoLista = loading || estados.length === 0;
    const isla = islaGuardar({
        barra,
        cargando: cargandoLista,
        sinTrabajadores: workers.length === 0,
        corrigiendo,
        puedeWhatsApp: !!selectedObra && hasPermission('asistencia.enviar_whatsapp'),
        listaGuardada,
        hayCambios,
        noLaboral,
        horaGuardada,
    });
    const hayFallo = isla.tipo === 'deslizar' && !!isla.fallo;
    const hayFiltro = statusFilter !== null || selectedEmpresaId !== null;
    const guardarDesdeIsla = async () => {
        if (saving) return;
        cerrarAvisoIsla();
        // Abrió «Corregir» y no cambió nada: se vuelve a bloquear sin guardar de nuevo (no cambia quién la guardó). Si
        // quedó un fallo a la vista, se guarda igual: así se va la franja de «no se pudo guardar».
        if (corrigiendo && estadoGuardar === 'guardada' && !falloGuardar) {
            setCorrigiendo(false);
            avisarIsla(AVISO_SIN_CAMBIOS);
            return;
        }
        // Sin obra (Reporte Global) la isla no queda en «Guardada»: ahí sí hace falta el aviso de que se guardó.
        if (await handleSave({ sinAvisoExito: !!selectedObra, avisosArriba: true })) setCorrigiendo(false);
    };
    const corregirLista = () => {
        setCorrigiendo(true);
        avisarIsla(AVISO_CORREGIR);
    };

    const toggleMarkedRow = (index: number) => {
        setMarkedRows(prev => {
            const next = new Set(prev);
            if (next.has(index)) next.delete(index);
            else next.add(index);
            return next;
        });
    };

    /**
     * Aplica el cambio de estado a un trabajador desde el selector de estado
     * (primario o secundario). Única fuente de verdad — consumida por las
     * variantes mobile y desktop para evitar divergencias de lógica.
     *
     * - Si se marca 'TO' (Traslado de Obra), abre el modal correspondiente.
     * - Si el nuevo estado es "presente", limpia tipo_ausencia_id y rellena
     *   horarios desde la config de la obra si aún no hay.
     * - Si el estado es ausencia, auto-expande el panel de detalle para que
     *   el usuario complete la info sin clicks extra.
     */
    const applyStatusChange = (
        worker: Trabajador,
        est: { id: number; codigo: string; es_presente: boolean }
    ) => {
        // Celular con la lista guardada: no se cambia sin tocar «Corregir» (también el TO, que abre su ventana).
        if (bloqueada) {
            avisarIsla(AVISO_LISTA_BLOQUEADA);
            return;
        }
        if (est.codigo === 'TO') {
            setTrasladoWorker(worker);
            return;
        }
        const state = attendance[worker.id] || {};
        const updates: Partial<Asistencia> = {
            estado_id: est.id,
            tipo_ausencia_id: est.es_presente ? null : state.tipo_ausencia_id,
        };
        if (est.es_presente && (!state.hora_entrada || state.hora_entrada === '')) {
            const dayStr = (['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'] as const)[
                new Date(date + 'T12:00:00').getDay()
            ];
            const currentSchedule = horariosObra.find(h => h.dia_semana === dayStr);
            if (currentSchedule) {
                updates.hora_entrada = currentSchedule.hora_entrada.substring(0, 5);
                updates.hora_salida = currentSchedule.hora_salida.substring(0, 5);
                updates.hora_colacion_inicio = currentSchedule.hora_colacion_inicio.substring(0, 5);
                updates.hora_colacion_fin = currentSchedule.hora_colacion_fin.substring(0, 5);
            }
        }
        updateAttendance(worker.id, updates);
        // Auto-expandir el detalle SOLO en JI (Jornada Incompleta): ahí interesa
        // registrar la hora real de entrada/salida. En F (Falta) no se abre — basta
        // marcar la ausencia sin pedir horarios. (A=presente, TO=abre modal y retorna.)
        if (est.codigo === 'JI' && expandedWorkerId !== worker.id) {
            setExpandedWorkerId(worker.id);
        }
    };

    /**
     * Etiqueta de un período activo (V/LM/etc.) con su rango y días, ej:
     * "(V) 01/01/2026 - 15/01/2026 (15 días)". El rango viene de `periodosMap`
     * (mismo endpoint que el export). Si no hay período registrado (caso legacy
     * asignado por día), cae a solo el código "(V)".
     */
    const fmtPeriodo = fmtFechaBarras;
    const periodoLabel = (workerId: number, est: { id: number; codigo: string }): string => {
        const p = periodosMap[`${workerId}_${est.id}`];
        if (!p) return `(${est.codigo})`;
        const fi = String(p.fecha_inicio).split('T')[0];
        const ff = String(p.fecha_fin).split('T')[0];
        const dias = Math.floor((new Date(ff + 'T00:00:00').getTime() - new Date(fi + 'T00:00:00').getTime()) / 86400000) + 1;
        return dias <= 1
            ? `(${est.codigo}) ${fmtPeriodo(fi)} (1 día)`
            : `(${est.codigo}) ${fmtPeriodo(fi)} - ${fmtPeriodo(ff)} (${dias} días)`;
    };

    // Global Header (Contexto)
    const headerTitle = useMemo(() => (
        <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-muted flex items-center justify-center text-muted-foreground shadow-sm border border-border shrink-0">
                <CheckSquare className="h-5 w-5" />
            </div>
            <div className="min-w-0">
                <h1 className="text-sm font-black text-brand-dark tracking-tighter leading-tight uppercase">
                    {selectedObra ? 'Asistencia' : 'Reporte Global'}
                </h1>
                <p className="text-caption text-muted-foreground font-bold truncate opacity-80">
                    {selectedObra ? selectedObra.nombre : 'Consolidado'}
                </p>
            </div>
        </div>
    ), [selectedObra]);

    const headerActionsRef = useMemo(() => {
        const isGlobalActive = !selectedObra && canTakeGlobal;
        if (!(selectedObra || isGlobalActive)) return null;
        return (
            <AttendanceHeaderActions
                handleShareWhatsApp={pedirWhatsApp}
                handleExportExcel={() => handleExportExcel(false)}
                toggleFeriado={toggleFeriado}
                handleSave={handleSave}
                saving={saving}
                saveStatus={saveStatus}
                estadoGuardar={estadoGuardar}
                loading={loading}
                hasWorkers={workers.length > 0}
                hasPermission={permisoDelDia}
                isFeriado={!!feriadoActual}
                isWeekend={isSunday || isSaturday}
                selectedEmpresaId={selectedEmpresaId}
                setSelectedEmpresaId={setSelectedEmpresaId}
                availableEmpresas={availableEmpresas}
                repetirDiaAnterior={() => {
                    if (window.confirm('¿Copiar el último día laboral en todos los trabajadores visibles? Los cambios se sobrescribirán, pero no se guardarán hasta que aprietes Guardar.')) {
                        repetirDiaAnterior();
                    }
                }}
                repeating={repeating}
                isGlobal={isGlobalActive}
                onBorrarAsistencia={() => setShowBorrar(true)}
                onVacaciones={() => setShowVacaciones(true)}
            />
        );
    }, [selectedObra, canTakeGlobal, pedirWhatsApp, handleExportExcel, toggleFeriado, handleSave, saving, saveStatus, loading, workers.length, permisoDelDia, feriadoActual, isSunday, isSaturday, selectedEmpresaId, setSelectedEmpresaId, availableEmpresas, repetirDiaAnterior, repeating]);

    useSetPageHeader(headerTitle, headerActionsRef);

    if (!selectedObra && !canTakeGlobal) {
        return (
            <div className="h-[50dvh] flex flex-col items-center justify-center text-center p-8">
                <div className="h-14 w-14 bg-muted rounded-full flex items-center justify-center mb-4">
                    <CheckSquare className="h-7 w-7 text-muted-foreground" />
                </div>
                <h2 className="text-lg font-semibold text-brand-dark">Reporte Global de Asistencia</h2>
                <p className="text-muted-foreground mt-2 mb-8 max-w-md text-sm">
                    Selecciona el período para descargar el reporte consolidado de todas las obras y trabajadores.
                </p>

                <div className="w-full max-w-sm space-y-6">
                    <div className="grid grid-cols-2 gap-4">
                        <Select
                            label="Mes"
                            value={reportMonth}
                            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setReportMonth(e.target.value)}
                            options={[
                                { value: '01', label: 'Enero' }, { value: '02', label: 'Febrero' }, { value: '03', label: 'Marzo' },
                                { value: '04', label: 'Abril' }, { value: '05', label: 'Mayo' }, { value: '06', label: 'Junio' },
                                { value: '07', label: 'Julio' }, { value: '08', label: 'Agosto' }, { value: '09', label: 'Septiembre' },
                                { value: '10', label: 'Octubre' }, { value: '11', label: 'Noviembre' }, { value: '12', label: 'Diciembre' }
                            ]}
                        />
                        <Select
                            label="Año"
                            value={reportYear}
                            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setReportYear(e.target.value)}
                            options={[
                                { value: '2024', label: '2024' }, { value: '2025', label: '2025' }, { value: '2026', label: '2026' }
                            ]}
                        />
                    </div>
                    <Button
                        onClick={() => handleExportExcel(false)}
                        disabled={!hasPermission('asistencia.exportar_excel')}
                        variant="primary"
                        className={cn("w-full h-12 shadow-lg shadow-brand-primary/20", !hasPermission('asistencia.exportar_excel') && "opacity-40 grayscale pointer-events-none")}
                        leftIcon={<FileDown className="h-5 w-5" />}
                    >
                        Exportar Reporte Global
                    </Button>
                </div>
            </div>
        );
    }

    // Guard: la obra seleccionada (vía selector global) no participa en Asistencia.
    // Picker propio filtrado para cambiar a una obra válida sin tomar asistencia aquí.
    if (selectedObra && flagOff(selectedObra.participa_asistencia)) {
        return (
            <div className="h-[50dvh] flex flex-col items-center justify-center text-center p-8">
                <div className="h-14 w-14 bg-muted rounded-full flex items-center justify-center mb-4">
                    <CheckSquare className="h-7 w-7 text-muted-foreground" />
                </div>
                <h2 className="text-lg font-semibold text-brand-dark">"{selectedObra.nombre}" no participa en Asistencia</h2>
                <p className="text-muted-foreground mt-2 mb-6 max-w-md text-sm">
                    Esta obra está deshabilitada para Asistencia en Configuración. Elige otra obra para registrar asistencia.
                </p>
                <select
                    value=""
                    onChange={(e) => { const o = obrasAsistencia.find(x => x.id === Number(e.target.value)); if (o) setSelectedObra(o); }}
                    className="w-full max-w-sm h-11 px-3 text-sm border border-border rounded-xl bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none"
                >
                    <option value="" disabled>Selecciona una obra...</option>
                    {obrasAsistencia.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
                </select>
            </div>
        );
    }

    return (
        // Celular (propuesta A, 2026-12-04): la lista usa todo el alto (flex-1 en vez de una altura calculada, que no
        // contaba franjas como la de pruebas o las pestañas) y llega hasta el borde de abajo: el margen anula el aire de
        // abajo del panel de MainLayout (`--fondo-panel`). En tablet y escritorio también llena el
        // alto que le den (la página baja hasta el borde con `hasta-abajo`; el tutorial de Ayuda le da el suyo).
        // Sin barra (9A, 2026-12-15) llega también hasta arriba y los costados: `-mt-2 -mx-2` anulan el `p-2`.
        <div className={cn(
            "relative flex-1 min-h-0 -mb-[var(--fondo-panel)] md:mb-0 flex flex-col md:gap-2 p-0 overflow-hidden md:w-full",
            sinBarra && "max-md:-mt-2 max-md:-mx-2"
        )}>
            <AnimatePresence>
                {showSearchBox && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="md:hidden overflow-hidden shrink-0 px-2 pt-2">
                        <div className="relative group">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground opacity-50" />
                            <input
                                type="text"
                                autoFocus
                                placeholder="Buscar trabajador..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full h-11 pl-11 pr-10 bg-card border border-border rounded-xl text-sm font-medium focus:outline-none focus:border-brand-primary/40 focus:ring-4 focus:ring-brand-primary/5 shadow-sm transition-all"
                            />
                            {searchQuery && (
                                // eslint-disable-next-line no-restricted-syntax -- X de limpiar dentro del input (absolute, tamaño mínimo); IconButton no encaja aquí
                                <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 rounded-full bg-muted-foreground/10 text-muted-foreground hover:bg-muted-foreground/20 active:scale-90 transition-all">
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {cargandoLista ? (
                <SiluetaRegistroDiario date={date} horasExtra={verHorasExtra} conActividades={!!onGoActividades} />
            ) : workers.length === 0 ? (
                <div className="max-md:m-2 bg-card rounded-2xl border border-border">
                    <EmptyState icon={Users} title="No hay trabajadores asignados a esta obra." />
                </div>
            ) : (
                // Celular: a ras de borde, sin el marco de tarjeta.
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden relative md:bg-card md:border md:border-border md:rounded-3xl md:shadow-[var(--shadow-md)]">

                    <AttendanceSummaryRow
                        date={date}
                        setDate={setDate}
                        navigateDate={navigateDate}
                        summary={summary}
                        hasActiveContext={!!selectedObra || canTakeGlobal}
                        statusFilter={statusFilter}
                        onStatusFilter={setStatusFilter}
                        searchQuery={searchQuery}
                        setSearchQuery={setSearchQuery}
                        onGoActividades={onGoActividades}
                    />

                    <div className={cn(
                        "flex-1 overflow-y-auto overscroll-contain custom-scrollbar bg-muted/80 p-2 md:p-4 flex flex-col gap-2 relative aire-barra",
                        // Celular: la isla flota sobre la lista; este espacio deja ver la última fila (y lo que salga sobre la
                        // isla: la franja de fallo o la píldora del filtro).
                        hayFallo && hayFiltro ? "max-md:pb-[calc(14.25rem+env(safe-area-inset-bottom))]"
                            : hayFallo ? "max-md:pb-[calc(11rem+env(safe-area-inset-bottom))]"
                                : hayFiltro ? "max-md:pb-[calc(9rem+env(safe-area-inset-bottom))]"
                                    : "max-md:pb-[calc(5.75rem+env(safe-area-inset-bottom))]"
                    )}>
                        {/* Recordatorio al jefe de obra de las listas que se le olvidaron este mes (Marcos 2026-11-19). */}
                        {selectedObra && (
                            <RecordatorioListaOlvidada key={selectedObra.id} obraId={selectedObra.id} obraNombre={selectedObra.nombre} fecha={date} onIr={setDate} />
                        )}
                        {/* Obra «en preparación» que ya tiene gente: nadie pasó la primera lista (Marcos 2026-11-20). */}
                        {selectedObra && (
                            <AvisoObraEnPreparacion key={`prep-${selectedObra.id}`} obraId={selectedObra.id} obraNombre={selectedObra.nombre} />
                        )}
                        {/* Cambios sin guardar retomados del teléfono (borradorLista.ts): mismo aviso que «Nueva solicitud». */}
                        {retomada && (
                            <div role="status" className="rounded-2xl bg-brand-primary/10 px-4 py-3 flex flex-col gap-2.5 shrink-0">
                                <div className="flex items-start gap-2.5">
                                    <RotateCcw className="h-5 w-5 shrink-0 text-brand-primary mt-0.5" />
                                    <div className="min-w-0">
                                        <p className="text-sm font-bold text-brand-dark">Retomamos la lista donde quedó</p>
                                        <p className="text-caption text-muted-foreground">
                                            {retomada.trabajadores === 1 ? '1 trabajador cambiado' : `${retomada.trabajadores} trabajadores cambiados`}{horaCorta(retomada.guardadoAt) ? `, guardada en este teléfono a las ${horaCorta(retomada.guardadoAt)}` : ''}. Falta tocar «Guardar».
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-wrap justify-end gap-2">
                                    <Button variant="outline" size="sm" onClick={() => showConfirmToast({
                                        message: '¿Descartar los cambios sin guardar y volver a lo que hay en Bóveda?', confirmLabel: 'Descartar', cancelLabel: 'No',
                                        onConfirm: () => descartarCambios(),
                                    })}>Descartar cambios</Button>
                                    <Button size="sm" onClick={() => setRetomada(null)}>Entendido</Button>
                                </div>
                            </div>
                        )}
                        {/* initial={false}: el aviso de día no laboral está al entrar, sin animarse (solo al cambiar de fecha). */}
                        <AnimatePresence initial={false}>
                            {(isSaturday || isSunday || !!feriadoActual) && (
                                <motion.div initial={{ opacity: 0, scale: 0.95, y: -10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: -10 }} className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-4 rounded-2xl flex items-center gap-4 mb-2 shadow-sm shrink-0">
                                    <div className="h-10 w-10 flex-shrink-0 bg-amber-100 dark:bg-amber-950/40 rounded-xl flex items-center justify-center text-amber-600 dark:text-amber-300 border border-amber-200/50 dark:border-amber-900/50"><CalendarRange className="h-5 w-5" /></div>
                                    <div className="min-w-0">
                                        <h3 className="text-label font-black text-amber-900 dark:text-amber-200 uppercase tracking-wider mb-0.5">Día No Laboral</h3>
                                        <p className="text-xs text-amber-800 dark:text-amber-300 font-bold opacity-80 decoration-amber-300">
                                            {feriadoActual ? `Hoy es Feriado (${feriadoActual.nombre}). No se registra asistencia.` : `Hoy es ${isSunday ? 'Domingo' : 'Sábado'}. No se registra asistencia los fines de semana.`}
                                        </p>
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* Día que ya pasó (2026-11-18): RR.HH. cualquier día; el jefe de obra, los del mes en curso. */}
                        {diaPasado && !noLaboral && (
                            diaCerrado ? (
                                <section className="mb-2 flex shrink-0 items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground" aria-hidden>
                                        <Lock className="h-5 w-5" />
                                    </span>
                                    <div className="min-w-0 space-y-1">
                                        <h3 className="text-sm font-bold text-foreground">Este día ya cerró</h3>
                                        <p className="text-sm text-muted-foreground">
                                            {motivoCierre === 'mes'
                                                ? 'Es de un mes que ya cerró: solo lo puede marcar o corregir RR.HH. Si falta algo, avísele a RR.HH.'
                                                : 'La asistencia se marca el mismo día. Un día que ya pasó solo lo puede marcar o corregir RR.HH. Si se le olvidó, avísele a RR.HH.'}
                                        </p>
                                        <p className="text-xs text-muted-foreground">Puede ver lo guardado, pero no cambiarlo.</p>
                                    </div>
                                </section>
                            ) : selectedObra && registrosGuardados === 0 ? (
                                <section className="mb-2 flex shrink-0 items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 shadow-sm dark:border-red-900/60 dark:bg-red-950/30">
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white" aria-hidden>
                                        <ClipboardX className="h-5 w-5" />
                                    </span>
                                    <div className="min-w-0 space-y-1">
                                        <h3 className="text-sm font-bold text-foreground">{selectedObra.nombre} no pasó la lista este día</h3>
                                        <p className="text-sm text-muted-foreground">
                                            Es un día que ya pasó: puede pasarla ahora{hastaFinDeMes ? ', hasta el último día del mes' : ''}.
                                            Quedará registrado que la guardó usted, hoy.
                                        </p>
                                    </div>
                                </section>
                            ) : (
                                <section className="mb-2 flex shrink-0 items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground" aria-hidden>
                                        <CalendarDays className="h-5 w-5" />
                                    </span>
                                    <div className="min-w-0 space-y-1">
                                        <h3 className="text-sm font-bold text-foreground">Día que ya pasó</h3>
                                        <p className="text-sm text-muted-foreground">
                                            Puede corregirlo{hastaFinDeMes ? ' hasta el último día del mes' : ''}. Lo que cambie quedará registrado a su nombre.
                                        </p>
                                    </div>
                                </section>
                            )
                        )}

                        <AnimatePresence>
                            {filteredWorkers.map((worker, idx) => {
                                const state = attendance[worker.id] || {};
                                const currentEstado = estados.find(e => e.id === state.estado_id);
                                const isExpanded = expandedWorkerId === worker.id;
                                const isNotPresent = currentEstado && !currentEstado.es_presente;
                                // Reingreso (mig 152): fuera de TODO período laboral (también entre una baja y el reingreso).
                                const motivoFuera = fueraDePeriodo(date, periodosDe(worker));
                                const isOutOfRange = motivoFuera !== null;
                                const workerAlerta = alertasFaltas.find(a => a.trabajador_id === worker.id);
                                // Controles de la fila (nº, A/F/JI/TO, Detalle, horas extra) en `text-base`: 16 px es lo que
                                // siempre se vio. Los `text-caption`/`text-micro` que tenían los borraba `cn()` antes de
                                // conocer los tamaños propios, y el dueño eligió conservar ese tamaño (2026-10-16).
                                // Tinte pálido de la card según el estado activo (A/sin estado → blanco).
                                // color-mix se adapta solo a claro/oscuro (mezcla con var(--card)).
                                // La alerta de faltas tiene prioridad (mantiene su rojo).
                                const cardTint = currentEstado && currentEstado.codigo !== 'A' && currentEstado.color && !workerAlerta
                                    ? `color-mix(in srgb, ${currentEstado.color} 10%, var(--card))`
                                    : undefined;

                                return (
                                    // Perf: sin motion.div + whileInView en el row. Con 183 workers
                                    // y AnimatePresence padre, cada keystroke disparaba IntersectionObserver
                                    // sobre todas las filas → input se pegaba y omitía caracteres.
                                    // Trade-off: pierde fade-in stagger. Velocidad > animación.
                                    <div
                                        key={`${worker.id}-${date}`}
                                        title={workerAlerta ? `⚠️ ${workerAlerta.alertas.map(a => a.mensaje).join(' | ')}` : undefined}
                                        style={cardTint ? { backgroundColor: cardTint } : undefined}
                                        className={cn(
                                            "transition-all duration-200 bg-card rounded-2xl border border-border shadow-[var(--shadow-sm)] hover:shadow-lg hover:border-brand-primary/30 group relative",
                                            markedRows.has(idx) && "ring-2 ring-brand-primary/20 border-brand-primary bg-brand-primary/[0.02]",
                                            (isNotPresent || isOutOfRange) && !markedRows.has(idx) && "bg-card/90",
                                            feriadoActual && "bg-destructive/[0.02]",
                                            workerAlerta && "bg-red-50/80 dark:bg-red-950/30 border-red-300/60 dark:border-red-900/60 ring-1 ring-red-200/50 dark:ring-red-900/40 shadow-[var(--shadow-md)]"
                                        )}
                                    >
                                        <div className="md:hidden p-3 pb-4">
                                            <div className="flex items-center gap-3 mb-3">
                                                {/* eslint-disable-next-line no-restricted-syntax -- checkbox de fila (nº marcado) tuneado al grid; no es un Button */}
                                                <button onClick={() => toggleMarkedRow(idx)} className={cn("h-10 w-10 rounded-xl flex items-center justify-center font-black text-base transition-all border shrink-0", markedRows.has(idx) ? "bg-brand-dark text-white border-brand-dark shadow-lg scale-110" : "bg-slate-50 dark:bg-muted text-slate-500 dark:text-muted-foreground border-slate-200 dark:border-border")}>{(idx + 1).toString().padStart(2, '0')}</button>
                                                <div className="flex-1 min-w-0">
                                                    <WorkerLink workerId={worker.id} onClick={setQuickViewId} className="w-full text-left truncate block leading-tight">
                                                        <span className="text-xs font-black text-brand-dark uppercase tracking-tight">{worker.apellido_paterno} {worker.apellido_materno || ''}</span>
                                                        <span className="text-label font-semibold text-brand-dark/65 ml-1.5">{nombrePropio(worker.nombres)}</span>
                                                    </WorkerLink>
                                                    <p className="text-caption text-muted-foreground font-medium mt-0.5"><EmpresaBadge empresaNombre={worker.empresa_nombre} className="mr-1 align-middle" />{worker.rut}{worker.cargo_nombre && <> · <span className="text-green-700 dark:text-green-300 font-bold">{worker.cargo_nombre}</span></>}</p>
                                                    {/* Se lee entero (antes `truncate max-w-[180px]` cortaba las fechas: «(12/10/2026 y 13/…»). */}
                                                    {workerAlerta && (
                                                        <div className="flex items-start gap-1 mt-1 px-1.5 py-0.5 bg-red-100 dark:bg-red-950/40 border border-red-200/60 dark:border-red-900/60 rounded-lg w-fit max-w-full"><AlertTriangle className="h-3 w-3 text-red-500 dark:text-red-400 shrink-0" /><span className="min-w-0 text-micro font-bold text-red-700 dark:text-red-300 leading-tight break-words">{workerAlerta.alertas[0].mensaje}</span></div>
                                                    )}
                                                </div>
                                                {/* eslint-disable-next-line no-restricted-syntax -- botón calendario por fila, tamaño/forma tuneados al grid (h-10 rounded-xl); IconButton fijo regresa layout */}
                                                <button onClick={() => setCalendarWorker(worker)} className="h-10 w-10 rounded-xl bg-card flex items-center justify-center text-brand-primary border border-brand-primary/20 shadow-sm active:scale-90 transition-all shrink-0" title="Ver Calendario"><CalendarDays className="h-5 w-5" /></button>
                                            </div>

                                            <div className="flex gap-1.5 items-stretch min-h-[3rem]">
                                                {(() => {
                                                    const activeSecondary = estados.find(e => e.id === state.estado_id && !['A', 'F', 'JI', 'TO', 'AT'].includes(e.codigo));
                                                    if (activeSecondary) {
                                                        // Período del calendario: pill SOLO-LECTURA con rango (reemplaza los botones).
                                                        return (
                                                            <div className={cn("flex-1 rounded-xl text-caption font-black uppercase text-center leading-tight px-2 py-1.5 flex items-center justify-center shadow-md", claseTextoSobreEstado(activeSecondary.color))} style={{ backgroundColor: activeSecondary.color }} title={activeSecondary.nombre}>{periodoLabel(worker.id, activeSecondary)}</div>
                                                        );
                                                    }
                                                    return ['A', 'F', 'JI', 'TO'].map(code => {
                                                        const est = estados.find(e => e.codigo === code);
                                                        if (!est) return null;
                                                        const isActive = state.estado_id === est.id;
                                                        // Encendido: el texto se elige para que se lea sobre el color de la base (claseTextoSobreEstado).
                                                        // Apagado: `text-muted-foreground` entero (con `/60` daba 2.7:1). aria-pressed + el nombre del
                                                        // estado: el lector de pantalla decía solo «A», «F»… sin saber cuál estaba marcado (2026-12-17).
                                                        return (
                                                            // eslint-disable-next-line no-restricted-syntax -- toggle de estado A/F/JI/TO con color de BD inline (estado.color) y tamaño de grid; el primitivo Button no soporta este patrón
                                                            <button key={est.id} onClick={() => applyStatusChange(worker, est)} disabled={isOutOfRange || !puedeGuardar || noEditable} aria-pressed={isActive} aria-label={nombreEstado(est)} title={est.nombre} className={cn("flex-1 rounded-xl text-xs font-black uppercase transition-all border shrink-0 active:scale-95", isActive ? cn(claseTextoSobreEstado(est.color), "border-transparent shadow-md") : "bg-card border-border text-muted-foreground", bloqueada && "opacity-50")} style={isActive ? { backgroundColor: est.color } : undefined}>{est.codigo}</button>
                                                        );
                                                    });
                                                })()}
                                            </div>
                                            {/* eslint-disable-next-line no-restricted-syntax -- toggle "Detalle" full-width tuneado a la fila; mantiene layout del grid */}
                                            <button onClick={() => setExpandedWorkerId(isExpanded ? null : worker.id)} disabled={isOutOfRange || noLaboral} className={cn("mt-2 flex items-center justify-center gap-1.5 w-full py-2 text-base text-green-700 dark:text-green-300 font-bold uppercase tracking-tight rounded-xl bg-slate-50/50 dark:bg-muted/40 border border-slate-100 dark:border-border transition-all active:scale-98", (noLaboral || isOutOfRange) && "opacity-50 cursor-not-allowed grayscale")}>
                                                <span>{isExpanded ? 'Cerrar' : 'Detalle'}</span><ChevronDown className={cn("h-3 w-3 transition-transform", isExpanded && "rotate-180")} />
                                            </button>
                                        </div>

                                        {/* ===== DESKTOP: Two-row compact layout (md) → single-row grid (lg+) ===== */}
                                        <div className={cn("hidden md:block px-4 lg:px-6 py-3 lg:py-4 group", markedRows.has(idx) && "bg-brand-primary/5 rounded-2xl")}>
                                            {/* ── lg+: original 5-column grid ── */}
                                            <div className="hidden lg:grid grid-cols-[50px_minmax(180px,280px)_1fr_140px_56px] gap-3 items-center">
                                                {/* eslint-disable-next-line no-restricted-syntax -- checkbox de fila (nº marcado) tuneado al grid; no es un Button */}
                                                <div className="flex justify-center"><button onClick={() => toggleMarkedRow(idx)} className={cn("w-7 h-7 rounded-lg flex items-center justify-center text-base font-black transition-all border", markedRows.has(idx) ? "bg-brand-dark text-white border-brand-dark shadow-md scale-110" : "bg-slate-50 dark:bg-muted text-slate-500 dark:text-muted-foreground border-slate-200 dark:border-border hover:border-brand-primary/30 hover:bg-card hover:text-brand-primary active:scale-95")}>{(idx + 1).toString().padStart(2, '0')}</button></div>
                                                <div className="flex items-center gap-3 min-w-0 border-l border-border/40 pl-3 group-hover:border-brand-primary/30 transition-colors">
                                                    <div className="min-w-0">
                                                        <WorkerLink workerId={worker.id} onClick={setQuickViewId} className="text-xs truncate block font-bold text-slate-700 dark:text-slate-200 hover:text-brand-primary transition-colors">{worker.apellido_paterno} {worker.apellido_materno || ''} {worker.nombres}</WorkerLink>
                                                        <p className="text-caption text-muted-foreground font-medium flex items-center gap-1.5 mt-0.5"><EmpresaBadge empresaNombre={worker.empresa_nombre} /><span className="bg-slate-100 dark:bg-muted px-1 rounded uppercase tracking-tighter">{worker.rut}</span>{worker.cargo_nombre && <span className="text-green-700 dark:text-green-300 font-bold border-l border-slate-200 dark:border-border pl-1.5">{worker.cargo_nombre}</span>}</p>
                                                        {workerAlerta && (<div className="flex items-center gap-1.5 mt-1"><AlertTriangle className="h-3 w-3 text-red-500 dark:text-red-400 shrink-0" /><span className="text-caption font-bold text-red-600 dark:text-red-300 leading-tight">{workerAlerta.alertas.map(a => a.mensaje).join(' · ')}</span></div>)}
                                                    </div>
                                                </div>
                                                <div className="flex justify-center">
                                                    {(() => {
                                                        const activeSecondary = estados.find(e => e.id === state.estado_id && !['A', 'F', 'JI', 'TO', 'AT'].includes(e.codigo));
                                                        if (activeSecondary) {
                                                            // Período del calendario: pill SOLO-LECTURA con rango (reemplaza los botones).
                                                            return (
                                                                <div className={cn("h-8 px-3.5 rounded-xl text-caption font-black uppercase flex items-center justify-center shadow-md whitespace-nowrap", claseTextoSobreEstado(activeSecondary.color))} style={{ backgroundColor: activeSecondary.color }} title={activeSecondary.nombre}>{periodoLabel(worker.id, activeSecondary)}</div>
                                                            );
                                                        }
                                                        return (
                                                            <div className="flex gap-1 p-1 bg-slate-100/50 dark:bg-muted/50 rounded-2xl border border-slate-200/50 dark:border-border shadow-inner max-w-fit transition-all group-hover:bg-brand-primary/5 group-hover:border-brand-primary/20">
                                                                {['A', 'F', 'JI', 'TO'].map(code => {
                                                                    const est = estados.find(e => e.codigo === code);
                                                                    if (!est) return null;
                                                                    const isActive2 = state.estado_id === est.id;
                                                                    // eslint-disable-next-line no-restricted-syntax -- toggle de estado A/F/JI/TO con color de BD inline (estado.color) y tamaño de grid; Button no soporta este patrón
                                                                    return (<button key={est.id} onClick={() => applyStatusChange(worker, est)} disabled={isOutOfRange || !puedeGuardar || noEditable} aria-pressed={isActive2} aria-label={nombreEstado(est)} title={est.nombre} className={cn("h-8 px-3 rounded-xl text-base font-black uppercase transition-all whitespace-nowrap border shrink-0 flex items-center justify-center min-w-[36px]", isActive2 ? cn(claseTextoSobreEstado(est.color), "border-transparent shadow-md scale-105") : "bg-card border-slate-200 dark:border-border text-muted-foreground hover:border-slate-300 dark:hover:border-[var(--border-hover)] hover:text-foreground active:scale-95")} style={isActive2 ? { backgroundColor: est.color, borderColor: est.color } : undefined}>{est.codigo}</button>);
                                                                })}
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                                <div className="flex items-center justify-end gap-2">
                                                    {/* eslint-disable-next-line no-restricted-syntax -- link "Detalle" inline en el grid (text-only, hover:underline); Button (pill) rompe la celda */}
                                                    <div className="flex-1"><button onClick={() => setExpandedWorkerId(isExpanded ? null : worker.id)} disabled={isOutOfRange || noLaboral} title={isOutOfRange ? tituloFuera(motivoFuera) : "Ver detalle"} className={cn("text-base text-green-700 dark:text-green-300 font-medium hover:underline w-full text-center", (isOutOfRange || noLaboral) && "opacity-50 cursor-not-allowed no-underline grayscale")}>{isExpanded ? 'Cerrar' : 'Detalle'}</button></div>
                                                    {/* eslint-disable-next-line no-restricted-syntax -- botón calendario por fila (forma/tamaño tuneados al grid); IconButton fijo regresa layout */}
                                                    <button onClick={() => setCalendarWorker(worker)} disabled={noLaboral} className={cn("p-1.5 rounded-full text-muted-foreground border border-border hover:bg-background hover:text-brand-primary transition-colors flex-shrink-0", (noLaboral) && "opacity-50 cursor-not-allowed")} title="Ver Calendario / Asignar Período"><CalendarDays className="h-4 w-4" /></button>
                                                </div>
                                                {verHorasExtra && (
                                                    <div className="w-[56px]">
                                                        <input type="number" min="0" max="24" step="any" placeholder="0" disabled={noEditable} inputMode="decimal" className={cn("w-full bg-muted border border-border rounded-lg px-2 py-1.5 text-base text-center text-brand-dark focus:outline-none focus:border-brand-primary", (noEditable) && "opacity-50 cursor-not-allowed")} value={state.horas_extra || ''} onChange={(e) => updateAttendance(worker.id, { horas_extra: parseFloat(e.target.value) || 0 })} />
                                                    </div>
                                                )}
                                            </div>

                                            {/* ── md only (768–1023px): compact 2-row card ── */}
                                            <div className="lg:hidden flex flex-col gap-2">
                                                {/* Row 1: Number + Name/Info + Action buttons */}
                                                <div className="flex items-center gap-2.5">
                                                    {/* eslint-disable-next-line no-restricted-syntax -- checkbox de fila (nº marcado) tuneado al grid; no es un Button */}
                                                    <button onClick={() => toggleMarkedRow(idx)} className={cn("w-6 h-6 rounded-md flex items-center justify-center text-base font-black transition-all border shrink-0", markedRows.has(idx) ? "bg-brand-dark text-white border-brand-dark shadow-md" : "bg-slate-50 dark:bg-muted text-slate-500 dark:text-muted-foreground border-slate-200 dark:border-border hover:border-brand-primary/30 active:scale-95")}>{(idx + 1).toString().padStart(2, '0')}</button>
                                                    <div className="flex-1 min-w-0">
                                                        <WorkerLink workerId={worker.id} onClick={setQuickViewId} className="text-label truncate block font-bold text-slate-700 dark:text-slate-200 hover:text-brand-primary transition-colors leading-tight">{worker.apellido_paterno} {worker.apellido_materno || ''} {worker.nombres}</WorkerLink>
                                                        <p className="text-micro text-muted-foreground font-medium flex items-center gap-1 mt-0.5"><EmpresaBadge empresaNombre={worker.empresa_nombre} /><span className="bg-slate-100 dark:bg-muted px-0.5 rounded uppercase tracking-tighter">{worker.rut}</span>{worker.cargo_nombre && <span className="text-green-700 dark:text-green-300 font-bold border-l border-slate-200 dark:border-border pl-1">{worker.cargo_nombre}</span>}</p>
                                                        {workerAlerta && (<div className="flex items-center gap-1 mt-0.5"><AlertTriangle className="h-2.5 w-2.5 text-red-500 dark:text-red-400 shrink-0" /><span className="text-micro font-bold text-red-600 dark:text-red-300 leading-tight truncate">{workerAlerta.alertas[0]?.mensaje}</span></div>)}
                                                    </div>
                                                    <div className="flex items-center gap-1 shrink-0">
                                                        {/* eslint-disable-next-line no-restricted-syntax -- "Detalle" inline compacto del grid md; Button (pill) rompe la fila */}
                                                        <button onClick={() => setExpandedWorkerId(isExpanded ? null : worker.id)} disabled={isOutOfRange || noLaboral} className={cn("text-base text-green-700 dark:text-green-300 font-bold px-2 py-1 rounded-md hover:bg-brand-primary/5 transition-colors", (isOutOfRange || noLaboral) && "opacity-50 cursor-not-allowed grayscale")}>{isExpanded ? 'Cerrar' : 'Detalle'}</button>
                                                        {/* eslint-disable-next-line no-restricted-syntax -- botón calendario por fila (md), forma/tamaño tuneados al grid; IconButton fijo regresa layout */}
                                                        <button onClick={() => setCalendarWorker(worker)} disabled={noLaboral} className={cn("p-1 rounded-md text-muted-foreground border border-border hover:bg-background hover:text-brand-primary transition-colors", (noLaboral) && "opacity-50 cursor-not-allowed")} title="Ver Calendario / Asignar Período"><CalendarDays className="h-3.5 w-3.5" /></button>
                                                    </div>
                                                </div>
                                                {/* Row 2: Status buttons + Horas extra */}
                                                <div className="flex items-center gap-2 pl-[34px]">
                                                    {(() => {
                                                        const activeSecondary = estados.find(e => e.id === state.estado_id && !['A', 'F', 'JI', 'TO', 'AT'].includes(e.codigo));
                                                        if (activeSecondary) {
                                                            // Período del calendario: pill SOLO-LECTURA con rango (reemplaza los botones).
                                                            return (
                                                                <div className={cn("flex-1 min-w-0 rounded-lg text-micro font-black uppercase text-center leading-tight px-2 py-1 flex items-center justify-center shadow-md", claseTextoSobreEstado(activeSecondary.color))} style={{ backgroundColor: activeSecondary.color }} title={activeSecondary.nombre}>{periodoLabel(worker.id, activeSecondary)}</div>
                                                            );
                                                        }
                                                        return (
                                                            <div className="flex gap-0.5 p-0.5 bg-slate-100/50 dark:bg-muted/50 rounded-xl border border-slate-200/50 dark:border-border shadow-inner flex-1 min-w-0 transition-all group-hover:bg-brand-primary/5 group-hover:border-brand-primary/20">
                                                                {['A', 'F', 'JI', 'TO'].map(code => {
                                                                    const est = estados.find(e => e.codigo === code);
                                                                    if (!est) return null;
                                                                    const isActive2 = state.estado_id === est.id;
                                                                    // eslint-disable-next-line no-restricted-syntax -- toggle de estado A/F/JI/TO con color de BD inline (estado.color) y tamaño de grid; Button no soporta este patrón
                                                                    return (<button key={est.id} onClick={() => applyStatusChange(worker, est)} disabled={isOutOfRange || !puedeGuardar || noEditable} aria-pressed={isActive2} aria-label={nombreEstado(est)} title={est.nombre} className={cn("h-7 px-2 rounded-lg text-base font-black uppercase transition-all whitespace-nowrap border shrink-0 flex items-center justify-center min-w-[28px]", isActive2 ? cn(claseTextoSobreEstado(est.color), "border-transparent shadow-md") : "bg-card border-slate-200 dark:border-border text-muted-foreground hover:border-slate-300 dark:hover:border-[var(--border-hover)] hover:text-foreground active:scale-95")} style={isActive2 ? { backgroundColor: est.color, borderColor: est.color } : undefined}>{est.codigo}</button>);
                                                                })}
                                                            </div>
                                                        );
                                                    })()}
                                                    {verHorasExtra && (
                                                        <input type="number" min="0" max="24" step="any" placeholder="0" disabled={noEditable} inputMode="decimal" className={cn("w-[48px] bg-muted border border-border rounded-lg px-1.5 py-1 text-base text-center text-brand-dark focus:outline-none focus:border-brand-primary shrink-0", (noEditable) && "opacity-50 cursor-not-allowed")} value={state.horas_extra || ''} onChange={(e) => updateAttendance(worker.id, { horas_extra: parseFloat(e.target.value) || 0 })} />
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        <AnimatePresence>
                                            {isExpanded && (
                                                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden bg-muted">
                                                    <div className="px-3 md:px-5 pb-4 pt-2 grid grid-cols-2 md:grid-cols-5 gap-3">
                                                        <TimeStepperInput disabled={noEditable || bloqueada} label="Entrada" value={state.hora_entrada || ''} onChange={(val) => updateAttendance(worker.id, { hora_entrada: val || null })} />
                                                        <TimeStepperInput disabled={noEditable || bloqueada} label="Salida" value={state.hora_salida || ''} onChange={(val) => updateAttendance(worker.id, { hora_salida: val || null })} />
                                                        <TimeStepperInput disabled={noEditable || bloqueada} label="Colación Ini." value={state.hora_colacion_inicio || ''} onChange={(val) => updateAttendance(worker.id, { hora_colacion_inicio: val || null })} />
                                                        <TimeStepperInput disabled={noEditable || bloqueada} label="Colación Fin" value={state.hora_colacion_fin || ''} onChange={(val) => updateAttendance(worker.id, { hora_colacion_fin: val || null })} />
                                                        <div className={cn("col-span-2 md:col-span-1 grid gap-3", verHorasExtra ? "grid-cols-2" : "grid-cols-1")}>
                                                            {verHorasExtra && (
                                                                <div>
                                                                    <label className="text-micro font-semibold text-muted-foreground uppercase block mb-1">H. Extra</label>
                                                                    <input type="number" min="0" max="24" step="any" placeholder="0" disabled={noEditable || bloqueada} inputMode="decimal" className={cn("w-full h-10 md:h-10 bg-card border border-border rounded-xl px-3 text-sm text-center text-brand-dark focus:outline-none focus:border-brand-primary", (noEditable || bloqueada) && "opacity-50 cursor-not-allowed bg-muted")} value={state.horas_extra || ''} onChange={(e) => updateAttendance(worker.id, { horas_extra: parseFloat(e.target.value) || 0 })} />
                                                                </div>
                                                            )}
                                                            <div>
                                                                <label className="text-micro font-semibold text-muted-foreground uppercase block mb-1">Nota</label>
                                                                <input type="text" placeholder="..." disabled={noEditable || bloqueada} className={cn("w-full h-10 md:h-10 bg-card border border-border rounded-xl px-3 text-sm text-brand-dark focus:outline-none focus:border-brand-primary", (noEditable || bloqueada) && "opacity-50 cursor-not-allowed bg-muted")} value={state.observacion || ''} onChange={(e) => updateAttendance(worker.id, { observacion: e.target.value })} />
                                                            </div>
                                                        </div>
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                )
                            })}
                        </AnimatePresence>
                    </div>

                    <div className="h-9 bg-muted border-t border-border hidden md:flex items-center justify-between px-5 text-label font-bold text-muted-foreground shrink-0 uppercase tracking-widest rounded-b-3xl">
                        <div className="flex items-center gap-2">
                            <div className="h-1.5 w-1.5 rounded-full bg-brand-primary/40" />
                            <span>{filteredWorkers.length} {filteredWorkers.length === 1 ? 'trabajador' : 'trabajadores'}</span>
                        </div>
                    </div>
                </div>
            )}

            {/* Fuera de la lista: sin barra arriba, la isla es la única forma de cambiar de día, de obra o de sección, así
                que está también mientras carga y cuando la obra no tiene gente. Solo se monta en el celular (no con
                `md:hidden`): trae los avisos de la campana, que en el computador ya pide la barra de arriba. */}
            {esCelular && (
                <IslaGuardarMovil
                    isla={isla}
                    sinSenal={falloGuardar === 'sin_senal'}
                    aviso={avisoIsla}
                    onAviso={avisarIsla}
                    onCerrarAviso={cerrarAvisoIsla}
                    onGuardar={() => { void guardarDesdeIsla(); }}
                    onCorregir={corregirLista}
                    onWhatsApp={pedirWhatsApp}
                    onBuscar={alternarBusqueda}
                    buscando={showSearchBox}
                    hayBusqueda={!!searchQuery}
                    conAvisos={sinBarra}
                    menu={{
                        date, setDate, navigateDate,
                        cargando: cargandoLista,
                        total: contadores.total,
                        desglose: contadores.desglose,
                        statusFilter,
                        onStatusFilter: setStatusFilter,
                        obraId: selectedObra?.id ?? null,
                        obraNombre: selectedObra?.nombre ?? 'Todas las obras',
                        obras: obrasAsistencia,
                        onObra: id => setSelectedObra(obrasAsistencia.find(o => o.id === id) ?? null),
                        empresaId: selectedEmpresaId,
                        empresas: availableEmpresas,
                        onEmpresa: setSelectedEmpresaId,
                        onActividades: onGoActividades,
                        reporte: hasPermission('asistencia.exportar_excel') ? {
                            mes: reportMonth, anio: reportYear, onMes: setReportMonth, onAnio: setReportYear,
                            onExportar: () => handleExportExcel(false),
                        } : null,
                    }}
                />
            )}

            <WorkerCalendarModal
                isOpen={!!calendarWorker}
                onClose={() => setCalendarWorker(null)}
                worker={calendarWorker}
                estados={estados}
                // En modo "Reporte Global" (sin obra seleccionada) selectedObra es null;
                // caer a la obra del propio trabajador para que el panel "Asignar Período"
                // siga disponible (mismo criterio que WorkerQuickView). Sin esto, el modal
                // abierto desde la fila en modo global salía sin el panel de asignación.
                obraId={selectedObra?.id ?? calendarWorker?.obra_id ?? undefined}
                onSuccess={fetchAttendanceInfo}
            />

            {selectedObra && (
                <AvisoAsistenciaNoGuardada
                    isOpen={avisoNoGuardada}
                    onClose={() => { if (!guardandoParaEnviar) setAvisoNoGuardada(false); }}
                    obraNombre={selectedObra.nombre}
                    fecha={date}
                    motivoSinGuardar={motivoSinGuardar}
                    soloCambios={soloCambios}
                    guardando={guardandoParaEnviar}
                    onGuardarYEnviar={() => { void guardarYEnviar(); }}
                    onEnviarSinGuardar={enviarSinGuardar}
                />
            )}

            <BorrarAsistenciaModal
                isOpen={showBorrar}
                onClose={() => setShowBorrar(false)}
                fecha={date}
                busy={borrando}
                onConfirm={handleBorrarAsistencia}
                obraId={selectedObra?.id ?? null}
                obraNombre={selectedObra?.nombre ?? null}
            />

            <VacacionesMasivasModal
                isOpen={showVacaciones}
                onClose={() => setShowVacaciones(false)}
                trabajadores={workers}
                fecha={date}
                obraNombre={selectedObra?.nombre ?? null}
                onSuccess={fetchAttendanceInfo}
            />

            <TrasladoObraModal
                isOpen={!!trasladoWorker}
                onClose={() => setTrasladoWorker(null)}
                worker={trasladoWorker}
                obraActualId={selectedObra?.id || null}
                obraActualNombre={selectedObra?.nombre || ''}
                obras={obrasAsistencia}
                fecha={date}
                onSuccess={(obraDestinoNombre) => {
                    const toEstado = estados.find(e => e.codigo === 'TO');
                    if (toEstado && trasladoWorker) {
                        updateAttendance(trasladoWorker.id, { estado_id: toEstado.id, observacion: `Traslado a: ${obraDestinoNombre}` });
                    }
                    fetchAttendanceInfo();
                }}
            />

            <WorkerQuickView
                workerId={quickViewId}
                onClose={() => setQuickViewId(null)}
                onEditWorker={(id) => {
                    setQuickViewId(null);
                    const w = workers.find(w => w.id === id);
                    if (w) { setSelectedWorker(w); setModalType('form'); }
                }}
                onViewDocuments={(id) => {
                    setQuickViewId(null);
                    const w = workers.find(w => w.id === id);
                    if (w) { setSelectedWorker(w); setModalType('docs'); }
                }}
                onVerMetricas={(id) => {
                    setQuickViewId(null);
                    navigate(`/consultas?tab=analisis&vista=trabajador&trabajador=${id}`);
                }}
            />

            <Modal
                isOpen={modalType !== null}
                onClose={() => { setModalType(null); setIsUploading(false); }}
                title={modalType === 'form' ? "Editar Trabajador" : "Documentos"}
                // De quién es, en el subtítulo: en la cabecera de la página del celular el título va en 2 líneas y
                // «Documentos: APELLIDO APELLIDO NOMBRES» cortaba el nombre.
                description={selectedWorker ? `${selectedWorker.apellido_paterno} ${selectedWorker.apellido_materno || ''} ${selectedWorker.nombres} · ${selectedWorker.rut}`.replace(/\s+/g, ' ') : undefined}
                size={modalType === 'docs' ? 'dynamic' : 'md'}
                movil="pagina"
                headerAction={
                    modalType === 'form' ? (
                        <Button
                            type="submit"
                            form="worker-form"
                            size="sm"
                            leftIcon={<Save className="h-3.5 w-3.5" />}
                        >
                            Guardar
                        </Button>
                    ) : undefined
                }
            >
                {modalType === 'form' && selectedWorker && (
                    <WorkerForm initialData={selectedWorker} onSuccess={() => { setModalType(null); fetchAttendanceInfo(); }} onCancel={() => setModalType(null)} />
                )}
                {modalType === 'docs' && selectedWorker && (
                    <WorkerDocsContent worker={selectedWorker} isUploading={isUploading} setIsUploading={setIsUploading} hasPermission={hasPermission} onSuccess={() => fetchAttendanceInfo()} />
                )}
            </Modal>

        </div>
    );
};

export default AttendanceDailyTab;
