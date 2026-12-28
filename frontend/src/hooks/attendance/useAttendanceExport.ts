import { useCallback, useRef, useEffect } from 'react';
import { toast } from 'sonner';
import { useObra } from '../../context/ObraContext';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { copyToClipboard, shareViaWhatsApp } from '../../utils/whatsappShare';
import type { Trabajador, Asistencia, EstadoAsistencia } from '../../types/entities';
import { conDuracion } from '../../utils/avisos';
import { mensajeAsistenciaDiaria, type AlertaFaltas, type PeriodoAusencia } from '../../components/attendance/mensajeAsistenciaDiaria';
import { AVISO_WHATSAPP_CAMBIOS_SIN_GUARDAR, AVISO_WHATSAPP_NO_GUARDADA } from '../../components/attendance/listaGuardada';

interface UseAttendanceExportProps {
    date: string;
    workers: Trabajador[];
    attendance: Record<number, Partial<Asistencia>>;
    estados: EstadoAsistencia[];
    reportMonth: string;
    reportYear: string;
}

export function useAttendanceExport({
    date,
    workers,
    attendance,
    estados,
    reportMonth,
    reportYear
}: UseAttendanceExportProps) {
    const { selectedObra } = useObra();
    const { hasPermission } = useAuth();
    
    const latestData = useRef({ selectedObra, date, workers, attendance, estados, reportMonth, reportYear });
    useEffect(() => {
        latestData.current = { selectedObra, date, workers, attendance, estados, reportMonth, reportYear };
    }, [selectedObra, date, workers, attendance, estados, reportMonth, reportYear]);

    const handleExportExcel = useCallback(async (returnFile = false) => {
        if (!hasPermission('asistencia.exportar_excel')) {
            toast.error('No tienes permiso para exportar a Excel');
            return null;
        }
        
        const {
            selectedObra: currentObra,
            date: currentDate,
            reportMonth: currentMonth,
            reportYear: currentYear
        } = latestData.current;

        try {
            let year, month;
            if (!currentObra) {
                year = currentYear;
                month = currentMonth;
            } else {
                [year, month] = currentDate.split('-');
            }

            const firstDay = `${year}-${month}-01`;
            const lastDay = new Date(Number(year), Number(month), 0).toISOString().split('T')[0];

            if (!returnFile) toast.info('Generando reporte Excel...', { id: 'excel-export' });

            const obraIdParam = currentObra ? `obra_id=${currentObra.id}` : 'obra_id=';
            const response = await api.get(`/asistencias/exportar/excel?${obraIdParam}&fecha_inicio=${firstDay}&fecha_fin=${lastDay}`, {
                responseType: 'blob'
            });

            const fileName = currentObra ? `Asistencia_${currentObra.nombre.replace(/\\s+/g, '_')}` : 'Asistencia_Todas_las_Obras';
            const finalFileName = `${fileName}_${year}_${month}.xlsx`;

            if (returnFile) {
                return new File([response.data as Blob], finalFileName, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
            }

            const url = window.URL.createObjectURL(new Blob([response.data as any]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', finalFileName);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);

            toast.success('Reporte Excel descargado', { id: 'excel-export' });
            return null;
        } catch (error) {
            console.error('Error exportando Excel', error);
            if (!returnFile) toast.error('Error al generar el reporte', { id: 'excel-export' });
            return null;
        }
    }, [hasPermission]);

    /**
     * `noGuardada`: se envía igual una asistencia sin guardar (advertencia del botón, Marcos 2026-11-27): el mensaje
     * parte con «ASISTENCIA NO GUARDADA EN BÓVEDA» para que quien lo reciba no la tome por una lista pasada.
     * `lista` = el día no tiene lista; `cambios` = estaba guardada pero se cambió algo sin volver a guardar.
     */
    const handleShareWhatsApp = useCallback(async (opciones?: { noGuardada?: 'lista' | 'cambios' }) => {
        const aviso = opciones?.noGuardada === 'lista' ? AVISO_WHATSAPP_NO_GUARDADA
            : opciones?.noGuardada === 'cambios' ? AVISO_WHATSAPP_CAMBIOS_SIN_GUARDAR : '';
        if (!hasPermission('asistencia.enviar_whatsapp')) {
            toast.error('No tienes permiso para enviar por WhatsApp');
            return;
        }

        const { selectedObra: currentObra, date: currentDate, workers: currentWorkers, attendance: currentAttendance, estados: currentEstados } = latestData.current;
        if (!currentObra) {
            toast.info('Selecciona una obra para enviar el reporte por WhatsApp', { id: 'whatsapp-share' });
            return;
        }

        toast.info('Preparando reporte...', { id: 'whatsapp-share', ...conDuracion(2000) });

        // Rango de cada ausencia (vacaciones, licencia…) y faltas reiteradas. Son un extra: sin permiso o sin red, el
        // mensaje sale igual, sin esos datos.
        const [aYear, aMonth] = currentDate.split('-');
        const [periodos, alertas] = await Promise.all([
            api.get<{ data: PeriodoAusencia[] }>(
                `/asistencias/periodos?obra_id=${currentObra.id}&fecha_inicio=${currentDate}&fecha_fin=${currentDate}&activo=true`
            ).then(r => r.data?.data || []).catch(() => []),
            api.get<{ data: AlertaFaltas[] }>(
                `/asistencias/alertas/${currentObra.id}?mes=${parseInt(aMonth)}&anio=${parseInt(aYear)}`
            ).then(r => r.data?.data || []).catch(() => []),
        ]);

        const text = mensajeAsistenciaDiaria({
            obra: currentObra.nombre,
            fecha: currentDate,
            workers: currentWorkers,
            attendance: currentAttendance,
            estados: currentEstados,
            periodos,
            alertas,
        });

        try {
            await copyToClipboard(aviso + text);

            toast.loading('Preparando link de reporte...', { id: 'whatsapp-share' });

            const firstDay = `${aYear}-${aMonth}-01`;
            const lastDay = new Date(Number(aYear), Number(aMonth), 0).toISOString().split('T')[0];

            let baseUrl = api.defaults.baseURL || '';
            if (!baseUrl.startsWith('http')) {
                baseUrl = window.location.origin + (baseUrl.startsWith('/') ? baseUrl : '/' + baseUrl);
            }

            // Enlace corto (mig 176): WhatsApp arma con él la tarjeta «Descargar Excel». Si no se puede crear, el
            // enlace largo de antes: el Excel tiene que llegar igual.
            const publicUrl = await api.post<{ data: { codigo: string } }>('/asistencias/enlace-reporte', {
                obra_id: currentObra.id, fecha_inicio: firstDay, fecha_fin: lastDay,
            }).then(r => `${baseUrl}/r/${r.data.data.codigo}`).catch(async () => {
                const tokenRes = await api.get<{ data: { token: string } }>(
                    `/asistencias/public-report-token?obra_id=${currentObra.id}&fecha_inicio=${firstDay}&fecha_fin=${lastDay}`
                );
                return `${baseUrl}/asistencias/d/${tokenRes.data.data.token}`;
            });

            const finalMessage = `${aviso}${text}\n\n${publicUrl}`;

            toast.success('¡Reporte y link listos!', {
                id: 'whatsapp-share',
                description: 'Pulsa el botón para enviar por WhatsApp.',
                ...conDuracion(15000),
                action: {
                    label: 'ENVIAR AHORA',
                    onClick: async () => {
                        await shareViaWhatsApp(finalMessage, `Asistencia ${currentObra.nombre}`);
                    }
                }
            });

        } catch (error: any) {
            console.error('Error preparing WhatsApp link', error);
            const serverMsg = error.response?.data?.error || error.response?.data?.message;
            const errorDetail = serverMsg ? `: ${serverMsg}` : ` (${error.message})`;

            toast.error(`Error al generar link${errorDetail}`, { id: 'whatsapp-share', ...conDuracion(8000) });

            setTimeout(() => {
                shareViaWhatsApp(aviso + text, `Asistencia ${currentObra.nombre}`);
            }, 2000);
        }
    }, [hasPermission]);

    return {
        handleExportExcel,
        handleShareWhatsApp
    };
}
