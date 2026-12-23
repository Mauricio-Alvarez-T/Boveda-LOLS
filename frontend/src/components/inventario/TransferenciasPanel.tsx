import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Plus, ArrowLeft, ArrowLeftRight, AlertTriangle, Search, X, Filter } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../../utils/cn';
import api from '../../services/api';
import type { TransferenciaConDiscrepancias } from '../../types/entities';
import { useTransferencias } from '../../hooks/inventario/useTransferencias';
import { useAuth } from '../../context/AuthContext';
import StatusFilterBar from './StatusFilterBar';
import TransferenciasList from './TransferenciasList';
import TransferenciaDetail from './TransferenciaDetail';
import { SiluetaDetalleSolicitud } from './siluetas';
import { NuevoMovimientoWizard } from './nuevo-movimiento/NuevoMovimientoWizard';
import type { MovimientoResuelto } from '../../utils/inferMovimiento';
import type { RespaldoRehacer } from '../../hooks/inventario/useTransferencias';
import DiscrepanciasList from './DiscrepanciasList';
import DiscrepanciaDetail from './DiscrepanciaDetail';
import TransferenciasHistorico from './TransferenciasHistorico';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { SearchableSelect } from '../ui/SearchableSelect';
import ResumenAccionModal, { type ResumenAccionTipo } from './transferencia-detail/ResumenAccionModal';

interface Props {
    obras: { id: number; nombre: string }[];
    hasPermission: (p: string) => boolean;
    /**
     * Filtro inicial (solo se aplica al montar). Usado cuando se navega desde el
     * Resumen Ejecutivo. Si cambia el valor, el parent debe forzar remount con `key`.
     */
    initialStatusFilter?: string;
    /**
     * Transferencia que debe abrirse automáticamente al montar. Mismo caveat que
     * initialStatusFilter: solo se aplica al montar.
     */
    initialSelectedId?: number | null;
    /**
     * Abrir el asistente «Pedir» al montar (`&nuevo=pedir`: «Pedir materiales» del Inicio, 2026-10-22). Solo con
     * permiso de pedir y fuera de «Diferencias» / «Histórico» (ahí no hay botón «Pedir»). Solo se aplica al montar.
     */
    initialPedir?: boolean;
    /** Avisa al montar que se usó `initialPedir`, para que el parent no lo vuelva a abrir si el panel se remonta. */
    onInitialPedirUsado?: () => void;
    /**
     * Avisa el filtro y la solicitud abierta cada vez que cambian, para que el parent los deje en la URL
     * (`?estado=…&id=…`): así F5 vuelve al mismo lugar (Marcos 2026-10-23). En «Diferencias» no se avisa la
     * solicitud: al volver a entrar solo se abre si sigue pendiente, y si no, saldría un aviso que confunde.
     */
    onVistaCambia?: (vista: { estado: string; id: number | null }) => void;
}

