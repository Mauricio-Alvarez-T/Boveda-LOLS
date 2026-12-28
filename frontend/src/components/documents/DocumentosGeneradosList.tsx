/**
 * Documentos generados por Bóveda para un trabajador (plan Gestiones B2/B5): kit de ingreso, amonestaciones,
 * ficha de solicitud y finiquito. Fuente: GET /documentos-laborales/trabajador/:id (sin metadata). Estado
 * con <StatusBadge domain="documentoEstado">; Descargar/Imprimir gateados por documentos.laborales.descargar;
 * Emitir kit / Amonestación / Finiquito por documentos.laborales.emitir. El finiquito es la ÚNICA acción
 * que aplica al trabajador desvinculado (las otras dos se apagan). B6 agrega acá "Registrar entrega".
 * Eliminar (2026-11-06): papelera junto a Descargar, SOLO visible con documentos.laborales.eliminar.
 * Carta de aviso de término (mig 160): botón e impresión SOLO con documentos.cartas_aviso (Marcos 2026-11-26: «que
 * solo Matías pueda imprimir»); a quien no lo tiene, la carta le aparece en la lista pero no la abre. Desde
 * 2026-12-02 el botón sale también con el trabajador ACTIVO (el aviso antes de desvincular; pedido de Matías).
 * Ficha de Solicitud desactualizada (2026-12-15, pedido Daphne/Paula): si la ficha del trabajador se corrigió
 * después de emitirla (`solicitud_cambios`), la fila lo dice y ofrece «Actualizar» (con permiso de emitir).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Download, Printer, PackageOpen, FileWarning, FileSignature, FileX2, Loader2, Lock, Trash2, AlertTriangle, RefreshCw } from 'lucide-react';

import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import type { Documento } from '../../types/entities';
import { fmtFechaHora } from '../../utils/fechas';
import { resumenCambios } from './documentosLaborales';
import { cn } from '../../utils/cn';
import { esCargoPracticante } from '../../utils/fechaNacimiento';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { StatusBadge } from '../ui/StatusBadge';
import { Cargando, Skeleton } from '../ui/Skeleton';
import { EmitirAmonestacionModal } from './EmitirAmonestacionModal';
import { EmitirKitModal } from './EmitirKitModal';
import { EmitirFiniquitoModal } from './EmitirFiniquitoModal';
import { EmitirCartaAvisoModal } from './EmitirCartaAvisoModal';
import { PERMISO_CARTAS_AVISO } from './cartaAviso';
import { EliminarDocumentoModal } from './EliminarDocumentoModal';
import { ActualizarSolicitudModal } from './ActualizarSolicitudModal';
import { abrirGenerado } from './abrirDocumentoGenerado';
import type { WorkerBasico } from './documentosLaborales';
import type { UltimaDesvinculacion } from '../workers/desvinculacionSchema';
import { esDocDePeriodoAnterior } from '../../utils/periodosLaborales';

interface Props {
    trabajadorId: number;
    worker: WorkerBasico | null;
    /** Cambia para forzar recarga desde el padre. */
    refreshKey?: number;
    /** Se avisa al padre cuando se emite algo (para refrescar contadores). */
    onCambio?: () => void;
    /**
     * Baja vigente del trabajador (resumen de la ficha) para el finiquito. `undefined` = el modal la pide
     * al resumen; `null` = no hay baja registrada.
     */
    ultimaDesvinculacion?: UltimaDesvinculacion | null;
    /**
     * Reingreso (mig 152): registro del último reingreso. Lo emitido antes es de un período anterior al
     * contrato en curso y se muestra atenuado. null/undefined = nunca volvió.
     */
    inicioPeriodoActual?: string | null;
    className?: string;
}

