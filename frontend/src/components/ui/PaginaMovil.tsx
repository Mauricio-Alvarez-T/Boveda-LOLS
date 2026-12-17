import React, { useId } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft } from 'lucide-react';
import { Button } from './Button';
import { cn } from '../../utils/cn';
import { ENTRADA_PAGINA } from '../../utils/movimiento';

interface CabeceraPaginaProps {
    onVolver: () => void;
    titulo: React.ReactNode;
    subtitulo?: React.ReactNode;
    /** Acción a la derecha (Guardar, descargar…). */
    derecha?: React.ReactNode;
    idTitulo?: string;
}

/**
 * Cabecera de una página completa del celular: «← Volver» a la izquierda, el título (y un subtítulo) al centro y una
 * acción a la derecha. Los lados miden lo mismo para que el título quede al centro. Es la de «Nueva solicitud».
 */
export const CabeceraPagina: React.FC<CabeceraPaginaProps> = ({ onVolver, titulo, subtitulo, derecha, idTitulo }) => (
    <div className="shrink-0 flex items-center gap-2 border-b border-border bg-card pl-1 pr-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <div className="flex min-w-[5.5rem] shrink-0">
            <Button variant="ghost" onClick={onVolver} leftIcon={<ArrowLeft className="h-4 w-4" />}>Volver</Button>
        </div>
        <div className="min-w-0 flex-1 text-center">
            {/* Parten línea, nunca «…» (dueño 2026-10-21, como en el Modal): si es largo, la cabecera crece. */}
            <h2 id={idTitulo} className="break-words text-base font-bold leading-tight text-brand-dark">{titulo}</h2>
            {subtitulo && <p className="break-words text-caption leading-snug text-muted-foreground">{subtitulo}</p>}
        </div>
        <div className="flex min-w-[5.5rem] shrink-0 items-center justify-end gap-2">{derecha}</div>
    </div>
);

export interface MarcoPaginaProps extends Omit<CabeceraPaginaProps, 'idTitulo'> {
    /** Botones de abajo, fuera del scroll (Cancelar / Guardar…). */
    pie?: React.ReactNode;
    /** El contenido maneja su propio scroll (columna flex sin relleno). */
    sinPadding?: boolean;
    children: React.ReactNode;
}

/**
 * Página completa del celular (< 768 px) para las ventanas de acción, en vez de la hoja que sube desde abajo: en el
 * iPhone la hoja se cerraba con un gesto y se perdía el trabajo (pedido del dueño 2026-12-17, docs/MAPA_VENTANAS_MOVIL.md).
 * El modelo es «Nueva solicitud» de Inventario. Para una ventana que ya es `Modal`, basta `movil="pagina"`.
 *
 * Ocupa toda la pantalla y ningún gesto la cierra: solo «Volver», los botones de la página o el Atrás del teléfono
 * (`useAtrasDelTelefono`, lo pone quien la abre). Va dentro de un `AnimatePresence` en el `body` (el del `Modal`), en
 * z 1000 como los `Modal`: lo que se abre encima después queda arriba por orden.
 */
export const MarcoPagina: React.FC<MarcoPaginaProps> = ({ pie, sinPadding, children, ...cabecera }) => {
    const idTitulo = useId();
    return (
        <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={idTitulo}
            {...ENTRADA_PAGINA}
            className="fixed inset-0 z-[1000] flex flex-col bg-card"
        >
            <CabeceraPagina {...cabecera} idTitulo={idTitulo} />
            <div className={cn('relative min-h-0 flex-1', sinPadding ? 'flex flex-col overflow-hidden' : cn('overflow-y-auto overscroll-contain px-4 pt-4 custom-scrollbar',
                // Sin pie, lo último no queda bajo la franja del iPhone.
                pie ? 'pb-4' : 'pb-[max(1rem,env(safe-area-inset-bottom))]'))}>
                {children}
            </div>
            {pie && (
                <div className="shrink-0 flex items-center justify-end gap-3 border-t border-border bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                    {pie}
                </div>
            )}
        </motion.div>
    );
};
