import React, { useEffect, useState } from 'react';
import api from '../../services/api';
import { VisorAdjunto } from '../ui/VisorAdjunto';
import { urlArchivoVenta, type ArchivoVenta } from './ventaArchivos';

/**
 * Comprobante de una venta (o del TAG), mig 165: se baja por el endpoint autenticado (blob) y se muestra en el visor
 * común — mismo patrón que la factura de inventario (FacturaArchivoViewer). El padre lo monta solo cuando hay archivo.
 */
export const ArchivoVentaViewer: React.FC<{
    ventaId: number;
    cual: ArchivoVenta;
    nombre: string;
    descripcion?: React.ReactNode;
    onClose: () => void;
}> = ({ ventaId, cual, nombre, descripcion, onClose }) => {
    const [url, setUrl] = useState<string | null>(null);
    const [mime, setMime] = useState('');
    const [size, setSize] = useState(0);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let objectUrl: string | null = null;
        let cancelado = false;
        api.get(urlArchivoVenta(ventaId, cual), { responseType: 'blob' })
            .then(res => {
                if (cancelado) return;
                const tipo = res.headers['content-type'] || 'application/octet-stream';
                const blob = new Blob([res.data], { type: tipo });
                objectUrl = URL.createObjectURL(blob);
                setUrl(objectUrl);
                setMime(tipo);
                setSize(blob.size);
                setCargando(false);
            })
            .catch(() => {
                if (cancelado) return;
                setError('No se pudo abrir el comprobante. Vuelve a intentarlo.');
                setCargando(false);
            });
        return () => {
            cancelado = true;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [ventaId, cual]);

    return (
        <VisorAdjunto url={url} mime={mime} nombre={nombre} size={size} cargando={cargando} error={error}
            onClose={onClose} descripcion={descripcion} />
    );
};
