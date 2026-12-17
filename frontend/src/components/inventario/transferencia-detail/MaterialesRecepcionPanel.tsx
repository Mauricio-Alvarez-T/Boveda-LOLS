import React, { useState } from 'react';
import { Button } from '../../ui/Button';
import { useFormDirtyProtection } from '../../../hooks/useFormDirtyProtection';

/**
 * Panel de recepción del flujo "Solicitud de Materiales" (sin tabla de ítems:
 * solo observación + parcial/total). Va dentro de un Modal, que pone el título y el marco.
 */
const MaterialesRecepcionPanel: React.FC<{
    loading: boolean;
    onConfirm: (observacion: string, tipo: 'parcial' | 'total') => void;
    onCancel: () => void;
    /** Si ya hubo viajes previos (estado recepcion_parcial), ajusta los textos. */
    yaIniciada?: boolean;
}> = ({ loading, onConfirm, onCancel, yaIniciada = false }) => {
    const [obs, setObs] = useState('');
    useFormDirtyProtection(obs.trim() !== '');
    return (
        <div className="space-y-3">
            <p className="text-label text-muted-foreground">
                Registra lo que llegó en este viaje. Si la entrega viene en <strong>varios viajes</strong>, usa
                {' '}<strong>"Registrar viaje"</strong> (la solicitud queda abierta y queda el registro con tu nombre);
                cuando llegue <strong>todo</strong>, usa <strong>"Cerrar entrega"</strong>. Anota las diferencias si aplica.
            </p>
            <textarea value={obs} onChange={e => setObs(e.target.value)} rows={3}
                placeholder='Observaciones de este viaje (ej. "llegaron 10, se usaron 6, sobran 4")...'
                className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-card resize-none outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <Button variant="secondary" onClick={() => onConfirm(obs.trim(), 'parcial')} disabled={loading} className="flex-1">
                    {loading ? '...' : (yaIniciada ? 'Registrar otro viaje' : 'Registrar viaje (parcial)')}
                </Button>
                <Button variant="primary" onClick={() => onConfirm(obs.trim(), 'total')} disabled={loading} className="flex-1">
                    {loading ? 'Confirmando...' : 'Cerrar entrega (total)'}
                </Button>
            </div>
            <Button variant="ghost" onClick={onCancel} className="w-full">Cancelar</Button>
        </div>
    );
};

export default MaterialesRecepcionPanel;
