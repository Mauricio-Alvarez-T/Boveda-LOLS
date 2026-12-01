import React, { useRef, useState } from 'react';
import { Check, Eye, Loader2, Paperclip, RefreshCw, Upload } from 'lucide-react';
import { toast } from 'sonner';
import api from '../../services/api';
import type { VehiculoVenta } from '../../types/entities';
import { cn } from '../../utils/cn';
import { Chip } from '../ui/Chip';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { ArchivoVentaViewer } from './ArchivoVentaViewer';
import { errorDe, subirArchivoVenta, type ArchivoVenta } from './ventaArchivos';
import { estadoCierre } from './ventaCierre.modelo';

type Casilla = 'seguro_baja' | 'tag_devuelto' | 'gps_baja';

interface Props {
    venta: VehiculoVenta;
    /** vehiculos.editar: marcar casillas y subir archivos. Sin él, solo se mira. */
    puedeEditar: boolean;
    onCambio: (venta: VehiculoVenta) => void;
}

/**
 * «Cierre de la venta» en la tarjeta de un vehículo vendido (mig 165, dueño 01-dic-2026): comprobante de venta +
 * seguro dado de baja + TAG devuelto (con comprobante opcional) + GPS dado de baja / retirado. Mientras falte algo,
 * desde el día siguiente a la venta les llega un aviso diario a quienes ven Vehículos (backend: avisosPendientes).
 */
export const CierreVenta: React.FC<Props> = ({ venta, puedeEditar, onCambio }) => {
    const [guardando, setGuardando] = useState<Casilla | ArchivoVenta | null>(null);
    const [viendo, setViendo] = useState<ArchivoVenta | null>(null);
    const inputComprobante = useRef<HTMLInputElement>(null);
    const inputTag = useRef<HTMLInputElement>(null);
    const estado = estadoCierre(venta);
    if (!estado.disponible) return null;

    const marcar = async (campo: Casilla, valor: boolean) => {
        setGuardando(campo);
        try {
            const res = await api.put<{ data: VehiculoVenta }>(`/vehiculos/ventas/${venta.id}/cierre`, { [campo]: valor });
            onCambio(res.data.data);
        } catch (err) {
            toast.error(errorDe(err, 'No se pudo guardar el cierre de la venta'));
        } finally { setGuardando(null); }
    };

    const subir = async (cual: ArchivoVenta, e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setGuardando(cual);
        try {
            onCambio(await subirArchivoVenta(venta.id, cual, f));
            toast.success(cual === 'comprobante' ? 'Comprobante de venta guardado' : 'Comprobante del TAG guardado');
        } catch (err) {
            toast.error(errorDe(err, 'No se pudo subir el archivo'));
        } finally { setGuardando(null); }
    };

    const nombreDe = (cual: ArchivoVenta) => (cual === 'comprobante' ? venta.comprobante_nombre : venta.tag_comprobante_nombre) || null;

    /** Archivo: nombre + Ver + Cambiar, o «Subir» (o «Falta» sin permiso). */
    const archivo = (cual: ArchivoVenta, opcional: boolean) => {
        const nombre = nombreDe(cual);
        const subiendo = guardando === cual;
        const abrirSelector = () => (cual === 'comprobante' ? inputComprobante : inputTag).current?.click();
        if (nombre) {
            return (
                <div className="flex min-w-0 items-center gap-1">
                    <span className="min-w-0 truncate text-caption text-muted-foreground" title={nombre}>{nombre}</span>
                    <IconButton size="sm" aria-label={cual === 'comprobante' ? 'Ver comprobante de venta' : 'Ver comprobante del TAG'} title="Ver"
                        onClick={() => setViendo(cual)} icon={<Eye className="h-4 w-4" />} className="h-10 w-10 shrink-0 sm:h-8 sm:w-8" />
                    {puedeEditar && (
                        <IconButton size="sm" aria-label={cual === 'comprobante' ? 'Cambiar comprobante de venta' : 'Cambiar comprobante del TAG'} title="Cambiar"
                            onClick={abrirSelector} disabled={subiendo} className="h-10 w-10 shrink-0 sm:h-8 sm:w-8"
                            icon={subiendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} />
                    )}
                </div>
            );
        }
        if (!puedeEditar) {
            return <span className="text-caption text-muted-foreground">{opcional ? 'Sin comprobante' : 'Falta'}</span>;
        }
        return (
            <Button type="button" variant="outline" size="sm" onClick={abrirSelector} disabled={subiendo}
                leftIcon={subiendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : (opcional ? <Paperclip className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />)}>
                {opcional ? 'Adjuntar (opcional)' : 'Subir'}
            </Button>
        );
    };

    const casilla = (campo: Casilla, texto: string, extra?: React.ReactNode) => {
        const marcada = Boolean(venta[campo]);
        return (
            <div className="flex flex-col gap-1 py-1.5">
                <label className={cn('flex min-h-10 items-center gap-2.5 text-sm', puedeEditar ? 'cursor-pointer' : 'cursor-default')}>
                    <input type="checkbox" checked={marcada} disabled={!puedeEditar || guardando === campo}
                        onChange={e => marcar(campo, e.target.checked)}
                        className="h-5 w-5 shrink-0 accent-brand-primary" />
                    <span className={cn('font-medium', marcada ? 'text-brand-dark' : 'text-muted-foreground')}>{texto}</span>
                    {guardando === campo && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                </label>
                {extra && <div className="pl-7.5">{extra}</div>}
            </div>
        );
    };

    const tieneComprobante = Boolean(venta.comprobante_nombre);

    return (
        <div className="border-t border-border/60 pt-2">
            <div className="flex items-center justify-between gap-2">
                <p className="text-micro uppercase font-bold text-muted-foreground tracking-wide">Cierre de la venta</p>
                {estado.completa
                    ? <Chip tone="success" icon={<Check className="h-3 w-3" />} label="Venta cerrada" />
                    : <Chip tone="warning" label={`Pendiente: ${estado.hechos} de ${estado.total}`} />}
            </div>

            <div className="mt-1 divide-y divide-border/60">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5">
                    <span className={cn('flex min-h-10 items-center gap-2.5 text-sm font-medium', tieneComprobante ? 'text-brand-dark' : 'text-muted-foreground')}>
                        <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded border',
                            tieneComprobante ? 'border-brand-primary bg-brand-primary text-white' : 'border-border')}>
                            {tieneComprobante && <Check className="h-3.5 w-3.5" />}
                        </span>
                        Comprobante de venta
                    </span>
                    {archivo('comprobante', false)}
                </div>
                {casilla('seguro_baja', 'Seguro dado de baja')}
                {casilla('tag_devuelto', 'TAG devuelto', (puedeEditar || venta.tag_comprobante_nombre) ? archivo('tag', true) : null)}
                {casilla('gps_baja', 'GPS dado de baja / retirado')}
            </div>

            <input ref={inputComprobante} type="file" accept=".pdf,image/*" className="hidden" onChange={e => subir('comprobante', e)} />
            <input ref={inputTag} type="file" accept=".pdf,image/*" className="hidden" onChange={e => subir('tag', e)} />

            {viendo && nombreDe(viendo) && (
                <ArchivoVentaViewer ventaId={venta.id} cual={viendo} nombre={nombreDe(viendo)!}
                    descripcion={`${venta.patente} · ${viendo === 'comprobante' ? 'Comprobante de venta' : 'Comprobante de devolución del TAG'}`}
                    onClose={() => setViendo(null)} />
            )}
        </div>
    );
};
