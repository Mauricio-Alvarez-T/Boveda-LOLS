import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Search, Package, AlertCircle, ShoppingBag } from 'lucide-react';
import { Button } from '../../ui/Button';
import { CantidadInput } from '../../ui/CantidadInput';
import { IconButton } from '../../ui/IconButton';
import { Cargando, Skeleton } from '../../ui/Skeleton';
import { QtyStepper } from '../../ui/QtyStepper';
import type { ItemInventario, CategoriaInventario } from '../../../types/entities';
import type { ItemInput, CustomItemInput } from '../../../utils/inferMovimiento';
import { PestanasElasticas } from '../../ui/PestanasElasticas';
import { BarraPaginada } from '../../ui/BarraPaginada';

const SECCIONES = [{ key: 'catalogo' as const }, { key: 'otros' as const }];

/**
 * Paso Ítems del wizard. En modo Pedir (`allowCustom`) son DOS pestañas: "Catálogo"
 * (buscador + chips de categoría + cantidad total en stock, discreta) y "Otros
 * materiales" (ítems fuera de catálogo, prominentes porque es lo más usado). En modo
 * Mover, solo el catálogo filtrado por stock del origen. La lista usa el máximo alto
 * posible (`max-h-[55vh]`) y hace scroll interno; en la página completa del celular (`alturaLibre`) no tiene tope y
 * se desliza la página entera, para no tener un scroll dentro de otro.
 */
