import React from 'react';

/**
 * Ícono de «Centro de control» (dos interruptores, como el de Mac y iPhone): un botón que junta varios controles.
 * `claseHueco` = el color del fondo del botón (`fill-…`), para el hueco del interruptor de abajo.
 */
export const IconoCentroControl: React.FC<{ className?: string; claseHueco?: string }> = ({ className, claseHueco = 'fill-muted' }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={className} aria-hidden>
        <rect x="2.5" y="3.5" width="19" height="7.5" rx="3.75" />
        <circle cx="17.6" cy="7.25" r="1.6" fill="currentColor" stroke="none" />
        <rect x="2.5" y="13" width="19" height="7.5" rx="3.75" fill="currentColor" />
        <circle cx="6.4" cy="16.75" r="1.9" stroke="none" className={claseHueco} />
    </svg>
);
