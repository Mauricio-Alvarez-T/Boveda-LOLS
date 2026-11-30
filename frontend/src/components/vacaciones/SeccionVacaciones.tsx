/**
 * Sección «Vacaciones» de la ficha del trabajador (mig 164): saldo disponible en días hábiles, lo tomado
 * y lo programado, desde cuándo puede exigirlas y avisos (acumula más de 2 períodos / saldo sin cargar).
 * Con vacaciones.ajustar: cargar el saldo al corte, ajustar y anular movimientos.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { fmtFecha } from '../../utils/format';
import { cn } from '../../utils/cn';
import { showApiError } from '../../utils/toastUtils';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { IconButton } from '../ui/IconButton';
import { Skeleton } from '../ui/Skeleton';
import { AjusteVacacionesModal, type TipoMovimiento } from './AjusteVacacionesModal';
import { fmtDias, fmtNumDias, type SaldoTrabajadorApi } from './vacaciones';

export const SeccionVacaciones: React.FC<{ trabajadorId: number; version?: number }> = ({ trabajadorId, version = 0 }) => {
    const { hasPermission } = useAuth();
    const puedeVer = hasPermission('trabajadores.ver') || hasPermission('asistencia.periodo.crear');
    const puedeAjustar = hasPermission('vacaciones.ajustar');
    const [data, setData] = useState<SaldoTrabajadorApi | null>(null);
    const [falla, setFalla] = useState(false);
    const [modal, setModal] = useState<TipoMovimiento | null>(null);
    const [verMovs, setVerMovs] = useState(false);
    const [recarga, setRecarga] = useState(0);

    const cargar = useCallback(() => {
        let vivo = true;
        api.get(`/vacaciones/trabajador/${trabajadorId}`)
            .then(res => { if (vivo) { setData((res.data as { data: SaldoTrabajadorApi }).data); setFalla(false); } })
            .catch(() => { if (vivo) setFalla(true); });
        return () => { vivo = false; };
    }, [trabajadorId]);

    useEffect(() => (puedeVer ? cargar() : undefined), [puedeVer, cargar, version, recarga]);

    if (!puedeVer || falla) return null;

    const s = data?.saldo ?? null;
    const titulo = <p className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">Vacaciones</p>;

    if (!data) {
        return (
            <section className="rounded-2xl border border-border bg-background p-4" aria-busy="true">
                {titulo}
                <div className="mt-2.5 grid grid-cols-2 gap-3"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
            </section>
        );
    }

    const anular = async (id: number) => {
        try {
            await api.delete(`/vacaciones/movimientos/${id}`);
            toast.success('Movimiento anulado');
            setRecarga(r => r + 1);
        } catch (err) { showApiError(err, 'No se pudo anular'); }
    };

    const kpi = (valor: React.ReactNode, label: string, tono?: string) => (
        <div>
            <p className={cn('text-title-sm font-bold tabular-nums leading-none text-brand-dark', tono)}>{valor}</p>
            <p className="mt-1 text-micro font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
        </div>
    );

    return (
        <section className="rounded-2xl border border-border bg-background p-4">
            <div className="flex items-center justify-between gap-2">
                {titulo}
                {puedeAjustar && data.trabajador.activo && (
                    <div className="flex gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setModal('saldo_inicial')}>Saldo al corte</Button>
                        <Button size="sm" variant="ghost" onClick={() => setModal('ajuste')}>Ajustar</Button>
                    </div>
                )}
            </div>

            {!s ? (
                <p className="mt-2 text-sm text-muted-foreground">Sin fecha de ingreso: no se puede calcular el saldo.</p>
            ) : (<>
                <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-3">
                    {kpi(fmtNumDias(s.disponible), data.trabajador.activo ? 'Días disponibles' : 'Disponibles al irse',
                        s.disponible < 0 || s.acumula ? 'text-amber-600 dark:text-amber-400' : undefined)}
                    {kpi(s.tomados, 'Tomados')}
                    {s.programados > 0 && kpi(s.programados, 'Programados')}
                    {s.programados > 0 && kpi(fmtNumDias(s.despues_programado), 'Después de lo programado',
                        s.despues_programado < 0 ? 'text-amber-600 dark:text-amber-400' : undefined)}
                </div>
                {(s.acumula || s.sin_saldo_inicial || s.disponible < 0 || s.derecho_desde) && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                        {s.acumula && <Chip tone="warning" label="Acumula más de 2 períodos" />}
                        {s.disponible < 0 && <Chip tone="warning" label="Vacaciones adelantadas" />}
                        {s.sin_saldo_inicial && <Chip tone="info" label="Saldo sin cargar: puede venir inflado" />}
                        {s.derecho_desde && <Chip tone="neutral" label={`Puede exigirlas desde el ${fmtFecha(s.derecho_desde)}`} />}
                    </div>
                )}
                <p className="mt-3 border-t border-border pt-2.5 text-caption text-muted-foreground">
                    {s.saldo_inicial
                        ? `Saldo al ${fmtFecha(s.saldo_inicial.fecha)}: ${fmtDias(s.saldo_inicial.dias)}. Desde ahí ganó ${fmtDias(s.ganado)}`
                        : `Desde el ingreso (${fmtFecha(s.ingreso)}) ganó ${fmtDias(s.ganado)}`}
                    {s.ajustes ? `, ajustes ${s.ajustes > 0 ? '+' : ''}${fmtDias(s.ajustes)}` : ''}. Días hábiles (lunes a viernes sin feriados).
                </p>
            </>)}

            {data.movimientos.length > 0 && (
                <div className="mt-2">
                    {/* eslint-disable-next-line no-restricted-syntax -- disclosure */}
                    <button type="button" onClick={() => setVerMovs(v => !v)} aria-expanded={verMovs}
                        className="flex items-center gap-1 text-caption font-semibold text-muted-foreground hover:text-foreground">
                        {verMovs ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        Movimientos ({data.movimientos.length})
                    </button>
                    {verMovs && (
                        <ul className="mt-1.5 space-y-1.5">
                            {data.movimientos.map(m => (
                                <li key={m.id} className={cn('flex items-start justify-between gap-2 text-sm', !m.cuenta && 'opacity-60')}>
                                    <div className="min-w-0">
                                        <p className="font-medium text-brand-dark">
                                            {m.tipo === 'saldo_inicial' ? `Saldo al ${fmtFecha(m.fecha)}: ${fmtDias(m.dias)}` : `Ajuste ${m.dias > 0 ? '+' : ''}${fmtDias(m.dias)} (${fmtFecha(m.fecha)})`}
                                            {!m.cuenta && <span className="ml-1.5 text-caption font-normal text-muted-foreground">· ya no cuenta</span>}
                                        </p>
                                        <p className="text-caption text-muted-foreground break-words">
                                            {[m.motivo, m.creado_por_nombre].filter(Boolean).join(' · ')}
                                        </p>
                                    </div>
                                    {puedeAjustar && (
                                        <IconButton variant="danger" size="sm" aria-label="Anular movimiento"
                                            icon={<Trash2 className="h-4 w-4" />} onClick={() => anular(m.id)} />
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            {modal && (
                <AjusteVacacionesModal trabajadorId={trabajadorId} nombre={data.trabajador.nombre} tipoInicial={modal}
                    onClose={() => setModal(null)} onGuardado={() => setRecarga(r => r + 1)} />
            )}
        </section>
    );
};
