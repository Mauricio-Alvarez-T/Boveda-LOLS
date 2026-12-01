import api from '../../services/api';
import { compressImage } from '../../utils/compressImage';
import type { VehiculoVenta } from '../../types/entities';

/** Archivos de una venta (mig 165): el comprobante de venta y el del TAG (este último opcional). */
export type ArchivoVenta = 'comprobante' | 'tag';

export const urlArchivoVenta = (ventaId: number, cual: ArchivoVenta) => `/vehiculos/ventas/${ventaId}/archivo/${cual}`;

/**
 * Sube (o cambia) un archivo de la venta. Las fotos se comprimen como los documentos de Vehículos; lo que siga
 * pesando más de 10 MB se rechaza antes de mandarlo. Devuelve la venta actualizada.
 */
export async function subirArchivoVenta(ventaId: number, cual: ArchivoVenta, f: File): Promise<VehiculoVenta> {
    const archivo = await compressImage(f, { maxBytes: 500 * 1024 });
    if (archivo.size > 10 * 1024 * 1024) throw new Error('El archivo pesa más de 10 MB');
    const fd = new FormData();
    fd.append('archivo', archivo);
    const res = await api.put<{ data: VehiculoVenta }>(urlArchivoVenta(ventaId, cual), fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    return res.data.data;
}

/** Mensaje de error de la API (o del propio archivo) con un texto por defecto. */
export const errorDe = (err: unknown, porDefecto: string) =>
    (err as { response?: { data?: { error?: string } } })?.response?.data?.error
    || (err instanceof Error && err.message === 'El archivo pesa más de 10 MB' ? err.message : porDefecto);
