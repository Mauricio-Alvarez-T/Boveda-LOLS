import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useAparecer } from '../../hooks/useAparecer';
import { Cargando, Skeleton } from '../ui/Skeleton';
import { FilasTablaSilueta } from './siluetas';
import { Save, Undo2, Search, AlertTriangle, LayoutGrid, Table2, ChevronRight, Package } from 'lucide-react';
import { cn } from '../../utils/cn';
import { motion, AnimatePresence } from 'framer-motion';
import { useInventarioMaestro } from '../../hooks/inventario/useInventarioMaestro';
import InventarioItemCard from './InventarioItemCard';
import { Button } from '../ui/Button';
import type { ItemInventario } from '../../types/entities';
import { useAuth } from '../../context/AuthContext';
import { fmtMoney } from '../../utils/format';
import { PestanasElasticas } from '../ui/PestanasElasticas';
import { Modal } from '../ui/Modal';
import { ItemInventarioForm } from '../settings/ItemInventarioForm';

interface Props {
    hasEditPermission: boolean;
}

// Campos editables del grid y su tipo de input
type EditableField =
    | 'descripcion'
    | 'categoria_id'
    | 'unidad'
    | 'valor_compra'
    | 'valor_arriendo'
    | 'es_consumible'
    | 'propietario'
    | 'activo';

type DirtyMap = Record<number, Partial<Pick<ItemInventario, EditableField>>>;
type ViewMode = 'cards' | 'table';

const VISTAS: { key: ViewMode; label: string; titulo: string; icon: React.ElementType }[] = [
    { key: 'cards', label: 'Cards', titulo: 'Vista Cards', icon: LayoutGrid },
    { key: 'table', label: 'Tabla', titulo: 'Vista Tabla', icon: Table2 },
];

const PROPIETARIOS: Array<ItemInventario['propietario']> = ['lols', 'dedalius'];

// Formato canónico compartido (docs/reglas/diseno.md): antes usaba
// style:'currency', que inserta un espacio no-separable tras el "$".
const fmtCLP = (v: number | null | undefined) => (v == null ? '—' : fmtMoney(v));

/**
 * Grid editable de ítems de inventario — Rediseño con Cards + Tabla.
 *
 * Patrón: se cargan todos los ítems en memoria; cada cambio se registra en
 * `dirty[id] = { campo: valorNuevo }`. El botón "Guardar cambios (N)" envía
 * un único bulk. Ctrl+S dispara el guardar. "Revertir" descarta el buffer.
 * Solo visible con `inventario.editar`.
 */
