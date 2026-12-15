import { useState, useCallback, useRef, useEffect } from 'react';
import { toast } from 'sonner';
import { useObra } from '../../context/ObraContext';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import type { Trabajador, Asistencia, Feriado } from '../../types/entities';
import { fueraDePeriodo, periodosDe } from '../../utils/periodosLaborales';
import { EVENTO_ASISTENCIA_GUARDADA } from '../usePasarLista';
import { motivoFallo, type FalloGuardar } from '../../components/attendance/barraGuardar';

interface UseAttendanceActionsProps {
    date: string;
    workers: Trabajador[];
    attendance: Record<number, Partial<Asistencia>>;
    feriadoActual: Feriado | null;
    fetchAttendanceInfo: () => Promise<void>;
    updateAttendance?: (workerId: number, data: Partial<Asistencia>) => void;
    /** Bóveda confirmó el guardado de ese día (borra el borrador del teléfono). */
    alGuardar?: (obraId: number | null, fecha: string) => void;
}

type EstadoGuardado = 'idle' | 'cargando' | 'listo' | 'fallo';

const horaAhora = () => new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function useAttendanceActions({
    date,
    workers,
    attendance,
    feriadoActual,
    fetchAttendanceInfo,
    updateAttendance,
    alGuardar,
}: UseAttendanceActionsProps) {
    const { selectedObra } = useObra();
    const { hasPermission } = useAuth();
    const [saving, setSaving] = useState(false);
    const [repeating, setRepeating] = useState(false);
    // Resultado del último Guardar para <MarcaEstado> en el propio botón (diseno.md §9):
    // cargando → listo/fallo → idle. `saving` sigue siendo el gate de deshabilitado.
    // Queda atado a la fecha y obra que se guardaron: si el capataz cambia de día antes de
    // que vuelva a 'idle', el Guardar del otro día no muestra un check que no es suyo.
    const [ultimoGuardado, setUltimoGuardado] = useState<{ estado: EstadoGuardado; fecha: string; obraId: number | null }>(
        { estado: 'idle', fecha: '', obraId: null }
    );
    const saveStatus: EstadoGuardado =
        ultimoGuardado.fecha === date && ultimoGuardado.obraId === (selectedObra?.id ?? null) ? ultimoGuardado.estado : 'idle';
    // Para la barra de abajo del celular (barraGuardar.ts): por qué falló el último Guardar (queda hasta el siguiente
    // intento, no se apaga solo como `saveStatus`) y a qué hora se guardó. Atado a la fecha y obra, igual que arriba.
    const [resultado, setResultado] = useState<{ fecha: string; obraId: number | null; fallo: FalloGuardar; hora: string | null }>(
        { fecha: '', obraId: null, fallo: null, hora: null }
    );
    const mismoDia = resultado.fecha === date && resultado.obraId === (selectedObra?.id ?? null);
    const falloGuardar: FalloGuardar = mismoDia ? resultado.fallo : null;
    const horaGuardada = mismoDia ? resultado.hora : null;
    const statusTimer = useRef<number | null>(null);
    useEffect(() => () => {
        if (statusTimer.current) window.clearTimeout(statusTimer.current);
    }, []);

    // Track the latest data for action callbacks via ref to avoid dependency cycles
    const latestData = useRef({ selectedObra, date, workers, attendance, feriadoActual, updateAttendance });
    useEffect(() => {
        latestData.current = { selectedObra, date, workers, attendance, feriadoActual, updateAttendance };
    }, [selectedObra, date, workers, attendance, feriadoActual, updateAttendance]);

    /**
     * Devuelve si quedó guardada («Guardar y enviar» del WhatsApp solo envía si se guardó, 2026-11-27). Desde la isla del
     * celular (2026-12-15): `sinAvisoExito` porque la isla ya muestra «Guardada HH:MM», y `avisosArriba` porque abajo
     * el aviso taparía justo la isla («Enviar», o el riel para reintentar).
     */
    const handleSave = useCallback(async (opciones?: { sinAvisoExito?: boolean; avisosArriba?: boolean }): Promise<boolean> => {
        const ubicacion = opciones?.avisosArriba === true ? { position: 'top-center' as const } : {};
        const { selectedObra: currentObra, date: currentDate, workers: currentWorkers, attendance: currentAttendance } = latestData.current;
        const isGlobal = !currentObra;
        if (isGlobal && !hasPermission('asistencia.tomar.global')) return false;

        // Un timer pendiente del guardado anterior no puede devolver 'idle' a mitad de este.
        if (statusTimer.current) {
            window.clearTimeout(statusTimer.current);
            statusTimer.current = null;
        }
        const contexto = { fecha: currentDate, obraId: currentObra?.id ?? null };
        setSaving(true);
        setUltimoGuardado({ estado: 'cargando', ...contexto });
        setResultado(r => ({ ...contexto, fallo: null, hora: r.fecha === contexto.fecha && r.obraId === contexto.obraId ? r.hora : null }));
        try {
            const validWorkers = currentWorkers.filter(w => {
                // Reingreso (mig 152): dentro de algún período laboral (no en el hueco entre períodos).
                return fueraDePeriodo(currentDate, periodosDe(w)) === null;
            });

            const globalObraId = isGlobal ? 'ALL' : currentObra.id;

            const payload = {
                obra_id: globalObraId,
                registros: validWorkers.map(w => ({
                    trabajador_id: w.id,
                    obra_id: isGlobal ? w.obra_id : currentObra.id,
                    fecha: currentDate,
                    estado_id: currentAttendance[w.id]?.estado_id || null,
                    observacion: currentAttendance[w.id]?.observacion || '',
                    hora_entrada: currentAttendance[w.id]?.hora_entrada || null,
                    hora_salida: currentAttendance[w.id]?.hora_salida || null,
                    hora_colacion_inicio: currentAttendance[w.id]?.hora_colacion_inicio || null,
                    hora_colacion_fin: currentAttendance[w.id]?.hora_colacion_fin || null,
                    horas_extra: currentAttendance[w.id]?.horas_extra || 0
                }))
            };

            await api.post(`/asistencias/bulk/${globalObraId}`, payload);
            alGuardar?.(contexto.obraId, contexto.fecha);
            if (opciones?.sinAvisoExito !== true) toast.success('Asistencia guardada correctamente', ubicacion);
            window.dispatchEvent(new Event(EVENTO_ASISTENCIA_GUARDADA));
            setUltimoGuardado({ estado: 'listo', ...contexto });
            setResultado({ ...contexto, fallo: null, hora: horaAhora() });
            statusTimer.current = window.setTimeout(() => setUltimoGuardado(u => ({ ...u, estado: 'idle' })), 1600);
            fetchAttendanceInfo();
            return true;
        } catch (error) {
            console.error('Error saving attendance', error);
            // El servidor explica los rechazos con sentido (p. ej. «Este día ya cerró…», 2026-11-18).
            toast.error((error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Error al guardar la asistencia', ubicacion);
            setUltimoGuardado({ estado: 'fallo', ...contexto });
            setResultado(r => ({ ...contexto, fallo: motivoFallo(error), hora: r.fecha === contexto.fecha && r.obraId === contexto.obraId ? r.hora : null }));
            statusTimer.current = window.setTimeout(() => setUltimoGuardado(u => ({ ...u, estado: 'idle' })), 2500);
            return false;
        } finally {
            setSaving(false);
        }
    }, [fetchAttendanceInfo, hasPermission, alGuardar]);

    const toggleFeriado = useCallback(async () => {
        const { selectedObra: currentObra, feriadoActual: currentFeriado, date: currentDate } = latestData.current;
        if (!hasPermission('asistencia.feriado.gestionar')) return;
        if (!currentObra) {
            toast.info('Selecciona una obra para marcar feriado', { id: 'feriado-toggle' });
            return;
        }

        if (currentFeriado) {
            if (window.confirm(`¿Seguro que deseas quitar el feriado "${currentFeriado.nombre}"?`)) {
                try {
                    await api.delete(`/feriados/${currentFeriado.id}`);
                    toast.success('Día habilitado (Feriado eliminado)');
                    fetchAttendanceInfo();
                } catch (err) {
                    toast.error('Error al quitar feriado');
                }
            }
        } else {
            const nombre = window.prompt('Ingrese el nombre del feriado:', 'Feriado Local');
            if (nombre) {
                try {
                    await api.post('/feriados', {
                        fecha: currentDate,
                        nombre: nombre,
                        tipo: 'nacional',
                        irrenunciable: false
                    });
                    toast.success(`Día marcado como feriado: ${nombre}`);
                    fetchAttendanceInfo();
                } catch (err) {
                    toast.error('Error al marcar feriado');
                }
            }
        }
    }, [hasPermission, fetchAttendanceInfo]);

    /**
     * "Repetir día anterior": busca el último día laboral con asistencia
     * registrada en el mismo contexto (obra o global) y precarga el estado
     * en todos los trabajadores visibles. No guarda automáticamente — el
     * usuario revisa y aprieta Guardar.
     */
    const repetirDiaAnterior = useCallback(async () => {
        const {
            selectedObra: currentObra,
            date: currentDate,
            workers: currentWorkers,
            feriadoActual: currentFeriado,
            updateAttendance: currentUpdate
        } = latestData.current;

        if (!currentUpdate) return;
        if (currentFeriado) { toast.error('Hoy es feriado — no se puede registrar asistencia'); return; }
        const currentDow = new Date(currentDate + 'T12:00:00').getDay();
        if (currentDow === 0 || currentDow === 6) { toast.error('Fin de semana — no se puede registrar asistencia'); return; }
        if (!hasPermission('asistencia.guardar')) return;

        const isGlobal = !currentObra;
        const globalObraId = isGlobal ? 'ALL' : currentObra.id;

        // Buscar hasta 7 días hacia atrás el último día laboral con registros.
        const formatDate = (d: Date) => d.toISOString().split('T')[0];
        let foundDate: string | null = null;
        let foundRegistros: any[] = [];
        const base = new Date(currentDate + 'T12:00:00');

        setRepeating(true);
        try {
            for (let offset = 1; offset <= 7; offset++) {
                const probe = new Date(base);
                probe.setDate(probe.getDate() - offset);
                const dow = probe.getDay();
                if (dow === 0 || dow === 6) continue; // saltar fines de semana
                const prevDateStr = formatDate(probe);
                try {
                    const res = await api.get(`/asistencias/obra/${globalObraId}?fecha=${prevDateStr}`);
                    const data = res.data?.data;
                    if (data?.feriado) continue;
                    const regs: any[] = data?.registros || [];
                    if (regs.length > 0) {
                        foundDate = prevDateStr;
                        foundRegistros = regs;
                        break;
                    }
                } catch {
                    /* ignorar y seguir probando */
                }
            }

            if (!foundDate) {
                toast.error('No se encontró asistencia en los últimos 7 días');
                return;
            }

            // Map por trabajador_id
            const prevMap = new Map<number, any>();
            for (const r of foundRegistros) prevMap.set(r.trabajador_id, r);

            // Filtrar trabajadores válidos hoy (no finiquitados, ya contratados)
            const validToday = currentWorkers.filter(w => {
                // Reingreso (mig 152): dentro de algún período laboral (no en el hueco entre períodos).
                return fueraDePeriodo(currentDate, periodosDe(w)) === null;
            });

            let applied = 0;
            for (const w of validToday) {
                const prev = prevMap.get(w.id);
                if (!prev || !prev.estado_id) continue;
                currentUpdate(w.id, {
                    estado_id: prev.estado_id,
                    tipo_ausencia_id: prev.tipo_ausencia_id ?? null,
                    observacion: prev.observacion || '',
                    hora_entrada: prev.hora_entrada || null,
                    hora_salida: prev.hora_salida || null,
                    hora_colacion_inicio: prev.hora_colacion_inicio || null,
                    hora_colacion_fin: prev.hora_colacion_fin || null,
                    horas_extra: prev.horas_extra || 0
                });
                applied++;
            }

            if (applied === 0) {
                toast.warning(`Día ${foundDate} encontrado pero no hay coincidencias con trabajadores actuales`);
            } else {
                toast.success(`Estado copiado desde ${foundDate} (${applied} trabajadores). Revisa y guarda.`);
            }
        } finally {
            setRepeating(false);
        }
    }, [hasPermission]);

    return {
        saving,
        saveStatus,
        falloGuardar,
        horaGuardada,
        handleSave,
        toggleFeriado,
        repetirDiaAnterior,
        repeating
    };
}