export const CatalogoCarrito: React.FC<{
    catalogo: ItemInventario[];
    /** Stock disponible por ítem en el origen elegido (modo Mover). */
    stockEnOrigen: Record<number, number>;
    conStockFiltro: boolean;
    /** Modo Pedir: stock en BODEGAS del ítem (regla de oro: el solicitante pide contra bodegas). */
    disponibleTotal?: Record<number, number>;
    categorias?: CategoriaInventario[];
    loading: boolean;
    cart: ItemInput[];
    setCart: React.Dispatch<React.SetStateAction<ItemInput[]>>;
    allowCustom: boolean;
    customItems: CustomItemInput[];
    setCustomItems: React.Dispatch<React.SetStateAction<CustomItemInput[]>>;
    alturaLibre?: boolean;
}> = ({ catalogo, stockEnOrigen, conStockFiltro, disponibleTotal, categorias, loading, cart, setCart, allowCustom, customItems, setCustomItems, alturaLibre = false }) => {
    const tope = alturaLibre ? '' : ' max-h-[55vh]';
    const [tab, setTab] = useState<'catalogo' | 'otros'>('catalogo');
    const [search, setSearch] = useState('');
    const [catFiltro, setCatFiltro] = useState<number | null>(null);

    const cartMap = useMemo(() => {
        const m: Record<number, number> = {};
        cart.forEach(l => { m[l.item_id] = l.cantidad; });
        return m;
    }, [cart]);

    const cats = useMemo(() => (categorias ? [...categorias].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)) : []), [categorias]);
    const opcionesCat = useMemo(() => [{ key: 'todas', label: 'Todas' }, ...cats.map(c => ({ key: String(c.id), label: c.nombre }))], [cats]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return catalogo
            .filter(item => {
                if (conStockFiltro && (stockEnOrigen[item.id] || 0) === 0 && !cartMap[item.id]) return false;
                if (catFiltro != null && item.categoria_id !== catFiltro) return false;
                if (q) { const hay = `${item.nro_item} ${item.descripcion}`.toLowerCase(); if (!hay.includes(q)) return false; }
                return true;
            })
            .sort((a, b) => (a.nro_item || 0) - (b.nro_item || 0));
    }, [catalogo, conStockFiltro, stockEnOrigen, catFiltro, search, cartMap]);

    const addToCart = (id: number) => setCart(prev => prev.some(l => l.item_id === id) ? prev : [...prev, { item_id: id, cantidad: 1 }]);
    const updateQty = (id: number, c: number) => {
        if (c < 1) { setCart(prev => prev.filter(l => l.item_id !== id)); return; }
        setCart(prev => prev.map(l => l.item_id === id ? { ...l, cantidad: c } : l));
    };

    const addCustom = () => setCustomItems(prev => [{ descripcion: '', cantidad: 1 }, ...prev]);
    const updCustom = (i: number, patch: Partial<CustomItemInput>) => setCustomItems(prev => prev.map((c, idx) => idx === i ? { ...c, ...patch } : c));
    const delCustom = (i: number) => setCustomItems(prev => prev.filter((_, idx) => idx !== i));

    const hayExceso = conStockFiltro && cart.some(l => (stockEnOrigen[l.item_id] || 0) < l.cantidad);
    const otrosCount = customItems.filter(c => c.descripcion.trim()).length;

    const catalogoPanel = (
        <div className="flex flex-col min-h-0">
            <div className="relative mb-2 shrink-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50" />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar ítem del catálogo..." className="w-full h-10 pl-9 pr-3 text-sm border border-border rounded-xl focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary outline-none" />
            </div>
            {cats.length > 0 && (
                <div className="shrink-0 min-w-0 pb-2">
                    <div className="flex w-fit min-w-0 max-w-full rounded-2xl bg-muted p-1">
                    <BarraPaginada fondo="muted">{p => (
                        <PestanasElasticas estiloOpcion={p.estiloOpcion} revelar={p.revelar}
                            opciones={opcionesCat}
                            activa={catFiltro === null ? 'todas' : String(catFiltro)}
                            onCambiar={(k) => setCatFiltro(k === 'todas' ? null : Number(k))}
                            aria-label="Categorías del catálogo"
                            claseFila="gap-1"
                            claseOpcion="flex h-7 shrink-0 items-center px-2.5 rounded-xl text-caption font-bold whitespace-nowrap"
                            claseInactiva="text-muted-foreground hover:text-brand-dark"
                            render={(o) => o.label}
                        />
                    )}</BarraPaginada>
                    </div>
                </div>
            )}
            <div className={`flex-1 min-h-0 overflow-y-auto border border-border rounded-xl${tope}`}>
                {loading ? (
                    <Cargando que="el catálogo">
                        <ul className="divide-y divide-border" aria-hidden="true">{Array.from({ length: 6 }).map((_, i) => (<li key={i} className="flex items-center gap-2 px-3 py-2"><div className="flex-1 min-w-0 space-y-1.5"><Skeleton className={i % 2 ? 'h-3 w-1/2' : 'h-3 w-3/4'} /><Skeleton className="h-2.5 w-24" /></div><Skeleton className="h-9 w-24 shrink-0 rounded-full" /></li>))}</ul>
                    </Cargando>
                ) : filtered.length === 0 ? (
                    <div className="h-32 flex flex-col items-center justify-center text-center p-4"><Package className="h-8 w-8 text-muted-foreground/30 mb-1" /><p className="text-xs text-muted-foreground">{conStockFiltro ? 'Sin stock en el origen elegido' : 'Sin resultados'}</p></div>
                ) : (
                    <ul className="divide-y divide-border">
                        {filtered.map(item => {
                            const disponible = stockEnOrigen[item.id] || 0;
                            const total = disponibleTotal?.[item.id] ?? 0;
                            const enCarrito = cartMap[item.id];
                            const excede = conStockFiltro && enCarrito > disponible;
                            return (
                                <li key={item.id} className="flex items-center gap-2 px-3 py-2">
                                    <div className="flex-1 min-w-0">
                                        {/* Sin truncar: la medida va al FINAL de la descripción y es lo que
                                            distingue un moldaje 15x60 de un 15x120. Que envuelva. */}
                                        <div className="text-xs font-bold text-brand-dark break-words">{item.descripcion}</div>
                                        <div className="text-caption text-muted-foreground">
                                            #{item.nro_item}
                                            {conStockFiltro
                                                ? ` · ${disponible} ${item.unidad} en origen`
                                                : disponibleTotal ? (total > 0 ? ` · ${total} ${item.unidad} en bodega` : ' · sin stock en bodega') : ''}
                                        </div>
                                        {/* Regla de oro: se pide contra bodegas y se permite sobre-pedir;
                                            aviso no-bloqueante cuando la cantidad supera el stock en bodega. */}
                                        {!conStockFiltro && disponibleTotal && enCarrito !== undefined && enCarrito > total && (
                                            <div className="text-caption font-medium text-amber-700 dark:text-amber-300 mt-0.5">
                                                En bodega hay {total}. El aprobador revisará el resto ({enCarrito - total}).
                                            </div>
                                        )}
                                    </div>
                                    {enCarrito === undefined ? (
                                        <Button type="button" variant="primary" size="sm" onClick={() => addToCart(item.id)} leftIcon={<Plus className="h-3.5 w-3.5" strokeWidth={3} />} className="shrink-0">Agregar</Button>
                                    ) : (
                                        <QtyStepper value={enCarrito} onChange={c => updateQty(item.id, c)} size="md" warning={excede ? 'exceso' : null} ariaLabel={item.descripcion} />
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
            {hayExceso && (<p className="mt-1.5 flex items-center gap-1 text-caption font-bold text-red-600 dark:text-red-400 shrink-0"><AlertCircle className="h-3.5 w-3.5" /> Hay ítems con cantidad mayor al stock disponible.</p>)}
        </div>
    );

    const otrosPanel = (
        <div className="flex flex-col min-h-0">
            <Button type="button" variant="ghost" onClick={addCustom} leftIcon={<Plus className="h-4 w-4" strokeWidth={3} />} className="shrink-0 mb-2 w-full h-11 rounded-xl border-2 border-dashed border-brand-primary/40 text-brand-primary text-sm hover:bg-brand-primary/5">
                Agregar material
            </Button>
            <p className="text-caption text-muted-foreground mb-2 shrink-0">Materiales que no están en el catálogo. Quien aprueba define cómo conseguirlos.</p>
            <div className={`flex-1 min-h-0 overflow-y-auto${tope}`}>
                {customItems.length === 0 ? (
                    <div className="h-32 flex flex-col items-center justify-center text-center p-4"><ShoppingBag className="h-8 w-8 text-muted-foreground/30 mb-1" /><p className="text-xs text-muted-foreground">Aún no agregaste materiales.</p></div>
                ) : (
                    <ul className="space-y-2">
                        {customItems.map((c, i) => (
                            <li key={i} className="flex items-center gap-2">
                                <input value={c.descripcion} onChange={e => updCustom(i, { descripcion: e.target.value })} placeholder="Descripción del material" className="flex-1 min-w-0 h-10 px-2.5 text-xs border border-border rounded-lg" />
                                <CantidadInput value={c.cantidad} onChange={v => updCustom(i, { cantidad: v })} invalid={!!c.descripcion.trim() && !(c.cantidad > 0)} ariaLabel={c.descripcion ? `Cantidad de ${c.descripcion}` : 'Cantidad'} className="w-16 h-10" />
                                <input value={c.unidad || ''} onChange={e => updCustom(i, { unidad: e.target.value })} placeholder="unidad" className="w-20 h-10 px-2 text-xs border border-border rounded-lg" />
                                <IconButton type="button" variant="danger" size="sm" onClick={() => delCustom(i)} aria-label="Eliminar material" icon={<Trash2 className="h-4 w-4" />} className="shrink-0" />
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            {customItems.some(c => c.descripcion.trim() && !(c.cantidad > 0)) && (
                <p className="mt-1.5 flex items-center gap-1 text-caption font-bold text-red-600 dark:text-red-400 shrink-0"><AlertCircle className="h-3.5 w-3.5" /> Falta la cantidad de algún material. Se aceptan decimales: ½ = 0,5.</p>
            )}
        </div>
    );

    if (!allowCustom) return catalogoPanel;

    return (
        <div className="flex flex-col min-h-0">
            <div className="flex p-1 bg-muted rounded-2xl mb-3 shrink-0">
                <PestanasElasticas
                    opciones={SECCIONES}
                    activa={tab}
                    onCambiar={setTab}
                    aria-label="Tipo de material"
                    claseFila="gap-1 w-full"
                    claseOpcion="flex h-9 flex-1 items-center justify-center rounded-xl text-sm font-bold"
                    claseInactiva="text-muted-foreground hover:text-brand-dark"
                    render={(o) => o.key === 'catalogo'
                        ? `Catálogo${cart.length ? ` · ${cart.length}` : ''}`
                        : `Otros materiales${otrosCount ? ` · ${otrosCount}` : ''}`}
                />
            </div>
            {tab === 'catalogo' ? catalogoPanel : otrosPanel}
        </div>
    );
};
