import React, { useEffect } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, PackageOpen, AlertTriangle } from 'lucide-react';
import { AVISO_SOLICITUD } from '../../../utils/avisos';
import { Modal } from '../../ui/Modal';
import { Button } from '../../ui/Button';
import WhatsAppIcon from '../../ui/WhatsAppIcon';
import { transferenciaEstadoConfig as estadoConfig } from '../../../utils/statusConfig';
import { transferenciaRoute } from '../../../utils/formatBodega';
import { prepareAndShareWithToast } from '../../../utils/whatsappShare';
import { buildTransferenciaWhatsappText, type WhatsappCustomItem } from '../../../utils/transferenciaWhatsApp';
import { enlaceSolicitud } from '../../../utils/enlaceSolicitud';
import type { Transferencia, TransferenciaItem } from '../../../types/entities';

export type ResumenAccionTipo = 'crear' | 'aprobar' | 'recibir_total' | 'recibir_parcial';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    /** Transferencia FRESCA (post-refetch): trae `items` e `items_custom` actualizados. */
    t: Transferencia | null;
    tipo: ResumenAccionTipo;
}

const COPY: Record<ResumenAccionTipo, { title: string; subtitle: string }> = {
    crear: {
        title: 'Solicitud enviada',
        subtitle: 'Quedó registrada. Comparte el respaldo por WhatsApp para que el resto se entere.',
    },
    aprobar: {
        title: 'Solicitud aprobada',
        subtitle: 'Avisa por WhatsApp lo que se aprobó (transportista / obra de destino).',
    },
    recibir_total: {
        title: 'Recepción registrada',
        subtitle: 'Se cerró la recepción. Comparte el comprobante de lo recibido.',
    },
    recibir_parcial: {
        title: 'Recepción parcial registrada',
        subtitle: 'Se registró lo que llegó; aún quedan ítems por recibir. Comparte el avance.',
    },
};

/**
 * Modal-resumen que se abre TRAS una acción exitosa (crear / aprobar / recibir
 * total / recibir parcial). Muestra qué pasó + el PREVIEW exacto del respaldo y
 * deja el botón de WhatsApp acá para que quede claro CUÁNDO se envía en el flujo.
 *
 * Toma solo `t` (la TRF fresca) y `tipo`; deriva ruta/estado/ítems internamente
 * (misma fuente que el ícono siempre-visible de TransferenciaDetail).
 */
const ResumenAccionModal: React.FC<Props> = ({ isOpen, onClose, t, tipo }) => {
    // En el celular el aviso verde («Transferencia aprobada») caía encima de «Cerrar» y «Enviar por WhatsApp»: el resumen
    // ya dice lo mismo, así que se quita (2026-12-23). Por id: los errores y los demás avisos siguen.
    const visible = isOpen && t !== null;
    useEffect(() => {
        if (visible && window.matchMedia('(max-width: 767.98px)').matches) toast.dismiss(AVISO_SOLICITUD);
    }, [visible]);

    if (!t) return null;

    const cfg = estadoConfig[t.estado] || estadoConfig.pendiente;
    const { origen, destino } = transferenciaRoute(t);
    const items: TransferenciaItem[] = t.items || [];
    const itemsCustom = ((t as { items_custom?: WhatsappCustomItem[] }).items_custom) || [];

    // Una recepción "total" puede cerrar igual en `recibida` PERO con discrepancia
    // (el backend registra la diferencia y el preview muestra "_Enviadas: N (±x)_").
    // Detectamos ese caso para que el copy del modal NO afirme un cierre limpio
    // mientras su propio preview muestra el faltante/sobrante.
    const cerroTotal = tipo === 'recibir_total' && t.estado === 'recibida';
    // Solo los ítems de catálogo generan diferencia pendiente (y mueven stock); los personalizados no.
    const difCatalogo = cerroTotal && items.some(it => it.cantidad_enviada != null && it.cantidad_recibida != null
        && Number(it.cantidad_enviada) !== Number(it.cantidad_recibida));
    const cerroConDiscrepancia = cerroTotal && (
        difCatalogo
        || itemsCustom.some(it => {
            const aprobada = it.cantidad_aprobada != null ? Number(it.cantidad_aprobada) : Number(it.cantidad);
            return it.cantidad_recibida != null && Number(it.cantidad_recibida) !== aprobada;
        })
    );

    const copy = cerroConDiscrepancia
        ? {
            title: 'Recepción registrada con diferencia',
            subtitle: difCatalogo
                // Regla del dueño (2026-10-21): al stock entra lo enviado; la diferencia la revisa Inventario.
                ? 'Se cerró la recepción, pero lo declarado no calza con lo enviado. Al stock entró solo lo enviado: la diferencia queda pendiente y la revisa Inventario (la aprueba o la rechaza). Comparte el comprobante.'
                : 'Se cerró la recepción, pero las cantidades no calzan con lo enviado. Revisa la diferencia y comparte el comprobante.',
        }
        : COPY[tipo];

    const text = buildTransferenciaWhatsappText({
        t, items, itemsCustom, estadoLabel: cfg.label, origen, destino, enlace: enlaceSolicitud(t.id),
    });

    const HeaderIcon = cerroConDiscrepancia ? AlertTriangle
        : tipo === 'recibir_parcial' ? PackageOpen
        : CheckCircle2;

    const handleEnviar = async () => {
        await prepareAndShareWithToast({
            text,
            title: `Transferencia ${t.codigo}`,
            toastId: `wa-transfer-${t.id}`,
        });
        // Cerramos para que el toast con "ENVIAR AHORA" quede a la vista.
        onClose();
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={
                <span className="flex items-center gap-2">
                    {/* Diferencia = pendiente de revisión → ámbar (DS: el rojo es error/destructivo, no «pendiente»). */}
                    <HeaderIcon className={`h-5 w-5 shrink-0 ${cerroConDiscrepancia ? 'text-amber-600 dark:text-amber-400' : 'text-brand-primary'}`} />
                    {copy.title}
                </span>
            }
            size="md"
            footer={
                <>
                    <Button variant="ghost" size="sm" onClick={onClose}>Cerrar</Button>
                    <Button
                        variant="primary"
                        size="sm"
                        onClick={handleEnviar}
                        leftIcon={<WhatsAppIcon className="h-4 w-4" />}
                    >
                        Enviar por WhatsApp
                    </Button>
                </>
            }
        >
            <div className="space-y-3">
                <p className="text-sm text-muted-foreground">{copy.subtitle}</p>

                {/* Recap compacto: código + ruta + estado */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className="font-black text-brand-dark">{t.codigo}</span>
                    <span className="text-muted-foreground">{origen} → {destino}</span>
                    <span className={`ml-auto px-2 py-0.5 rounded-full border font-bold ${cfg.classes}`}>
                        {cfg.label}
                    </span>
                </div>

                {/* Preview EXACTO del respaldo que se enviará */}
                <div>
                    <p className="text-label font-semibold text-muted-foreground mb-1.5">
                        Mensaje que se enviará:
                    </p>
                    <pre className="bg-muted/60 border border-border rounded-xl p-3 text-xs text-foreground whitespace-pre-wrap break-words leading-relaxed max-h-[42vh] overflow-y-auto custom-scrollbar font-sans">
                        {text}
                    </pre>
                </div>
            </div>
        </Modal>
    );
};

export default ResumenAccionModal;
