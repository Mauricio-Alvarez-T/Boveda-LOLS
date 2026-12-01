/**
 * Gestiones → «Análisis» (pedido RR.HH. 2026-11-27, mig 163): tablero de trabajadores tipo Power BI.
 * Filtros arriba (rango de meses + empresa, obra, cargo, categoría), pestañas Dotación · Rotación ·
 * Asistencia · Perfil y papeles · Costos (esta solo con «Ver sueldos por cargo»), KPIs y gráficos, «ir al
 * detalle» hacia la grilla de Trabajadores y Excel de la pestaña visible.
 * Reglas: docs/reglas/rrhh-trabajadores.md § Análisis de trabajadores.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    AlertTriangle, Ban, BarChart3, Briefcase, Building2, CalendarClock, CalendarDays, CalendarRange, CalendarX, ChartColumn,
    ChartLine, CircleAlert, CircleCheck, Clock, Download, Factory, FileClock, FileWarning, FileX, Globe, HeartPulse, Hourglass,
    Inbox, ListChecks, MapPin, Percent, Receipt, Repeat, RotateCcw, Shirt, Tags, Timer, TrendingDown, TrendingUp, Undo2,
    User, UserMinus, UserPlus, UserSearch, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { useObra } from '../../../context/ObraContext';
import { cn } from '../../../utils/cn';
import { hoyChile } from '../../../utils/fechaChile';
import { fmtMoney } from '../../../utils/format';
import { useAparecer } from '../../../hooks/useAparecer';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { PestanasElasticas } from '../../ui/PestanasElasticas';
import { BarraPaginada } from '../../ui/BarraPaginada';
import { Cargando, Skeleton } from '../../ui/Skeleton';
import { toast } from 'sonner';
import {
    PESTANAS, RANGOS, destinoGrilla, etiquetaCategoria, filtrosActivos, filtrosIniciales, fmtDuracion, fmtNum, fmtPct,
    mesCorto, paramsApi, rangoActivo, sumarMeses, rangoRapido, tablasDe, textoRango,
    PARAM_TRABAJADOR, PARAM_VISTA, agregarReciente, guardarRecientes, indexarPersonas, leerRecientes, nombreCompleto,
    trabajadorDesdeUrl, vistaDesdeUrl, tablasCostoObras, type CostoObrasApi, type Persona, type Reciente, type TrabajadorApi,
    type AsistenciaApi, type CostosApi, type DatosPorPestana, type Dimension, type DotacionApi, type FiltrosAnalisis,
    type Grupo, type GrupoCosto, type PerfilApi, type PestanaAnalisis, type RotacionApi, type Tabla,
} from './analisis';
import { BarrasH, EncabezadoPanel, FilaKpis, Kpi, ListaPersonas, Rejilla, SerieMeses, Tarjeta, type Barra, type TablaVista } from './graficos';
import { PALETA, type Color } from './colores';
import { PanelTrabajador } from './PanelTrabajador';
import { CostoObras } from './CostoObras';

interface Opcion { value: string | number; label: string }

const ICONO_PESTANA: Record<PestanaAnalisis, LucideIcon> = {
    dotacion: Users, rotacion: Repeat, asistencia: CalendarDays, perfil: ListChecks, costos: Wallet, trabajador: UserSearch,
};

/** Color de cada tema (círculo del encabezado). */
const COLOR_PESTANA: Record<PestanaAnalisis, Color> = {
    dotacion: 'verde', rotacion: 'violeta', asistencia: 'azul', perfil: 'ambar', costos: 'cian', trabajador: 'verde',
};

/** La pregunta que responde cada pestaña (encabezado del panel). */
const PREGUNTA: Record<Exclude<PestanaAnalisis, 'trabajador'>, string> = {
    dotacion: '¿Cuántas personas trabajan hoy y dónde están?',
    rotacion: '¿Quién entra, quién se va y cuánto se queda?',
    asistencia: '¿Cuánto se falta, dónde y quiénes?',
    perfil: '¿Están completas las fichas y al día los papeles?',
    costos: '¿Cuánto cuesta al mes la dotación de hoy y cuánto ha costado cada obra?',
};

interface Props {
    obras: Opcion[];
    empresas: Opcion[];
    cargos: Opcion[];
    /** Abre la grilla de Trabajadores con esos filtros (mismo camino que los atajos de la portada). */
    onVerTrabajadores: (params: Record<string, string>) => void;
    /** Abre la ficha del trabajador (WorkerQuickView de Gestiones) desde «Por trabajador». */
    onAbrirFicha?: (id: number) => void;
}

const CATEGORIAS: Opcion[] = [
    { value: 'obra', label: 'Obra' }, { value: 'operaciones', label: 'Operaciones' }, { value: 'rotativo', label: 'Rotativo' },
];

const CLASE_CAMPO = 'h-10 w-full min-w-0 rounded-xl border border-input bg-card px-3 text-sm text-foreground transition-colors duration-200 hover:border-muted-foreground/40 focus:outline-none focus:ring-2 focus:ring-ring';

const aBarras = (xs: Grupo[]): Barra[] => xs.map(g => ({ id: g.id, etiqueta: g.etiqueta, valor: g.n, nota: g.finalizada ? 'Obra finalizada' : undefined }));
const aBarrasCosto = (xs: GrupoCosto[]): Barra[] => xs.map(g => ({ id: g.id, etiqueta: g.etiqueta, valor: g.monto, nota: `${fmtNum(g.trabajadores)} trabajadores` }));
const vista = (t: Tabla | undefined, formato?: TablaVista['formato']): TablaVista | undefined =>
    (t ? { columnas: t.columnas.map((c, i) => c || (i === 0 ? t.nombre : '')), filas: t.filas, formato } : undefined);

