import React, { useState, useMemo, useEffect } from 'react';
import { SiluetaTablaStock, type ColumnaSilueta } from '../components/inventario/siluetas';
import { Package, Download, Warehouse, MapPin, BarChart3, ClipboardList, Building2, ArrowLeftRight, ArrowRight, LayoutGrid, History, ChevronDown, FileSpreadsheet, ClipboardCheck, Receipt, Eye, EyeOff, ImageIcon } from 'lucide-react';
import { MixerTruck } from '../components/icons/MixerTruck';
import { motion } from 'framer-motion';
import { useSearchParams } from 'react-router-dom';
import { cn } from '../utils/cn';
import { flagOff } from '../utils/flags';
import { useAuth } from '../context/AuthContext';
import { debeRetomar } from '../components/inventario/nuevo-movimiento/borradorSolicitud';
import { useObra } from '../context/ObraContext';
import { useSetPageHeader } from '../context/PageHeaderContext';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { BarraPaginada } from '../components/ui/BarraPaginada';
import { useInventarioData } from '../hooks/inventario/useInventarioData';
import { useBodegaVirtualModo } from '../hooks/inventario/useBodegaVirtualModo';
import BodegaVirtualToggle from '../components/inventario/BodegaVirtualToggle';
import { useInventarioActions } from '../hooks/inventario/useInventarioActions';
import { useInventarioCache } from '../hooks/inventario/useInventarioCache';
import ResumenMensualTable from '../components/inventario/ResumenMensualTable';
import StockUbicacionTable from '../components/inventario/StockUbicacionTable';
import TransferenciasPanel from '../components/inventario/TransferenciasPanel';
import ResumenEjecutivoPanel from '../components/inventario/ResumenEjecutivoPanel';

import BombasHormigonTab from '../components/inventario/BombasHormigonTab';
import MovimientosTab from '../components/inventario/MovimientosTab';
import FacturasTab from '../components/inventario/FacturasTab';
import InventarioMaestroGrid from '../components/inventario/InventarioMaestroGrid';
import StockMaestroGrid from '../components/inventario/StockMaestroGrid';
import { exportStockObra } from '../utils/exportExcel';
import type { StockObraData } from '../hooks/inventario/useInventarioData';
import { formatBodegaConResponsable } from '../utils/formatBodega';
import { Button } from '../components/ui/Button';
import { PestanasElasticas } from '../components/ui/PestanasElasticas';
import { PESTANAS_INVENTARIO, type PestanaInventario } from '../components/inventario/pestanasInventario';

type TabKey = PestanaInventario;

// Tabs del módulo Inventario. Cada uno gateado individualmente por su permiso
// `inventario.tab.*`. El acceso al módulo entero ya está gateado un nivel
// arriba por `inventario.ver` (ruta protegida en el router). La lista (clave,
// textos y permiso) vive en `pestanasInventario.ts` —la ficha de Soporte · usuarios
// usa la misma—; aquí solo se le pone el ícono a cada una.
const ICONOS_TAB: Record<TabKey, React.ElementType> = {
    resumen_ejecutivo: BarChart3,
    resumen: ClipboardList,
    por_ubicacion: Building2,
    transferencias: ArrowLeftRight,
    maestro: LayoutGrid,
    bombas: MixerTruck,
    facturas: Receipt,
    movimientos: History,
};
const tabs: { key: TabKey; label: string; shortLabel: string; icon: React.ElementType; requiresPerm?: string }[] =
    PESTANAS_INVENTARIO.map(t => ({ ...t, icon: ICONOS_TAB[t.key] }));

const SUBTABS_MAESTRO = [
    { key: 'items' as const, label: 'Ítems' },
    { key: 'stock' as const, label: 'Stock por ubicación' },
];

type UbicacionOption = { id: number; nombre: string; type: 'obra' | 'bodega'; key: string };

/**
 * Dropdown con dos modos de exportación a Excel:
 *  - "Inventario actual": planilla con cantidades y valores actuales.
 *  - "Planilla en blanco": columna cantidad vacía para conteo físico en obra.
 *
 * El click outside cierra el menú. Pattern simple sin libs externas — el módulo
 * Inventario ya carga ExcelJS, así que evitamos agregar dependencias de UI.
 */
