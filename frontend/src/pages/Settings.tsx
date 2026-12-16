import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Settings, Building2, HardHat, Briefcase, FileText, Users, Shield, CheckSquare, AlertTriangle, Clock, Mail, Truck,
    UserCog, ShieldCheck, Package, Warehouse, Wrench, Archive, Bell, Banknote, Lock, FileWarning,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '../utils/cn';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

import { CrudTable } from '../components/ui/CrudTable';
import type { ColumnDef } from '../components/ui/CrudTable';
import { IconButton } from '../components/ui/IconButton';
import { Chip, type ChipTone } from '../components/ui/Chip';
import { StatusBadge } from '../components/ui/StatusBadge';
import { fmtMoney } from '../utils/format';
import type { Empresa, Obra, Cargo, CargoSueldo, Conductor, TipoDocumento, EstadoAsistencia, TipoAusencia, CategoriaInventario, Bodega, ItemInventario } from '../types/entities';

interface UserData {
    id: number; nombre: string; email: string; rol_id: number; rol_nombre?: string;
    obra_id?: number | null; obra_nombre?: string; activo: boolean;
}

import { EmpresaForm } from '../components/settings/EmpresaForm';
import { ObraForm } from '../components/settings/ObraForm';
import { CargoForm } from '../components/settings/CargoForm';
import { ConductorForm } from '../components/settings/ConductorForm';
import { formatoCelular } from '../utils/celular';
import { TipoDocumentoForm } from '../components/settings/TipoDocumentoForm';
import { UsuarioForm } from '../components/settings/UsuarioForm';
import { EstadoAsistenciaForm } from '../components/settings/EstadoAsistenciaForm';
import { TipoAusenciaForm } from '../components/settings/TipoAusenciaForm';
import { HorariosConfigPanel } from '../components/settings/HorariosConfigPanel';
import EmailConfigForm from '../components/settings/EmailConfigForm';
import PlantillasEmailPanel from '../components/settings/PlantillasEmailPanel';
import ChangePasswordForm from '../components/settings/ChangePasswordForm';
import { useSetPageHeader } from '../context/PageHeaderContext';
import { HistorialMovido } from '../components/historial/HistorialMovido';
import { FeriadosPanel } from '../components/settings/FeriadosPanel';
import { FinalizarObraModal } from '../components/obras/FinalizarObraModal';
import { ParticipaToggle } from '../components/settings/ParticipaToggle';
import { ChipAsistenciaObra } from '../components/settings/EditorAsistenciaObra';
import { CategoriaInventarioForm } from '../components/settings/CategoriaInventarioForm';
import { BodegaForm } from '../components/settings/BodegaForm';
import { ItemInventarioForm } from '../components/settings/ItemInventarioForm';
import RolesPanel from '../components/settings/matriz/RolesPanel';
import PermisosPersonaPanel from '../components/settings/frases/PermisosPersonaPanel';
import ReporteSuscriptoresPanel from '../components/settings/ReporteSuscriptoresPanel';
import AvisosPanel from '../components/settings/AvisosPanel';
import AlertasDocumentosPanel from '../components/settings/AlertasDocumentosPanel';
import { CargoSueldoModal } from '../components/settings/CargoSueldoModal';
import { Modal } from '../components/ui/Modal';
import { PestanasElasticas } from '../components/ui/PestanasElasticas';
import { BarraPaginada } from '../components/ui/BarraPaginada';

type TabKey = 'empresas' | 'obras' | 'cargos' | 'conductores' | 'tipos_doc' | 'usuarios' | 'roles' | 'estados_asistencia' | 'tipos_ausencia' | 'horarios' | 'feriados' | 'mi_correo' | 'plantillas' | 'reportes_suscriptores' | 'avisos' | 'alertas_documentos' | 'logs' | 'seguridad' | 'cat_inventario' | 'bodegas' | 'items_inventario';

interface TabDef { key: TabKey; label: string; shortLabel?: string; icon: React.ElementType }
interface TabGroup { title: string; shortTitle: string; icon: React.ElementType; items: TabDef[] }

