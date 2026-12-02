import { useState } from 'react';
import { payloadStock, porcentajeDescuento, type CampoStock, type PayloadStock } from '../../components/inventario/edicionStockObra';

interface Opciones {
    obraId: number;
    onUpdateStock: (itemId: number, obraId: number, data: PayloadStock) => Promise<boolean>;
    onUpdateDescuento: (obraId: number, porcentaje: number) => Promise<boolean>;
    onRefresh: () => void;
    /** false = tocar una celda no abre la edición (en el celular pide `canEdit`, también para el descuento). */
    puedeEmpezar?: boolean;
}

/**
 * Una celda en edición a la vez en el stock de una obra (StockUbicacionTable). La tabla usa dos: la del
 * escritorio y la del celular (antes eran dos copias de las mismas funciones).
 */
export function useEdicionStockObra({ obraId, onUpdateStock, onUpdateDescuento, onRefresh, puedeEmpezar = true }: Opciones) {
    const [celda, setCelda] = useState<string | null>(null);
    const [valor, setValor] = useState('');

    const empezar = (clave: string, actual: number) => {
        if (!puedeEmpezar) return;
        setCelda(clave);
        setValor(String(actual ?? ''));
    };
    const cancelar = () => { setCelda(null); setValor(''); };

    const guardar = async (itemId: number, campo: CampoStock) => {
        const payload = payloadStock(valor, campo);
        if (!payload) { cancelar(); return; }
        const ok = await onUpdateStock(itemId, obraId, payload);
        if (ok) onRefresh();
        cancelar();
    };
    const guardarDescuento = async () => {
        const porcentaje = porcentajeDescuento(valor);
        if (porcentaje == null) { cancelar(); return; }
        const ok = await onUpdateDescuento(obraId, porcentaje);
        if (ok) onRefresh();
        cancelar();
    };

    return { celda, valor, setValor, empezar, cancelar, guardar, guardarDescuento };
}
