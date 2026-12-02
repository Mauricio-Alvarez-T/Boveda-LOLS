/**
 * Edición en línea del stock de una obra (StockUbicacionTable): lo que se guarda según lo tecleado. Pura, sin
 * DOM; la usan las dos ediciones (celular y escritorio) a través de useEdicionStockObra.
 */

export type CampoStock = 'cantidad' | 'valor_arriendo';
export type PayloadStock = { cantidad: number } | { valor_arriendo_override: number };

/** null = no se guarda (vacío, texto o negativo): la edición se cancela. La cantidad va redondeada. */
export function payloadStock(valor: string, campo: CampoStock): PayloadStock | null {
    const num = parseFloat(valor);
    if (isNaN(num) || num < 0) return null;
    return campo === 'cantidad' ? { cantidad: Math.round(num) } : { valor_arriendo_override: num };
}

/** Porcentaje de descuento de la obra: 0 a 100. null = fuera de rango o no numérico (se cancela). */
export function porcentajeDescuento(valor: string): number | null {
    const num = parseFloat(valor);
    return isNaN(num) || num < 0 || num > 100 ? null : num;
}
