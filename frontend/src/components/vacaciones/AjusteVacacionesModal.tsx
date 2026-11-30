/**
 * Cargar el saldo de vacaciones al corte o ajustarlo (+/−) con motivo (permiso vacaciones.ajustar, mig 164).
 * El saldo al corte es lo que el trabajador tenía DISPONIBLE al terminar ese día; desde el día siguiente
 * Bóveda suma 1,25 por mes y descuenta los días V hábiles.
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import api from '../../services/api';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { showApiError } from '../../utils/toastUtils';
import { hoyYmd } from '../documents/documentosLaborales';
import { aNumero } from '../costos/excelPresupuesto';
import { cn } from '../../utils/cn';

export type TipoMovimiento = 'saldo_inicial' | 'ajuste';

export const AjusteVacacionesModal: React.FC<{
    trabajadorId: number;
    nombre: string;
    tipoInicial: TipoMovimiento;
    onClose: () => void;
    onGuardado: () => void;
}> = ({ trabajadorId, nombre, tipoInicial, onClose, onGuardado }) => {
    const [tipo, setTipo] = useState<TipoMovimiento>(tipoInicial);
    const [fecha, setFecha] = useState(hoyYmd());
    const [dias, setDias] = useState('');
    const [motivo, setMotivo] = useState('');
    const [guardando, setGuardando] = useState(false);

    const n = aNumero(dias);
    const error = dias.trim() === '' ? null
        : n === null ? 'Escribe un número (puede llevar coma: 12,5)'
            : n < -60 || n > 200 ? 'Entre −60 y 200 días'
                : tipo === 'ajuste' && n === 0 ? 'El ajuste no puede ser 0' : null;
    const listo = n !== null && !error && !!fecha && (tipo === 'saldo_inicial' || motivo.trim().length > 0);

    const guardar = async () => {
        if (!listo || n === null) return;
        setGuardando(true);
        try {
            await api.post(`/vacaciones/trabajador/${trabajadorId}/movimientos`, {
                tipo, fecha, dias: n, ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
            });
            toast.success(tipo === 'saldo_inicial' ? 'Saldo al corte guardado' : 'Ajuste guardado');
            onGuardado();
            onClose();
        } catch (err) {
            showApiError(err, 'No se pudo guardar');
        } finally {
            setGuardando(false);
        }
    };

    const opcion = (valor: TipoMovimiento, texto: string) => (
        // eslint-disable-next-line no-restricted-syntax -- control segmentado (radio visual)
        <button type="button" role="radio" aria-checked={tipo === valor} onClick={() => setTipo(valor)}
            className={cn('flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                tipo === valor ? 'bg-card text-brand-dark shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
            {texto}
        </button>
    );

    return (
        <Modal isOpen onClose={onClose} size="sm" title="Vacaciones" description={nombre}
            footer={<>
                <Button variant="ghost" onClick={onClose}>Cancelar</Button>
                <Button onClick={guardar} disabled={!listo} isLoading={guardando}>Guardar</Button>
            </>}>
            <div className="space-y-4">
                <div role="radiogroup" aria-label="Qué vas a registrar" className="flex gap-1 rounded-xl bg-muted p-1">
                    {opcion('saldo_inicial', 'Saldo al corte')}
                    {opcion('ajuste', 'Ajuste')}
                </div>
                <p className="text-caption text-muted-foreground">
                    {tipo === 'saldo_inicial'
                        ? 'Los días hábiles que tenía disponibles al terminar la fecha de corte. Reemplaza el saldo anterior; desde el día siguiente Bóveda suma 1,25 por mes y descuenta las vacaciones registradas.'
                        : 'Suma o resta días al saldo (por ejemplo, feriado progresivo o una corrección). Usa un número negativo para restar.'}
                </p>
                <Input type="date" label={tipo === 'saldo_inicial' ? 'Fecha de corte' : 'Fecha'} value={fecha} max={hoyYmd()}
                    onChange={e => setFecha(e.target.value)} />
                <Input label={tipo === 'saldo_inicial' ? 'Saldo disponible (días hábiles)' : 'Días (+ suma, − resta)'}
                    inputMode="decimal" value={dias} onChange={e => setDias(e.target.value)} error={error ?? undefined}
                    placeholder={tipo === 'saldo_inicial' ? 'Ej: 12,5' : 'Ej: 1 o -2'} />
                <Input label={tipo === 'ajuste' ? 'Motivo' : 'Motivo (opcional)'} value={motivo} maxLength={300}
                    onChange={e => setMotivo(e.target.value)} placeholder={tipo === 'ajuste' ? 'Ej: Feriado progresivo (13 años)' : 'Ej: Saldo informado por contabilidad'} />
            </div>
        </Modal>
    );
};