export const AnalisisTrabajadores: React.FC<Props> = ({ obras, empresas, cargos, onVerTrabajadores, onAbrirFicha }) => {
    const { hasPermission, user } = useAuth();
    const verCostos = hasPermission('cargos.sueldo.ver');
    const hoy = useMemo(() => hoyChile(), []);
    const [filtros, setFiltros] = useState<FiltrosAnalisis>(() => filtrosIniciales(hoy));
    const [cache, setCache] = useState<Record<string, unknown>>({});
    // El error es de UNA consulta (clave): al cambiar de pestaña, filtros o persona deja de mostrarse solo.
    const [falla, setFalla] = useState<{ clave: string; msg: string } | null>(null);
    const [exportando, setExportando] = useState(false);
    const pedido = useRef(0);
    // Vistos recientemente: se anota a la persona cuando llegan sus datos (sirve para todas las entradas).
    const [recientes, setRecientes] = useState<Reciente[]>(() => leerRecientes(user?.id));
    const anotarReciente = useCallback((d: TrabajadorApi) => {
        const t = d.trabajador;
        setRecientes(prev => {
            const lista = agregarReciente(prev, { id: t.id, nombre: nombreCompleto(t), detalle: [t.cargo, t.obra].filter(Boolean).join(' · ') });
            guardarRecientes(user?.id, lista);
            return lista;
        });
    }, [user?.id]);

    // La URL manda (link propio y «Atrás»): `vista` = pestaña, `trabajador` = persona de «Por trabajador».
    const [searchParams, setSearchParams] = useSearchParams();
    const pestanaUrl = vistaDesdeUrl(searchParams.get(PARAM_VISTA));
    const pestana: PestanaAnalisis = pestanaUrl === 'costos' && !verCostos ? 'dotacion' : pestanaUrl;
    const trabajadorId = pestana === 'trabajador' ? trabajadorDesdeUrl(searchParams.get(PARAM_TRABAJADOR)) : null;
    const setPestana = useCallback((k: PestanaAnalisis) => setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.set(PARAM_VISTA, k);
        return next;
    }, { replace: true }), [setSearchParams]);
    /** Abre «Por trabajador» de esa persona (push: «Atrás» vuelve a donde estaba). */
    const verPersona = useCallback((id: number) => setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.set(PARAM_VISTA, 'trabajador');
        next.set(PARAM_TRABAJADOR, String(id));
        return next;
    }), [setSearchParams]);

    const pestanas = useMemo(() => PESTANAS.filter(p => p.key !== 'costos' || verCostos), [verCostos]);
    const params = useMemo(() => paramsApi(filtros), [filtros]);
    // «Por trabajador» solo usa el rango: los filtros de empresa/obra/cargo no aplican a una persona.
    const paramsPedido = useMemo(() => (pestana === 'trabajador' ? { desde: filtros.desde, hasta: filtros.hasta } : params),
        [pestana, params, filtros.desde, filtros.hasta]);
    const clave = pestana === 'trabajador'
        ? (trabajadorId ? `trabajador|${trabajadorId}|${filtros.desde}|${filtros.hasta}` : null)
        : `${pestana}|${JSON.stringify(params)}`;
    const datos = clave ? cache[clave] as DatosPorPestana[PestanaAnalisis] | undefined : undefined;
    const error = falla && falla.clave === clave ? falla.msg : null;
    const cargando = !datos && !error;
    const aparecer = useAparecer(cargando);

    const cargar = useCallback(async () => {
        if (!clave) return;
        const id = ++pedido.current;
        setFalla(null);
        try {
            const url = pestana === 'trabajador' ? `/analisis-trabajadores/trabajador/${trabajadorId}` : `/analisis-trabajadores/${pestana}`;
            const r = await api.get<{ data: unknown }>(url, { params: paramsPedido });
            if (id !== pedido.current) return;
            setCache(c => ({ ...c, [clave]: r.data.data }));
            if (pestana === 'trabajador') anotarReciente(r.data.data as TrabajadorApi);
        } catch (e) {
            if (id !== pedido.current) return;
            const status = (e as { response?: { status?: number } })?.response?.status;
            setFalla({ clave, msg: status === 403
                ? 'Tu sesión no tiene este permiso. Si te lo acaban de dar, cierra sesión y vuelve a entrar.'
                : status === 404
                    ? 'No se encontró a esta persona (puede ser una ficha de prueba o un link antiguo). Búscala de nuevo.'
                    : 'No se pudo cargar el análisis. Revisa tu conexión e inténtalo otra vez.' });
        }
    }, [pestana, trabajadorId, paramsPedido, clave, anotarReciente]);

    useEffect(() => { if (clave && !cache[clave]) cargar(); }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps -- solo al cambiar filtros, pestaña o persona; el caché evita recargar

    // Lista para el buscador: una vez, al abrir «Por trabajador».
    const [personas, setPersonas] = useState<Persona[] | null>(null);
    useEffect(() => {
        if (pestana !== 'trabajador' || personas) return;
        let vivo = true;
        api.get<{ data: Persona[] }>('/analisis-trabajadores/personas')
            .then(r => { if (vivo) setPersonas(r.data.data); })
            .catch(() => { if (vivo) toast.error('No se pudo cargar la lista de trabajadores para buscar'); });
        return () => { vivo = false; };
    }, [pestana, personas]);
    const indice = useMemo(() => (personas ? indexarPersonas(personas) : null), [personas]);

    // Costos → «Costo de cada obra»: su propia consulta (solo empresa/obra; el rango no aplica), con caché por filtro.
    const claveObras = pestana === 'costos' && verCostos ? `co|${filtros.empresa_id}|${filtros.obra_id}` : null;
    const [costoObras, setCostoObras] = useState<Record<string, CostoObrasApi>>({});
    const [fallaObras, setFallaObras] = useState<{ clave: string; msg: string } | null>(null);
    const datosObras = claveObras ? costoObras[claveObras] : undefined;
    const errorObras = fallaObras && fallaObras.clave === claveObras ? fallaObras.msg : null;
    const cargarObras = useCallback(async () => {
        if (!claveObras) return;
        setFallaObras(null);
        try {
            const r = await api.get<{ data: CostoObrasApi }>('/analisis-trabajadores/costos/obras', {
                params: { empresa_id: filtros.empresa_id || undefined, obra_id: filtros.obra_id || undefined },
            });
            setCostoObras(c => ({ ...c, [claveObras]: r.data.data }));
        } catch (e) {
            const status = (e as { response?: { status?: number } })?.response?.status;
            setFallaObras({ clave: claveObras, msg: status === 403
                ? 'Tu sesión no tiene este permiso. Si te lo acaban de dar, cierra sesión y vuelve a entrar.'
                : 'No se pudo calcular el costo por obra. Revisa tu conexión e inténtalo otra vez.' });
        }
    }, [claveObras, filtros.empresa_id, filtros.obra_id]);
    useEffect(() => { if (claveObras && !costoObras[claveObras]) cargarObras(); }, [claveObras]); // eslint-disable-line react-hooks/exhaustive-deps -- solo al cambiar de filtro; el caché evita recargar

    /** «Ver stock» del arriendo ocioso: la obra en Inventario (si cerró, Obras Finalizadas). */
    const { obras: obrasCtx, setSelectedObra } = useObra();
    const navigate = useNavigate();
    const verStock = useCallback((o: { obra_id: number; finalizada: boolean }) => {
        const enContexto = obrasCtx.find(x => x.id === o.obra_id);
        if (o.finalizada || !enContexto) { navigate('/obras-finalizadas'); return; }
        setSelectedObra(enContexto);
        navigate('/inventario?tab=stock');
    }, [obrasCtx, setSelectedObra, navigate]);

    const cambiar = (patch: Partial<FiltrosAnalisis>) => setFiltros(f => {
        const n = { ...f, ...patch };
        if (n.desde > n.hasta) { if (patch.desde) n.hasta = n.desde; else n.desde = n.hasta; }
        return n;
    });
    const rango = rangoActivo(filtros, hoy);
    const textoFiltros = useMemo(() => {
        const nombre = (ops: Opcion[], v: string) => ops.find(o => String(o.value) === v)?.label ?? `#${v}`;
        return [
            textoRango(filtros.desde, filtros.hasta),
            filtros.empresa_id && `Empresa: ${nombre(empresas, filtros.empresa_id)}`,
            filtros.obra_id && `Obra: ${nombre(obras, filtros.obra_id)}`,
            filtros.cargo_id && `Cargo: ${nombre(cargos, filtros.cargo_id)}`,
            filtros.categoria && `Categoría: ${etiquetaCategoria(filtros.categoria)}`,
        ].filter(Boolean).join(' · ');
    }, [filtros, obras, empresas, cargos]);

    /** Ir a la grilla: los filtros del análisis (empresa/obra/cargo/categoría) viajan con la barra elegida. */
    const ver = useCallback((extra: Record<string, string> | null) => {
        if (!extra) return;
        const base: Record<string, string> = {};
        if (filtros.empresa_id) base.empresa_id = filtros.empresa_id;
        if (filtros.obra_id) base.obra_id = filtros.obra_id;
        if (filtros.cargo_id) base.cargo_id = filtros.cargo_id;
        if (filtros.categoria) base.categoria = filtros.categoria;
        onVerTrabajadores({ ...base, ...extra });
    }, [filtros, onVerTrabajadores]);
    const verDim = (dim: Dimension, salidas = false) => (b: Barra) =>
        ver(destinoGrilla(dim, b.id ?? null, salidas ? { salidas: { desde: filtros.desde + '-01', hasta: hoyFin(filtros.hasta, hoy) } } : {}));

    const exportar = async () => {
        if (!datos) return;
        setExportando(true);
        try {
            const { descargarExcelAnalisis } = await import('./excelAnalisis');
            const persona = pestana === 'trabajador' ? (datos as TrabajadorApi).trabajador : null;
            const titulo = persona
                ? `Métricas de ${nombreCompleto(persona)}`
                : `Análisis de trabajadores · ${PESTANAS.find(p => p.key === pestana)?.label}`;
            const tablas = tablasDe(pestana, datos as never);
            if (pestana === 'costos' && datosObras) tablas.push(...tablasCostoObras(datosObras));
            await descargarExcelAnalisis(tablas, {
                titulo,
                subtitulo: `${persona ? textoRango(filtros.desde, filtros.hasta) : textoFiltros} · Generado el ${new Date().toLocaleString('es-CL')}${pestana === 'costos' ? ' · Montos ESTIMADOS por sueldo del cargo' : ''}${persona && (datos as TrabajadorApi).costo ? ' · Costo ESTIMADO por sueldo del cargo' : ''}`,
                archivo: persona
                    ? `Metricas_${persona.apellido_paterno ?? ''}_${persona.nombres ?? ''}_${filtros.desde}_${filtros.hasta}`
                    : `Analisis_${pestana}_${filtros.desde}_${filtros.hasta}`,
            });
        } catch {
            toast.error('No se pudo generar el Excel');
        } finally {
            setExportando(false);
        }
    };

    return (
        <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="mx-auto flex max-w-7xl flex-col gap-5 pb-10">
                {/* Pestañas: el tema manda, va primero */}
                <div className="flex max-w-full min-w-0 items-center self-start rounded-2xl bg-muted p-1">
                    <BarraPaginada fondo="muted">{p => (
                        <PestanasElasticas
                            opciones={pestanas}
                            activa={pestana}
                            onCambiar={setPestana}
                            aria-label="Tema del análisis"
                            claseFila="gap-1"
                            claseOpcion="flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-3.5 text-sm font-semibold whitespace-nowrap"
                            claseInactiva="text-muted-foreground hover:text-foreground"
                            estiloOpcion={p.estiloOpcion}
                            revelar={p.revelar}
                            render={o => {
                                const Icono = ICONO_PESTANA[o.key];
                                return <><Icono aria-hidden className="h-4 w-4" />{o.label}</>;
                            }}
                        />
                    )}</BarraPaginada>
                </div>

                {/* Filtros */}
                <section aria-label="Filtros del análisis" className="rounded-3xl border border-border bg-card p-4 sm:p-5">
                    <div className="flex flex-wrap items-center gap-3">
                        <div role="group" aria-label="Rango rápido" className="grid w-full grid-cols-2 gap-0.5 rounded-2xl bg-muted p-1 sm:flex sm:w-auto sm:items-center sm:rounded-full">
                            {RANGOS.map(r => (
                                <Button key={r.key} size="sm" variant={rango === r.key ? 'primary' : 'ghost'} aria-pressed={rango === r.key}
                                    onClick={() => cambiar(rangoRapido(r.key, hoy))}
                                    className={cn('h-8 shrink-0 px-3 text-sm font-semibold focus-visible:ring-offset-0 sm:px-3.5',
                                        rango !== r.key && 'text-muted-foreground hover:bg-transparent hover:text-foreground')}>
                                    {r.label}
                                </Button>
                            ))}
                        </div>
                        {/* En el celular desde/hasta van en su propia fila y se reparten el ancho (a 360 px no caben fijos). */}
                        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                            <CalendarRange aria-hidden className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
                            <label className="sr-only" htmlFor="an-desde">Desde</label>
                            <input id="an-desde" type="month" value={filtros.desde} max={filtros.hasta}
                                onChange={e => e.target.value && cambiar({ desde: e.target.value })} className={cn(CLASE_CAMPO, 'h-10 sm:w-[11.5rem] sm:flex-none')} />
                            <span className="hidden text-sm text-muted-foreground sm:inline">a</span>
                            <label className="sr-only" htmlFor="an-hasta">Hasta</label>
                            <input id="an-hasta" type="month" value={filtros.hasta} max={hoy.slice(0, 7)}
                                onChange={e => e.target.value && cambiar({ hasta: e.target.value })} className={cn(CLASE_CAMPO, 'h-10 sm:w-[11.5rem] sm:flex-none')} />
                        </div>
                        <div className="ml-auto flex items-center gap-2">
                            {pestana !== 'trabajador' && filtrosActivos(filtros) > 0 && (
                                <Button size="sm" variant="ghost" leftIcon={<RotateCcw className="h-4 w-4" />}
                                    onClick={() => cambiar({ empresa_id: '', obra_id: '', cargo_id: '', categoria: '' })}>Limpiar</Button>
                            )}
                            <Button size="sm" variant="glass" leftIcon={<Download className="h-4 w-4" />} isLoading={exportando}
                                disabled={!datos} onClick={exportar} title="Excel con las tablas de esta pestaña y los filtros usados">Excel</Button>
                        </div>
                    </div>
                    {pestana !== 'trabajador' && <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 lg:grid-cols-4">
                        <SelectFiltro id="an-empresa" label="Empresa" icono={Factory} value={filtros.empresa_id} opciones={empresas} todas="Todas las empresas" onChange={v => cambiar({ empresa_id: v })} />
                        <SelectFiltro id="an-obra" label="Obra" icono={Building2} value={filtros.obra_id} opciones={obras} todas="Todas las obras" onChange={v => cambiar({ obra_id: v })} />
                        <SelectFiltro id="an-cargo" label="Cargo" icono={Briefcase} value={filtros.cargo_id} opciones={cargos} todas="Todos los cargos" onChange={v => cambiar({ cargo_id: v })} />
                        <SelectFiltro id="an-categoria" label="Categoría" icono={Tags} value={filtros.categoria} opciones={CATEGORIAS} todas="Todas las categorías" onChange={v => cambiar({ categoria: v })} />
                    </div>}
                </section>

                {pestana !== 'trabajador' && (
                    <EncabezadoPanel titulo={PESTANAS.find(p => p.key === pestana)?.label ?? ''} pregunta={PREGUNTA[pestana]} filtros={textoFiltros}
                        icono={ICONO_PESTANA[pestana]} color={COLOR_PESTANA[pestana]}>
                        {pestana === 'perfil' && datos && (
                            <p className="text-sm text-muted-foreground">
                                Solo cifras de los {fmtNum((datos as PerfilApi).activos)} activos con estos filtros: este apartado no muestra nombres ni datos personales.
                            </p>
                        )}
                    </EncabezadoPanel>
                )}

                {pestana === 'trabajador' ? (
                    <div className={cn('flex flex-col gap-4', datos ? aparecer : '')}>
                        <PanelTrabajador id={trabajadorId} datos={datos as TrabajadorApi | undefined} error={error} onReintentar={cargar}
                            indice={indice} recientes={recientes} onElegir={p => verPersona(p.id)} onAbrirFicha={onAbrirFicha} hoy={hoy} />
                    </div>
                ) : error ? (
                    <EmptyState icon={AlertTriangle} title="No se pudo cargar" description={error}
                        action={<Button variant="glass" onClick={cargar}>Reintentar</Button>} />
                ) : cargando ? (
                    <Cargando que="el análisis" className="flex flex-col gap-4">
                        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                            {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-36 rounded-3xl" />)}
                        </div>
                        <Skeleton className="h-72 rounded-3xl" />
                        <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-64 rounded-3xl" /><Skeleton className="h-64 rounded-3xl" /></div>
                    </Cargando>
                ) : datos ? (
                    <div className={cn('flex flex-col gap-4', aparecer)}>
                        {pestana === 'dotacion' && <PanelDotacion d={datos as DotacionApi} verDim={verDim} ver={ver} />}
                        {pestana === 'rotacion' && <PanelRotacion d={datos as RotacionApi} verDim={verDim} ver={ver} filtros={filtros} hoy={hoy} />}
                        {pestana === 'asistencia' && <PanelAsistencia d={datos as AsistenciaApi} verDim={verDim} verPersona={verPersona} />}
                        {pestana === 'perfil' && <PanelPerfil d={datos as PerfilApi} ver={ver} />}
                        {pestana === 'costos' && verCostos && <PanelCostos d={datos as CostosApi} verDim={verDim} />}
                        {pestana === 'costos' && verCostos && (
                            <CostoObras d={datosObras} error={errorObras} onReintentar={cargarObras} onVerStock={verStock} />
                        )}
                    </div>
                ) : (
                    <EmptyState icon={BarChart3} title="Sin datos" />
                )}
            </div>
        </div>
    );
};

/** Último día del mes `hasta` (o hoy si es el mes en curso), para el filtro de salidas de la grilla. */
function hoyFin(hasta: string, hoy: string): string {
    if (hasta === hoy.slice(0, 7)) return hoy;
    const [y, m] = hasta.split('-').map(Number);
    return `${hasta}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
}

const SelectFiltro: React.FC<{ id: string; label: string; icono: LucideIcon; value: string; opciones: Opcion[]; todas: string; onChange: (v: string) => void }> = ({ id, label, icono: Icono, value, opciones, todas, onChange }) => (
    <div className="min-w-0">
        <label htmlFor={id} className="mb-1.5 flex items-center gap-1.5 text-label font-semibold text-muted-foreground">
            <Icono aria-hidden className="h-3.5 w-3.5" />{label}
        </label>
        <select id={id} value={value} onChange={e => onChange(e.target.value)}
            className={cn(CLASE_CAMPO, value && 'border-brand-primary/50 font-semibold')}>
            <option value="">{todas}</option>
            {/* Los catálogos de Gestiones traen su propio «Todas las …» con valor vacío: no repetirlo. */}
            {opciones.filter(o => String(o.value) !== '').map(o => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
        </select>
    </div>
);

type VerDim = (dim: Dimension, salidas?: boolean) => (b: Barra) => void;
type Ver = (extra: Record<string, string> | null) => void;
const signo = (n: number) => (n > 0 ? `+${fmtNum(n)}` : fmtNum(n));
/** Valores mes a mes para el minigráfico del KPI (null → 0). */
const tendencia = <T,>(xs: T[], f: (x: T) => number | null | undefined) => xs.map(x => f(x) ?? 0);

// ─── Dotación ───

const PanelDotacion: React.FC<{ d: DotacionApi; verDim: VerDim; ver: Ver }> = ({ d, verDim, ver }) => {
    const t = tablasDe('dotacion', d);
    const ingresos = d.serie.reduce((s, m) => s + m.ingresos, 0);
    const reingresos = d.serie.reduce((s, m) => s + m.reingresos, 0);
    const cambio = d.variacion.hasta - d.variacion.desde;
    return (<>
        <FilaKpis>
            <Kpi label="Activos hoy" color="verde" icono={Users} n={d.activos} tendencia={tendencia(d.serie, m => m.dotacion)}
                detalle="Con contrato vigente" onVer={() => ver({ activo: 'true' })} />
            <Kpi label="Cambio en el rango" color="azul" icono={cambio < 0 ? TrendingDown : TrendingUp} texto={signo(cambio)}
                detalle={`${fmtNum(d.variacion.desde)} al cierre de ${mesCorto(sumarMeses(d.filtros.desde, -1))} → ${fmtNum(d.variacion.hasta)} ${d.serie[d.serie.length - 1]?.parcial ? 'hoy' : `al cierre de ${mesCorto(d.filtros.hasta)}`}`} />
            <Kpi label="Ingresos del rango" color="cian" icono={UserPlus} n={ingresos} tendencia={tendencia(d.serie, m => m.ingresos)}
                detalle={reingresos ? `${fmtNum(reingresos)} fueron reingresos` : 'Ninguno fue reingreso'} />
            <Kpi label="En obra finalizada" icono={Building2} n={d.en_obra_finalizada} tono="aviso" detalle="Activos cuya obra ya cerró" />
        </FilaKpis>
        <Tarjeta titulo="Dotación al cierre de cada mes" color="verde" icono={ChartLine} subtitulo="Personas con contrato vigente el último día del mes (el mes en curso, a hoy)." tabla={vista(t[0])}>
            <SerieMeses datos={d.serie} series={[{ clave: 'dotacion', nombre: 'Dotación', tipo: 'linea' }]} alto={260} />
        </Tarjeta>
        <Rejilla>
            <Tarjeta titulo="Activos por obra" color="verde" icono={Building2} subtitulo="Toca una fila para ver a esas personas.">
                <BarrasH datos={aBarras(d.por_obra)} participacion onElegir={verDim('obra')} />
            </Tarjeta>
            <Tarjeta titulo="Activos por cargo" color="azul" icono={Briefcase}>
                <BarrasH datos={aBarras(d.por_cargo)} participacion onElegir={verDim('cargo')} />
            </Tarjeta>
            <Tarjeta titulo="Activos por empresa" color="violeta" icono={Factory}>
                <BarrasH datos={aBarras(d.por_empresa)} participacion onElegir={verDim('empresa')} />
            </Tarjeta>
            <Tarjeta titulo="Activos por categoría" color="naranja" icono={Tags}>
                <BarrasH datos={aBarras(d.por_categoria).map(b => ({ ...b, etiqueta: etiquetaCategoria(b.etiqueta) }))} participacion onElegir={verDim('categoria')} />
            </Tarjeta>
        </Rejilla>
    </>);
};

// ─── Rotación ───

const PanelRotacion: React.FC<{ d: RotacionApi; verDim: VerDim; ver: Ver; filtros: FiltrosAnalisis; hoy: string }> = ({ d, verDim, ver, filtros, hoy }) => {
    const t = tablasDe('rotacion', d);
    const salidasRango = { activo: '', salida_desde: `${filtros.desde}-01`, salida_hasta: hoyFin(filtros.hasta, hoy) };
    return (<>
        <FilaKpis>
            <Kpi label="Ingresos" color="verde" icono={UserPlus} n={d.ingresos} tendencia={tendencia(d.serie, m => m.ingresos)}
                detalle={d.reingresos ? `${fmtNum(d.reingresos)} reingresos` : 'Sin reingresos'} />
            <Kpi label="Salidas" color="naranja" icono={UserMinus} n={d.salidas} tendencia={tendencia(d.serie, m => m.salidas)}
                detalle="Desvinculaciones del rango" onVer={() => ver(salidasRango)} />
            <Kpi label="Rotación del rango" color="violeta" icono={Repeat} texto={fmtPct(d.tasa_rango)} tendencia={tendencia(d.serie, m => m.tasa)}
                detalle="Salidas ÷ dotación promedio" />
            <Kpi label="Permanencia (mediana)" color="azul" icono={Hourglass} texto={fmtDuracion(d.permanencia.mediana_dias)}
                detalle={d.permanencia.con_dato ? `Promedio ${fmtDuracion(d.permanencia.promedio_dias)} · ${fmtNum(d.permanencia.con_dato)} salidas` : 'Sin salidas con fecha de ingreso'} />
            <Kpi label="Se fueron antes de 30 días" icono={Timer} n={d.salidas_antes_30} tono="aviso" detalle={`${fmtNum(d.salidas_antes_90)} antes de 90 días`} />
            <Kpi label="Marcados «No recontratar»" color="rojo" icono={Ban} n={d.no_recontratar}
                detalle="Salidas del rango con la marca" onVer={d.no_recontratar ? () => ver({ ...salidasRango, no_recontratar: 'true' }) : undefined} />
            <Kpi label="Ya volvieron" color="cian" icono={Undo2} n={d.volvieron} detalle="Salidas del rango que luego reingresaron" />
        </FilaKpis>
        <Tarjeta titulo="Ingresos y salidas por mes" color="violeta" icono={ChartColumn} subtitulo="Un reingreso cuenta como ingreso." tabla={vista(t[0], (v, c) => (c === 5 ? fmtPct(v as number | null) : typeof v === 'number' ? fmtNum(v) : String(v ?? '—')))}>
            <SerieMeses datos={d.serie} series={[
                { clave: 'ingresos', nombre: 'Ingresos', tipo: 'barra' },
                { clave: 'salidas', nombre: 'Salidas', tipo: 'barra', color: PALETA.naranja.css },
            ]} />
        </Tarjeta>
        <Tarjeta titulo="Rotación mensual" color="violeta" icono={ChartLine} subtitulo="Salidas del mes ÷ dotación promedio del mes.">
            <SerieMeses datos={d.serie.map(m => ({ ...m, tasa: m.tasa ?? 0 }))} series={[{ clave: 'tasa', nombre: 'Rotación', tipo: 'linea', color: PALETA.violeta.css }]}
                formato={n => fmtPct(n)} alto={200} />
        </Tarjeta>
        <Rejilla>
            <Tarjeta titulo="Causales de salida" color="rosa" icono={FileX}>
                <BarrasH datos={d.causales.map(c => ({ etiqueta: c.etiqueta, valor: c.n }))} participacion />
            </Tarjeta>
            <Tarjeta titulo="Salidas por obra" color="naranja" icono={Building2} subtitulo="Obra donde estaba al irse.">
                <BarrasH datos={aBarras(d.por_obra)} onElegir={verDim('obra', true)} />
            </Tarjeta>
            <Tarjeta titulo="Salidas por cargo" color="violeta" icono={Briefcase}>
                <BarrasH datos={aBarras(d.por_cargo)} onElegir={verDim('cargo', true)} />
            </Tarjeta>
            <Tarjeta titulo="Salidas por empresa" color="azul" icono={Factory}>
                <BarrasH datos={aBarras(d.por_empresa)} onElegir={verDim('empresa', true)} />
            </Tarjeta>
        </Rejilla>
    </>);
};

// ─── Asistencia ───

const PanelAsistencia: React.FC<{ d: AsistenciaApi; verDim: VerDim; verPersona: (id: number) => void }> = ({ d, verDim, verPersona }) => {
    const t = tablasDe('asistencia', d);
    const pct = (xs: AsistenciaApi['por_obra']): Barra[] => xs
        .filter(x => x.registros > 0)
        .map(x => ({ id: x.id, etiqueta: x.etiqueta, valor: x.ausentismo ?? 0, nota: `${fmtNum(x.ausencias)} ausencias · ${fmtNum(x.faltas)} faltas de ${fmtNum(x.registros)} días` }));
    return (<>
        <FilaKpis>
            <Kpi label="Ausentismo" color="azul" icono={Percent} texto={fmtPct(d.ausentismo)} tendencia={tendencia(d.serie, m => m.ausentismo)}
                detalle={`${fmtNum(d.ausencias)} ausencias en ${fmtNum(d.registros)} días`} />
            <Kpi label="Faltas" icono={CalendarX} n={d.faltas} tono="aviso" tendencia={tendencia(d.serie, m => m.faltas)} detalle="Días marcados F (lun. a vie.)" />
            <Kpi label="Días registrados" color="verde" icono={CalendarDays} n={d.registros} tendencia={tendencia(d.serie, m => m.registros)} detalle="Lunes a viernes" />
            {d.horas_extra
                ? <Kpi label="Horas extra" color="violeta" icono={Clock} texto={fmtNum(d.horas_extra.total)} tendencia={tendencia(d.horas_extra.serie, m => m.horas)} detalle="Suma del rango" />
                : <Kpi label="Estados distintos" color="cian" icono={ListChecks} n={d.estados.length} />}
        </FilaKpis>
        <Tarjeta titulo="Ausentismo por mes" color="azul" icono={ChartLine} subtitulo="Ausencias (todo lo que no es presente, salvo vacaciones) ÷ días registrados de lunes a viernes."
            tabla={vista(t[0], (v, c) => (c === 4 ? fmtPct(v as number | null) : typeof v === 'number' ? fmtNum(v) : String(v ?? '—')))}>
            <SerieMeses datos={d.serie.map(m => ({ ...m, ausentismo: m.ausentismo ?? 0 }))} series={[{ clave: 'ausentismo', nombre: 'Ausentismo', tipo: 'linea', color: PALETA.azul.css }]}
                formato={n => fmtPct(n)} alto={220} />
        </Tarjeta>
        <Rejilla>
            <Tarjeta titulo="Más faltas en el rango" color="ambar" icono={CalendarX} subtitulo="Las 10 personas con más días F. Toca para ver sus métricas.">
                <ListaPersonas onVer={verPersona} vacio="Nadie con faltas en el rango"
                    filas={d.top_faltas.map(p => ({ id: p.trabajador_id, nombre: p.nombre, valor: fmtNum(p.faltas), n: p.faltas }))} />
            </Tarjeta>
            <Tarjeta titulo="Más ausentismo en el rango" color="azul" icono={Percent}
                subtitulo={`Las 10 personas con mayor % de ausencias (con al menos ${d.min_dias_ranking ?? 10} días registrados).`}>
                <ListaPersonas onVer={verPersona} vacio="Nadie con ausencias en el rango"
                    filas={(d.top_ausentismo ?? []).map(p => ({
                        id: p.trabajador_id, nombre: p.nombre, valor: fmtPct(p.ausentismo), n: p.ausentismo ?? 0,
                        nota: `${fmtNum(p.ausencias)} de ${fmtNum(p.registros)} días`,
                    }))} />
            </Tarjeta>
            <Tarjeta titulo="Días por estado" color="cian" icono={ListChecks}>
                <BarrasH datos={d.estados.map(e => ({ etiqueta: `${e.codigo} · ${e.nombre}`, valor: e.n }))} participacion />
            </Tarjeta>
            <Tarjeta titulo="Ausentismo por obra" color="azul" icono={Building2} subtitulo="Toca para ver a los activos de esa obra.">
                <BarrasH datos={pct(d.por_obra)} formato={n => fmtPct(n)} onElegir={verDim('obra')} />
            </Tarjeta>
            <Tarjeta titulo="Ausentismo por cargo" color="violeta" icono={Briefcase}>
                <BarrasH datos={pct(d.por_cargo)} formato={n => fmtPct(n)} onElegir={verDim('cargo')} />
            </Tarjeta>
        </Rejilla>
        {d.horas_extra && (
            <Rejilla>
                <Tarjeta titulo="Horas extra por mes" color="violeta" icono={ChartColumn}>
                    <SerieMeses datos={d.horas_extra.serie} series={[{ clave: 'horas', nombre: 'Horas extra', tipo: 'barra', color: PALETA.violeta.css }]} alto={200} />
                </Tarjeta>
                <Tarjeta titulo="Más horas extra" color="violeta" icono={Clock} subtitulo="Las 10 personas con más horas extra en el rango.">
                    <ListaPersonas onVer={verPersona} vacio="Nadie con horas extra en el rango"
                        filas={(d.horas_extra.top ?? []).map(p => ({ id: p.trabajador_id, nombre: p.nombre, valor: `${fmtNum(p.horas)} h`, n: p.horas }))} />
                </Tarjeta>
                <Tarjeta titulo="Horas extra por obra" color="cian" icono={Building2}>
                    <BarrasH datos={aBarras(d.horas_extra.por_obra)} participacion />
                </Tarjeta>
            </Rejilla>
        )}
    </>);
};

// ─── Perfil y papeles ───

const PanelPerfil: React.FC<{ d: PerfilApi; ver: Ver }> = ({ d, ver }) => {
    const barras = (xs: { etiqueta: string; n: number }[]): Barra[] => xs.map(x => ({ etiqueta: x.etiqueta, valor: x.n }));
    const sol = d.solicitudes;
    return (<>
        <FilaKpis>
            <Kpi label="Sin datos del contrato" icono={FileWarning} n={d.fichas_incompletas.contrato} tono="aviso" onVer={() => ver({ activo: 'true', falta_dato: 'contrato' })} />
            <Kpi label="Sin datos de pago" icono={Wallet} n={d.fichas_incompletas.pago} tono="aviso" onVer={() => ver({ activo: 'true', falta_dato: 'pago' })} />
            <Kpi label="Sin tallas" icono={Shirt} n={d.fichas_incompletas.tallas} tono="aviso" onVer={() => ver({ activo: 'true', falta_dato: 'tallas' })} />
            <Kpi label="Documentos vencidos" icono={FileX} n={d.documentos.vencidos} tono="aviso" onVer={() => ver({ activo: 'true', doc_vigencia: 'vencido' })} />
            <Kpi color="naranja" label={`Vencen en ${d.documentos.dias_por_vencer} días`} icono={FileClock} n={d.documentos.por_vencer} onVer={() => ver({ activo: 'true', doc_vigencia: '30' })} />
            <Kpi label="Contratos a plazo por vencer" color="azul" icono={CalendarClock} n={d.contratos_vencen} detalle="Terminan en los próximos 30 días" />
            <Kpi label="Solicitudes de ingreso" color="cian" icono={Inbox} n={sol.total}
                detalle={`${fmtNum(sol.aprobada)} aprobadas · ${fmtNum(sol.rechazada)} rechazadas · ${fmtNum(sol.pendiente)} pendientes`} />
            <Kpi label="Tiempo hasta aprobar" color="violeta" icono={Timer} texto={sol.horas_aprobacion == null ? '—' : sol.horas_aprobacion < 48 ? `${fmtNum(sol.horas_aprobacion)} h` : `${fmtNum(Math.round(sol.horas_aprobacion / 24))} días`}
                detalle="Promedio de las aprobadas en el rango" />
        </FilaKpis>
        <Tarjeta titulo="Documentos obligatorios completos por obra" color="verde" icono={CircleCheck} subtitulo={`Activos con los ${fmtNum(d.documentos.obligatorios)} tipos obligatorios cargados. Toca una obra para ver a quién le falta.`}>
            <BarrasH datos={d.documentos.por_obra.map(o => ({ id: o.id, etiqueta: o.etiqueta, valor: o.porcentaje ?? 0, nota: `${fmtNum(o.completos)} de ${fmtNum(o.trabajadores)}` }))}
                formato={n => fmtPct(n)} onElegir={b => ver(b.id == null ? null : { activo: 'true', obra_id: String(b.id), completitud: 'faltantes' })} />
        </Tarjeta>
        <Rejilla>
            <Tarjeta titulo="Edad" color="azul" icono={Users}><BarrasH datos={barras(d.edad)} participacion /></Tarjeta>
            <Tarjeta titulo="Antigüedad en el contrato actual" color="violeta" icono={Hourglass}><BarrasH datos={barras(d.antiguedad)} participacion /></Tarjeta>
            <Tarjeta titulo="Nacionalidad" color="cian" icono={Globe}><BarrasH datos={barras(d.nacionalidad)} participacion /></Tarjeta>
            <Tarjeta titulo="Comuna" color="verde" icono={MapPin} subtitulo="Las 10 con más trabajadores."><BarrasH datos={barras(d.comunas)} participacion /></Tarjeta>
            <Tarjeta titulo="AFP" color="naranja" icono={Wallet}><BarrasH datos={barras(d.afp)} participacion /></Tarjeta>
            <Tarjeta titulo="Salud" color="rosa" icono={HeartPulse}><BarrasH datos={barras(d.salud)} participacion /></Tarjeta>
            <Tarjeta titulo="Estado civil" color="azul" icono={User}><BarrasH datos={barras(d.estado_civil)} participacion /></Tarjeta>
            <Tarjeta titulo="Cargas familiares" color="violeta" icono={Users}><BarrasH datos={barras(d.cargas)} participacion /></Tarjeta>
        </Rejilla>
    </>);
};

// ─── Costos (estimado) ───

const PanelCostos: React.FC<{ d: CostosApi; verDim: VerDim }> = ({ d, verDim }) => (<>
    <h3 className="px-1 text-title-sm font-bold tracking-tight text-foreground">Costo mensual de la dotación de hoy</h3>
    <div className="flex items-start gap-3 rounded-3xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-foreground">
        <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p><strong>Estimado mensual</strong>: sueldo base + colación + movilización del cargo × trabajadores activos hoy. No es la liquidación
            (no incluye horas extra, bonos personales ni leyes sociales). El rango de meses no cambia esta cifra.</p>
    </div>
    <FilaKpis>
        <Kpi label="Costo mensual estimado" color="cian" icono={Receipt} texto={fmtMoney(d.total_mensual)} detalle={`Solo sueldos base: ${fmtMoney(d.sueldo_base_total)}`} />
        <Kpi label="Promedio por trabajador" color="azul" icono={User} texto={d.promedio_por_trabajador == null ? '—' : fmtMoney(d.promedio_por_trabajador)} />
        <Kpi label="Con sueldo del cargo" color="verde" icono={CircleCheck} n={d.trabajadores_con_sueldo} />
        <Kpi label="Sin sueldo cargado" icono={CircleAlert} n={d.sin_dato} tono="aviso" detalle="Su cargo no tiene sueldo en Configuración" />
    </FilaKpis>
    <Rejilla>
        <Tarjeta titulo="Por obra" color="cian" icono={Building2}><BarrasH datos={aBarrasCosto(d.por_obra)} formato={fmtMoney} participacion onElegir={verDim('obra')} /></Tarjeta>
        <Tarjeta titulo="Por cargo" color="violeta" icono={Briefcase}><BarrasH datos={aBarrasCosto(d.por_cargo)} formato={fmtMoney} participacion onElegir={verDim('cargo')} /></Tarjeta>
        <Tarjeta titulo="Por empresa" color="azul" icono={Factory}><BarrasH datos={aBarrasCosto(d.por_empresa)} formato={fmtMoney} participacion onElegir={verDim('empresa')} /></Tarjeta>
        <Tarjeta titulo="Cargos sin sueldo cargado" color="ambar" icono={CircleAlert} subtitulo="Personas activas cuyo cargo no tiene sueldo: no entran al total.">
            <BarrasH datos={aBarras(d.cargos_sin_dato)} onElegir={verDim('cargo')} vacio="Todos los cargos tienen sueldo" />
        </Tarjeta>
    </Rejilla>
</>);

export default AnalisisTrabajadores;
