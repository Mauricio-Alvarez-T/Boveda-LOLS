import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '../../ui/Modal';
import { Button } from '../../ui/Button';
import { useAuth } from '../../../context/AuthContext';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { showConfirmToast } from '../../../utils/toastUtils';
import { useNuevoMovimientoData } from '../../../hooks/inventario/useNuevoMovimientoData';
import { nombresPasos, useWizardEngine } from './wizardEngine';
import { NuevoMovimientoWizardView } from './NuevoMovimientoWizardView';
import {
    borrarBorrador, contarItems, guardarBorrador, leerBorrador, marcarCerrada, quitarInexistentes, tieneContenido,
    type EstadoSolicitud,
} from './borradorSolicitud';
import type { PermisosMovimiento, MovimientoResuelto } from '../../../utils/inferMovimiento';

const horaCorta = (iso: string): string => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
};

/**
 * El Atrás del teléfono (botón o gesto de Android, deslizar desde el borde en iPhone con Safari) mientras la página
 * completa está abierta: deja una entrada propia en el historial y, al usarla, `alAtras` decide. Si devuelve true
 * (retrocedió un paso) se vuelve a poner la entrada; si devuelve false (cerró) no. Al cerrar por un botón se saca la
 * entrada que quedó, para que el Atrás siguiente no apunte a la misma pantalla.
 */
function useAtrasDelTelefono(activo: boolean, alAtras: () => boolean) {
    const ref = useRef(alAtras);
    useEffect(() => { ref.current = alAtras; });
    useEffect(() => {
        if (!activo) return;
        const poner = () => window.history.pushState({ ...(window.history.state ?? {}), solicitudAbierta: true }, '');
        poner();
        let puesta = true;
        const onPop = () => {
            if (ref.current()) poner();
            else puesta = false;
        };
        window.addEventListener('popstate', onPop);
        return () => {
            window.removeEventListener('popstate', onPop);
            if (puesta && window.history.state?.solicitudAbierta) window.history.back();
        };
    }, [activo]);
}

/**
 * Wizard adaptativo del alta (Fase 4 / 4.1). DOS modos, gated por permiso desde el
 * panel padre:
 * - "pedir": el jefe de obra SOLO elige obra destino + ítems (con indicador de
 *   disponibilidad). Origen fijo = central (lo decide quien aprueba). → solicitud /
 *   solicitud_materiales.
 * - "mover": origen físico (que el usuario conoce) + destino → inferMovimiento deduce
 *   devolución / intra-obra / intra-bodega / push directo / orden de gerencia.
 * El backend no cambia: `onSubmit` recibe el resultado tipado y el padre lo despacha.
 *
 * Wrapper fino: la carga de datos vive en `useNuevoMovimientoData`, el estado +
 * derivaciones en `useWizardEngine`, y la UI en `NuevoMovimientoWizardView` (esos 3
 * los reusa el Centro de ayuda con datos de ejemplo). Aquí se compone + el contenedor.
 *
 * Contenedor (04-12-2026, propuesta B elegida por el dueño): en escritorio el Modal de siempre; en el celular una
 * PÁGINA COMPLETA, sin hoja que se cierre al deslizar, con «Volver» y el Atrás del teléfono retrocediendo de a un
 * paso. En «Pedir» la lista se guarda en el teléfono con cada cambio (`borradorSolicitud`): al volver a abrir el
 * asistente se retoma donde quedó, y si la app se cerró con la página en pantalla, Bóveda la abre sola al entrar.
 */