const ExportExcelDropdown: React.FC<{ stockData: StockObraData }> = ({ stockData }) => {
    const [open, setOpen] = useState(false);
    const containerRef = React.useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onClick = (e: MouseEvent) => {
            if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', onClick);
        return () => document.removeEventListener('mousedown', onClick);
    }, [open]);

    const handleExport = (modo: 'normal' | 'checklist') => {
        exportStockObra(stockData, modo);
        setOpen(false);
    };

    return (
        <div className="relative" ref={containerRef}>
            <Button
                variant="primary"
                size="sm"
                onClick={() => setOpen(v => !v)}
                leftIcon={<Download className="h-3.5 w-3.5" />}
                rightIcon={<ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />}
            >
                Exportar Excel
            </Button>
            {open && (
                <div className="absolute right-0 mt-1 w-72 bg-card border border-border rounded-xl shadow-lg z-30 overflow-hidden">
                    {/* eslint-disable-next-line no-restricted-syntax -- fila de menú */}
                    <button
                        type="button"
                        onClick={() => handleExport('normal')}
                        className="w-full flex items-start gap-2.5 px-3 py-2.5 text-left hover:bg-brand-primary/5 transition-colors"
                    >
                        <FileSpreadsheet className="h-4 w-4 text-green-600 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                            <div className="text-xs font-bold text-brand-dark">Inventario actual</div>
                            <div className="text-caption text-muted-foreground mt-0.5">Con cantidades y valores actuales</div>
                        </div>
                    </button>
                    <div className="border-t border-border" />
                    {/* eslint-disable-next-line no-restricted-syntax -- fila de menú */}
                    <button
                        type="button"
                        onClick={() => handleExport('checklist')}
                        className="w-full flex items-start gap-2.5 px-3 py-2.5 text-left hover:bg-brand-primary/5 transition-colors"
                    >
                        <ClipboardCheck className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                            <div className="text-xs font-bold text-brand-dark">Planilla para conteo físico</div>
                            <div className="text-caption text-muted-foreground mt-0.5">Cantidades en blanco para inventariar en obra</div>
                        </div>
                    </button>
                </div>
            )}
        </div>
    );
};