const tabGroups: TabGroup[] = [
    {
        title: "Organización",
        shortTitle: "Org.",
        icon: Building2,
        items: [
            { key: 'empresas', label: 'Empresas', shortLabel: 'Empresas', icon: Building2 },
            { key: 'obras', label: 'Obras', shortLabel: 'Obras', icon: HardHat },
            { key: 'cargos', label: 'Cargos', shortLabel: 'Cargos', icon: Briefcase },
        ]
    },
    {
        title: "Personal & Documentos",
        shortTitle: "Personal",
        icon: Users,
        items: [
            { key: 'usuarios', label: 'Usuarios', shortLabel: 'Usuarios', icon: Users },
            { key: 'roles', label: 'Roles', shortLabel: 'Roles', icon: Shield },
            { key: 'conductores', label: 'Conductores', shortLabel: 'Conduct.', icon: Truck },
            { key: 'tipos_doc', label: 'Tipos de Documento', shortLabel: 'Tipos Doc.', icon: FileText },
        ]
    },
    {
        title: "Asistencia",
        shortTitle: "Asist.",
        icon: CheckSquare,
        items: [
            { key: 'estados_asistencia', label: 'Estados Asist.', shortLabel: 'Estados', icon: CheckSquare },
            { key: 'tipos_ausencia', label: 'Tipos Ausencia', shortLabel: 'Ausencia', icon: AlertTriangle },
            { key: 'horarios', label: 'Horarios Laborales', shortLabel: 'Horarios', icon: Clock },
            { key: 'feriados', label: 'Feriados', shortLabel: 'Feriados', icon: CheckSquare },
        ]
    },
    {
        title: "Inventario",
        shortTitle: "Invent.",
        icon: Package,
        items: [
            { key: 'cat_inventario', label: 'Categorías', shortLabel: 'Categ.', icon: Package },
            { key: 'bodegas', label: 'Bodegas', shortLabel: 'Bodegas', icon: Warehouse },
            { key: 'items_inventario', label: 'Ítems', shortLabel: 'Ítems', icon: Wrench },
        ]
    },
    {
        title: "Sistema & Correo",
        shortTitle: "Sistema",
        icon: Settings,
        items: [
            { key: 'mi_correo', label: 'Mi Correo', shortLabel: 'Correo', icon: Mail },
            { key: 'plantillas', label: 'Plantillas Email', shortLabel: 'Plantillas', icon: FileText },
            { key: 'reportes_suscriptores', label: 'Reportes Automáticos', shortLabel: 'Reportes', icon: Mail },
            { key: 'avisos', label: 'Avisos de Novedades', shortLabel: 'Avisos', icon: Bell },
            { key: 'alertas_documentos', label: 'Alertas de Documentos', shortLabel: 'Alertas doc.', icon: FileWarning },
            { key: 'logs', label: 'Historial de Actividad', shortLabel: 'Historial', icon: Clock },
            { key: 'seguridad', label: 'Seguridad', icon: Shield },
        ]
    }
];

/** Columna con un chip según un booleano (estado activo, sí/no). */
const chip = (key: string, label: string, si: string, no: string, tonoSi: ChipTone = 'success', tonoNo: ChipTone = 'danger'): ColumnDef<any> => ({ // eslint-disable-line @typescript-eslint/no-explicit-any -- sirve a cualquier entidad
    key, label, render: (v) => <Chip tone={v ? tonoSi : tonoNo} label={v ? si : no} className="text-caption" />,
});

// Column definitions for each entity
const empresaCols: ColumnDef<Empresa>[] = [
    { key: 'rut', label: 'RUT' },
    { key: 'razon_social', label: 'Razón Social' },
    { key: 'direccion', label: 'Dirección', render: (v) => v || '—' },
    { key: 'telefono', label: 'Teléfono', render: (v) => v || '—' },
    chip('activo', 'Estado', 'Activo', 'Finiquitado'),
];

const obraCols: ColumnDef<Obra>[] = [
    {
        key: 'nombre', label: 'Nombre',
        render: (v, row) => (
            <span className="inline-flex items-center gap-2">
                {v}
                {!!row.es_prueba && <StatusBadge domain="obra" status="prueba" className="text-micro" />}
                {!!row.finalizada && <StatusBadge domain="obra" status="finalizada" className="text-micro" />}
            </span>
        ),
    },
    { key: 'direccion', label: 'Dirección', render: (v) => v || '—' },
    {
        key: 'activa', label: 'Estado',
        render: (v) => (
            <StatusBadge domain="obra" status={v ? 'activa' : 'inactiva'} className="text-caption" />
        ),
    },
];

const cargoCols: ColumnDef<Cargo>[] = [
    { key: 'nombre', label: 'Nombre' },
    chip('activo', 'Estado', 'Activo', 'Finiquitado'),
];

