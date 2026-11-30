/**
 * Lista de vacaciones pendientes para RRHH, abierta EN el Inicio (`/?vacaciones=acumulan|sin_saldo`):
 * quién acumula más de 2 períodos (art. 70) y quién no tiene saldo cargado. Cada fila abre la ficha;
 * la pestaña «Sin saldo» trae la carga masiva. Permiso vacaciones.ajustar (mig 164).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { TreePalm, FileSpreadsheet } from 'lucide-react';
import api from '../../services/api';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Skeleton } from '../ui/Skeleton';
import { PestanasElasticas } from '../ui/PestanasElasticas';
import { showApiError } from '../../utils/toastUtils';
import { fmtFecha } from '../../utils/format';
import { cn } from '../../utils/cn';
import { CargarSaldosModal } from './CargarSaldosModal';
import { fmtDias, type PendientesApi, type PersonaPendiente } from './vacaciones';

export type VistaPendientes = 'acumulan' | 'sin_saldo';

export const VacacionesPendientesModal: React.FC<{
    vista: VistaPendientes;
    onVista: (v: VistaPendientes) => void;
    onClose: () => void;
    onAbrirFicha: (id: number) => void;
}> = ({ vista, onVista, onClose, onAbrirFicha }) => {
    const [data, setData] = useState<PendientesApi | null>(null);
    const [cargarSaldos, setCargarSaldos] = useState(false);
    const [version, setVersion] = useState(0);

    const cargar = useCallback(() => {
        let vivo = true;
        api.get<{ data: PendientesApi }>('/vacaciones/pendientes')
            .then(r => { if (vivo) setData(r.data.data); })
            .catch(err => showApiError(err, 'No se pudo leer el saldo de vacaciones'));
        return () => { vivo = false; };
    }, []);
    useEffect(() => cargar(), [cargar, version]);

    const lista: PersonaPendiente[] = data ? (vista === 'acumulan' ? data.acumulan : data.sin_saldo) : [];
    const tabs = [
        { key: 'acumulan' as const, label: `Acumulan${data ? ` · ${data.acumulan.length}` : ''}` },
        { key: 'sin_saldo' as const, label: `Sin saldo${data ? ` · ${data.sin_saldo.length}` : ''}` },
    ];

    return (
        <Modal isOpen onClose={onClose} size="md" icon={TreePalm} title="Vacaciones"
            description={vista === 'acumulan'
                ? `Más de ${data?.tope ?? 30} días hábiles disponibles: deben salir antes de que se junte un tercer período (art. 70)`
                : 'Ingresaron antes de que Bóveda registrara sus vacaciones: carga su saldo al corte para que el número sea real'}
            headerAction={vista === 'sin_saldo' ? (
                <Button size="sm" leftIcon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => setCargarSaldos(true)}>Cargar saldos</Button>
            ) : undefined}>
            <PestanasElasticas opciones={tabs} activa={vista} onCambiar={onVista} aria-label="Qué lista ver"
                claseFila="gap-1 w-full"
                claseOpcion="flex h-9 flex-1 items-center justify-center rounded-xl text-section font-semibold"
                claseInactiva="text-muted-foreground hover:text-brand-dark"
                render={t => t.label} />
            <div className="mt-3">
                {!data ? (
                    <div className="space-y-2" aria-busy="true">{[0, 1, 2].map(i => <Skeleton key={i} className="h-12" />)}</div>
                ) : lista.length === 0 ? (
                    <EmptyState title={vista === 'acumulan' ? 'Nadie acumula más de 2 períodos' : 'Todos tienen su saldo cargado'}
                        description="Nada pendiente aquí." />
                ) : (
                    <ul className="divide-y divide-border">
                        {lista.map(p => (
                            <li key={p.id}>
                                {/* eslint-disable-next-line no-restricted-syntax -- fila clicable a lo ancho */}
                                <button type="button" onClick={() => onAbrirFicha(p.id)}
                                    className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-muted">
                                    <span className="min-w-0">
                                        <span className="block truncate text-sm font-semibold text-brand-dark">{p.nombre}</span>
                                        <span className="block truncate text-caption text-muted-foreground">
                                            {[p.cargo, p.obra, `ingreso ${fmtFecha(p.ingreso)}`].filter(Boolean).join(' · ')}
                                        </span>
                                    </span>
                                    <span className={cn('shrink-0 text-sm font-bold tabular-nums',
                                        vista === 'acumulan' ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground')}>
                                        {fmtDias(p.disponible)}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                {vista === 'sin_saldo' && data && lista.length > 0 && (
                    <p className="mt-3 text-caption text-muted-foreground">
                        El número es lo que Bóveda calcula desde el ingreso sin conocer las vacaciones tomadas antes: puede venir inflado.
                    </p>
                )}
            </div>
            {cargarSaldos && (
                <CargarSaldosModal onClose={() => setCargarSaldos(false)} onGuardado={() => setVersion(v => v + 1)} />
            )}
        </Modal>
    );
};
