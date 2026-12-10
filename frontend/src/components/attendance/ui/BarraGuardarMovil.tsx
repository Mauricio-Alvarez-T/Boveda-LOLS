import React from 'react';
import { CircleCheck, Lock, RotateCcw, WifiOff, AlertTriangle } from 'lucide-react';
import { Button } from '../../ui/Button';
import WhatsAppIcon from '../../ui/WhatsAppIcon';
import { cn } from '../../../utils/cn';
import type { Barra } from '../barraGuardar';

interface BarraGuardarMovilProps {
    barra: Barra;
    /** El último fallo fue sin respuesta del servidor (ícono de sin señal). */
    sinSenal: boolean;
    onGuardar: () => void;
    onWhatsApp: () => void;
}

/**
 * Barra de abajo de «Pasar lista» en el celular (propuesta A, dueño 2026-12-04): al alcance del pulgar, dice qué falta
 * y tiene UN botón que cambia de oficio — «Guardar» (rojo mientras falte, regla de Marcos 2026-11-27) y, guardada la
 * lista, «Enviar por WhatsApp». Va dentro de la columna de la lista (no `fixed`): nunca tapa la última fila. Solo celular.
 */
export const BarraGuardarMovil: React.FC<BarraGuardarMovilProps> = ({ barra, sinSenal, onGuardar, onWhatsApp }) => {
    const pie = 'md:hidden shrink-0 border-t px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]';

    if (barra.tipo === 'fallo') {
        const Icono = sinSenal ? WifiOff : AlertTriangle;
        return (
            <div role="alert" className={cn(pie, 'flex flex-col gap-2.5 border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30')}>
                <div className="flex items-start gap-2.5">
                    <Icono className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-amber-950 dark:text-amber-100">{barra.titulo}</p>
                        <p className="text-xs text-amber-900/80 dark:text-amber-200/80">{barra.detalle}</p>
                    </div>
                </div>
                <Button onClick={onGuardar} className="h-12 w-full rounded-full text-base font-bold" leftIcon={<RotateCcw className="h-4 w-4" />}>
                    Reintentar guardar
                </Button>
            </div>
        );
    }

    const guardada = barra.tipo === 'guardada';
    return (
        <div className={cn(pie, 'flex items-center gap-3 border-border bg-card')}>
            {/* En 360 px el visto no cabe junto a «Lista guardada» y el botón de WhatsApp: el texto manda. */}
            {guardada && <CircleCheck className="h-5 w-5 shrink-0 text-brand-primary max-[379px]:hidden" aria-hidden />}
            {barra.tipo === 'info' && barra.candado && <Lock className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />}
            <div className="min-w-0 flex-1" aria-live="polite">
                <p className={cn('truncate text-sm font-bold', guardada ? 'text-brand-primary' : 'text-foreground')}>{barra.titulo}</p>
                {barra.detalle && <p className="truncate text-xs text-muted-foreground">{barra.detalle}</p>}
            </div>
            {(barra.tipo === 'guardar' || barra.tipo === 'guardando') && (
                <Button
                    onClick={onGuardar}
                    isLoading={barra.tipo === 'guardando'}
                    className={cn(
                        'h-12 shrink-0 rounded-full px-6 text-base font-bold',
                        barra.tipo === 'guardar' && barra.rojo && 'bg-red-600 text-white shadow-red-600/20 hover:bg-red-700 active:bg-red-800'
                    )}
                >
                    Guardar
                </Button>
            )}
            {guardada && barra.whatsapp && (
                <Button onClick={onWhatsApp} className="h-12 shrink-0 rounded-full px-4 text-sm font-bold" leftIcon={<WhatsAppIcon className="h-4 w-4" />}>
                    Enviar por WhatsApp
                </Button>
            )}
        </div>
    );
};