const conductorCols: ColumnDef<Conductor>[] = [
    { key: 'nombre', label: 'Nombre' },
    chip('activo', 'Estado', 'Activo', 'Inactivo'),
];
// Con vehiculos.ver se ve también el celular (mig 132; el backend no lo manda a quien no tiene ese permiso).
const conductorColsConTelefono: ColumnDef<Conductor>[] = [
    conductorCols[0],
    { key: 'telefono', label: 'Teléfono', render: (v) => (v ? formatoCelular(v) : '—') },
    ...conductorCols.slice(1),
];

const tipoDocCols: ColumnDef<TipoDocumento>[] = [
    { key: 'nombre', label: 'Nombre' },
    {
        key: 'dias_vigencia', label: 'Vigencia',
        render: (v) => v ? `${v} días` : 'Sin vencimiento'
    },
    chip('obligatorio', 'Obligatorio', 'Sí', 'No', 'warning', 'neutral'),
    {
        // Tipos del sistema (mig 110): los usa el motor de documentos Word. Solo lectura — el backend
        // responde 409 si se intenta desactivarlos, volverlos obligatorios o eliminarlos.
        key: 'codigo', label: 'Sistema',
        render: (v: string | null) => (v
            ? <span className="inline-flex items-center gap-1 text-caption font-bold uppercase tracking-wider text-muted-foreground" title={`Documento generado por Bóveda (${v}). Solo se puede renombrar.`}>
                <Lock className="h-3 w-3" /> {v}
            </span>
            : <span className="text-caption text-muted-foreground">—</span>),
    },
];

const usuarioCols: ColumnDef<UserData>[] = [
    { key: 'nombre', label: 'Nombre' },
    { key: 'email', label: 'Email' },
    { key: 'rol_nombre', label: 'Rol', render: (v) => v || '—' },
    { key: 'obra_nombre', label: 'Obra', render: (v) => v || 'Oficina Central' },
    chip('activo', 'Estado', 'Activo', 'Finiquitado'),
];

const estadoAsistenciaCols: ColumnDef<EstadoAsistencia>[] = [
    { key: 'nombre', label: 'Nombre' },
    {
        key: 'codigo', label: 'Código', render: (v) => (
            <span className="text-caption font-bold px-2 py-0.5 rounded-full bg-background">{v}</span>
        )
    },
    {
        key: 'color', label: 'Color', render: (v) => (
            <div className="flex items-center gap-2">
                <div className="h-4 w-4 rounded-full border border-border" style={{ backgroundColor: v }} />
                <span className="text-caption text-muted-foreground">{v}</span>
            </div>
        )
    },
    chip('es_presente', 'Cuenta como Presente', 'Sí', 'No', 'success', 'neutral'),
    chip('cuenta_dia_trabajado', 'Cuenta Día Trabajado', 'Sí', 'No', 'success', 'neutral'),
];

const tipoAusenciaCols: ColumnDef<TipoAusencia>[] = [
    { key: 'nombre', label: 'Nombre' },
    chip('es_justificada', 'Justificada', 'Sí', 'No'),
    chip('activo', 'Estado', 'Activo', 'Finiquitado'),
];

/** Secciones que son un panel con título y explicación arriba. */
const SECCIONES: Partial<Record<TabKey, { titulo: string; texto: string; Panel: React.ComponentType }>> = {
    mi_correo: { titulo: 'Configuración de Correo', texto: 'Guarda tu correo corporativo y contraseña una sola vez para poder enviar reportes desde Nómina & Reportes sin volver a ingresarlos.', Panel: EmailConfigForm },
    plantillas: { titulo: 'Plantillas de Correo', texto: 'Crea y gestiona las plantillas predefinidas que aparecerán al enviar un reporte por correo.', Panel: PlantillasEmailPanel },
    reportes_suscriptores: { titulo: 'Reportes Automáticos', texto: 'Destinatarios del reporte semanal de RRHH (contrataciones, desvinculaciones, faltas y aniversarios). Se envía automáticamente los lunes a las 08:00.', Panel: ReporteSuscriptoresPanel },
    avisos: { titulo: 'Avisos de Novedades', texto: 'Resumen automático por email cada mañana con las novedades del día anterior (trabajadores, roles/permisos, inventario, vehículos, obras). Configura qué se vigila, el umbral y a quién llega.', Panel: AvisosPanel },
    alertas_documentos: { titulo: 'Alertas de Documentos', texto: 'Días de aviso y crítico por tipo de documento laboral sin firmar y por lote de custodia (plan Gestiones B7). Aparecen en la Bandeja del Día y en Gestiones → Documentos físicos; no envían correo.', Panel: AlertasDocumentosPanel },
    // El Historial tiene su sección propia en el menú desde 2026-12-16; esta pestaña queda como acceso (enlaces viejos).
    logs: { titulo: 'Historial de Actividad', texto: 'Quién hizo qué y cuándo en la Bóveda. Ahora tiene su propia sección en el menú.', Panel: HistorialMovido },
};
/** Secciones que son solo su panel. */
const PANELES: Partial<Record<TabKey, React.ComponentType>> = { roles: RolesPanel, horarios: HorariosConfigPanel, feriados: FeriadosPanel, seguridad: ChangePasswordForm };