const TransferenciasPanel: React.FC<Props> = ({ obras, hasPermission, initialStatusFilter, initialSelectedId, initialPedir, onInitialPedirUsado, onVistaCambia }) => {
    const { user } = useAuth();
    const trfHook = useTransferencias();

    const canVerTodas = hasPermission('inventario.transferencias.ver_todas');
    // Diferencias (mig 131): VER = quien aprueba o quien solo las mira (diferencias_ver, mismo OR que
    // GET /discrepancias); resolverlas (canEdit del detalle) sigue pidiendo aprobar.
    const canResolverDiscrepancias = hasPermission('inventario.transferencias.aprobar');
    const canVerDiscrepancias = canResolverDiscrepancias || hasPermission('inventario.transferencias.diferencias_ver');
    const [selectedId, setSelectedId] = useState<number | null>(initialSelectedId ?? null);
    // Las alertas del Resumen Ejecutivo llegan con 'discrepancias' para cualquiera: sin permiso de verlas
    // se abre la lista normal (y la solicitud, por el efecto de auto-apertura).
    const [statusFilter, setStatusFilter] = useState(
        initialStatusFilter === 'discrepancias' && !canVerDiscrepancias ? 'todas' : (initialStatusFilter || 'todas'));
    const [searchQuery, setSearchQuery] = useState('');
    // Filtros del panel (server-side): rango por fecha de solicitud + solicitante.
    const [fechaDesde, setFechaDesde] = useState('');
    const [fechaHasta, setFechaHasta] = useState('');
    const [solicitanteId, setSolicitanteId] = useState<number | null>(null);
    const [solicitantes, setSolicitantes] = useState<{ id: number; nombre: string }[]>([]);
    const puedePedir = hasPermission('inventario.transferencias.solicitar') ||
        hasPermission('inventario.transferencias.solicitud_materiales');
    const [wizardModo, setWizardModo] = useState<'pedir' | 'mover' | null>(() => (
        initialPedir && puedePedir && statusFilter !== 'discrepancias' && statusFilter !== 'historico' ? 'pedir' : null));
    useEffect(() => {
        if (initialPedir) onInitialPedirUsado?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const [actionLoading, setActionLoading] = useState(false);
    // Modal-resumen post-acción: se abre tras crear/aprobar/recibir y aloja el
    // botón de WhatsApp, para que quede claro CUÁNDO se envía el respaldo.
    const [resumenModal, setResumenModal] = useState<{ open: boolean; tipo: ResumenAccionTipo }>({ open: false, tipo: 'crear' });

    // Discrepancias mode
    const isDiscrepanciasMode = statusFilter === 'discrepancias';
    // Histórico mode: tabla paginada server-side; fetchea lo suyo (TransferenciasHistorico).
    const isHistoricoMode = statusFilter === 'historico';
    const [discSubFilter, setDiscSubFilter] = useState<'pendiente' | 'resuelta' | 'descartada'>('pendiente');
    const [discSearchQuery, setDiscSearchQuery] = useState('');
    // Counter for badge (always reflects PENDING discrepancies regardless of subfilter)
    const [pendientesCount, setPendientesCount] = useState(0);

    // Load pending count on mount so the badge shows immediately
    useEffect(() => {
        (async () => {
            if (!canVerDiscrepancias) return;
            const list = await trfHook.fetchDiscrepancias('pendiente');
            setPendientesCount(list.length);
            // Llegó a diferencias con una solicitud (ficha del Inicio, 2026-10-22): abre la suya si sigue pendiente.
            if (!initialSelectedId || !isDiscrepanciasMode) return;
            let pedida = list.find(d => d.id === initialSelectedId);
            if (!pedida) {
                // La lista trae las 50 más nuevas y el Inicio muestra primero las más antiguas: se busca una
                // vez con el máximo del servidor, sin tocar la lista (el filtro la está pidiendo a la vez).
                try {
                    const res = await api.get<{ data: TransferenciaConDiscrepancias[] }>('/transferencias/discrepancias',
                        { params: { estado: 'pendiente', limit: 200 } });
                    pedida = res.data.data.find(d => d.id === initialSelectedId);
                } catch { /* sin conexión: queda la lista */ }
            }
            if (pedida) trfHook.setSelectedDiscrepancia(pedida);
            else toast.info('Esa solicitud ya no tiene diferencias pendientes.');
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Solicitantes para el filtro por usuario (solo si ve todas; quien ve lo suyo no lo necesita).
    useEffect(() => {
        if (canVerTodas) trfHook.fetchSolicitantes().then(setSolicitantes);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [canVerTodas]);

    // Auto-open a transferencia if navigated with initialSelectedId (from dashboard)
    useEffect(() => {
        if (initialSelectedId && !isDiscrepanciasMode) {
            trfHook.fetchById(initialSelectedId);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Lo que la lista tiene filtrado: el mismo al entrar y al refrescarla tras una acción.
    const filtrosLista = {
        estado: statusFilter === 'todas' ? undefined : statusFilter,
        fecha_desde: fechaDesde || undefined,
        fecha_hasta: fechaHasta || undefined,
        solicitante_id: solicitanteId || undefined,
    };
    // El histórico pide lo suyo: subir este número le dice que vuelva a pedir su página, sin moverla.
    const [versionHistorico, setVersionHistorico] = useState(0);
    const refrescarLista = async () => {
        if (isHistoricoMode) setVersionHistorico(v => v + 1);
        else await trfHook.fetchAll(filtrosLista, { silencioso: true });
    };

    // Fetch list when filter changes
    useEffect(() => {
        // El modo histórico fetchea lo suyo; sin este guard mandaríamos ?estado=historico.
        if (isHistoricoMode) return;
        if (isDiscrepanciasMode) {
            trfHook.fetchDiscrepancias(discSubFilter).then(list => {
                if (discSubFilter === 'pendiente') setPendientesCount(list.length);
            });
            // Clear regular selection when entering discrepancias mode
            if (selectedId) {
                setSelectedId(null);
                trfHook.setSelected(null);
            }
        } else {
            trfHook.fetchAll(filtrosLista);
            // Clear discrepancia selection when leaving
            if (trfHook.selectedDiscrepancia) trfHook.setSelectedDiscrepancia(null);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statusFilter, discSubFilter, fechaDesde, fechaHasta, solicitanteId]);

    // ── Regular transferencia handlers ──
    const handleSelect = useCallback(async (id: number) => {
        setSelectedId(id);
        await trfHook.fetchById(id);
    }, [trfHook.fetchById]);

    // Cerrar la solicitud deja la lista donde estaba (jefatura 2026-12-23): sin esta marca, en el computador la
    // auto-selección abría la primera de la lista. Cambiar de filtro la borra.
    const cerradaAMano = useRef(false);
    const handleCerrar = () => {
        cerradaAMano.current = true;
        setSelectedId(null);
        trfHook.setSelected(null);
    };

    // Cambiar de filtro limpia la selección abierta: en móvil el detalle oculta la
    // lista (detailPaneActive), así que sin esto los chips "no hacían nada". En
    // desktop el effect de auto-selección vuelve a elegir el primero del nuevo filtro.
    const handleStatusChange = useCallback((v: string) => {
        cerradaAMano.current = false;
        setSelectedId(null);
        trfHook.setSelected(null);
        trfHook.setSelectedDiscrepancia(null);
        setStatusFilter(v);
    }, [trfHook]);

    // La vista actual hacia la URL del parent (F5 vuelve aquí).
    const idEnUrl = isDiscrepanciasMode ? null : selectedId;
    useEffect(() => {
        onVistaCambia?.({ estado: statusFilter, id: idEnUrl });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia la vista, no el callback
    }, [statusFilter, idEnUrl]);

    // Auto-selección del primer movimiento en desktop (como Vehículos), para que el
    // panel de detalle no quede vacío al entrar. Respeta initialSelectedId y discrepancias.
    useEffect(() => {
        if (cerradaAMano.current || selectedId || isDiscrepanciasMode || isHistoricoMode || trfHook.transferencias.length === 0) return;
        if (typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches) {
            handleSelect(trfHook.transferencias[0].id);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trfHook.transferencias, selectedId, isDiscrepanciasMode, isHistoricoMode]);

    const refreshAll = async () => {
        await refrescarLista();
        if (selectedId) await trfHook.fetchById(selectedId);
    };

    const handleAprobar = useCallback(async (data: any) => {
        setActionLoading(true);
        const ok = await trfHook.aprobar(selectedId!, data);
        if (ok) {
            await refreshAll();
            setResumenModal({ open: true, tipo: 'aprobar' });
        }
        setActionLoading(false);
        return ok;
    }, [selectedId, trfHook.aprobar, refreshAll]);

    const handleRecibir = useCallback(async (
        items: { item_id: number; cantidad_recibida: number; observacion?: string }[],
        tipo: 'parcial' | 'total' = 'total',
        observacion?: string,
        itemsCustom?: { transferencia_item_custom_id: number; cantidad_recibida: number }[]
    ) => {
        setActionLoading(true);
        const ok = await trfHook.recibir(selectedId!, items, tipo, observacion, itemsCustom);
        if (ok) {
            await refreshAll();
            // Refresh pending discrepancies count — recibir() may have created new ones.
            // En modo parcial no se crea discrepancia, pero el refetch es barato.
            const list = await trfHook.fetchDiscrepancias('pendiente');
            setPendientesCount(list.length);
            setResumenModal({ open: true, tipo: tipo === 'parcial' ? 'recibir_parcial' : 'recibir_total' });
        }
        setActionLoading(false);
        return ok;
    }, [selectedId, trfHook.recibir, trfHook.fetchDiscrepancias, refreshAll]);

    const handleRechazar = useCallback(async (motivo: string) => {
        setActionLoading(true);
        const ok = await trfHook.rechazar(selectedId!, motivo);
        if (ok) await refreshAll();
        setActionLoading(false);
        return ok;
    }, [selectedId, trfHook.rechazar, refreshAll]);

    const handleCancelar = useCallback(async () => {
        setActionLoading(true);
        const ok = await trfHook.cancelar(selectedId!);
        if (ok) await refreshAll();
        setActionLoading(false);
        return ok;
    }, [selectedId, trfHook.cancelar, refreshAll]);

    // Hard delete: borra la transferencia y la saca del historial. Limpia la
    // selección y refetch del listado (NO fetchById — ya no existe). Sin stock.
    // Orden importa: primero la lista nueva, después soltar la selección. Al revés, la
    // auto-selección de escritorio re-abría la borrada (seguía 1.ª en la lista vieja) →
    // GET /transferencias/:id de una que ya no existe (reporte Soporte 30-oct).
    const handleEliminar = async () => {
        const ok = await trfHook.eliminar(selectedId!);
        if (ok) {
            await refrescarLista();
            handleCerrar();
        }
        return ok;
    };

    // Handler ÚNICO de creación: el wizard infiere el tipo (inferMovimiento) y nos
    // pasa el `resuelto` tipado; acá despachamos a la función correcta del hook.
    // Reemplaza los 7 handlers específicos del alta vieja (Fase 4).
    const handleCrearMovimiento = async (resuelto: MovimientoResuelto) => {
        let result: { id: number; codigo: string } | null = null;
        switch (resuelto.kind) {
            case 'crear': result = await trfHook.crear(resuelto.data); break;
            case 'solicitudMateriales': result = await trfHook.solicitudMateriales(resuelto.data); break;
            case 'pushDirecto': result = await trfHook.pushDirecto(resuelto.data); break;
            case 'intraBodega': result = await trfHook.intraBodega(resuelto.data); break;
            case 'devolucion': result = await trfHook.devolucion(resuelto.data); break;
            case 'intraObra': result = await trfHook.intraObra(resuelto.data); break;
            case 'ordenGerencia': result = await trfHook.ordenGerencia(resuelto.data); break;
        }
        if (result) {
            await refrescarLista();
            // Aterriza en el detalle del recién creado (UX: notificar sin buscar el código).
            setSelectedId(result.id);
            await trfHook.fetchById(result.id);
            // Solo el flujo "Pedir" (solicitud) abre el modal-resumen; los movimientos
            // directos de stock (mover) no son solicitudes que se notifiquen así.
            if (resuelto.kind === 'crear' || resuelto.kind === 'solicitudMateriales') {
                setResumenModal({ open: true, tipo: 'crear' });
            }
        }
        return result;
    };

    const handleRechazarRecepcion = useCallback(async (motivo: string) => {
        setActionLoading(true);
        const ok = await trfHook.rechazarRecepcion(selectedId!, motivo);
        if (ok) await refreshAll();
        setActionLoading(false);
        return ok;
    }, [selectedId, trfHook.rechazarRecepcion, refreshAll]);

    // ── Discrepancias handlers ──
    const handleSelectDiscrepancia = useCallback((trf: any) => {
        trfHook.setSelectedDiscrepancia(trf);
    }, [trfHook.setSelectedDiscrepancia]);

    // Resolver = aprobar lo declarado (ajusta stock) · descartar = rechazarlo (no mueve stock).
    const handleResolverDiscrepancia = useCallback(async (
        id: number, estado: 'resuelta' | 'descartada', resolucion: string, unidad?: string | null
    ) => {
        return await trfHook.resolverDiscrepancia(id, estado, resolucion, unidad);
    }, [trfHook.resolverDiscrepancia]);

    // Rehacer una diferencia de la regla anterior (solo Super Admin; el servidor revalida).
    const { rehacerDiscrepancia } = trfHook;
    const handleRehacerDiscrepancia = useCallback(
        (id: number, simular: boolean, respaldo?: RespaldoRehacer) => rehacerDiscrepancia(id, simular, respaldo),
        [rehacerDiscrepancia],
    );

    const refreshDiscrepancias = useCallback(async () => {
        // Re-fetch current subfilter list
        const list = await trfHook.fetchDiscrepancias(discSubFilter);
        // Re-fetch pending count for the badge
        if (discSubFilter !== 'pendiente') {
            const pend = await trfHook.fetchDiscrepancias('pendiente');
            setPendientesCount(pend.length);
            // re-fetch current again to restore list state
            await trfHook.fetchDiscrepancias(discSubFilter);
        } else {
            setPendientesCount(list.length);
        }
        // Refresh selectedDiscrepancia with fresh data, or clear if it's no longer in the list
        if (trfHook.selectedDiscrepancia) {
            const fresh = list.find((d: any) => d.id === trfHook.selectedDiscrepancia!.id);
            trfHook.setSelectedDiscrepancia(fresh || null);
        }
    }, [discSubFilter, trfHook.fetchDiscrepancias, trfHook.selectedDiscrepancia, trfHook.setSelectedDiscrepancia]);

    // Eliminar (hard delete) una diferencia suelta: la saca del historial.
    const handleEliminarDiscrepancia = useCallback(async (id: number) => {
        const ok = await trfHook.eliminarDiscrepancia(id);
        if (ok) await refreshDiscrepancias();
        return ok;
    }, [trfHook.eliminarDiscrepancia, refreshDiscrepancias]);

    // Eliminar (hard delete) la transferencia completa desde la vista de diferencias.
    const handleEliminarTransferenciaDisc = useCallback(async (id: number) => {
        const ok = await trfHook.eliminar(id);
        if (ok) {
            trfHook.setSelectedDiscrepancia(null);
            await refreshDiscrepancias();
        }
        return ok;
    }, [trfHook.eliminar, trfHook.setSelectedDiscrepancia, refreshDiscrepancias]);

    // Decide what to render in the detail pane
    const detailPaneActive = isDiscrepanciasMode
        ? !!trfHook.selectedDiscrepancia
        : !!selectedId;

    // El detalle es el mismo al lado de la lista y encima del histórico.
    const detalle = trfHook.selected && (
        <TransferenciaDetail
            transferencia={trfHook.selected}
            obras={obras}
            actionLoading={actionLoading}
            hasPermission={hasPermission}
            userId={user?.id || 0}
            onBack={handleCerrar}
            onFetchStock={trfHook.fetchStockPorItems}
            onAprobar={handleAprobar}
            onCrearFaltante={trfHook.crearFaltante}
            onRecibir={handleRecibir}
            onUploadFotoRecepcion={trfHook.uploadFotoRecepcion}
            onFetchRecepciones={trfHook.fetchRecepciones}
            onRechazar={handleRechazar}
            onRechazarRecepcion={handleRechazarRecepcion}
            onCancelar={handleCancelar}
            onEliminar={handleEliminar}
        />
    );

    return (
        <div className="flex flex-col flex-1 min-h-0">

            {/* Master-Detail body — card unificado estilo Vehículos: lista (prominente) +
                panel de detalle. En mobile alterna entre lista y detalle. */}
            {/* Barra FULL-WIDTH: [+] [filtros auto-width] [espacio] [🔍 expandible] */}
            <BarraFiltros
                statusFilter={statusFilter}
                onStatusChange={handleStatusChange}
                pendientesCount={pendientesCount}
                canVerDiscrepancias={canVerDiscrepancias}
                searchQuery={isDiscrepanciasMode ? discSearchQuery : searchQuery}
                onSearchChange={isDiscrepanciasMode ? setDiscSearchQuery : setSearchQuery}
                canPedir={!isDiscrepanciasMode && !isHistoricoMode && puedePedir}
                canMover={!isDiscrepanciasMode && !isHistoricoMode && (
                    hasPermission('inventario.transferencias.solicitar') ||
                    hasPermission('inventario.transferencias.push_directo') ||
                    hasPermission('inventario.transferencias.intra_bodega') ||
                    hasPermission('inventario.transferencias.devolucion') ||
                    hasPermission('inventario.transferencias.intra_obra') ||
                    hasPermission('inventario.transferencias.orden_gerencia')
                )}
                onPedir={() => setWizardModo('pedir')}
                onMover={() => setWizardModo('mover')}
                showFiltros={!isDiscrepanciasMode && !isHistoricoMode}
                showSearch={!isHistoricoMode}
                fechaDesde={fechaDesde}
                fechaHasta={fechaHasta}
                onFechaDesde={setFechaDesde}
                onFechaHasta={setFechaHasta}
                canFiltrarUsuario={canVerTodas}
                solicitantes={solicitantes}
                solicitanteId={solicitanteId}
                onSolicitante={setSolicitanteId}
                onLimpiarFiltros={() => { setFechaDesde(''); setFechaHasta(''); setSolicitanteId(null); }}
            />

            {isHistoricoMode ? (
                /* HISTÓRICO: tabla paginada full-width; reemplaza el master-detail
                   (mismo patrón de swap que el modo Diferencias). */
                // La solicitud se abre ENCIMA y la tabla sigue montada debajo: al volver están su página, sus filtros
                // y su altura (jefatura 2026-12-23). `invisible` (no `hidden`):
                // tapada no recibe clics ni teclado, y conserva su altura.
                <div className="relative flex flex-1 min-h-0">
                    <div className={cn("flex flex-col flex-1 min-w-0 min-h-0", selectedId !== null && "invisible")}>
                        <TransferenciasHistorico
                            canVerTodas={canVerTodas}
                            solicitantes={solicitantes}
                            onOpenDetail={handleSelect}
                            abiertaId={selectedId}
                            version={versionHistorico}
                        />
                    </div>
                    {selectedId !== null && (
                        <div className="absolute inset-0 z-20 flex flex-col bg-card border border-border rounded-3xl shadow-sm overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200 motion-reduce:animate-none">
                            {/* En el celular el detalle ya trae su propio «Volver». */}
                            <div className={cn("shrink-0 px-4 py-2 border-b border-border", trfHook.selected?.id === selectedId && "hidden md:block")}>
                                <Button variant="ghost" size="sm" onClick={handleCerrar} leftIcon={<ArrowLeft className="h-4 w-4" />}>
                                    Volver a la lista
                                </Button>
                            </div>
                            {trfHook.selected?.id === selectedId ? detalle : trfHook.loading ? <SiluetaDetalleSolicitud /> : (
                                <p className="flex-1 flex items-center justify-center text-sm text-muted-foreground">No se pudo abrir la solicitud.</p>
                            )}
                        </div>
                    )}
                </div>
            ) : (
            <div className="flex flex-1 min-h-0 bg-card border border-border rounded-3xl shadow-sm overflow-hidden">
                {/* LEFT: Lista (crece) — siempre visible en desktop, oculta en mobile cuando hay detalle */}
                <div className={cn(
                    "flex flex-col min-h-0 w-full min-w-0 md:w-[300px] md:shrink-0 pt-4 md:pt-5 pb-4 md:pb-6",
                    isDiscrepanciasMode && "px-3 md:px-4",
                    detailPaneActive ? "hidden md:flex" : "flex"
                )}>
                    {isDiscrepanciasMode ? (
                        <>
                            {/* Discrepancias list (with its own sub-filter) */}
                            <DiscrepanciasList
                                discrepancias={trfHook.discrepancias}
                                loading={trfHook.loading}
                                selectedId={trfHook.selectedDiscrepancia?.id || null}
                                onSelect={handleSelectDiscrepancia}
                                subFilter={discSubFilter}
                                onSubFilterChange={setDiscSubFilter}
                                searchQuery={discSearchQuery}
                            />
                        </>
                    ) : (
                        <TransferenciasList
                            transferencias={trfHook.transferencias}
                            loading={trfHook.loadingLista}
                            selectedId={selectedId}
                            onSelect={handleSelect}
                            searchQuery={searchQuery}
                            total={trfHook.total}
                            onVerHistorico={() => handleStatusChange('historico')}
                        />
                    )}
                </div>

                {/* RIGHT: Detalle — siempre 50% del card para balance visual con la lista.
                    pt alineado con el panel izquierdo para que "DETALLE SOLICITUD" arranque
                    a la misma altura que la primera fila TRF. */}
                <div className={cn(
                    "min-h-0 md:border-l md:border-border pt-4 md:pt-5",
                    "flex-1 min-w-0",
                    isDiscrepanciasMode && "px-3 md:px-5",
                    detailPaneActive ? "flex flex-col" : "hidden md:flex md:flex-col"
                )}>
                    {isDiscrepanciasMode ? (
                        trfHook.selectedDiscrepancia ? (
                            <DiscrepanciaDetail
                                discrepancia={trfHook.selectedDiscrepancia}
                                // Mismo permiso que exige el PUT de resolver (antes inventario.editar: se ofrecía y daba 403).
                                // Con solo diferencias_ver el detalle queda en solo lectura.
                                canEdit={canResolverDiscrepancias}
                                canEliminar={hasPermission('inventario.transferencias.eliminar')}
                                onBack={() => trfHook.setSelectedDiscrepancia(null)}
                                onResolver={handleResolverDiscrepancia}
                                // Simulación (?simular=1, no escribe): cifras exactas al abrir Resolver / Descartar.
                                onSimular={trfHook.simularResolucionDiscrepancia}
                                // Rehacer (regla anterior) = solo Super Administrador (rol 1); el POST lo revalida.
                                esSuperAdmin={user?.rol_id === 1}
                                onRehacer={handleRehacerDiscrepancia}
                                onEliminarTransferencia={handleEliminarTransferenciaDisc}
                                onEliminarDiscrepancia={handleEliminarDiscrepancia}
                                onRefresh={refreshDiscrepancias}
                            />
                        ) : (
                            <div className="flex-1 flex flex-col items-center justify-center text-center">
                                <AlertTriangle className="h-10 w-10 text-muted-foreground/30 mb-3" />
                                <p className="text-sm font-medium text-muted-foreground">Selecciona una diferencia</p>
                                <p className="text-xs text-muted-foreground/60 mt-1">para ver los ítems afectados</p>
                            </div>
                        )
                    ) : selectedId !== null && trfHook.selected ? (
                        detalle
                    ) : trfHook.loading ? (
                        // Llega la lista o la solicitud abierta: su silueta, no «Selecciona una transferencia».
                        <SiluetaDetalleSolicitud />
                    ) : (
                        <div className="flex-1 flex flex-col items-center justify-center text-center">
                            <ArrowLeftRight className="h-10 w-10 text-muted-foreground/30 mb-3" />
                            <p className="text-sm font-medium text-muted-foreground">Selecciona una transferencia</p>
                            <p className="text-xs text-muted-foreground/60 mt-1">para ver su detalle y acciones</p>
                        </div>
                    )}
                </div>
            </div>
            )}

            {/* Wizard adaptativo (Fase 4.1) — dos modos: Pedir (solicitud) / Mover stock. */}
            <NuevoMovimientoWizard
                isOpen={wizardModo !== null}
                modo={wizardModo ?? 'pedir'}
                onClose={() => setWizardModo(null)}
                hasPermission={hasPermission}
                onSubmit={handleCrearMovimiento}
            />

            {/* Modal-resumen post-acción (crear / aprobar / recibir): muestra el
                preview del respaldo + botón de WhatsApp. La TRF fresca viene de
                trfHook.selected tras el refetch de cada handler. */}
            <ResumenAccionModal
                isOpen={resumenModal.open}
                onClose={() => setResumenModal(r => ({ ...r, open: false }))}
                t={trfHook.selected}
                tipo={resumenModal.tipo}
            />
        </div>
    );
};

export default TransferenciasPanel;

/* ─────────────────────────────────────────────────────────────────────────── */
/*  BarraFiltros                                                               */
/*  Layout: [+] [filtros auto-width] [espacio flexible] [🔍 expandible]       */
/* ─────────────────────────────────────────────────────────────────────────── */
interface BarraFiltrosProps {
    statusFilter: string;
    onStatusChange: (v: string) => void;
    pendientesCount: number;
    canVerDiscrepancias: boolean;
    searchQuery: string;
    onSearchChange: (q: string) => void;
    canPedir: boolean;
    canMover: boolean;
    onPedir: () => void;
    onMover: () => void;
    // Filtros avanzados (solo listado de transferencias, no discrepancias).
    showFiltros?: boolean;
    /** Lupa de búsqueda client-side. Oculta en histórico (trae la suya server-side). */
    showSearch?: boolean;
    fechaDesde?: string;
    fechaHasta?: string;
    onFechaDesde?: (v: string) => void;
    onFechaHasta?: (v: string) => void;
    canFiltrarUsuario?: boolean;
    solicitantes?: { id: number; nombre: string }[];
    solicitanteId?: number | null;
    onSolicitante?: (v: number | null) => void;
    onLimpiarFiltros?: () => void;
}

const BarraFiltros: React.FC<BarraFiltrosProps> = ({
    statusFilter, onStatusChange, pendientesCount, canVerDiscrepancias,
    searchQuery, onSearchChange, canPedir, canMover, onPedir, onMover,
    showFiltros = false, showSearch = true, fechaDesde = '', fechaHasta = '', onFechaDesde, onFechaHasta,
    canFiltrarUsuario = false, solicitantes = [], solicitanteId = null, onSolicitante, onLimpiarFiltros,
}) => {
    const [searchOpen, setSearchOpen] = React.useState(false);
    const [filtrosOpen, setFiltrosOpen] = React.useState(false);
    const inputRef = React.useRef<HTMLInputElement>(null);

    const openSearch = () => {
        setSearchOpen(true);
        setTimeout(() => inputRef.current?.focus(), 50);
    };

    const closeSearch = () => {
        setSearchOpen(false);
        onSearchChange('');
    };

    const filtrosActivos = !!fechaDesde || !!fechaHasta || solicitanteId != null;

    return (
        <div className="flex flex-col gap-2 shrink-0 mb-2">
            <div className="flex flex-col gap-2 md:flex-row md:items-center">
                {/* Filtros: una sola fila; si no cabe, StatusFilterBar va de a páginas con flechas (evita que los
                    tabs empujen las acciones fuera de pantalla; el indicador elástico no admite dos líneas). */}
                <div className="min-w-0">
                    <StatusFilterBar
                        active={statusFilter}
                        onChange={onStatusChange}
                        discrepanciasCount={pendientesCount}
                        canVerDiscrepancias={canVerDiscrepancias}
                    />
                </div>

                {/* Acciones: lupa expandible + filtros + Mover + Pedir. En mobile fila propia
                    (visibles); en desktop empujadas a la derecha. flex-wrap evita overflow. */}
                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 md:ml-auto md:flex-nowrap">
                    {/* Lupa: ícono solo → expandible con input al hacer clic */}
                    {!showSearch ? null : searchOpen ? (
                        <div className="relative flex items-center animate-in fade-in slide-in-from-right-2 duration-150">
                            <Search className="absolute left-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                            <input
                                ref={inputRef}
                                type="text"
                                value={searchQuery}
                                onChange={e => onSearchChange(e.target.value)}
                                placeholder="Buscar código..."
                                className="w-44 pl-8 pr-7 py-1.5 text-xs border border-border rounded-xl bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none transition-all"
                            />
                            <IconButton
                                onClick={closeSearch}
                                className="absolute right-1 h-6 w-6"
                                size="sm"
                                aria-label="Cerrar búsqueda"
                                icon={<X className="h-3 w-3" />}
                            />
                        </div>
                    ) : (
                        <IconButton
                            onClick={openSearch}
                            aria-label="Buscar por código"
                            size="sm"
                            className="rounded-xl border border-border bg-card"
                            icon={<Search className="h-3.5 w-3.5" />}
                        />
                    )}

                    {/* Filtros avanzados (fecha + solicitante): toggle. Resaltado si hay alguno activo. */}
                    {showFiltros && (
                        <IconButton
                            onClick={() => setFiltrosOpen(o => !o)}
                            aria-label="Filtros de búsqueda"
                            size="sm"
                            className={cn(
                                "rounded-xl border bg-card",
                                (filtrosOpen || filtrosActivos) ? "border-brand-primary text-brand-primary" : "border-border"
                            )}
                            icon={<Filter className="h-3.5 w-3.5" />}
                        />
                    )}

                    {/* Alta separada por rol: "Mover" (movimientos de stock) y "Pedir" (solicitud). */}
                    {canMover && (
                        <Button
                            onClick={onMover}
                            variant="outline"
                            size="sm"
                            title="Mover stock entre ubicaciones (despacho, devolución, etc.)"
                            className="h-8 shrink-0 text-xs font-bold"
                            leftIcon={<ArrowLeftRight className="h-3.5 w-3.5" />}
                        >
                            Mover
                        </Button>
                    )}
                    {canPedir && (
                        <Button
                            onClick={onPedir}
                            variant="primary"
                            size="sm"
                            title="Pedir materiales para una obra"
                            className="h-8 shrink-0 text-xs font-bold"
                            leftIcon={<Plus className="h-4 w-4" />}
                        >
                            Pedir
                        </Button>
                    )}
                </div>
            </div>

            {/* Segunda fila: filtros por fecha y solicitante (server-side). */}
            {showFiltros && filtrosOpen && (
                <div className="flex flex-wrap items-center gap-2 pb-1">
                    <div className="flex items-center gap-1.5">
                        <label className="text-caption text-muted-foreground">Desde</label>
                        <input
                            type="date"
                            value={fechaDesde}
                            onChange={e => onFechaDesde?.(e.target.value)}
                            className="h-8 px-2 text-xs border border-border rounded-lg bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none"
                        />
                    </div>
                    <div className="flex items-center gap-1.5">
                        <label className="text-caption text-muted-foreground">Hasta</label>
                        <input
                            type="date"
                            value={fechaHasta}
                            onChange={e => onFechaHasta?.(e.target.value)}
                            className="h-8 px-2 text-xs border border-border rounded-lg bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none"
                        />
                    </div>
                    {canFiltrarUsuario && (
                        <div className="min-w-[200px]">
                            <SearchableSelect
                                placeholder="Todos los solicitantes"
                                value={solicitanteId ?? null}
                                onChange={v => onSolicitante?.(v == null || v === '' ? null : Number(v))}
                                options={solicitantes.map(u => ({ value: u.id, label: u.nombre }))}
                            />
                        </div>
                    )}
                    {filtrosActivos && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={onLimpiarFiltros}
                            leftIcon={<X className="h-3.5 w-3.5" />}
                            className="h-8 text-xs"
                        >
                            Limpiar
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
};
