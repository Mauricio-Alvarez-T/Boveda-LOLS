import React, { useState } from 'react';
import { PackageCheck, PackageOpen, Info, AlertTriangle, ShoppingBag, RotateCcw } from 'lucide-react';
import { cn } from '../../../utils/cn';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import type { TransferenciaItem } from '../../../types/entities';
import { ProgressBar } from '../../ui/ProgressBar';
import { ImagePicker } from '../../ui/ImagePicker';
import { QtyStepper } from '../../ui/QtyStepper';
import { lineaDiferenciaRecepcion } from '../mensajeDiferencia';
import { showConfirmToast } from '../../../utils/toastUtils';
import { pendientesCustom } from './borradorRecepcion';
import { llegaTodoEsteViaje, enviadosDeMenos } from './recepcionReglas';

const horaCorta = (iso: string): string => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
};

interface ReceiveItem { item_id: number; cantidad_recibida: number; correcto: boolean; observacion: string; }

/**
 * Form de recepción de catálogo (parcial vs total): tabla +/− por ítem, checkbox
 * "entrega final", aviso/modal de diferencia. Regla del dueño (2026-10-21): al stock
 * entra SOLO lo enviado; si lo declarado difiere, la diferencia queda PENDIENTE y la
 * revisa Inventario (la aprueba o la rechaza): quien recibe no la puede corregir
 * después, por eso se le muestra antes de cerrar. Extraído de TransferenciaDetail.tsx
 * (Fase 1) — única instancia (catálogo, items.length>0). El estado vive en el hook
 * useTransferenciaDetail y se pasa por props; el padre lo monta condicionalmente.
 */