export const NuevoMovimientoWizard: React.FC<{
    isOpen: boolean;
    modo: 'pedir' | 'mover';
    onClose: () => void;
    hasPermission: (p: string) => boolean;
    onSubmit: (resuelto: MovimientoResuelto) => Promise<{ id: number; codigo: string } | null>;
}> = ({ isOpen, modo, onClose, hasPermission, onSubmit }) => {
    const { data, loadingData, reload } = useNuevoMovimientoData();
    const { user, verComo } = useAuth();
    const movil = !useMediaQuery('(min-width: 768px)');

    const permisos: PermisosMovimiento = useMemo(() => ({
        solicitar: hasPermission('inventario.transferencias.solicitar'),
        solicitudMateriales: hasPermission('inventario.transferencias.solicitud_materiales'),
        pushDirecto: hasPermission('inventario.transferencias.push_directo'),
        intraBodega: hasPermission('inventario.transferencias.intra_bodega'),
        devolucion: hasPermission('inventario.transferencias.devolucion'),
        intraObra: hasPermission('inventario.transferencias.intra_obra'),
        ordenGerencia: hasPermission('inventario.transferencias.orden_gerencia'),
    }), [hasPermission]);

    const engine = useWizardEngine(modo, data, permisos);
    const { reset, hidratar, setPaso, setCart } = engine;

    // Borrador solo en «Pedir» y con la sesión propia (en «Ver como» no se escribe en nombre de otro).
    const usuarioId = modo === 'pedir' && !verComo && user?.id ? user.id : null;
    const [hidratado, setHidratado] = useState(false);
    const [retomada, setRetomada] = useState<{ items: number; hora: string } | null>(null);
    const enviada = useRef(false);

    // Reset de inputs + carga de datos al abrir (igual que antes; modo entra vía reset).
    // También se resetea al CERRAR: así la vista siempre monta en el paso 0 con dirección 0 y no
    // entra "deslizando" desde el paso donde quedó (diseno.md §9.7: el primer montaje es estático),
    // ni muestra un frame del paso viejo. Lo que se desvanece es el elemento congelado que retiene
    // el AnimatePresence del Modal, así que el reset no cambia la salida.
    // Al abrir, si hay borrador, se vuelve a él; al cerrar, queda guardado pero ya no se reabre solo.
    useEffect(() => {
        reset();
        enviada.current = false;
        if (isOpen) {
            reload();
            const b = usuarioId ? leerBorrador(usuarioId) : null;
            if (b && tieneContenido(b)) hidratar(b);
            setRetomada(b && tieneContenido(b) ? { items: contarItems(b), hora: horaCorta(b.guardado_at) } : null);
            setHidratado(true);
        } else {
            setHidratado(false);
            setRetomada(null);
            if (usuarioId) marcarCerrada(usuarioId);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, reset, reload]);

    const { paso, origen, destino, ordenGerencia, cart, customItems, motivo, observaciones, requierePionetas, cantidadPionetas } = engine;
    const estado: EstadoSolicitud = useMemo(() => ({
        paso, origen, destino, ordenGerencia, cart, customItems, motivo, observaciones, requierePionetas, cantidadPionetas,
    }), [paso, origen, destino, ordenGerencia, cart, customItems, motivo, observaciones, requierePionetas, cantidadPionetas]);
    const hayAlgo = tieneContenido(estado);

    // Cada cambio se escribe al tiro (sin esperas): si el sistema cierra la app un segundo después, ya está guardado.
    // Solo con la página abierta y ya hidratada: el reset de abrir/cerrar nunca pisa lo guardado.
    useEffect(() => {
        if (!isOpen || !hidratado || !usuarioId || enviada.current) return;
        if (tieneContenido(estado)) guardarBorrador(usuarioId, estado, true);
        else borrarBorrador(usuarioId);
    }, [isOpen, hidratado, usuarioId, estado]);

    // Ítems dados de baja mientras el borrador esperaba: se sacan del carrito y se avisa.
    useEffect(() => {
        if (!retomada || loadingData || !data.catalogo.length) return;
        const r = quitarInexistentes(cart, new Set(data.catalogo.map(i => i.id)));
        if (r.quitados) {
            setCart(r.cart);
            toast.info(r.quitados === 1 ? '1 ítem ya no está en el catálogo y se quitó de la lista.' : `${r.quitados} ítems ya no están en el catálogo y se quitaron de la lista.`);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [retomada, loadingData, data.catalogo]);

    // El borrador se borra solo cuando Bóveda confirma la solicitud; si el envío falla, queda.
    const enviar = useCallback(async (r: MovimientoResuelto) => {
        const res = await onSubmit(r);
        if (res && usuarioId) { enviada.current = true; borrarBorrador(usuarioId); }
        return res;
    }, [onSubmit, usuarioId]);

    const empezarDeCero = () => showConfirmToast({
        message: '¿Borrar la lista y empezar de cero?',
        confirmLabel: 'Borrar',
        cancelLabel: 'No',
        onConfirm: () => {
            if (usuarioId) borrarBorrador(usuarioId);
            reset();
            setRetomada(null);
        },
    });

    const volver = useCallback((): boolean => {
        if (paso > 0) { setPaso(p => p - 1); return true; }
        onClose();
        return false;
    }, [paso, setPaso, onClose]);
    useAtrasDelTelefono(isOpen && movil, volver);

    const titulo = modo === 'pedir' ? 'Nueva solicitud' : 'Mover stock';

    const aviso = retomada && (
        <div role="status" className="rounded-2xl bg-brand-primary/10 px-4 py-3 flex flex-col gap-2.5">
            <div className="flex items-start gap-2.5">
                <RotateCcw className="h-5 w-5 shrink-0 text-brand-primary mt-0.5" />
                <div className="min-w-0">
                    <p className="text-sm font-bold text-brand-dark">Retomamos tu solicitud donde quedó</p>
                    <p className="text-caption text-muted-foreground">
                        {retomada.items === 1 ? '1 ítem' : `${retomada.items} ítems`} con sus cantidades{retomada.hora ? `, guardada a las ${retomada.hora}` : ''}.
                    </p>
                </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" size="sm" onClick={empezarDeCero}>Empezar de cero</Button>
                <Button size="sm" onClick={() => setRetomada(null)}>Entendido</Button>
            </div>
        </div>
    );

    const vista = (variante: 'modal' | 'pagina') => (
        <NuevoMovimientoWizardView
            modo={modo} engine={engine} data={data} loadingData={loadingData}
            onClose={onClose} onSubmit={enviar} variante={variante}
        />
    );

    if (!movil) {
        return (
            <Modal isOpen={isOpen} onClose={onClose} title={titulo} size="lg">
                {aviso && <div className="mb-4">{aviso}</div>}
                {vista('modal')}
            </Modal>
        );
    }

    if (!isOpen) return null;
    const pasos = nombresPasos(modo);
    return createPortal(
        // Debajo de los Modal (z-1000) por si el paso abre uno; sobre el menú y la cabecera de la app.
        <div role="dialog" aria-modal="true" aria-labelledby="titulo-nuevo-movimiento" className="fixed inset-0 z-[950] flex flex-col bg-card">
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-border pl-1 pr-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
                <Button variant="ghost" onClick={volver} leftIcon={<ArrowLeft className="h-4 w-4" />} className="shrink-0">Volver</Button>
                <div className="min-w-0 text-center">
                    <h2 id="titulo-nuevo-movimiento" className="text-base font-bold text-brand-dark leading-tight">{titulo}</h2>
                    <p className="text-caption text-muted-foreground">Paso {paso + 1} de {pasos.length} · {pasos[paso]}</p>
                </div>
                <span className="w-[5.5rem] shrink-0 flex justify-end">
                    {usuarioId && hayAlgo && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-primary/10 px-2 py-1 text-caption font-semibold text-brand-dark">
                            <Check className="h-3.5 w-3.5 text-brand-primary" />Guardado
                        </span>
                    )}
                </span>
            </div>
            {aviso && <div className="shrink-0 px-4 pt-3">{aviso}</div>}
            <div className="flex-1 min-h-0">{vista('pagina')}</div>
        </div>,
        document.body
    );
};
