import React, { Suspense, useState } from 'react';
import { useMisIdeasResumen } from '../../hooks/useIdeas';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

// Buzón de ideas (≈45 KB con el visor y la compresión de fotos): se baja al abrirlo, no al entrar (2026-10-21,
// celular lento). `lazyWithRetry` recupera el «chunk viejo» tras un deploy.
const ProponerMejoraModal = lazyWithRetry(() => import('./ProponerMejoraModal'));

/**
 * «Comparte tu idea»: lo abren el menú del computador y «Todo» en el celular. Con novedades abre directo en «Mis ideas».
 * Se baja recién la primera vez que se abre y queda montado (para su animación de cierre).
 */
export const BuzonIdeas: React.FC<{ abierto: boolean; onCerrar: () => void }> = ({ abierto, onCerrar }) => {
    const { novedades } = useMisIdeasResumen();
    const [cargado, setCargado] = useState(false);
    if (abierto && !cargado) setCargado(true);
    if (!cargado) return null;
    return (
        <Suspense fallback={null}>
            <ProponerMejoraModal isOpen={abierto} onClose={onCerrar} pestanaInicial={novedades > 0 ? 'mias' : 'nueva'} />
        </Suspense>
    );
};