export const RecibirForm: React.FC<{
    items: TransferenciaItem[];
    receiveItems: ReceiveItem[];
    /** Cada edición pasa por aquí: el padre la guarda también en el borrador del teléfono. */
    setReceiveItems: (v: ReceiveItem[]) => void;
    cierreFinal: boolean;
    setCierreFinal: (v: boolean) => void;
    /** Cantidad de este viaje de cada personalizado (id → cantidad). */
    customRecibido: Record<number, number>;
    onCambiarCustom: (id: number, cantidad: number) => void;
    /** Se retomó un conteo guardado en el teléfono: muestra el aviso. */
    retomada?: { filas: number; guardadoAt: string } | null;
    onEntendido?: () => void;
    onEmpezarDeCero?: () => void;
    confirmMermaOpen: boolean;
    setConfirmMermaOpen: React.Dispatch<React.SetStateAction<boolean>>;
    pendientePorItem: (item: TransferenciaItem) => number;
    onRecibir: (items: { item_id: number; cantidad_recibida: number; observacion?: string }[], tipo?: 'parcial' | 'total', observacion?: string, itemsCustom?: { transferencia_item_custom_id: number; cantidad_recibida: number }[]) => Promise<number | null>;
    /** Sube una foto OPCIONAL tras registrar la recepción (best-effort, no bloquea). */
    onUploadFoto?: (recepcionId: number, file: File) => Promise<boolean>;
    loading: boolean;
    /** Nº de entregas ya registradas (para el badge "Viaje N" y el avance global). */
    viajesPrevios?: number;
    /** Código de la solicitud de faltante (si al aprobar se envió menos y se creó una nueva por el resto). */
    faltanteCodigo?: string | null;
    /** Ítems personalizados aprobados (para recibir su cantidad en solicitudes mixtas). */
    itemsCustom?: { id: number; descripcion: string; unidad: string | null; cantidad: number; cantidad_aprobada?: number | null; cantidad_recibida?: number; aprobado?: boolean }[];
    onClose: () => void;
    onOpenItem: (itemId: number) => void;
}> = ({ items, receiveItems, setReceiveItems, cierreFinal, setCierreFinal, customRecibido, onCambiarCustom, retomada, onEntendido, onEmpezarDeCero, confirmMermaOpen, setConfirmMermaOpen, pendientePorItem, onRecibir, onUploadFoto, loading, viajesPrevios = 0, faltanteCodigo = null, itemsCustom = [], onClose, onOpenItem }) => {
    const [fotoFile, setFotoFile] = useState<File | null>(null);

    // Personalizados aprobados con saldo pendiente (aprobada − ya recibido).
    const porIdCustom = new Map(itemsCustom.map(c => [c.id, c]));
    const customPend = pendientesCustom(itemsCustom).map(c => ({
        ...c, descripcion: porIdCustom.get(c.id)!.descripcion, unidad: porIdCustom.get(c.id)!.unidad,
    }));
    const totalCustomEsteViaje = customPend.reduce((s, c) => s + (customRecibido[c.id] || 0), 0);
    const customRecibidoPayload = () => customPend
        .map(c => ({ transferencia_item_custom_id: c.id, cantidad_recibida: customRecibido[c.id] || 0 }))
        .filter(x => x.cantidad_recibida > 0);

    // Cálculos derivados para la UI:
    // - totalRecibidoEsteViaje = suma de inputs (info en footer)
    // - totalFaltaGlobal = suma de pendientes (lo que el camión debería traer)
    // - hayFaltantes = true si suma_inputs < suma_falta (al menos 1 ítem no completa)
    const totalRecibidoEsteViaje = receiveItems.reduce((s, ri) => s + (ri.cantidad_recibida || 0), 0);
    const totalFaltaGlobal = items.reduce((s, it) => s + pendientePorItem(it), 0);
    const totalRecibidoPrevio = items.reduce((s, it) => s + (Number(it.cantidad_recibida) || 0), 0);
    const hayFaltantes = items.some((it, idx) => {
        const ri = receiveItems[idx];
        if (!ri) return false;
        return ri.cantidad_recibida < pendientePorItem(it);
    });

    // Ítems que quedarán sin recibir si se cierra ahora.
    const faltantesAlCerrar = items
        .map((it, idx) => {
            const ri = receiveItems[idx];
            if (!ri) return null;
            const faltante = pendientePorItem(it) - ri.cantidad_recibida;
            if (faltante <= 0) return null;
            return {
                descripcion: it.item_descripcion || `Item #${it.item_id}`,
                cantidad: faltante,
                unidad: it.unidad || '',
            };
        })
        .filter((x): x is { descripcion: string; cantidad: number; unidad: string } => x !== null);

    // Ítems con SOBRANTE (llegó MÁS de lo pendiente) — antes el cierre los
    // registraba como discrepancia en silencio; ahora se avisa en el modal.
    const sobrantesAlCerrar = items
        .map((it, idx) => {
            const ri = receiveItems[idx];
            if (!ri) return null;
            const sobra = ri.cantidad_recibida - pendientePorItem(it);
            if (sobra <= 0) return null;
            return {
                descripcion: it.item_descripcion || `Item #${it.item_id}`,
                cantidad: sobra,
                unidad: it.unidad || '',
            };
        })
        .filter((x): x is { descripcion: string; cantidad: number; unidad: string } => x !== null);
    const haySobrante = sobrantesAlCerrar.length > 0;

    // ¿Con este viaje llega TODO lo enviado (catálogo y personalizados)? Entonces no quedan más
    // viajes: «Faltan más viajes» se bloquea (el servidor también responde 400) — antes dejaba la
    // TRF abierta con 0 pendiente e invitaba a declarar en otro viaje lo que va en otra solicitud.
    const llegaTodo = llegaTodoEsteViaje(
        items.map((it, idx) => ({ esteViaje: receiveItems[idx]?.cantidad_recibida ?? 0, pendiente: pendientePorItem(it) })),
        customPend.map(c => ({ esteViaje: customRecibido[c.id] || 0, pendiente: c.pendiente })),
    );

    // Ítems de catálogo enviados por MENOS de lo pedido (aprobación parcial).
    const deMenos = enviadosDeMenos(items);

    // Diferencias con lo enviado que quedarán PENDIENTES si se cierra ahora (con su signo:
    // + de más, − de menos). Los faltantes solo cuentan si es la entrega final.
    const diferenciasAlCerrar = [
        ...(cierreFinal ? faltantesAlCerrar.map(f => ({ ...f, cantidad: -f.cantidad })) : []),
        ...sobrantesAlCerrar,
    ];
    const lineaDiferencia = lineaDiferenciaRecepcion(diferenciasAlCerrar);
    // Para el modal de confirmar (cierra igual aunque no se haya marcado «entrega final»).
    const lineaDiferenciaCierre = lineaDiferenciaRecepcion([
        ...faltantesAlCerrar.map(f => ({ ...f, cantidad: -f.cantidad })),
        ...sobrantesAlCerrar,
    ]);

    const handleCerrarTotal = async () => {
        const recepcionId = await onRecibir(
            receiveItems.map(ri => ({
                item_id: ri.item_id,
                cantidad_recibida: ri.cantidad_recibida,
            })),
            'total', undefined, customRecibidoPayload()
        );
        if (recepcionId) {
            if (fotoFile && onUploadFoto) await onUploadFoto(recepcionId, fotoFile);
            onClose();
        }
    };

    const handleClickCerrar = () => {
        // Confirmar si hay faltante sin marcar "entrega final" O si hay sobrante
        // (llegó más de lo enviado) — ambos generan discrepancia.
        if ((hayFaltantes && !cierreFinal) || haySobrante) {
            setConfirmMermaOpen(true);
        } else {
            handleCerrarTotal();
        }
    };

    const handleParcial = async () => {
        const recepcionId = await onRecibir(
            receiveItems.map(ri => ({
                item_id: ri.item_id,
                cantidad_recibida: ri.cantidad_recibida,
            })),
            'parcial', undefined, customRecibidoPayload()
        );
        if (recepcionId) {
            if (fotoFile && onUploadFoto) await onUploadFoto(recepcionId, fotoFile);
            onClose();
        }
    };

    // Quick-fill: rellena todos al pendiente / vacía todos.
    const setAll = (mode: 'pendiente' | 'cero') => {
        setReceiveItems(receiveItems.map((ri, idx) => ({
            ...ri,
            cantidad_recibida: mode === 'pendiente' ? pendientePorItem(items[idx]) : 0,
        })));
    };

    return (
        <div className="shrink-0 border border-brand-primary/30 bg-brand-primary/5 rounded-xl mb-4 overflow-hidden">
            {/* Header */}
            <div className="px-4 py-3 border-b border-brand-primary/20 bg-card/60">
                <h4 className="text-sm font-bold text-brand-dark flex items-center gap-1.5">
                    <PackageCheck className="h-4 w-4 text-brand-primary" /> Recepción de cargamento
                </h4>
                <p className="text-label text-muted-foreground mt-0.5">
                    Marca qué llegó este viaje. Si falta algo, podrás registrar otros viajes después.
                </p>
            </div>

            {/* Conteo retomado del teléfono (borradorRecepcion.ts): mismo aviso que «Nueva solicitud». */}
            {retomada && (
                <div role="status" className="mx-4 mt-3 rounded-2xl bg-brand-primary/10 px-4 py-3 flex flex-col gap-2.5">
                    <div className="flex items-start gap-2.5">
                        <RotateCcw className="h-5 w-5 shrink-0 text-brand-primary mt-0.5" />
                        <div className="min-w-0">
                            <p className="text-sm font-bold text-brand-dark">Retomamos la entrega donde quedó</p>
                            <p className="text-caption text-muted-foreground">
                                {retomada.filas === 1 ? '1 ítem cambiado' : `${retomada.filas} ítems cambiados`}{horaCorta(retomada.guardadoAt) ? `, guardada a las ${horaCorta(retomada.guardadoAt)}` : ''}.
                                {' '}La foto no se guarda: si habías elegido una, vuelve a elegirla.
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => showConfirmToast({
                            message: '¿Borrar lo contado y empezar de cero?', confirmLabel: 'Borrar', cancelLabel: 'No',
                            onConfirm: () => onEmpezarDeCero?.(),
                        })}>Empezar de cero</Button>
                        <Button size="sm" onClick={onEntendido}>Entendido</Button>
                    </div>
                </div>
            )}

            {/* Aprobación parcial: esta entrega es SOLO por lo enviado. Lo no enviado va en otra
                solicitud (o no viene): registrarlo aquí lo contaría dos veces. */}
            {deMenos.length > 0 && (
                <div className="px-4 py-3 border-b border-brand-primary/20 bg-amber-50 dark:bg-amber-950/40 text-label text-amber-900 dark:text-amber-200">
                    <div className="font-bold flex items-center gap-1.5">
                        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Esta entrega es solo por lo enviado
                    </div>
                    <ul className="ml-5 mt-1 space-y-0.5 list-disc">
                        {deMenos.map((e, i) => (
                            <li key={i} className="break-words">
                                <span className="font-bold">{e.enviada} de {e.pedida}</span>{e.unidad ? ` ${e.unidad}` : ''} pedidos · {e.descripcion}
                            </li>
                        ))}
                    </ul>
                    <p className="mt-1 break-words">
                        {faltanteCodigo
                            ? <>Lo que no se envió va en la solicitud <span className="font-bold">{faltanteCodigo}</span>: no lo registres aquí.</>
                            : <>Lo que no se envió no viene en esta solicitud: no lo registres aquí.</>}
                    </p>
                </div>
            )}

            {/* Avance global de la recepción (acumulado de viajes previos) */}
            {(viajesPrevios > 0 || totalRecibidoPrevio > 0) && (
                <div className="px-4 py-3 border-b border-brand-primary/20 bg-card/30 space-y-1.5">
                    <div className="flex items-center justify-between">
                        <span className="text-label font-bold text-brand-dark">Avance de la recepción</span>
                        {viajesPrevios > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-primary/10 text-green-700 dark:text-green-300 text-micro font-bold whitespace-nowrap">
                                Viaje {viajesPrevios + 1}
                            </span>
                        )}
                    </div>
                    <ProgressBar recibido={totalRecibidoPrevio} pendiente={totalFaltaGlobal} showLabel />
                    <p className="text-caption text-muted-foreground tabular-nums">
                        {totalRecibidoPrevio} recibido · {totalFaltaGlobal} pendiente
                    </p>
                </div>
            )}

            {/* ── Móvil: tarjeta por ítem (la tabla densa se corta en pantallas chicas) ── */}
            <div className="md:hidden">
                {/* Quick-fill + título de la acción */}
                <div className="flex items-center gap-2 px-4 py-2 border-b border-brand-primary/20 bg-brand-primary/5">
                    <span className="text-micro font-black text-brand-dark/60 uppercase tracking-widest mr-auto">Llegó este viaje</span>
                    {/* eslint-disable-next-line no-restricted-syntax -- quick-fill denso */}
                    <button type="button" onClick={() => setAll('pendiente')} className="text-micro font-bold text-brand-primary hover:underline" title="Rellenar todo al pendiente">todo</button>
                    <span className="text-muted-foreground/40">·</span>
                    {/* eslint-disable-next-line no-restricted-syntax -- quick-fill denso */}
                    <button type="button" onClick={() => setAll('cero')} className="text-micro font-bold text-muted-foreground hover:underline" title="Vaciar todos los inputs">nada</button>
                </div>
                <ul className="divide-y divide-border">
                    {items.map((item, idx) => {
                        const ri = receiveItems[idx];
                        if (!ri) return null;
                        const enviada = Number(item.cantidad_enviada) || Number(item.cantidad_solicitada);
                        const falta = pendientePorItem(item);
                        const sobrante = ri.cantidad_recibida > falta ? ri.cantidad_recibida - falta : 0;
                        const incompleto = ri.cantidad_recibida < falta;
                        return (
                            <li key={item.id || idx} className="px-4 py-3 bg-card">
                                <div className="min-w-0">
                                    {/* eslint-disable-next-line no-restricted-syntax -- enlace de nombre de ítem (abre modal detalle) */}
                                    <button
                                        type="button"
                                        onClick={() => onOpenItem(item.item_id)}
                                        className="text-left text-xs font-bold text-brand-dark hover:underline hover:text-brand-primary transition-colors"
                                    >
                                        {item.item_descripcion || `Item #${item.item_id}`}
                                    </button>
                                    {item.unidad && <span className="text-caption text-muted-foreground ml-1">({item.unidad})</span>}
                                    <div className="text-caption text-muted-foreground tabular-nums mt-0.5">
                                        Enviada {enviada} · Falta{' '}
                                        <span className={cn("font-bold", falta === 0 ? "text-green-700 dark:text-green-300" : "text-amber-700 dark:text-amber-300")}>{falta}</span>
                                    </div>
                                </div>
                                <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                                    <QtyStepper
                                        value={ri.cantidad_recibida}
                                        onChange={c => {
                                            const updated = [...receiveItems];
                                            updated[idx] = { ...updated[idx], cantidad_recibida: c };
                                            setReceiveItems(updated);
                                        }}
                                        size="lg"
                                        variant="card"
                                        warning={sobrante > 0 ? 'sobrante' : null}
                                        ariaLabel={item.item_descripcion || `Item #${item.item_id}`}
                                    />
                                    {sobrante > 0 && (
                                        <span
                                            className="text-micro font-bold text-amber-700 bg-amber-100 border border-amber-300 dark:text-amber-200 dark:bg-amber-500/15 dark:border-amber-800 px-1.5 py-0.5 rounded-full"
                                            title="Declaras más de lo enviado: al stock entra lo enviado y lo de más queda pendiente para Inventario"
                                        >
                                            +{sobrante} de diferencia
                                        </span>
                                    )}
                                    {incompleto && falta > 0 && ri.cantidad_recibida > 0 && (
                                        <span
                                            className="text-micro font-medium text-muted-foreground"
                                            title={`Faltan ${falta - ri.cantidad_recibida} para completar este ítem`}
                                        >
                                            faltan {falta - ri.cantidad_recibida}
                                        </span>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            </div>

            {/* ── Desktop: tabla densa ── */}
            <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                    <thead>
                        <tr className="bg-brand-primary border-b border-border">
                            <th className="text-left px-3 py-2 font-bold text-white">Ítem</th>
                            <th className="text-center px-2 py-2 font-bold text-white w-20">Enviada</th>
                            <th className="text-center px-2 py-2 font-bold text-white w-20">Falta</th>
                            <th className="text-left px-3 py-2 font-bold text-white w-44">
                                <div className="flex items-center justify-between gap-2">
                                    <span>Llegó este viaje</span>
                                    <span className="flex gap-1.5">
                                        {/* eslint-disable-next-line no-restricted-syntax -- quick-fill denso en header de tabla */}
                                        <button
                                            type="button"
                                            onClick={() => setAll('pendiente')}
                                            className="text-micro font-bold text-white hover:underline"
                                            title="Rellenar todo al pendiente"
                                        >
                                            todo
                                        </button>
                                        <span className="text-white/60">·</span>
                                        {/* eslint-disable-next-line no-restricted-syntax -- quick-fill denso en header de tabla */}
                                        <button
                                            type="button"
                                            onClick={() => setAll('cero')}
                                            className="text-micro font-bold text-white hover:underline"
                                            title="Vaciar todos los inputs"
                                        >
                                            nada
                                        </button>
                                    </span>
                                </div>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {items.map((item, idx) => {
                            const ri = receiveItems[idx];
                            if (!ri) return null;
                            const enviada = Number(item.cantidad_enviada) || Number(item.cantidad_solicitada);
                            const falta = pendientePorItem(item);
                            const sobrante = ri.cantidad_recibida > falta ? ri.cantidad_recibida - falta : 0;
                            const incompleto = ri.cantidad_recibida < falta;
                            return (
                                <tr key={item.id || idx} className={cn(idx % 2 === 0 ? "bg-card" : "bg-muted")}>
                                    <td className="px-3 py-1.5 text-brand-dark">
                                        {/* eslint-disable-next-line no-restricted-syntax -- enlace de nombre de ítem en celda de tabla */}
                                        <button
                                            type="button"
                                            onClick={() => onOpenItem(item.item_id)}
                                            className="text-left font-medium hover:underline hover:text-brand-primary transition-colors cursor-pointer"
                                        >
                                            {item.item_descripcion || `Item #${item.item_id}`}
                                        </button>
                                        {item.unidad && <span className="text-caption text-muted-foreground ml-1">({item.unidad})</span>}
                                    </td>
                                    <td className="text-center text-muted-foreground">{enviada}</td>
                                    <td className={cn(
                                        "text-center font-bold",
                                        falta === 0 ? "text-green-700 dark:text-green-300" : "text-amber-700 dark:text-amber-300"
                                    )}>
                                        {falta}
                                    </td>
                                    <td className="px-3 py-1.5">
                                        <div className="flex items-center gap-1.5">
                                            <QtyStepper
                                                value={ri.cantidad_recibida}
                                                onChange={c => {
                                                    const updated = [...receiveItems];
                                                    updated[idx] = { ...updated[idx], cantidad_recibida: c };
                                                    setReceiveItems(updated);
                                                }}
                                                size="lg"
                                                variant="card"
                                                warning={sobrante > 0 ? 'sobrante' : null}
                                                ariaLabel={item.item_descripcion || `Item #${item.item_id}`}
                                            />
                                            {sobrante > 0 && (
                                                <span
                                                    className="ml-1 text-micro font-bold text-amber-700 bg-amber-100 border border-amber-300 dark:text-amber-200 dark:bg-amber-500/15 dark:border-amber-800 px-1.5 py-0.5 rounded-full"
                                                    title="Declaras más de lo enviado: al stock entra lo enviado y lo de más queda pendiente para Inventario"
                                                >
                                                    +{sobrante} de diferencia
                                                </span>
                                            )}
                                            {incompleto && falta > 0 && ri.cantidad_recibida > 0 && (
                                                <span
                                                    className="ml-1 text-micro font-medium text-muted-foreground"
                                                    title={`Faltan ${falta - ri.cantidad_recibida} para completar este ítem`}
                                                >
                                                    faltan {falta - ri.cantidad_recibida}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {/* Otros materiales (personalizados) — recepción en solicitudes mixtas */}
            {customPend.length > 0 && (
                <div className="border-t border-brand-primary/20 px-4 py-3">
                    <p className="text-label font-black text-brand-dark/60 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                        <ShoppingBag className="h-3.5 w-3.5" /> Otros materiales
                    </p>
                    <ul className="space-y-2">
                        {customPend.map(c => (
                            <li key={c.id} className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                    <div className="text-xs font-medium text-brand-dark break-words">{c.descripcion}</div>
                                    <div className="text-caption text-muted-foreground tabular-nums">aprobado {c.aprob} · pendiente {c.pendiente}{c.unidad ? ` ${c.unidad}` : ''}</div>
                                </div>
                                <QtyStepper
                                    value={customRecibido[c.id] || 0}
                                    onChange={v => onCambiarCustom(c.id, v)}
                                    decimal
                                    size="md"
                                    variant="card"
                                    unidad={c.unidad}
                                    ariaLabel={c.descripcion}
                                />
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {/* Sticky footer: checkbox + totales + botones */}
            <div className="border-t border-brand-primary/20 bg-muted/40 px-4 py-3 space-y-3">
                {/* Checkbox "entrega final" — solo visible si hay faltantes */}
                {hayFaltantes && (
                    <label className="flex items-start gap-2 cursor-pointer group">
                        <input
                            type="checkbox"
                            checked={cierreFinal}
                            onChange={e => setCierreFinal(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500 cursor-pointer"
                        />
                        <span className="text-xs text-brand-dark">
                            <span className="font-bold">Esta es la entrega final</span> — lo que falta queda como diferencia pendiente.
                            <Info className="inline h-3 w-3 ml-0.5 text-muted-foreground" />
                            <span className="block text-caption text-muted-foreground mt-0.5">
                                Marca esta opción si NO van a venir más viajes. Al stock entra lo enviado y lo que falta lo revisa Inventario.
                            </span>
                        </span>
                    </label>
                )}

                {/* Diferencia con lo enviado (ámbar = pendiente): de menos si es la entrega final, de más siempre.
                    Al stock entra lo ENVIADO; la diferencia la revisa Inventario y quien recibe no la puede corregir después. */}
                {lineaDiferencia && (
                    <div className="bg-amber-50 border border-amber-200 dark:bg-amber-950/40 dark:border-amber-900 rounded-lg px-3 py-2 text-label text-amber-900 dark:text-amber-200">
                        <div className="font-bold mb-1 flex items-center gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Diferencia con lo enviado:
                        </div>
                        <ul className="ml-5 space-y-0.5 list-disc">
                            {diferenciasAlCerrar.map((f, i) => (
                                <li key={i} className="break-words">
                                    <span className="font-bold">{f.cantidad > 0 ? '+' : '−'}{Math.abs(f.cantidad)}</span>
                                    {f.unidad ? ` ${f.unidad}` : ''} · {f.descripcion}
                                </li>
                            ))}
                        </ul>
                        <p className="mt-1.5 font-semibold break-words">{lineaDiferencia}</p>
                        <p className="mt-0.5 break-words">Revisa bien antes de cerrar: después no podrás corregirlo.</p>
                        {haySobrante && !cierreFinal && (
                            <p className="mt-0.5 break-words">Lo de más solo se declara al cerrar con «Esta es toda la entrega».</p>
                        )}
                    </div>
                )}

                {/* Totales */}
                <div className="flex items-center justify-between text-label text-muted-foreground">
                    <span>
                        Total este viaje: <span className="font-bold text-brand-dark">{totalRecibidoEsteViaje}</span>
                        {totalFaltaGlobal > 0 && (
                            <> · Pendiente global: <span className="font-bold text-amber-700 dark:text-amber-300">{totalFaltaGlobal}</span></>
                        )}
                    </span>
                    <span>{items.length} ítem{items.length === 1 ? '' : 's'}</span>
                </div>

                {/* Foto opcional de la recepción (nunca obligatoria) */}
                {onUploadFoto && (
                    <ImagePicker file={fotoFile} onChange={setFotoFile} label="Adjuntar foto (opcional)" disabled={loading} />
                )}

                {/* Por qué «Faltan más viajes» está apagado (el title no se ve en pantallas táctiles) */}
                {llegaTodo && !haySobrante && !cierreFinal && (
                    <p className="text-caption text-muted-foreground break-words">
                        Con este viaje llega todo lo enviado: no quedan más viajes. Cierra con «Esta es toda la entrega».
                    </p>
                )}

                {/* Botones de acción */}
                <div className="flex flex-wrap gap-2">
                    {/* "Faltan más viajes" — oculto si checkbox marcado (contradictorio) */}
                    {!cierreFinal && (
                        <Button
                            variant="secondary"
                            onClick={handleParcial}
                            // Un viaje parcial no puede pasar de lo enviado ni completarlo (el servidor responde
                            // 400): lo de más solo se declara al cerrar, y si ya llegó todo no quedan viajes.
                            disabled={loading || haySobrante || llegaTodo || (totalRecibidoEsteViaje + totalCustomEsteViaje) === 0}
                            isLoading={loading}
                            leftIcon={<PackageOpen className="h-3.5 w-3.5" />}
                            title={
                                haySobrante
                                    ? 'Declaras más de lo enviado: eso solo se puede al cerrar la entrega'
                                    : llegaTodo
                                    ? 'Con este viaje ya llegó todo lo enviado: no quedan más viajes'
                                    : (totalRecibidoEsteViaje + totalCustomEsteViaje) === 0
                                    ? 'Marca al menos 1 unidad de algún ítem antes de registrar'
                                    : 'Registra lo de este viaje. La transferencia queda abierta esperando próximos viajes.'
                            }
                            className="flex-1 min-w-[160px]"
                        >
                            {loading ? 'Registrando...' : 'Faltan más viajes'}
                        </Button>
                    )}
                    <Button
                        variant="primary"
                        onClick={handleClickCerrar}
                        disabled={loading}
                        isLoading={loading}
                        leftIcon={<PackageCheck className="h-3.5 w-3.5" />}
                        title="Cierra la transferencia. Al stock entra lo enviado; si lo que declaras es distinto, la diferencia queda pendiente para Inventario."
                        className="flex-1 min-w-[160px]"
                    >
                        {loading ? 'Cerrando...' : 'Esta es toda la entrega'}
                    </Button>
                    <Button variant="ghost" onClick={onClose}>
                        Cancelar
                    </Button>
                </div>
            </div>

            {/* Modal de confirmación defensivo — si el user clickea cerrar con
                faltantes y NO marcó el checkbox. Defensa contra cierre accidental. */}
            <Modal
                isOpen={confirmMermaOpen}
                onClose={() => setConfirmMermaOpen(false)}
                title="¿Cerrar transferencia?"
                size="sm"
                footer={
                    <div className="flex justify-end gap-2 w-full">
                        <Button variant="ghost" onClick={() => setConfirmMermaOpen(false)}>
                            Cancelar
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={async () => {
                                setConfirmMermaOpen(false);
                                await handleCerrarTotal();
                            }}
                            disabled={loading}
                            isLoading={loading}
                        >
                            Sí, cerrar igual
                        </Button>
                    </div>
                }
            >
                <div className="space-y-3 text-sm">
                    {faltantesAlCerrar.length > 0 && (
                        <div>
                            <p className="text-brand-dark">Declaras <strong>menos</strong> de lo enviado:</p>
                            <ul className="ml-5 mt-1 space-y-1 list-disc text-xs">
                                {faltantesAlCerrar.map((f, i) => (
                                    <li key={i}>
                                        <span className="font-bold">{f.cantidad}</span>
                                        {f.unidad ? ` ${f.unidad}` : ''} · {f.descripcion}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {sobrantesAlCerrar.length > 0 && (
                        <div>
                            <p className="text-brand-dark">Declaras <strong>más</strong> de lo enviado:</p>
                            <ul className="ml-5 mt-1 space-y-1 list-disc text-xs">
                                {sobrantesAlCerrar.map((f, i) => (
                                    <li key={i}>
                                        <span className="font-bold">+{f.cantidad}</span>
                                        {f.unidad ? ` ${f.unidad}` : ''} · {f.descripcion}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 dark:text-amber-200 dark:bg-amber-950/40 dark:border-amber-900 rounded-lg px-3 py-2 space-y-1">
                        {lineaDiferenciaCierre && <p className="font-semibold break-words">{lineaDiferenciaCierre}</p>}
                        <p className="break-words">
                            La transferencia se cerrará: <strong>no podrás registrar más viajes ni corregir</strong> lo que declaraste.
                        </p>
                    </div>
                </div>
            </Modal>
        </div>
    );
};