const InventarioMaestroGrid: React.FC<Props> = ({ hasEditPermission }) => {
    const { items, categorias, stockMap, loading, saving, fetchAll, bulkUpdate } = useInventarioMaestro();
    // Fundido de datos solo si antes se vio el contorno (hooks/useAparecer).
    const aparece = useAparecer(loading);
    // Gate financiero: oculta columnas V.Compra/V.Arriendo en tabla cuando falta
    // `inventario.costos.ver`; las muestra disabled si tiene ver pero no editar.
    const { hasPermission } = useAuth();
    const verCostos = hasPermission('inventario.costos.ver');
    const editarCostos = hasPermission('inventario.costos.editar');
    const [dirty, setDirty] = useState<DirtyMap>({});
    const [search, setSearch] = useState('');
    const [filtroCategoria, setFiltroCategoria] = useState<number | 'todas'>('todas');
    const [soloActivos, setSoloActivos] = useState(false);
    const [viewMode, setViewMode] = useState<ViewMode>('cards');
    const [collapsedCats, setCollapsedCats] = useState<Set<number>>(new Set());
    // «Edición completa» de la tarjeta: el mismo formulario del ítem que en Configuración (con imagen y categoría).
    const [itemEdicion, setItemEdicion] = useState<ItemInventario | null>(null);

    useEffect(() => { fetchAll(); }, [fetchAll]);

    const categoriaMap = useMemo(() => {
        const m: Record<number, string> = {};
        categorias.forEach(c => { m[c.id] = c.nombre; });
        return m;
    }, [categorias]);

    // Ítems filtrados
    const filteredItems = useMemo(() => {
        const q = search.trim().toLowerCase();
        return items.filter(it => {
            if (filtroCategoria !== 'todas' && it.categoria_id !== filtroCategoria) return false;
            // Estado efectivo de "activo": prioriza el cambio pendiente (dirty) sobre
            // el valor guardado. Así, al marcar un ítem inactivo (aún sin guardar) el
            // filtro "Solo activos" lo oculta de inmediato, consistente con el badge.
            const d = dirty[it.id];
            const activoEfectivo = (d && 'activo' in d) ? d.activo : it.activo;
            if (soloActivos && !activoEfectivo) return false;
            if (q) {
                const hay = `${it.nro_item} ${it.descripcion} ${it.categoria_nombre || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [items, search, filtroCategoria, soloActivos, dirty]);

    // Agrupar ítems por categoría (para vista cards)
    const groupedItems = useMemo(() => {
        const groups: { catId: number; catNombre: string; items: ItemInventario[] }[] = [];
        const catMap = new Map<number, ItemInventario[]>();

        for (const it of filteredItems) {
            const existing = catMap.get(it.categoria_id);
            if (existing) {
                existing.push(it);
            } else {
                catMap.set(it.categoria_id, [it]);
            }
        }

        // Ordenar por nombre de categoría
        const sortedEntries = Array.from(catMap.entries()).sort((a, b) => {
            const nameA = categoriaMap[a[0]] || '';
            const nameB = categoriaMap[b[0]] || '';
            return nameA.localeCompare(nameB);
        });

        for (const [catId, catItems] of sortedEntries) {
            groups.push({
                catId,
                catNombre: categoriaMap[catId] || `Categoría #${catId}`,
                items: catItems,
            });
        }
        return groups;
    }, [filteredItems, categoriaMap]);

    const toggleCat = (catId: number) => {
        setCollapsedCats(prev => {
            const next = new Set(prev);
            if (next.has(catId)) next.delete(catId);
            else next.add(catId);
            return next;
        });
    };

    // Valor efectivo de un ítem: merge original + cambios del buffer
    const getVal = useCallback(<K extends EditableField>(it: ItemInventario, key: K): ItemInventario[K] => {
        const d = dirty[it.id];
        if (d && key in d) return d[key] as ItemInventario[K];
        return it[key];
    }, [dirty]);

    const isFieldDirty = (id: number, key: EditableField) =>
        !!dirty[id] && key in dirty[id];

    const dirtyCount = Object.keys(dirty).length;

    const setField = useCallback(<K extends EditableField>(it: ItemInventario, key: K, value: ItemInventario[K]) => {
        setDirty(prev => {
            const prevRow = prev[it.id] || {};
            const next = { ...prevRow, [key]: value };
            // Si el nuevo valor iguala al original, descartamos la entrada del diff
            if (String(value) === String(it[key])) {
                delete (next as any)[key];
            }
            const copy = { ...prev };
            if (Object.keys(next).length === 0) {
                delete copy[it.id];
            } else {
                copy[it.id] = next;
            }
            return copy;
        });
    }, []);

    const handleSave = useCallback(async () => {
        if (dirtyCount === 0 || saving) return;
        const payload = Object.entries(dirty).map(([id, fields]) => ({
            id: Number(id),
            ...fields,
        }));
        const res = await bulkUpdate({ items: payload });
        if (res) setDirty({});
    }, [dirty, dirtyCount, saving, bulkUpdate]);

    const handleRevert = useCallback(() => {
        if (dirtyCount === 0) return;
        if (!window.confirm(`¿Descartar ${dirtyCount} cambio(s) sin guardar?`)) return;
        setDirty({});
    }, [dirtyCount]);

    // Ctrl/Cmd + S → guardar
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                handleSave();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [handleSave]);

    // Advertencia al salir con cambios pendientes
    useEffect(() => {
        if (dirtyCount === 0) return;
        const onBefore = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', onBefore);
        return () => window.removeEventListener('beforeunload', onBefore);
    }, [dirtyCount]);

    if (!hasEditPermission) {
        return (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
                <AlertTriangle className="h-10 w-10 text-muted-foreground/30 mb-3" />
                <p className="text-sm font-medium text-muted-foreground">Sin permiso</p>
                <p className="text-xs text-muted-foreground/70 mt-1">
                    Necesitas el permiso <code className="font-mono">inventario.editar</code> para usar el editor maestro.
                </p>
            </div>
        );
    }

    // Encabezado verde de la vista Tabla: lo usan la tabla y su silueta de carga.
    const encabezadoTabla = (
        <thead className="bg-brand-primary sticky top-0 z-10">
            <tr>
                <th className="text-left px-2 py-2 font-bold text-white w-12">Nº</th>
                <th className="text-left px-2 py-2 font-bold text-white min-w-[220px]">Descripción</th>
                <th
                    title="Clasificación del item (ej: MOLDAJES, MAQUINARIA, HERRAMIENTAS). Se usa para agrupar y filtrar."
                    className="text-left px-2 py-2 font-bold text-white w-32 cursor-help"
                >Categoría</th>
                <th
                    title="Unidad de medida del item (ej: U = unidad, M = metro, KG = kilogramo)."
                    className="text-left px-2 py-2 font-bold text-white w-16 cursor-help"
                >Unidad</th>
                {verCostos && (
                    <th
                        title="Valor de compra del item en pesos. Costo histórico de adquisición utilizado para inventario y reportes contables."
                        className="text-right px-2 py-2 font-bold text-white w-28 cursor-help"
                    >V. Compra</th>
                )}
                {verCostos && (
                    <th
                        title="Valor de arriendo mensual del item en pesos. Se cobra siempre por mes completo y se usa para calcular el costo del item asignado a cada obra."
                        className="text-right px-2 py-2 font-bold text-white w-28 cursor-help"
                    >V. Arriendo</th>
                )}
                <th
                    title="Indica si el item es consumible: se gasta o desaparece tras su uso y no se devuelve a bodega (ej: pernos, clavos)."
                    className="text-center px-2 py-2 font-bold text-white w-16 cursor-help"
                >Consum.</th>
                <th
                    title="Empresa propietaria del item (razón social a la que pertenece). Relevante cuando hay múltiples empresas en el grupo."
                    className="text-left px-2 py-2 font-bold text-white w-24 cursor-help"
                >Propiet.</th>
                <th
                    title="Indica si el item está habilitado en el sistema. Los items inactivos quedan archivados y no aparecen en nuevas solicitudes."
                    className="text-center px-2 py-2 font-bold text-white w-16 cursor-help"
                >Activo</th>
            </tr>
        </thead>
    );

    return (
        <div className="flex flex-col flex-1 min-h-0 gap-3">
            {/* ══════════════════════════════════════════════
                ── TOOLBAR ──
               ══════════════════════════════════════════════ */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
                {/* Search */}
                <div className="relative">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input
                        type="text"
                        placeholder="Buscar por descripción, nº item..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="pl-8 pr-3 py-1.5 text-xs border border-border rounded-lg w-64 focus:ring-2 focus:ring-brand-primary/20 outline-none"
                    />
                </div>

                {/* Categoría filter */}
                <select
                    value={filtroCategoria}
                    onChange={e => setFiltroCategoria(e.target.value === 'todas' ? 'todas' : Number(e.target.value))}
                    className="px-2 py-1.5 text-xs border border-border rounded-lg bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none"
                >
                    <option value="todas">Todas las categorías</option>
                    {categorias.map(c => (
                        <option key={c.id} value={c.id}>{c.nombre}</option>
                    ))}
                </select>

                {/* Solo activos */}
                <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground cursor-pointer">
                    <input type="checkbox" checked={soloActivos} onChange={e => setSoloActivos(e.target.checked)} className="rounded" />
                    Solo activos
                </label>

                {/* Spacer */}
                <div className="flex-1" />

                {/* Item count */}
                {loading ? <Skeleton className="h-3 w-20" /> : (
                    <span className="text-label text-muted-foreground">
                        {filteredItems.length} de {items.length} ítems
                    </span>
                )}

                {/* View Toggle */}
                <div className="flex rounded-xl bg-muted p-0.5">
                    <PestanasElasticas
                        opciones={VISTAS}
                        activa={viewMode}
                        onCambiar={setViewMode}
                        aria-label="Vista"
                        claseFila="gap-0.5"
                        claseOpcion="flex items-center gap-1 px-2.5 py-1 rounded-lg text-label font-bold"
                        claseInactiva="text-muted-foreground hover:text-brand-dark"
                        radio={8}
                        titulo={(v) => v.titulo}
                        render={(v) => {
                            const Icono = v.icon;
                            return (
                                <>
                                    <Icono className="h-3.5 w-3.5" />
                                    <span className="hidden sm:inline">{v.label}</span>
                                </>
                            );
                        }}
                    />
                </div>

                {/* Save/Revert buttons */}
                {dirtyCount > 0 && (
                    <>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={handleRevert}
                            disabled={saving}
                            leftIcon={<Undo2 className="h-3 w-3" />}
                        >
                            Revertir
                        </Button>
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={handleSave}
                            disabled={saving}
                            isLoading={saving}
                            leftIcon={<Save className="h-3 w-3" />}
                            title="Ctrl+S / ⌘S"
                        >
                            Guardar cambios ({dirtyCount})
                        </Button>
                    </>
                )}
            </div>

            {/* ══════════════════════════════════════════════
                ── CONTENT AREA ──
               ══════════════════════════════════════════════ */}
            <div className={cn('flex-1 min-h-0 overflow-auto', aparece)}>
                {loading && viewMode === 'cards' ? (
                    // Silueta de la vista Cards: una categoría y sus tarjetas (foto, etiquetas, nombre, stock).
                    <Cargando que="los ítems" className="pb-4">
                        <div aria-hidden="true">
                            <div className="flex items-center gap-2 mb-3">
                                <ChevronRight className="h-4 w-4 text-muted-foreground rotate-90" />
                                <Skeleton className="h-3 w-28" />
                                <Skeleton className="h-3 w-12" />
                                <div className="flex-1 h-px bg-gradient-to-r from-border to-transparent ml-2" />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
                                {[0, 1, 2, 3, 4, 5, 6, 7].map(i => (
                                    <div key={i} className="flex flex-col rounded-2xl border border-border bg-card overflow-hidden shadow-sm">
                                        <Skeleton className="h-36 rounded-none" />
                                        <div className="flex flex-col p-3.5 gap-2">
                                            <div className="flex items-center gap-1.5">
                                                <Skeleton className="h-4 w-20 rounded-full" />
                                                <Skeleton className="h-4 w-12 rounded-full" />
                                            </div>
                                            <div className="space-y-1.5 min-h-[2.5em]">
                                                <Skeleton className="h-4 w-full" />
                                                <Skeleton className={i % 2 ? 'h-4 w-1/2' : 'h-4 w-2/3'} />
                                            </div>
                                            <div className="space-y-1">
                                                <Skeleton className="h-7 w-full rounded-lg" />
                                                <Skeleton className="h-7 w-full rounded-lg" />
                                            </div>
                                            <Skeleton className="h-7 w-full rounded-xl" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </Cargando>
                ) : loading ? (
                    // Silueta de la vista Tabla: el encabezado verde de verdad y filas en gris (recortada: en el teléfono
                    // no se corre de lado).
                    <Cargando que="los ítems" className="overflow-hidden border border-border rounded-xl bg-card">
                        <table className="w-full text-label border-collapse" aria-hidden="true">
                            {encabezadoTabla}
                            <FilasTablaSilueta
                                anchos={['w-6', 'texto', 'w-20', 'w-6', ...(verCostos ? ['w-14 ml-auto', 'w-14 ml-auto'] : []), 'w-4 mx-auto', 'w-14', 'w-4 mx-auto']}
                            />
                        </table>
                    </Cargando>
                ) : filteredItems.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center">
                        <Package className="h-12 w-12 text-muted-foreground/15 mb-3" />
                        <p className="text-sm font-medium text-muted-foreground">Sin ítems que coincidan con los filtros.</p>
                        <p className="text-xs text-muted-foreground/60 mt-1">Ajusta la búsqueda o los filtros.</p>
                    </div>
                ) : viewMode === 'cards' ? (
                    /* ═══════════════════════════════
                       ── CARDS VIEW ──
                       ═══════════════════════════════ */
                    <div className="space-y-6 pb-4">
                        {groupedItems.map(group => {
                            const collapsed = collapsedCats.has(group.catId);
                            return (
                                <div key={group.catId}>
                                    {/* Category Header */}
                                    {/* eslint-disable-next-line no-restricted-syntax -- disclosure */}
                                    <button
                                        onClick={() => toggleCat(group.catId)}
                                        className="w-full flex items-center gap-2 mb-3 group/cat"
                                    >
                                        <ChevronRight className={cn(
                                            "h-4 w-4 text-muted-foreground transition-transform duration-200",
                                            !collapsed && "rotate-90"
                                        )} />
                                        <span className="text-label font-black uppercase tracking-widest text-muted-foreground">
                                            {group.catNombre}
                                        </span>
                                        <span className="text-caption font-bold text-muted-foreground">
                                            {group.items.length} ítem{group.items.length !== 1 ? 's' : ''}
                                        </span>
                                        <div className="flex-1 h-px bg-gradient-to-r from-border to-transparent ml-2" />
                                    </button>

                                    {/* Cards Grid */}
                                    <AnimatePresence>
                                        {!collapsed && (
                                            <motion.div
                                                initial={{ height: 0, opacity: 0 }}
                                                animate={{ height: 'auto', opacity: 1 }}
                                                exit={{ height: 0, opacity: 0 }}
                                                transition={{ duration: 0.25 }}
                                                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4"
                                            >
                                                {group.items.map((it, idx) => (
                                                    <InventarioItemCard
                                                        key={it.id}
                                                        item={it}
                                                        categorias={categorias}
                                                        stockLocations={stockMap[it.id] || []}
                                                        isDirty={!!dirty[it.id]}
                                                        isFieldDirty={(field) => isFieldDirty(it.id, field)}
                                                        getVal={(key) => getVal(it, key)}
                                                        setField={(key, value) => setField(it, key, value)}
                                                        onEditFull={() => setItemEdicion(it)}
                                                        index={idx}
                                                    />
                                                ))}
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    /* ═══════════════════════════════
                       ── TABLE VIEW (original) ──
                       ═══════════════════════════════ */
                    <div className="border border-border rounded-xl bg-card">
                        <table className="w-full text-label border-collapse">
                            {encabezadoTabla}
                            <tbody>
                                {filteredItems.map((it, idx) => {
                                    const rowDirty = !!dirty[it.id];
                                    return (
                                        <tr
                                            key={it.id}
                                            className={cn(
                                                "border-t border-border",
                                                rowDirty ? "bg-amber-50/50 dark:bg-amber-950/30" : idx % 2 === 0 ? "bg-card" : "bg-muted",
                                            )}
                                        >
                                            <td className="px-2 py-1 font-mono text-muted-foreground">{it.nro_item}</td>
                                            <td className={cn("px-1 py-0.5", isFieldDirty(it.id, 'descripcion') && "ring-1 ring-amber-300 dark:ring-amber-500/40 rounded")}>
                                                <input
                                                    type="text"
                                                    value={String(getVal(it, 'descripcion'))}
                                                    onChange={e => setField(it, 'descripcion', e.target.value)}
                                                    className="w-full px-1.5 py-1 text-label bg-transparent border-0 focus:bg-card focus:ring-1 focus:ring-brand-primary/40 rounded outline-none"
                                                />
                                            </td>
                                            <td className={cn("px-1 py-0.5", isFieldDirty(it.id, 'categoria_id') && "ring-1 ring-amber-300 dark:ring-amber-500/40 rounded")}>
                                                <select
                                                    value={getVal(it, 'categoria_id')}
                                                    onChange={e => setField(it, 'categoria_id', Number(e.target.value))}
                                                    className="w-full px-1 py-1 text-label bg-transparent border-0 focus:bg-card focus:ring-1 focus:ring-brand-primary/40 rounded outline-none"
                                                >
                                                    {categorias.map(c => (
                                                        <option key={c.id} value={c.id}>{c.nombre}</option>
                                                    ))}
                                                    {/* Fallback por si la categoría no está en la lista cargada */}
                                                    {!categoriaMap[getVal(it, 'categoria_id')] && (
                                                        <option value={getVal(it, 'categoria_id')}>#{getVal(it, 'categoria_id')}</option>
                                                    )}
                                                </select>
                                            </td>
                                            <td className={cn("px-1 py-0.5", isFieldDirty(it.id, 'unidad') && "ring-1 ring-amber-300 dark:ring-amber-500/40 rounded")}>
                                                <input
                                                    type="text"
                                                    value={String(getVal(it, 'unidad') ?? '')}
                                                    onChange={e => setField(it, 'unidad', e.target.value)}
                                                    className="w-full px-1.5 py-1 text-label bg-transparent border-0 focus:bg-card focus:ring-1 focus:ring-brand-primary/40 rounded outline-none"
                                                />
                                            </td>
                                            {verCostos && (
                                                <td className={cn("px-1 py-0.5", isFieldDirty(it.id, 'valor_compra') && "ring-1 ring-amber-300 dark:ring-amber-500/40 rounded")}>
                                                    <input
                                                        type="number"
                                                        value={Number(getVal(it, 'valor_compra') ?? 0)}
                                                        onChange={e => setField(it, 'valor_compra', Number(e.target.value))}
                                                        disabled={!editarCostos}
                                                        className={cn(
                                                            "w-full px-1.5 py-1 text-label text-right bg-transparent border-0 focus:bg-card focus:ring-1 focus:ring-brand-primary/40 rounded outline-none",
                                                            !editarCostos && "bg-muted text-muted-foreground cursor-not-allowed"
                                                        )}
                                                        title={fmtCLP(Number(getVal(it, 'valor_compra')))}
                                                    />
                                                </td>
                                            )}
                                            {verCostos && (
                                                <td className={cn("px-1 py-0.5", isFieldDirty(it.id, 'valor_arriendo') && "ring-1 ring-amber-300 dark:ring-amber-500/40 rounded")}>
                                                    <input
                                                        type="number"
                                                        value={Number(getVal(it, 'valor_arriendo') ?? 0)}
                                                        onChange={e => setField(it, 'valor_arriendo', Number(e.target.value))}
                                                        disabled={!editarCostos}
                                                        className={cn(
                                                            "w-full px-1.5 py-1 text-label text-right bg-transparent border-0 focus:bg-card focus:ring-1 focus:ring-brand-primary/40 rounded outline-none",
                                                            !editarCostos && "bg-muted text-muted-foreground cursor-not-allowed"
                                                        )}
                                                        title={fmtCLP(Number(getVal(it, 'valor_arriendo')))}
                                                    />
                                                </td>
                                            )}
                                            <td className={cn("px-1 py-1 text-center", isFieldDirty(it.id, 'es_consumible') && "bg-amber-100/60 dark:bg-amber-500/15")}>
                                                <input
                                                    type="checkbox"
                                                    checked={!!getVal(it, 'es_consumible')}
                                                    onChange={e => setField(it, 'es_consumible', e.target.checked)}
                                                />
                                            </td>
                                            <td className={cn("px-1 py-0.5", isFieldDirty(it.id, 'propietario') && "ring-1 ring-amber-300 dark:ring-amber-500/40 rounded")}>
                                                <select
                                                    value={getVal(it, 'propietario')}
                                                    onChange={e => setField(it, 'propietario', e.target.value as ItemInventario['propietario'])}
                                                    className="w-full px-1 py-1 text-label bg-transparent border-0 focus:bg-card focus:ring-1 focus:ring-brand-primary/40 rounded outline-none"
                                                >
                                                    {PROPIETARIOS.map(p => <option key={p} value={p}>{p}</option>)}
                                                </select>
                                            </td>
                                            <td className={cn("px-1 py-1 text-center", isFieldDirty(it.id, 'activo') && "bg-amber-100/60 dark:bg-amber-500/15")}>
                                                <input
                                                    type="checkbox"
                                                    checked={!!getVal(it, 'activo')}
                                                    onChange={e => setField(it, 'activo', e.target.checked)}
                                                />
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* ── Dirty indicator footer ── */}
            {dirtyCount > 0 && (
                <p className="text-caption text-amber-700 dark:text-amber-400 shrink-0">
                    Hay {dirtyCount} fila(s) con cambios sin guardar. <kbd className="px-1 py-0.5 bg-amber-100 border border-amber-300 dark:bg-amber-500/15 dark:border-amber-700 rounded text-caption">Ctrl/⌘+S</kbd> para guardar todo.
                </p>
            )}

            <Modal isOpen={itemEdicion !== null} onClose={() => setItemEdicion(null)} title="Editar Ítem" size="md">
                {itemEdicion && (
                    <ItemInventarioForm
                        initialData={itemEdicion}
                        onCancel={() => setItemEdicion(null)}
                        onSuccess={() => { setItemEdicion(null); fetchAll(); }}
                    />
                )}
            </Modal>
        </div>
    );
};

export default InventarioMaestroGrid;