/** Categorías como opciones de `PestanasElasticas` (la clave es el título del grupo). */
const categorias = tabGroups.map(g => ({ ...g, key: g.title }));

const SettingsPage: React.FC = () => {
    const { hasPermission } = useAuth();
    const [activeTab, setActiveTab] = useState<TabKey>('empresas');
    
    // Finalizar obra: obra seleccionada para el modal + nonce para remontar la
    // CrudTable de obras tras finalizar (fuerza refetch).
    const [obraAFinalizar, setObraAFinalizar] = useState<Obra | null>(null);
    const [obrasNonce, setObrasNonce] = useState(0);
    // Nonce para remontar la CrudTable de bodegas tras togglear participación.
    const [bodegasNonce, setBodegasNonce] = useState(0);
    const [userPermsModal, setUserPermsModal] = useState<{ open: boolean; user: UserData | null }>({ open: false, user: null });

    // Sueldo por cargo (plan Gestiones B3, mig 111): columna "Sueldo base" + acción Banknote solo con
    // cargos.sueldo.ver. Los montos viven en /cargo-sueldos (tabla aparte); /cargos nunca los trae.
    const puedeVerSueldo = hasPermission('cargos.sueldo.ver');
    const [sueldos, setSueldos] = useState<Record<number, CargoSueldo>>({});
    const [sueldoModal, setSueldoModal] = useState<{ open: boolean; cargo: Cargo | null }>({ open: false, cargo: null });
    const cargarSueldos = useCallback(async () => {
        if (!puedeVerSueldo) return;
        try {
            const res = await api.get('/cargo-sueldos');
            const map: Record<number, CargoSueldo> = {};
            (res.data.data as { cargo_id: number; sueldo: CargoSueldo | null }[]).forEach(r => { if (r.sueldo) map[r.cargo_id] = r.sueldo; });
            setSueldos(map);
        } catch {
            // Sin permiso efectivo o migración pendiente: la columna muestra "—".
        }
    }, [puedeVerSueldo]);
    // Diferido con setTimeout(0): evita la regla del React Compiler 'setState synchronously within an effect'
    // y permite cancelar si el usuario cambia de pestaña antes de que responda.
    useEffect(() => {
        if (activeTab !== 'cargos') return;
        const t = setTimeout(cargarSueldos, 0);
        return () => clearTimeout(t);
    }, [activeTab, cargarSueldos]);
    const cargoColsConSueldo = useMemo<ColumnDef<Cargo>[]>(() => (puedeVerSueldo
        ? [...cargoCols, {
            key: 'sueldo_base', label: 'Sueldo base', hideOnMobile: true,
            render: (_v: unknown, row: Cargo) => (sueldos[row.id]
                ? <span className="font-medium text-brand-dark">{fmtMoney(sueldos[row.id].sueldo_base)}</span>
                : <span className="text-muted-foreground">—</span>),
        }]
        : cargoCols), [puedeVerSueldo, sueldos]);

    /** Permisos de una tabla: `x.crear / x.editar / x.eliminar`, o uno solo que lo gestiona todo. Sin exportar. */
    const crud = (base: string) => ({
        canCreate: hasPermission(`${base}.crear`), canEdit: hasPermission(`${base}.editar`), canDelete: hasPermission(`${base}.eliminar`), canExport: false,
    });
    const gestiona = (permiso: string) => ({ canCreate: hasPermission(permiso), canEdit: hasPermission(permiso), canDelete: hasPermission(permiso), canExport: false });

    /** Al elegir una categoría se abre su primera sección. */
    const irACategoria = (titulo: string) => {
        const grupo = categorias.find(g => g.key === titulo);
        if (grupo) setActiveTab(grupo.items[0].key);
    };

    const seccion = SECCIONES[activeTab];
    const Panel = PANELES[activeTab];

    // Find current active group for navigation
    const activeGroup = tabGroups.find(g => g.items.some(t => t.key === activeTab)) || tabGroups[0];

    const headerTitle = React.useMemo(() => (
        <div className="flex items-center gap-3">
            <Settings className="h-6 w-6 text-brand-primary" />
            <div className="flex flex-col leading-tight">
                <h1 className="text-lg font-bold text-brand-dark">Configuración</h1>
                <p className="text-muted-foreground text-xs">Catálogos y Parámetros del Sistema</p>
            </div>
        </div>
    ), []);

    // Global Header
    useSetPageHeader(headerTitle);

    return (
        <div className="flex-1 min-h-0 hasta-abajo flex flex-col gap-2 p-0 overflow-hidden w-full">
            {/* ── Mobile: Icon + Short Label Category Tabs (all 5 visible) ── */}
            <div className="md:hidden flex-none bg-card/80 backdrop-blur-xl rounded-2xl border border-border p-1 flex items-center shadow-sm">
                <PestanasElasticas
                    opciones={categorias}
                    activa={activeGroup.title}
                    onCambiar={irACategoria}
                    aria-label="Categorías de configuración"
                    claseFila="gap-0.5 w-full"
                    claseOpcion="flex flex-col items-center gap-0.5 flex-1 py-2 rounded-xl"
                    claseInactiva="text-muted-foreground active:bg-background"
                    render={(group) => (
                        <>
                            <group.icon className="h-[18px] w-[18px]" />
                            <span className="text-micro font-black uppercase tracking-tight leading-none">{group.shortTitle}</span>
                        </>
                    )}
                />
            </div>

            {/* ── Desktop: Full Text Category Tabs ──
                `text-base` (16 px) es lo que se veía: el `text-caption` que había lo borraba `cn()`. */}
            <div className="hidden md:flex flex-none bg-card/80 backdrop-blur-xl rounded-2xl border border-border p-2 items-center overflow-x-auto scrollbar-none shadow-sm">
                <PestanasElasticas
                    opciones={categorias}
                    activa={activeGroup.title}
                    onCambiar={irACategoria}
                    aria-label="Categorías de configuración"
                    claseFila="gap-1"
                    claseOpcion="flex items-center gap-2 px-6 py-2.5 rounded-xl text-base font-black uppercase tracking-[0.15em] whitespace-nowrap shrink-0"
                    claseInactiva="text-muted-foreground hover:bg-background hover:text-brand-dark"
                    render={(group, sobreIndicador) => (
                        <>
                            <group.icon className={cn('h-4 w-4', !sobreIndicador && 'text-muted-foreground/60')} />
                            <span>{group.title}</span>
                        </>
                    )}
                />
            </div>

            {/* Main Content Area (Full Width) — mobile: full-bleed sin chrome; md+: card */}
            <div className="flex-1 min-h-0 flex flex-col md:bg-card md:border md:border-border md:rounded-3xl md:shadow-[0_10px_40px_rgb(0,0,0,0.08)] md:overflow-hidden relative">

                {/* ── Mobile Sub-Tabs: pill card flotante (sin wrapper blanco encima) ──
                    `key` por categoría: la lista cambia entera, así que se remonta quieta en vez de
                    "viajar" desde una posición de la lista anterior (diseno.md §9.12).
                    Las 7 de Sistema no caben en 360 px (quedaban pegadas, «CORREO PLANTILLAS REPORTES»): van de a
                    páginas con flechas (ui/BarraPaginada, diseno.md §9.6). `min-w-full` y no `w-full`: con páginas la
                    fila toma su ancho real y el indicador (copia con inset-0) cubre también la segunda. Si caben, flex-1
                    las reparte a lo ancho como antes. */}
                <div className="md:hidden bg-card/80 backdrop-blur-xl rounded-2xl border border-border shadow-sm px-1.5 py-1.5 flex items-center shrink-0">
                    <BarraPaginada key={activeGroup.title} className="flex-1">{p => (
                        <PestanasElasticas
                            opciones={activeGroup.items}
                            activa={activeTab}
                            onCambiar={setActiveTab}
                            aria-label={`Secciones de ${activeGroup.title}`}
                            claseFila="gap-0.5 min-w-full"
                            claseOpcion="flex flex-col items-center gap-0.5 flex-1 py-2 px-2 rounded-xl shrink-0"
                            claseInactiva="text-muted-foreground active:bg-background"
                            estiloOpcion={p.estiloOpcion}
                            revelar={p.revelar}
                            render={(tab) => (
                                <>
                                    <tab.icon className="h-[18px] w-[18px]" />
                                    <span className="text-micro font-black uppercase tracking-tight leading-none whitespace-nowrap">
                                        {tab.shortLabel || tab.label}
                                    </span>
                                </>
                            )}
                        />
                    )}</BarraPaginada>
                </div>

                {/* ── Desktop Sub-Tabs ── formato único de menús (dueño 2026-10-16): rectángulo verde, no pastilla
                    ovalada con borde. `key` por categoría: la lista cambia entera (diseno.md §9.12). */}
                <div className="hidden md:flex h-[60px] border-b border-border bg-white/50 dark:bg-white/5 px-3 lg:px-5 items-center shrink-0 overflow-x-auto scrollbar-none">
                    <div className="flex shrink-0 rounded-2xl bg-muted p-1">
                        <PestanasElasticas
                            key={activeGroup.title}
                            opciones={activeGroup.items}
                            activa={activeTab}
                            onCambiar={setActiveTab}
                            aria-label={`Secciones de ${activeGroup.title}`}
                            claseFila="gap-1"
                            claseOpcion="flex items-center gap-2 px-4 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0"
                            claseInactiva="text-muted-foreground hover:text-brand-dark"
                            render={(tab, sobreIndicador) => (
                                <>
                                    <tab.icon className={cn('h-4 w-4', !sobreIndicador && 'text-muted-foreground/60')} />
                                    {tab.label}
                                </>
                            )}
                        />
                    </div>
                </div>

                {/* Inner Content Area - Scrollable — mobile: pt-3 sin padding lateral; md+: p-6/p-8 con bg gris */}
                <div className="flex-1 overflow-y-auto aire-barra custom-scrollbar md:bg-muted pt-3 md:p-6 lg:p-8">
                    <motion.div
                        key={activeTab}
                        // Sin animación al cambiar de pestaña (dueño 2026-10-22: salto y, en Chrome, parpadeo).
                        initial={false}
                    >
                    {activeTab === 'empresas' && (
                        <CrudTable
                            endpoint="/empresas"
                            columns={empresaCols}
                            entityName="Empresa"
                            entityNamePlural="Empresas"
                            FormComponent={EmpresaForm}
                            searchPlaceholder="Buscar por RUT o razón social..."
                            queryParams={{ activo: true }}
                            {...crud('empresas')}
                        />
                    )}
                    {activeTab === 'obras' && (
                        <>
                            <CrudTable
                                reloadSignal={obrasNonce}
                                endpoint="/obras"
                                columns={obraCols}
                                entityName="Obra"
                                entityNamePlural="Obras"
                                FormComponent={ObraForm}
                                queryParams={{ activo: true, incluir_prueba: true, incluir_finalizadas: true }}
                                {...crud('obras')}
                                renderActions={(row) => (
                                    <div className="flex items-center gap-1 flex-wrap justify-end">
                                        {hasPermission('obras.editar') && (
                                            <div className="hidden sm:flex items-center gap-1 flex-wrap">
                                                <ParticipaToggle id={row.id} endpoint="/obras" field="participa_inventario" value={row.participa_inventario} label="Inv" onDone={() => setObrasNonce(n => n + 1)} />
                                                {/* Asis: preparando / desde una fecha / no pasa (mig 156, Marcos 2026-11-20). */}
                                                <ChipAsistenciaObra obra={row} onDone={() => setObrasNonce(n => n + 1)} />
                                                <ParticipaToggle id={row.id} endpoint="/obras" field="participa_transferencias" value={row.participa_transferencias} label="Transf" onDone={() => setObrasNonce(n => n + 1)} />
                                                <ParticipaToggle id={row.id} endpoint="/obras" field="participa_bombas" value={row.participa_bombas} label="Bombas" onDone={() => setObrasNonce(n => n + 1)} />
                                            </div>
                                        )}
                                        {hasPermission('obras.finalizar') && !row.finalizada && (
                                            <IconButton
                                                variant="ghost"
                                                size="sm"
                                                aria-label="Finalizar obra"
                                                title="Finalizar obra (concluida)"
                                                onClick={() => setObraAFinalizar(row)}
                                                className="hover:bg-amber-100 dark:hover:bg-amber-950/40 hover:text-amber-600"
                                                icon={<Archive className="h-3.5 w-3.5" />}
                                            />
                                        )}
                                    </div>
                                )}
                            />
                            <FinalizarObraModal
                                obra={obraAFinalizar}
                                onClose={() => setObraAFinalizar(null)}
                                onSuccess={() => setObrasNonce(n => n + 1)}
                            />
                        </>
                    )}
                    {activeTab === 'cargos' && (
                        <CrudTable
                            endpoint="/cargos"
                            columns={cargoColsConSueldo}
                            entityName="Cargo"
                            entityNamePlural="Cargos"
                            FormComponent={CargoForm}
                            queryParams={{ activo: true }}
                            {...crud('cargos')}
                            renderActions={puedeVerSueldo ? (row) => (
                                <IconButton
                                    variant="ghost"
                                    aria-label="Parámetros de sueldo"
                                    title="Parámetros de sueldo"
                                    onClick={() => setSueldoModal({ open: true, cargo: row })}
                                    icon={<Banknote className="h-4 w-4" />}
                                />
                            ) : undefined}
                        />
                    )}
                    {activeTab === 'conductores' && (
                        <CrudTable
                            endpoint="/conductores"
                            columns={hasPermission('vehiculos.ver') ? conductorColsConTelefono : conductorCols}
                            entityName="Conductor"
                            entityNamePlural="Conductores"
                            FormComponent={ConductorForm}
                            queryParams={{ activo: true }}
                            {...crud('conductores')}
                        />
                    )}
                    {activeTab === 'tipos_doc' && (
                        <CrudTable
                            endpoint="/documentos/tipos"
                            columns={tipoDocCols}
                            entityName="Tipo de Documento"
                            entityNamePlural="Tipos de Documento"
                            FormComponent={TipoDocumentoForm}
                            queryParams={{ activo: true }}
                            {...gestiona('sistema.tipos_doc.gestionar')}
                        />
                    )}
                    {activeTab === 'usuarios' && (
                        <CrudTable
                            endpoint="/usuarios"
                            columns={usuarioCols}
                            entityName="Usuario"
                            entityNamePlural="Usuarios"
                            FormComponent={UsuarioForm}
                            {...crud('usuarios')}
                            // Permisos de cada persona: solo con «Cambiar permisos» (la API de overrides lo exige) y
                            // «Ver roles» (para leer lo que trae su rol).
                            renderActions={hasPermission('usuarios.permisos.gestionar') && hasPermission('usuarios.roles.ver') ? (row) => (
                                <IconButton
                                    variant="ghost"
                                    aria-label={`Permisos de ${row.nombre}`}
                                    title="Ver y cambiar sus permisos"
                                    onClick={() => setUserPermsModal({ open: true, user: row })}
                                    icon={<UserCog className="h-4 w-4" />}
                                />
                            ) : undefined}
                        />
                    )}
                    {activeTab === 'estados_asistencia' && (
                        <CrudTable
                            endpoint="/estados-asistencia"
                            columns={estadoAsistenciaCols}
                            entityName="Estado de Asistencia"
                            entityNamePlural="Estados de Asistencia"
                            FormComponent={EstadoAsistenciaForm}
                            queryParams={{ activo: true }}
                            {...gestiona('sistema.estados.gestionar')}
                        />
                    )}
                    {activeTab === 'tipos_ausencia' && (
                        <CrudTable
                            endpoint="/tipos-ausencia"
                            columns={tipoAusenciaCols}
                            entityName="Tipo de Ausencia"
                            entityNamePlural="Tipos de Ausencia"
                            FormComponent={TipoAusenciaForm}
                            queryParams={{ activo: true }}
                            {...gestiona('sistema.tipos_ausencia.gestionar')}
                        />
                    )}
                    {Panel && <Panel />}
                    {seccion && (
                        <div className="space-y-4">
                            <div>
                                <h3 className="text-base font-semibold text-brand-dark">{seccion.titulo}</h3>
                                <p className="text-sm text-muted-foreground mt-1">{seccion.texto}</p>
                            </div>
                            <seccion.Panel />
                        </div>
                    )}
                    {activeTab === 'cat_inventario' && (
                        <CrudTable<CategoriaInventario>
                            endpoint="/categorias-inventario"
                            columns={[
                                { key: 'nombre', label: 'Nombre' },
                                { key: 'orden', label: 'Orden' },
                                chip('activo', 'Estado', 'Activo', 'Inactivo'),
                            ]}
                            entityName="Categoría"
                            entityNamePlural="Categorías de Inventario"
                            FormComponent={CategoriaInventarioForm}
                            searchPlaceholder="Buscar categoría..."
                            {...crud('inventario')}
                        />
                    )}
                    {activeTab === 'bodegas' && (
                        <CrudTable<Bodega>
                            reloadSignal={bodegasNonce}
                            endpoint="/bodegas"
                            // El admin SÍ ve la Bodega Virtual (GET /bodegas la oculta por default).
                            queryParams={{ incluir_virtual: true }}
                            columns={[
                                {
                                    key: 'nombre', label: 'Nombre',
                                    render: (v, row) => row.es_virtual
                                        ? <span className="flex items-center gap-1.5">{v}<Chip tone="info" label="VIRTUAL" className="text-caption" /></span>
                                        : v,
                                },
                                { key: 'direccion', label: 'Dirección', render: (v) => v || '—' },
                                { key: 'responsable_nombre', label: 'Responsable', render: (v) => v || '—' },
                                chip('activa', 'Estado', 'Activa', 'Inactiva'),
                            ]}
                            entityName="Bodega"
                            entityNamePlural="Bodegas"
                            FormComponent={BodegaForm}
                            searchPlaceholder="Buscar bodega..."
                            {...crud('inventario')}
                            renderActions={(row) => (
                                hasPermission('inventario.editar') ? (
                                    <div className="hidden sm:flex items-center gap-1 flex-wrap justify-end">
                                        <ParticipaToggle id={row.id} endpoint="/bodegas" field="participa_inventario" value={row.participa_inventario} label="Inv" onDone={() => setBodegasNonce(n => n + 1)} />
                                        <ParticipaToggle id={row.id} endpoint="/bodegas" field="participa_transferencias" value={row.participa_transferencias} label="Transf" onDone={() => setBodegasNonce(n => n + 1)} />
                                    </div>
                                ) : null
                            )}
                        />
                    )}
                    {activeTab === 'items_inventario' && (
                        <CrudTable<ItemInventario>
                            endpoint="/items-inventario"
                            columns={[
                                { key: 'nro_item', label: '#' },
                                { key: 'descripcion', label: 'Descripción' },
                                { key: 'categoria_nombre', label: 'Categoría' },
                                { key: 'm2', label: 'M2', render: (v) => v ? Number(v).toFixed(2) : '—' },
                                { key: 'valor_compra', label: 'V. Compra', render: (v) => v ? fmtMoney(v) : '—' },
                                { key: 'valor_arriendo', label: 'V. Arriendo', render: (v) => fmtMoney(v) },
                                { key: 'unidad', label: 'Unidad' },
                            ]}
                            entityName="Ítem"
                            entityNamePlural="Ítems de Inventario"
                            FormComponent={ItemInventarioForm}
                            searchPlaceholder="Buscar ítem..."
                            {...crud('inventario')}
                        />
                    )}
                </motion.div>
                </div>
            </div>

            <CargoSueldoModal
                isOpen={sueldoModal.open}
                cargo={sueldoModal.cargo}
                onClose={() => setSueldoModal({ open: false, cargo: null })}
                onSaved={cargarSueldos}
            />

            <Modal
                isOpen={userPermsModal.open}
                onClose={() => setUserPermsModal({ open: false, user: null })}
                title={userPermsModal.user ? `Permisos de ${userPermsModal.user.nombre}` : 'Permisos'}
                description={userPermsModal.user
                    ? `Rol ${userPermsModal.user.rol_nombre || '—'} · lo que cambies acá es solo para esta persona; su rol no cambia`
                    : undefined}
                icon={ShieldCheck}
                size="full"
                noBodyPadding
            >
                {userPermsModal.user && (
                    <PermisosPersonaPanel
                        usuarioId={userPermsModal.user.id}
                        usuarioNombre={userPermsModal.user.nombre}
                        rolId={userPermsModal.user.rol_id}
                        rolNombre={userPermsModal.user.rol_nombre || ''}
                    />
                )}
            </Modal>
        </div>
    );
};

export default SettingsPage;
