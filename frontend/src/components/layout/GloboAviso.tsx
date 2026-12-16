import React from 'react';
import { cn } from '../../utils/cn';

/** Número sobre el ícono de un módulo (celular): rojo = vencido, ámbar = por hacer. En 0 no sale. */
export const GloboAviso: React.FC<{ n: number | undefined; urgente?: boolean; className?: string }> = ({ n, urgente, className }) => (
    n ? (
        <span aria-hidden className={cn('absolute h-[18px] min-w-[18px] rounded-full px-1 text-center text-label font-bold leading-[18px] tabular-nums',
            urgente ? 'bg-red-600 text-white' : 'bg-amber-400 text-amber-950', className)}>
            {n > 99 ? '99+' : n}
        </span>
    ) : null
);
