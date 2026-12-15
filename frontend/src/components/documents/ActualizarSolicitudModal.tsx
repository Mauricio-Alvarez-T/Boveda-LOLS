import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import api from '../../services/api';
import { showApiError } from '../../utils/toastUtils';
import type { Documento } from '../../types/entities';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

interface Props {
    documento: Documento;
    onClose: () => void;
    /** Tras actualizar: recargar la lista (la ficha nueva reemplaza a la anterior). */
    onActualizado: () => void;
}

/**
 * Rehacer la Ficha de Solicitud de Ingreso con los datos corregidos en la ficha del trabajador (pedido de
 * Daphne y Paula, 2026-12-14: la ficha seguía con el año equivocado aunque la fecha ya estaba corregida).
 * Solo aparece cuando hay algo distinto (`solicitud_cambios`, lo calcula el servidor). La ficha nueva lleva
 * al pie qué se corrigió, cuándo y quién; la anterior sale de la lista.
 */
export const ActualizarSolicitudModal: React.FC<Props> = ({ documento: d, onClose, onActualizado }) => {
    const [guardando, setGuardando] = useState(false);
    const cambios = d.solicitud_cambios ?? [];

    const cerrar = () => { if (!guardando) onClose(); };

    const confirmar = async () => {
        setGuardando(true);
        try {
            await api.post(`/documentos-laborales/${d.id}/actualizar-solicitud`);
            toast.success('Solicitud de Ingreso actualizada con los datos de la ficha');
            onClose();
            onActualizado();
        } catch (err) {
            showApiError(err, 'No se pudo actualizar la Solicitud de Ingreso');
        } finally {
            setGuardando(false);
        }
    };

    return (
        <Modal
            isOpen
            onClose={cerrar}
            size="md"
            title="Actualizar Solicitud de Ingreso"
            description="Con los datos corregidos en la ficha del trabajador"
            footer={
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button variant="ghost" onClick={cerrar} disabled={guardando}>Volver</Button>
                    <Button onClick={confirmar} isLoading={guardando} disabled={guardando} leftIcon={<RefreshCw className="h-4 w-4" />}>
                        {guardando ? 'Actualizando…' : 'Actualizar'}
                    </Button>
                </div>
            }
        >
            <div className="space-y-3 text-sm">
                <p className="text-muted-foreground">La Solicitud de Ingreso se vuelve a hacer con estos datos:</p>
                <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                    {cambios.map(c => (
                        <li key={c.etiqueta} className="px-3 py-2">
                            <p className="text-xs font-semibold text-muted-foreground">{c.etiqueta}</p>
                            <p className="mt-0.5 break-words text-brand-dark">
                                <span className="text-muted-foreground line-through">{c.de}</span>
                                <span aria-hidden="true"> → </span>
                                <span className="sr-only"> cambia a </span>
                                <b>{c.a}</b>
                            </p>
                        </li>
                    ))}
                </ul>
                <p className="text-muted-foreground">
                    La anterior se reemplaza y al pie de la nueva queda anotado qué se corrigió, cuándo y quién.
                    Si ya la habías impreso, imprime la nueva.
                </p>
            </div>
        </Modal>
    );
};