export const DocumentosGeneradosList: React.FC<Props> = ({ trabajadorId, worker, refreshKey = 0, onCambio, ultimaDesvinculacion, inicioPeriodoActual = null, className }) => {
    const { hasPermission } = useAuth();
    const puedeEmitir = hasPermission('documentos.laborales.emitir');
    const puedeDescargar = hasPermission('documentos.laborales.descargar');
    const puedeVer = hasPermission('documentos.ver');
    const puedeEliminar = hasPermission('documentos.laborales.eliminar');
    const puedeCartas = hasPermission(PERMISO_CARTAS_AVISO);
    const [docs, setDocs] = useState<Documento[]>([]);
    const [loading, setLoading] = useState(false);
    const [local, setLocal] = useState(0);
    const [modal, setModal] = useState<'kit' | 'amonestacion' | 'finiquito' | 'carta' | null>(null);
    const [ocupado, setOcupado] = useState<string | null>(null);
    const [aEliminar, setAEliminar] = useState<Documento | null>(null);
    const [aActualizar, setAActualizar] = useState<Documento | null>(null);

    const cargar = useCallback(async () => {
        if (!puedeVer) return;
        setLoading(true);
        try {
            const res = await api.get<{ data: Documento[] }>(`/documentos-laborales/trabajador/${trabajadorId}`);
            const d = (res.data as { data?: Documento[] }).data ?? (res.data as unknown as Documento[]);
            setDocs(Array.isArray(d) ? d : []);
        } catch {
            setDocs([]);
        } finally {
            setLoading(false);
        }
    }, [trabajadorId, puedeVer]);

    useEffect(() => { cargar(); }, [cargar, refreshKey, local]);

    const emitido = () => { setLocal(n => n + 1); onCambio?.(); };
    const abrir = async (d: Documento, modo: 'download' | 'print') => {
        setOcupado(`${d.id}-${modo}`);
        try {
            await abrirGenerado(d.id, d.nombre_archivo, modo);
            setLocal(n => n + 1); // el estado pasa a "Descargado"
        } finally { setOcupado(null); }
    };

    const inactivo = worker?.activo === false;
    // Un practicante termina con «Fin de práctica»: sin finiquito (el backend también lo rechaza).
    const practicante = esCargoPracticante(worker?.cargo_nombre);
    const tituloAccion = !puedeEmitir ? 'Requiere "Emitir Documentos Laborales"' : inactivo ? (practicante ? 'Práctica terminada' : 'Trabajador desvinculado') : undefined;
    const conFiniquito = ultimaDesvinculacion?.finiquito_documento_id != null;
    const tituloFiniquito = !puedeEmitir ? 'Requiere "Emitir Documentos Laborales"' : conFiniquito ? 'Ya hay un finiquito emitido para esta baja; puedes reemitirlo' : undefined;

    return (
        <div className={cn('space-y-3', className)}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-brand-dark flex items-center gap-2">
                    <Lock className="h-4 w-4 text-brand-primary" /> Documentos laborales (Bóveda)
                </h4>
                <div className="flex flex-wrap gap-2">
                    {/* Finiquito (B5): condición INVERSA a las demás — solo con el trabajador desvinculado, y nunca un practicante. */}
                    {/* Carta de aviso (mig 160): solo quien tiene su permiso propio la ve; activo o desvinculado (2026-12-02). */}
                    {puedeCartas && (
                        <Button size="sm" variant="outline" leftIcon={<FileX2 className="h-4 w-4" />} onClick={() => setModal('carta')}>Carta de aviso</Button>
                    )}
                    {inactivo && !practicante && (
                        <Button size="sm" variant={conFiniquito ? 'outline' : 'primary'} leftIcon={<FileSignature className="h-4 w-4" />} disabled={!puedeEmitir} title={tituloFiniquito}
                            onClick={() => setModal('finiquito')}>{conFiniquito ? 'Reemitir finiquito' : 'Finiquito'}</Button>
                    )}
                    <Button size="sm" variant="outline" leftIcon={<FileWarning className="h-4 w-4" />} disabled={!puedeEmitir || inactivo} title={tituloAccion}
                        onClick={() => setModal('amonestacion')}>Amonestación</Button>
                    <Button size="sm" variant={inactivo ? 'outline' : 'primary'} leftIcon={<PackageOpen className="h-4 w-4" />} disabled={!puedeEmitir || inactivo} title={tituloAccion}
                        onClick={() => setModal('kit')}>Emitir kit</Button>
                </div>
            </div>

            {loading && docs.length === 0 ? (
                // Silueta de las filas: nombre y fecha · estado · Imprimir / Descargar.
                <Cargando que="los documentos laborales">
                    <ul className="space-y-2" aria-hidden="true">
                        {[0, 1].map(i => (
                            <li key={i} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 rounded-xl bg-background px-3 py-2">
                                <div className="min-w-0 flex-1 basis-48 space-y-1.5">
                                    <Skeleton className={cn('h-3.5 max-w-full', i ? 'w-36' : 'w-44')} />
                                    <Skeleton className="h-3 w-56 max-w-full" />
                                </div>
                                <Skeleton className="h-6 w-24 rounded-full" />
                                <div className="flex shrink-0 gap-1">
                                    <Skeleton className="h-8 w-8 rounded-full" />
                                    <Skeleton className="h-8 w-8 rounded-full" />
                                </div>
                            </li>
                        ))}
                    </ul>
                </Cargando>
            ) : docs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-background px-4 py-5 text-center">
                    <FileText className="h-6 w-6 mx-auto text-muted-foreground" />
                    <p className="text-sm font-semibold text-brand-dark mt-2">Sin documentos generados</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        {!puedeEmitir ? 'Los emite RRHH desde esta ficha.' : inactivo ? practicante ? 'Práctica terminada: no lleva finiquito.' : 'Trabajador desvinculado: emite el finiquito; queda aquí con su estado.' : 'Emite el kit de ingreso o una carta; quedan aquí con su estado.'}
                    </p>
                </div>
            ) : (
                <ul className="space-y-2">
                    {docs.map(d => {
                        const anterior = esDocDePeriodoAnterior(d, inicioPeriodoActual);
                        // La carta de aviso se abre solo con su permiso; lo demás, con el de documentos laborales.
                        const esCarta = d.tipo_codigo === 'CARTA_AVISO';
                        const puedeAbrir = esCarta ? puedeCartas : puedeDescargar;
                        const tituloNo = esCarta ? 'Solo quien tiene «Cartas de aviso de término»' : 'Solo oficina (Descargar / Imprimir Documentos Laborales)';
                        return (
                        <li key={d.id} className={cn('flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 rounded-xl px-3 py-2', anterior ? 'bg-muted' : 'bg-background')}>
                            {/* basis-48: en el teléfono el estado y los botones bajan a otra línea y el nombre no
                                queda en una columna angosta. */}
                            <div className="min-w-0 flex-1 basis-48">
                                <p className={cn('text-xs font-semibold break-words', anterior ? 'text-muted-foreground' : 'text-brand-dark')} title={d.nombre_archivo}>{d.tipo_nombre || d.nombre_archivo}</p>
                                {anterior && <p className="text-caption font-medium text-muted-foreground">Período anterior</p>}
                                {/* Sin «…»: la custodia («con Jhoan desde …») debe leerse entera (dueño 2026-10-21). */}
                                <p className="text-caption text-muted-foreground break-words">
                                    {d.fecha_generacion ? fmtFechaHora(d.fecha_generacion) : ''}
                                    {d.generado_por_nombre ? ` · por ${d.generado_por_nombre}` : ''}
                                    {/* Custodia (B6): con quién está el papel / cuándo volvió firmado. */}
                                    {d.estado === 'en_terreno' && d.portador_nombre ? ` · con ${d.portador_nombre}${d.lote_retirado_en ? ` desde ${fmtFechaHora(d.lote_retirado_en)}` : ''}` : ''}
                                    {d.estado === 'descargado' && d.lote_id ? ' · en oficina, esperando retiro' : ''}
                                    {d.estado === 'firmado' && d.fecha_firmado ? ` · firmado ${fmtFechaHora(d.fecha_firmado)}` : ''}
                                </p>
                                {/* La ficha del trabajador cambió después de emitir la Solicitud (2026-12-15). Solo llega a quien puede emitir. */}
                                {!!d.solicitud_cambios?.length && (
                                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                                        <p className="flex min-w-0 items-start gap-1.5 text-caption text-foreground">
                                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                                            <span className="break-words">
                                                Cambió en la ficha después de emitirla: {resumenCambios(d.solicitud_cambios)}
                                            </span>
                                        </p>
                                        {puedeEmitir && (
                                            <Button size="sm" variant="outline" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => setAActualizar(d)}>
                                                Actualizar
                                            </Button>
                                        )}
                                    </div>
                                )}
                            </div>
                            <StatusBadge domain="documentoEstado" status={d.estado || 'generado'} showIcon />
                            <div className="flex gap-1 shrink-0">
                                <IconButton size="sm" variant="ghost" aria-label="Imprimir" title={puedeAbrir ? 'Imprimir' : tituloNo}
                                    disabled={!puedeAbrir || ocupado === `${d.id}-print`} onClick={() => abrir(d, 'print')}
                                    icon={ocupado === `${d.id}-print` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />} />
                                <IconButton size="sm" variant="ghost" aria-label="Descargar Word" title={puedeAbrir ? 'Descargar Word' : tituloNo}
                                    disabled={!puedeAbrir || ocupado === `${d.id}-download`} onClick={() => abrir(d, 'download')}
                                    icon={ocupado === `${d.id}-download` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} />
                                {/* Sin el permiso no se muestra (no basta deshabilitarlo: pedido del dueño). */}
                                {puedeEliminar && (
                                    <IconButton size="sm" variant="danger" aria-label="Eliminar documento" title="Eliminar documento"
                                        onClick={() => setAEliminar(d)} icon={<Trash2 className="h-3.5 w-3.5" />} />
                                )}
                            </div>
                        </li>
                        );
                    })}
                </ul>
            )}

            {/* onFichaActualizada: el modal pudo completar datos personales del trabajador (B2b). */}
            <EmitirKitModal isOpen={modal === 'kit'} onClose={() => setModal(null)} worker={worker} onEmitido={emitido} onFichaActualizada={onCambio} />
            <EmitirAmonestacionModal isOpen={modal === 'amonestacion'} onClose={() => setModal(null)} worker={worker} onEmitido={emitido} />
            {aEliminar && <EliminarDocumentoModal documento={aEliminar} onClose={() => setAEliminar(null)} onEliminado={emitido} />}
            {aActualizar && <ActualizarSolicitudModal documento={aActualizar} onClose={() => setAActualizar(null)} onActualizado={emitido} />}
            {puedeCartas && <EmitirCartaAvisoModal isOpen={modal === 'carta'} onClose={() => setModal(null)} worker={worker} desvinculacion={ultimaDesvinculacion} onEmitido={emitido} />}
            <EmitirFiniquitoModal isOpen={modal === 'finiquito'} onClose={() => setModal(null)} worker={worker} desvinculacion={ultimaDesvinculacion} onEmitido={emitido} />
        </div>
    );
};