const InventarioPage: React.FC = () => {
    const { hasPermission, user, verComo } = useAuth();
    // La app se cerró con «Nueva solicitud» en pantalla (borradorSolicitud, 04-12-2026): se vuelve a ella al entrar.
    // Solo lee; `MainLayout` hace lo mismo cuando se entra por otra página.
    const [retomarSolicitud] = useState(() => !!user?.id && !verComo && debeRetomar(user.id));
    // Enlaces desde el Inicio (tarjeta «Inventario», 2026-10-20): ?tab=transferencias&estado=pendiente abre
    // esa pestaña con ese filtro. Solo se lee al entrar; si la pestaña no está permitida, manda el primer tab.
    // Desde el 2026-10-23 la pestaña, el filtro y la solicitud abierta también se ESCRIBEN en la URL al
    // cambiar (efecto «La vista actual en la URL», más abajo): F5 vuelve al mismo lugar (Marcos).
    const [searchParams, setSearchParams] = useSearchParams();
    const { obras, selectedObra } = useObra();
    // Modo Bodega Virtual (por usuario): ocultar → mostrar → sumar. Afecta
    // Ejecutivo, Resumen, Obra/Bod. y Facturas.
    const { modo: bodegaVirtualModo, cycle: cycleBodegaVirtual } = useBodegaVirtualModo();
    const {
        resumen, stockObra, stockBodega,
        resumenLoading, stockObraLoading, stockBodegaLoading,
        fetchResumen, fetchStockObra, fetchStockBodega,
    } = useInventarioData(bodegaVirtualModo);
    // Loading combinado: solo una sección se monta a la vez, alcanza con un OR.
    // El hook expone flags granulares por endpoint para casos futuros (carga
    // independiente por tab), pero la UI actual usa una única silueta.
    const loading = resumenLoading || stockObraLoading || stockBodegaLoading;
    const { updateStock, updateDescuento } = useInventarioActions();
    // Lazy init: arrancar en el PRIMER tab al que el usuario tenga acceso.
    // Si arrancamos siempre en 'resumen_ejecutivo', un usuario sin ese permiso
    // verá la pestaña montada en el primer render y disparará la llamada al API
    // → 403 → toast confuso. El init lazy evita ese efecto.
    const [activeTab, setActiveTab] = useState<TabKey>(() => {
        const tabPedida = retomarSolicitud ? 'transferencias' : searchParams.get('tab');
        const pedido = tabs.find(t => t.key === tabPedida && (!t.requiresPerm || hasPermission(t.requiresPerm)));
        if (pedido) return pedido.key;
        const first = tabs.find(t => !t.requiresPerm || hasPermission(t.requiresPerm));
        return (first?.key ?? 'resumen_ejecutivo') as TabKey;
    });
    const [maestroSubTab, setMaestroSubTab] = useState<'items' | 'stock'>('items');
    const [selectedUbicacionKey, setSelectedUbicacionKey] = useState<string>('');
    // Filtro "Ocultar vacías" para la vista Por Obra/Bodega (botón en el header).
    const [hideEmptyUbic, setHideEmptyUbic] = useState(false);
    // Intent de navegación desde el Resumen Ejecutivo hacia Transferencias.
    // Se consume como props iniciales del Panel; cambia de valor fuerza remount via `key`.
    // `&id=N` en la URL (detalle «Inventario» del Inicio, 2026-10-22) abre esa solicitud al entrar.
    const [trfNavIntent, setTrfNavIntent] = useState<{ estado?: string; id?: number | null; nonce: number }>(
        () => ({ estado: searchParams.get('estado') ?? undefined, id: Number(searchParams.get('id')) || null, nonce: 0 }));
    // `&nuevo=pedir` («Pedir materiales» del Inicio, 2026-10-22) abre el asistente de pedir al entrar, UNA vez: el
    // panel avisa que lo usó y, si se vuelve a la pestaña, ya no se abre solo. El permiso lo revisa el panel.
    const [pedirAlEntrar, setPedirAlEntrar] = useState(() => searchParams.get('nuevo') === 'pedir' || retomarSolicitud);
    // Lo que Solicitudes muestra ahora (filtro y solicitud abierta), para la URL.
    const [vistaTrf, setVistaTrf] = useState<{ estado?: string; id: number | null }>(
        () => ({ estado: searchParams.get('estado') ?? undefined, id: Number(searchParams.get('id')) || null }));

    // La vista actual en la URL (Marcos 2026-10-23: con F5 volvía a «Ejecutivo»): `?tab=` siempre y, en
    // Solicitudes, `&estado=` (si no es «Todas») y `&id=` de la solicitud abierta. `replace` para no llenar el
    // «atrás» con cada clic. `nuevo=pedir` se borra: ya se usó al entrar y con F5 no debe volver a abrirse.
    // También corre si la URL pierde `tab` (p. ej. clic en «Inventario» del menú estando ya aquí: la página no
    // se remonta y sigue en la misma pestaña, así que se vuelve a escribir).
    const tabEnUrl = searchParams.get('tab');
    useEffect(() => {
        setSearchParams(prev => {
            const p = new URLSearchParams(prev);
            p.set('tab', activeTab);
            p.delete('nuevo');
            if (activeTab === 'transferencias' && vistaTrf.estado && vistaTrf.estado !== 'todas') p.set('estado', vistaTrf.estado);
            else p.delete('estado');
            if (activeTab === 'transferencias' && vistaTrf.id) p.set('id', String(vistaTrf.id));
            else p.delete('id');
            return p;
        }, { replace: true });
    }, [activeTab, vistaTrf, tabEnUrl, setSearchParams]);

    // El subtítulo del header muestra el tab activo como breadcrumb (→ Tab)
    // para que el usuario sepa dónde está sin mirar las pestañas.
    const activeTabDef = useMemo(() => tabs.find(t => t.key === activeTab), [activeTab]);

    // El toggle de Bodega Virtual solo aplica a los apartados que la muestran/suman.
    const showVirtualToggle = ['resumen_ejecutivo', 'resumen', 'por_ubicacion', 'facturas'].includes(activeTab);

    const headerTitle = useMemo(() => (
        <div className="flex items-center gap-3">
            <Package className="h-6 w-6 text-brand-primary" />
            <div className="flex flex-col leading-tight">
                <div className="flex items-center gap-1.5">
                    <h1 className="text-lg font-bold text-brand-dark">Inventario</h1>
                    {activeTabDef && (
                        <>
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/50" />
                            <span className="text-lg font-bold text-green-700 dark:text-green-300">{activeTabDef.shortLabel}</span>
                        </>
                    )}
                </div>
                <p className="text-muted-foreground text-xs">Herramientas, Maquinaria y Moldajes</p>
            </div>
        </div>
    ), [activeTabDef]);

    // Celular: el selector de Bodega Virtual sube al encabezado, junto a «Obra» (Marcos 2026-10-21): así la barra
    // de pestañas queda entera para las secciones. En el computador sigue en su barra.
    const esCelular = useMediaQuery('(max-width: 767.98px)');
    const accionesEncabezado = useMemo(() => (esCelular && showVirtualToggle ? (
        <BodegaVirtualToggle modo={bodegaVirtualModo} onCycle={cycleBodegaVirtual}
            className="rounded-full px-3 py-1.5 text-sm font-medium shadow-sm" />
    ) : null), [esCelular, showVirtualToggle, bodegaVirtualModo, cycleBodegaVirtual]);

    useSetPageHeader(headerTitle, accionesEncabezado);

    // Tabs visibles para el usuario actual — filtra por permiso individual.
    const visibleTabs = useMemo(
        () => tabs.filter(t => !t.requiresPerm || hasPermission(t.requiresPerm)),
        [hasPermission]
    );

    // Si el activeTab actual queda sin permiso (por cambio de overrides o
    // ingreso a un módulo sin la tab por defecto), saltar al primer tab
    // disponible. Evita renderizar contenido de una tab que no debería verse.
    useEffect(() => {
        if (visibleTabs.length === 0) return;
        if (!visibleTabs.some(t => t.key === activeTab)) {
            setActiveTab(visibleTabs[0].key);
        }
    }, [visibleTabs, activeTab]);

    // ── Ubicaciones: bodegas first, then obras ──
    // Solo obras que participan del módulo inventario.
    // Si resumen ya llegó usa esa lista (filtrada server-side); durante la carga inicial
    // cae al contexto global de obras filtrado client-side.
    const allObras = resumen?.obras || obras
        .filter(o => !flagOff(o.participa_inventario))
        .map(o => ({ id: o.id, nombre: o.nombre }));
    const allBodegas = resumen?.bodegas || [];

    const allUbicaciones = useMemo<UbicacionOption[]>(() => {
        const bods = allBodegas.map(b => ({ ...b, type: 'bodega' as const, key: `bodega_${b.id}` }));
        const obs = allObras.map(o => ({ ...o, type: 'obra' as const, key: `obra_${o.id}` }));
        return [...bods, ...obs];
    }, [allObras, allBodegas]);

    const selectedUbicacion = allUbicaciones.find(u => u.key === selectedUbicacionKey) || null;

    // Cache cross-tab: tras cualquier mutación de stock, refetch en paralelo de
    // Resumen + Por Obra/Bodega activa. Evita "stale al cambiar de tab".
    const { invalidateStockAll } = useInventarioCache({
        fetchResumen,
        fetchStockObra,
        fetchStockBodega,
        activeObraId: selectedUbicacion?.type === 'obra' ? selectedUbicacion.id : null,
        activeBodegaId: selectedUbicacion?.type === 'bodega' ? selectedUbicacion.id : null,
    });

    // ── Default selection: user's obra context, or first available ──
    useEffect(() => {
        if (!selectedUbicacionKey && allUbicaciones.length > 0) {
            const obraKey = selectedObra ? `obra_${selectedObra.id}` : null;
            const match = obraKey && allUbicaciones.find(u => u.key === obraKey);
            setSelectedUbicacionKey(match ? match.key : allUbicaciones[0].key);
        }
    }, [allUbicaciones, selectedObra, selectedUbicacionKey]);

    // Si la ubicación seleccionada desaparece de la lista (ej: Bodega Virtual
    // seleccionada y el usuario cicla el modo a "ocultar"), resetear a la
    // primera disponible para no dejar el selector apuntando a un fantasma.
    useEffect(() => {
        if (selectedUbicacionKey && allUbicaciones.length > 0
            && !allUbicaciones.some(u => u.key === selectedUbicacionKey)) {
            setSelectedUbicacionKey(allUbicaciones[0].key);
        }
    }, [allUbicaciones, selectedUbicacionKey]);

    // ── Load resumen: también necesario para 'por_ubicacion' (bodegas vienen de resumen.bodegas) ──
    useEffect(() => {
        if (activeTab === 'resumen' || activeTab === 'por_ubicacion') fetchResumen();
    }, [activeTab, fetchResumen]);

    // ── Load stock when ubicacion selected ──
    // `stockListoPara`: la ubicación cuya carga ya terminó (bien o mal). Hasta entonces sigue la silueta y no el aviso
    // «Selecciona una ubicación…»: la preselección y la carga corren en efectos, y entre medio el aviso se asomaba
    // un instante (análisis celular 2026-12-15, mismo caso que Vehículos el 14-12).
    const [stockListoPara, setStockListoPara] = useState('');
    useEffect(() => {
        if (activeTab === 'por_ubicacion' && selectedUbicacion) {
            const key = selectedUbicacionKey;
            const carga = selectedUbicacion.type === 'bodega'
                ? fetchStockBodega(selectedUbicacion.id)
                : fetchStockObra(selectedUbicacion.id);
            carga.finally(() => setStockListoPara(key));
        }
    }, [activeTab, selectedUbicacionKey, fetchStockObra, fetchStockBodega]);
    const esperandoStock = !selectedUbicacionKey
        ? allUbicaciones.length > 0 || !resumen // sin elegida: espera la preselección (las bodegas llegan con el resumen)
        : stockListoPara !== selectedUbicacionKey;

    // ── Normalize stock data for StockUbicacionTable ──
    // Auditoría 6.2: el backend ya devuelve total_facturacion/descuento_* en
    // getStockPorBodega (en 0, porque bodegas no facturan), así que aquí solo
    // remapeamos `bodega` → `obra` para reusar StockObraData.
    const isBodega = selectedUbicacion?.type === 'bodega';
    const currentStockData: StockObraData | null = useMemo(() => {
        if (isBodega && stockBodega) {
            return {
                obra: stockBodega.bodega,
                categorias: stockBodega.categorias,
                total_facturacion: stockBodega.total_facturacion ?? 0,
                descuento_porcentaje: stockBodega.descuento_porcentaje ?? 0,
                descuento_monto: stockBodega.descuento_monto ?? 0,
                total_con_descuento: stockBodega.total_con_descuento ?? 0,
            };
        }
        return stockObra;
    }, [isBodega, stockBodega, stockObra]);

    // Siluetas de Resumen y Obra/Bodega mientras cargan: las columnas de sus tablas (con o sin valores $, mismos
    // permisos que ResumenMensualTable y StockUbicacionTable). Las de obra/bodega del Resumen traen el nombre del servidor.
    const verValoresResumen = hasPermission('inventario.resumen.ver_valores');
    const verCostosUbic = hasPermission('inventario.costos.ver');
    // Obra: «Cant» y, con valores, «Total»; bodega: solo «Cant». La de imagen parte oculta (ícono al 50 %, celda vacía).
    const subsObraResumen = verValoresResumen ? ['Cant', 'Total'] : ['Cant'];
    const columnasSiluetaResumen: ColumnaSilueta[] = [
        { texto: '#', clase: 'w-8 text-left', barra: 'w-5' },
        { texto: <ImageIcon className="h-3.5 w-3.5 mx-auto text-white/50" />, clase: 'w-8 text-center', barra: '' },
        { texto: 'Descripción', clase: 'min-w-[220px] text-left', barra: 'texto' },
        { texto: 'M²', clase: 'w-12 text-center', barra: 'w-6 mx-auto' },
        ...(verValoresResumen ? [
            { texto: 'V. Arriendo', clase: 'w-16 text-right', barra: 'w-12 ml-auto' },
            { texto: 'V. Compra', clase: 'w-16 text-right', barra: 'w-12 ml-auto' },
        ] : []),
        { nombre: true, tono: 'obra', subs: subsObraResumen, barra: 'w-6 mx-auto' },
        { nombre: true, tono: 'obra', subs: subsObraResumen, barra: 'w-6 mx-auto' },
        { nombre: true, tono: 'bodega', subs: ['Cant'], barra: 'w-6 mx-auto' },
        ...(verValoresResumen ? [{ texto: 'Total Arriendo', clase: 'text-right', barra: 'w-16 ml-auto' }] : []),
        { texto: 'Total Unid.', clase: 'text-right', barra: 'w-8 ml-auto' },
    ];
    const columnasSiluetaUbic: ColumnaSilueta[] = [
        { texto: '#', clase: 'w-8 text-left', barra: 'w-5' },
        { texto: 'Descripción', clase: 'min-w-[200px] text-left', barra: 'texto' },
        { texto: 'M2', clase: 'w-14 text-right', barra: 'w-8 ml-auto' },
        ...(verCostosUbic ? [{ texto: 'V. Arriendo', clase: 'w-24 text-right', barra: 'w-14 ml-auto' }] : []),
        { texto: 'UN', clase: 'w-10 text-center', barra: 'w-4 mx-auto' },
        { texto: 'Cantidad', clase: 'w-16 text-right', barra: 'w-8 ml-auto' },
        ...(verCostosUbic ? [{ texto: 'Total', clase: 'w-24 text-right', barra: 'w-16 ml-auto' }] : []),
    ];

    return (
        <div className="flex flex-col flex-1 min-h-0 hasta-abajo gap-2">
            {/* Tab Navigation — estilo Configuración: ícono pequeño al lado del texto */}
            <div className="sticky top-0 z-30 -mx-3 md:-mx-5 px-3 md:px-5 py-1 bg-muted shrink-0">
                {/* ── Mobile: compacto vertical (ícono pequeño + label corto) ──
                    `text-base` (16 px) es el tamaño que siempre se vio: los `text-micro`/`text-caption` que había
                    los borraba `cn()` (antes de que utils/cn.ts conociera los tamaños propios) y el texto heredaba 16 px. */}
                {/* Sin palabras cortadas (Marcos 2026-10-21): la barra va de a páginas con flechas a los
                    costados (ui/BarraPaginada). El selector de bodega virtual va en el encabezado, junto a «Obra». */}
                <div className="flex md:hidden items-center gap-1 p-1 bg-card/95 backdrop-blur-xl rounded-2xl border border-border shadow-sm">
                <BarraPaginada className="flex-1">{p => (
                    <PestanasElasticas
                        opciones={visibleTabs}
                        activa={activeTab}
                        onCambiar={setActiveTab}
                        aria-label="Secciones de inventario"
                        claseFila="gap-0.5"
                        claseOpcion="flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 px-2.5 shrink-0"
                        claseInactiva="text-muted-foreground"
                        estiloOpcion={p.estiloOpcion}
                        revelar={p.revelar}
                        render={(tab) => {
                            const TabIcon = tab.icon;
                            return (
                                <>
                                    <TabIcon className="h-4 w-4" />
                                    <span className="text-base font-black uppercase tracking-tight leading-none whitespace-nowrap">
                                        {tab.shortLabel}
                                    </span>
                                </>
                            );
                        }}
                    />
                )}</BarraPaginada>
                </div>
                {/* ── Desktop: horizontal compacto (mismo estilo que Configuración) ──
                    En pantallas medianas no caben todas (se cortaba cerca de 1300 px): de a páginas con flechas,
                    igual que en el celular (Marcos 2026-10-22). Si caben, se ve igual que antes. */}
                <div className="hidden md:flex items-center gap-1 p-2 bg-card/80 backdrop-blur-xl rounded-2xl border border-border shadow-sm">
                <BarraPaginada className="flex-1 min-w-0">{p => (
                    <PestanasElasticas
                        opciones={visibleTabs}
                        activa={activeTab}
                        onCambiar={setActiveTab}
                        aria-label="Secciones de inventario"
                        claseFila="gap-1"
                        claseOpcion="flex items-center gap-2 px-4 py-2 rounded-xl text-base font-black uppercase tracking-[0.12em] whitespace-nowrap shrink-0"
                        claseInactiva="text-muted-foreground hover:bg-background hover:text-brand-dark"
                        titulo={(tab) => tab.label}
                        estiloOpcion={p.estiloOpcion}
                        revelar={p.revelar}
                        render={(tab, sobreIndicador) => {
                            const TabIcon = tab.icon;
                            return (
                                <>
                                    <TabIcon className={cn('h-4 w-4 shrink-0', !sobreIndicador && 'text-muted-foreground/60')} />
                                    <span>{tab.shortLabel}</span>
                                </>
                            );
                        }}
                    />
                )}</BarraPaginada>
                    {showVirtualToggle && (
                        <BodegaVirtualToggle modo={bodegaVirtualModo} onCycle={cycleBodegaVirtual} className="shrink-0" />
                    )}
                </div>
            </div>

            {/* Tab Content */}
            <motion.div
                key={activeTab}
                // Sin animación al cambiar de pestaña (dueño 2026-10-22: el desplazamiento se veía como un salto y el
                // fundido, en Chrome, como un parpadeo).
                initial={false}
                className="bg-card border border-border rounded-2xl md:rounded-3xl shadow-[var(--shadow-md)] p-2.5 md:p-4 flex-1 min-h-0 flex flex-col"
            >
                {/* ── RESUMEN EJECUTIVO ── */}
                {activeTab === 'resumen_ejecutivo' && (
                    <ResumenEjecutivoPanel
                        bodegaVirtualModo={bodegaVirtualModo}
                        onNavigateTransferencias={({ estado, transferenciaId }) => {
                            setTrfNavIntent({ estado, id: transferenciaId ?? null, nonce: Date.now() });
                            setActiveTab('transferencias');
                        }}
                        onNavigateObra={(obraId) => {
                            setSelectedUbicacionKey(`obra_${obraId}`);
                            setActiveTab('por_ubicacion');
                        }}
                    />
                )}

                {/* ── RESUMEN ── */}
                {activeTab === 'resumen' && (
                    loading ? (
                        <SiluetaTablaStock
                            que="el resumen"
                            columnas={columnasSiluetaResumen}
                            rotulo="Resumen General"
                            cifras={verValoresResumen ? ['Unidades', 'Arriendo', 'Items'] : ['Unidades', 'Items']}
                            claseCifras={verValoresResumen ? 'grid-cols-1 gap-1.5 sm:grid-cols-3 sm:gap-3' : 'grid-cols-2 gap-3'}
                            conBarra
                        />
                    ) : resumen && resumen.categorias.length > 0 ? (
                        <ResumenMensualTable
                            data={resumen}
                            canEdit={hasPermission('inventario.editar')}
                            onUpdateStock={updateStock}
                            onRefresh={invalidateStockAll}
                        />
                    ) : (
                        <div className="flex flex-col items-center justify-center py-16 text-center">
                            <Package className="h-12 w-12 text-brand-primary/20 mb-4" />
                            <h3 className="text-base font-bold text-brand-dark mb-2">Sin datos de inventario</h3>
                            <p className="text-sm text-muted-foreground max-w-md">
                                Agrega categorías e ítems desde Configuración para comenzar.
                            </p>
                        </div>
                    )
                )}

                {/* ── POR OBRA/BODEGA ── */}
                {activeTab === 'por_ubicacion' && (
                    <div className="flex flex-col gap-4 flex-1 min-h-0">
                        {/* Ubicacion selector + Export */}
                        <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-3 shrink-0">
                            <label className="text-xs font-bold text-brand-dark flex items-center gap-1.5">
                                {isBodega ? <Warehouse className="h-3.5 w-3.5 text-amber-600" /> : <MapPin className="h-3.5 w-3.5 text-blue-600" />}
                                Ubicación:
                            </label>
                            <select
                                value={selectedUbicacionKey}
                                onChange={e => setSelectedUbicacionKey(e.target.value)}
                                className="w-full md:w-auto px-3 py-2.5 md:py-2 text-sm border border-border rounded-xl bg-card focus:ring-2 focus:ring-brand-primary/20 outline-none"
                            >
                                {allBodegas.length > 0 && (
                                    <optgroup label="🏢 Bodegas">
                                        {allBodegas.map(b => (
                                            <option key={`bodega_${b.id}`} value={`bodega_${b.id}`}>
                                                🏢 {formatBodegaConResponsable(b)}{b.es_virtual ? ' (virtual)' : ''}
                                            </option>
                                        ))}
                                    </optgroup>
                                )}
                                <optgroup label="🏗️ Obras">
                                    {allObras.map(o => (
                                        <option key={`obra_${o.id}`} value={`obra_${o.id}`}>
                                            🏗️ {o.nombre}
                                        </option>
                                    ))}
                                </optgroup>
                            </select>
                            {currentStockData && !isBodega && hasPermission('inventario.editar') && (
                                <ExportExcelDropdown stockData={currentStockData} />
                            )}
                            {currentStockData && (
                                // eslint-disable-next-line no-restricted-syntax -- toggle
                                <button
                                    type="button"
                                    onClick={() => setHideEmptyUbic(v => !v)}
                                    title={hideEmptyUbic ? 'Mostrar items sin stock' : 'Ocultar items sin stock'}
                                    className={cn(
                                        "flex items-center justify-center gap-1.5 px-3 py-2 md:py-1.5 text-label font-semibold rounded-xl border transition-all",
                                        hideEmptyUbic
                                            ? "bg-brand-primary/10 border-brand-primary/30 text-green-700 dark:text-green-300"
                                            : "bg-card border-border text-muted-foreground hover:border-brand-primary/30"
                                    )}
                                >
                                    {hideEmptyUbic ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                    Ocultar vacías
                                </button>
                            )}
                        </div>

                        {loading || (!currentStockData && esperandoStock) ? (
                            <SiluetaTablaStock
                                que="el stock"
                                columnas={columnasSiluetaUbic}
                                rotulo={isBodega ? 'Bodega' : 'Obra'}
                                cifras={!isBodega && verCostosUbic ? ['Facturación', 'Descuento', 'Total Final'] : []}
                                conLugar
                            />
                        ) : currentStockData ? (
                            <StockUbicacionTable
                                data={currentStockData}
                                canEdit={hasPermission('inventario.editar')}
                                isBodega={isBodega}
                                onUpdateStock={(itemId, ubicId, data) => updateStock(itemId, isBodega ? null : ubicId, isBodega ? ubicId : null, data)}
                                onUpdateDescuento={updateDescuento}
                                onRefresh={invalidateStockAll}
                                hideEmpty={hideEmptyUbic}
                            />
                        ) : (
                            <div className="flex flex-col items-center justify-center py-16 text-center">
                                <Package className="h-12 w-12 text-brand-primary/20 mb-4" />
                                <p className="text-sm text-muted-foreground">Selecciona una ubicación para ver su stock.</p>
                            </div>
                        )}
                    </div>
                )}

                {/* ── TRANSFERENCIAS ── */}
                {activeTab === 'transferencias' && (
                    <TransferenciasPanel
                        // key dependiente del nonce: remonta sólo cuando el dashboard navega con intent nuevo
                        key={`trf-${trfNavIntent.nonce}`}
                        obras={allObras as any}
                        hasPermission={hasPermission}
                        initialStatusFilter={trfNavIntent.estado}
                        initialSelectedId={trfNavIntent.id ?? null}
                        initialPedir={pedirAlEntrar}
                        onInitialPedirUsado={() => setPedirAlEntrar(false)}
                        onVistaCambia={setVistaTrf}
                    />
                )}

                {activeTab === 'maestro' && (
                    <div className="flex-1 min-h-0 flex flex-col gap-3">
                        {/* Sub-tabs Ítems / Stock */}
                        <div className="flex w-fit shrink-0 rounded-2xl bg-muted p-1">
                            <PestanasElasticas
                                opciones={SUBTABS_MAESTRO}
                                activa={maestroSubTab}
                                onCambiar={setMaestroSubTab}
                                aria-label="Vista del maestro"
                                claseFila="gap-1"
                                claseOpcion="flex items-center px-4 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap"
                                claseInactiva="text-muted-foreground hover:text-brand-dark"
                                render={(st) => st.label}
                            />
                        </div>
                        {maestroSubTab === 'items' ? (
                            <InventarioMaestroGrid hasEditPermission={hasPermission('inventario.editar')} />
                        ) : (
                            <StockMaestroGrid
                                obras={allObras as any}
                                bodegas={allBodegas as any}
                                hasEditPermission={hasPermission('inventario.editar')}
                            />
                        )}
                    </div>
                )}

                {activeTab === 'bombas' && (
                    /* Permiso específico de bombas O el genérico de inventario (mismo OR
                       que el backend): terreno puede programar hormigón sin poder editar
                       stock/ítems. Eliminar va aparte — no se delega con `editar`. */
                    <BombasHormigonTab
                        canCreate={hasPermission('inventario.bombas.crear') || hasPermission('inventario.crear')}
                        canEdit={hasPermission('inventario.bombas.editar') || hasPermission('inventario.editar')}
                        canDelete={hasPermission('inventario.eliminar')}
                    />
                )}

                {activeTab === 'facturas' && (
                    <FacturasTab
                        canCreate={hasPermission('inventario.facturas.gestionar')}
                        canDelete={hasPermission('inventario.facturas.gestionar')}
                        bodegaVirtualModo={bodegaVirtualModo}
                    />
                )}

                {activeTab === 'movimientos' && (
                    <MovimientosTab />
                )}
            </motion.div>
        </div>
    );
};

export default InventarioPage;
