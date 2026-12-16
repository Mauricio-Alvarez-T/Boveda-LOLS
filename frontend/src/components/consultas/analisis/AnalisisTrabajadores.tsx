/**
 * Gestiones → «Análisis» (mig 163): tablero de trabajadores. Filtros arriba, pestañas Dotación · Rotación · Asistencia ·
 * Perfil y papeles · Costos (con «Ver sueldos por cargo»; vistas Hoy · Por obra · Ociosos) · Por trabajador, KPIs, gráficos,
 * «ir al detalle» a la grilla de Trabajadores y Excel de lo visible. Reglas: docs/reglas/rrhh-trabajadores.md § Análisis.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    Ban, BarChart3, Briefcase, Building2, CalendarClock, CalendarDays, CalendarRange, CalendarX, ChartColumn, ChartLine, CircleAlert,
    CircleCheck, Clock, Download, Factory, FileClock, FileWarning, FileX, Globe, HeartPulse, Hourglass, Inbox, ListChecks, MapPin,
    Percent, Receipt, Repeat, RotateCcw, Shirt, Tags, Timer, TrendingDown, TrendingUp, Undo2, User, UserMinus, UserPlus, UserSearch,
    Users, Wallet, type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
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
import {
    PESTANAS, RANGOS, destinoGrilla, etiquetaCategoria, filtrosActivos, filtrosIniciales, fmtDuracion, fmtNum, fmtPct, mesCorto,
    paramsApi, rangoActivo, sumarMeses, rangoRapido, tablasDe, tablasCostoObras, textoRango, PARAM_TRABAJADOR, PARAM_VISTA,
    agregarReciente, guardarRecientes, indexarPersonas, leerRecientes, nombreCompleto, trabajadorDesdeUrl, vistaDesdeUrl,
    type AsistenciaApi, type CostoObrasApi, type CostosApi, type DatosPorPestana, type Dimension, type DotacionApi, type FiltrosAnalisis,
    type Grupo, type PerfilApi, type Persona, type PestanaAnalisis, type Reciente, type RotacionApi, type TrabajadorApi,
} from './analisis';
import { Aviso, BarrasH, COLOR_SERIE, EstadoCarga, FilaKpis, Kpi, ListaPersonas, Rejilla, SerieMeses, Tarjeta, type Barra } from './graficos';
import { PanelTrabajador } from './PanelTrabajador';
import { CostoObras } from './CostoObras';
import { useCarga } from './useCarga';

interface Opcion { value: string | number; label: string }
interface Props {
    obras: Opcion[]; empresas: Opcion[]; cargos: Opcion[];
    /** Abre la grilla de Trabajadores con esos filtros (mismo camino que los atajos de la portada). */
    onVerTrabajadores: (params: Record<string, string>) => void;
    /** Abre la ficha del trabajador (WorkerQuickView de Gestiones) desde «Por trabajador». */
    onAbrirFicha?: (id: number) => void;
}

const UI: Record<PestanaAnalisis, { icono: LucideIcon; pregunta: string }> = {
    dotacion: { icono: Users, pregunta: '¿Cuántas personas trabajan hoy y dónde están?' },
    rotacion: { icono: Repeat, pregunta: '¿Quién entra, quién se va y cuánto se queda?' },
    asistencia: { icono: CalendarDays, pregunta: '¿Cuánto se falta, dónde y quiénes?' },
    perfil: { icono: ListChecks, pregunta: '¿Están completas las fichas y al día los papeles?' },
    costos: { icono: Wallet, pregunta: '¿Cuánto cuesta la dotación de hoy, cuánto ha costado cada obra y qué arriendo se paga sin uso?' },
    trabajador: { icono: UserSearch, pregunta: '' },
};
type VistaCosto = 'hoy' | 'obras' | 'ociosos';
const VISTAS_COSTO: { key: VistaCosto; label: string }[] = [{ key: 'hoy', label: 'Costo de hoy' }, { key: 'obras', label: 'Por obra' }, { key: 'ociosos', label: 'Arriendo ocioso' }];
const CATEGORIAS: Opcion[] = ['obra', 'operaciones', 'rotativo'].map(c => ({ value: c, label: etiquetaCategoria(c) }));
const CLASE_CAMPO = 'h-10 w-full min-w-0 rounded-xl border border-input bg-card px-3 text-sm text-foreground transition-colors duration-200 hover:border-muted-foreground/40 focus:outline-none focus:ring-2 focus:ring-ring';
const SEGMENTO = 'grid w-full grid-cols-2 gap-0.5 rounded-2xl bg-muted p-1 sm:flex sm:w-auto sm:items-center sm:rounded-full';

/** Botones de un grupo segmentado (rango rápido, vistas de Costos). */
const Segmentos = <K extends string>({ opciones, activa, onCambiar, label }: { opciones: { key: K; label: string }[]; activa: K | null; onCambiar: (k: K) => void; label: string }) => (
    <div role="group" aria-label={label} className={SEGMENTO}>
        {opciones.map(o => (
            <Button key={o.key} size="sm" variant={activa === o.key ? 'primary' : 'ghost'} aria-pressed={activa === o.key} onClick={() => onCambiar(o.key)}
                className={cn('h-8 shrink-0 px-3 text-sm font-semibold focus-visible:ring-offset-0 sm:px-3.5', activa !== o.key && 'text-muted-foreground hover:bg-transparent hover:text-foreground')}>
                {o.label}
            </Button>
        ))}
    </div>
);

/** Último día del mes `hasta` (o hoy si es el mes en curso), para el filtro de salidas de la grilla. */
const hoyFin = (hasta: string, hoy: string) => (hasta === hoy.slice(0, 7) ? hoy : `${hasta}-${String(new Date(Number(hasta.slice(0, 4)), Number(hasta.slice(5, 7)), 0).getDate()).padStart(2, '0')}`);

export const AnalisisTrabajadores: React.FC<Props> = ({ obras, empresas, cargos, onVerTrabajadores, onAbrirFicha }) => {
    const { hasPermission, user } = useAuth();
    const verCostos = hasPermission('cargos.sueldo.ver');
    const verOciosos = hasPermission('inventario.resumen.ver_valores');
    const hoy = useMemo(() => hoyChile(), []);
    const [filtros, setFiltros] = useState<FiltrosAnalisis>(() => filtrosIniciales(hoy));
    const [exportando, setExportando] = useState(false);
    const [recientes, setRecientes] = useState<Reciente[]>(() => leerRecientes(user?.id));

    // La URL manda (link propio y «Atrás»): `vista` = pestaña, `trabajador` = persona, `costo` = vista de Costos.
    const [searchParams, setSearchParams] = useSearchParams();
    const pestanaUrl = vistaDesdeUrl(searchParams.get(PARAM_VISTA));
    const pestana: PestanaAnalisis = pestanaUrl === 'costos' && !verCostos ? 'dotacion' : pestanaUrl;
    const trabajadorId = pestana === 'trabajador' ? trabajadorDesdeUrl(searchParams.get(PARAM_TRABAJADOR)) : null;
    const vistasCosto = VISTAS_COSTO.filter(v => v.key !== 'ociosos' || verOciosos);
    const vistaCosto: VistaCosto = vistasCosto.find(v => v.key === searchParams.get('costo'))?.key ?? 'hoy';
    const irA = useCallback((cambios: Record<string, string>, replace = true) => setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        Object.entries(cambios).forEach(([k, v]) => next.set(k, v));
        return next;
    }, { replace }), [setSearchParams]);
    /** Abre «Por trabajador» de esa persona (push: «Atrás» vuelve a donde estaba). */
    const verPersona = useCallback((id: number) => irA({ [PARAM_VISTA]: 'trabajador', [PARAM_TRABAJADOR]: String(id) }, false), [irA]);

    // «Por trabajador» solo usa el rango; Costos → Hoy no usa el rango pero se pide igual (mismo caché).
    const principal = useCarga<DatosPorPestana[PestanaAnalisis]>(
        pestana === 'trabajador' ? (trabajadorId ? `/analisis-trabajadores/trabajador/${trabajadorId}` : null)
            : pestana === 'costos' && vistaCosto !== 'hoy' ? null : `/analisis-trabajadores/${pestana}`,
        pestana === 'trabajador' ? { desde: filtros.desde, hasta: filtros.hasta } : paramsApi(filtros),
        {
            mensajes: { 404: 'No se encontró a esta persona (puede ser una ficha de prueba o un link antiguo). Búscala de nuevo.' },
            onOk: (d) => {
                if (pestana !== 'trabajador') return;
                const t = (d as TrabajadorApi).trabajador;
                setRecientes(prev => {
                    const lista = agregarReciente(prev, { id: t.id, nombre: nombreCompleto(t), detalle: [t.cargo, t.obra].filter(Boolean).join(' · ') });
                    guardarRecientes(user?.id, lista);
                    return lista;
                });
            },
        });
    const costoObras = useCarga<CostoObrasApi>(pestana === 'costos' && vistaCosto !== 'hoy' ? '/analisis-trabajadores/costos/obras' : null,
        { empresa_id: filtros.empresa_id || undefined, obra_id: filtros.obra_id || undefined });
    const personas = useCarga<Persona[]>(pestana === 'trabajador' ? '/analisis-trabajadores/personas' : null, {},
        { onError: () => toast.error('No se pudo cargar la lista de trabajadores para buscar') });
    const indice = useMemo(() => (personas.data ? indexarPersonas(personas.data) : null), [personas.data]);
    const datos = principal.data;
    const aparecer = useAparecer(principal.cargando);

    /** «Ver stock» del arriendo ocioso: la obra en Inventario (si cerró, Obras Finalizadas). */
    const { obras: obrasCtx, setSelectedObra } = useObra();
    const navigate = useNavigate();
    const verStock = useCallback((o: { obra_id: number; finalizada: boolean }) => {
        const enContexto = obrasCtx.find(x => x.id === o.obra_id);
        if (o.finalizada || !enContexto) return navigate('/obras-finalizadas');
        setSelectedObra(enContexto);
        navigate('/inventario?tab=stock');
    }, [obrasCtx, setSelectedObra, navigate]);

    const cambiar = (patch: Partial<FiltrosAnalisis>) => setFiltros(f => {
        const n = { ...f, ...patch };
        if (n.desde > n.hasta) { if (patch.desde) n.hasta = n.desde; else n.desde = n.hasta; }
        return n;
    });
    // Qué filtros aplican: Costos no usa el rango; Por obra y Ociosos solo empresa y obra; Por trabajador solo el rango.
    const usaRango = pestana !== 'costos';
    const usaCargo = pestana !== 'trabajador' && !(pestana === 'costos' && vistaCosto !== 'hoy');
    const textoFiltros = useMemo(() => {
        const nombre = (ops: Opcion[], v: string) => ops.find(o => String(o.value) === v)?.label ?? `#${v}`;
        return [
            usaRango && textoRango(filtros.desde, filtros.hasta),
            filtros.empresa_id && `Empresa: ${nombre(empresas, filtros.empresa_id)}`,
            filtros.obra_id && `Obra: ${nombre(obras, filtros.obra_id)}`,
            usaCargo && filtros.cargo_id && `Cargo: ${nombre(cargos, filtros.cargo_id)}`,
            usaCargo && filtros.categoria && `Categoría: ${etiquetaCategoria(filtros.categoria)}`,
        ].filter(Boolean).join(' · ') || 'Todo';
    }, [filtros, obras, empresas, cargos, usaRango, usaCargo]);

    /** Ir a la grilla: los filtros del análisis (empresa/obra/cargo/categoría) viajan con la barra elegida. */
    const ver = useCallback((extra: Record<string, string> | null) => {
        if (!extra) return;
        const base = Object.fromEntries((['empresa_id', 'obra_id', 'cargo_id', 'categoria'] as const).filter(k => filtros[k]).map(k => [k, filtros[k]]));
        onVerTrabajadores({ ...base, ...extra });
    }, [filtros, onVerTrabajadores]);
    const verDim = (dim: Dimension, salidas = false) => (b: Barra) =>
        ver(destinoGrilla(dim, b.id ?? null, salidas ? { salidas: { desde: filtros.desde + '-01', hasta: hoyFin(filtros.hasta, hoy) } } : {}));

    const tablasExcel = () => (pestana === 'costos' && vistaCosto !== 'hoy'
        ? (costoObras.data ? tablasCostoObras(costoObras.data).filter(t => (t.nombre === 'Arriendo ocioso') === (vistaCosto === 'ociosos')) : null)
        : datos ? tablasDe(pestana, datos as never) : null);
    const exportar = async () => {
        const tablas = tablasExcel();
        if (!tablas) return;
        setExportando(true);
        try {
            const { descargarExcelAnalisis } = await import('./excelAnalisis');
            const persona = pestana === 'trabajador' ? (datos as TrabajadorApi).trabajador : null;
            await descargarExcelAnalisis(tablas, {
                titulo: persona ? `Métricas de ${nombreCompleto(persona)}` : `Análisis de trabajadores · ${PESTANAS.find(p => p.key === pestana)?.label}`,
                subtitulo: `${persona ? textoRango(filtros.desde, filtros.hasta) : textoFiltros} · Generado el ${new Date().toLocaleString('es-CL')}${pestana === 'costos' ? ' · Montos ESTIMADOS por sueldo del cargo' : ''}${persona && (datos as TrabajadorApi).costo ? ' · Costo ESTIMADO por sueldo del cargo' : ''}`,
                archivo: persona ? `Metricas_${persona.apellido_paterno ?? ''}_${persona.nombres ?? ''}_${filtros.desde}_${filtros.hasta}`
                    : pestana === 'costos' ? `Analisis_costos_${vistaCosto}` : `Analisis_${pestana}_${filtros.desde}_${filtros.hasta}`,
            });
        } catch {
            toast.error('No se pudo generar el Excel');
        } finally {
            setExportando(false);
        }
    };

    const Icono = UI[pestana].icono;
    return (
        <div className="flex-1 min-h-0 overflow-y-auto aire-barra">
            <div className="mx-auto flex max-w-7xl flex-col gap-5 pb-10">
                <div className="flex max-w-full min-w-0 items-center self-start rounded-2xl bg-muted p-1">
                    <BarraPaginada fondo="muted">{p => (
                        <PestanasElasticas opciones={PESTANAS.filter(x => x.key !== 'costos' || verCostos)} activa={pestana} onCambiar={k => irA({ [PARAM_VISTA]: k })}
                            aria-label="Tema del análisis" claseFila="gap-1" claseInactiva="text-muted-foreground hover:text-foreground"
                            claseOpcion="flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-3.5 text-sm font-semibold whitespace-nowrap"
                            estiloOpcion={p.estiloOpcion} revelar={p.revelar}
                            render={o => { const I = UI[o.key].icono; return <><I aria-hidden className="h-4 w-4" />{o.label}</>; }} />
                    )}</BarraPaginada>
                </div>

                <section aria-label="Filtros del análisis" className="rounded-3xl border border-border bg-card p-4 sm:p-5">
                    <div className="flex flex-wrap items-center gap-3">
                        {usaRango && (<>
                            <Segmentos label="Rango rápido" opciones={RANGOS} activa={rangoActivo(filtros, hoy)} onCambiar={k => cambiar(rangoRapido(k, hoy))} />
                            {/* En el celular desde/hasta van uno bajo otro (a 360 px no caben). */}
                            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                                <CalendarRange aria-hidden className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
                                <label className="sr-only" htmlFor="an-desde">Desde</label>
                                <input id="an-desde" type="month" value={filtros.desde} max={filtros.hasta} onChange={e => e.target.value && cambiar({ desde: e.target.value })} className={cn(CLASE_CAMPO, 'sm:w-[11.5rem]')} />
                                <span className="hidden text-sm text-muted-foreground sm:inline">a</span>
                                <label className="sr-only" htmlFor="an-hasta">Hasta</label>
                                <input id="an-hasta" type="month" value={filtros.hasta} max={hoy.slice(0, 7)} onChange={e => e.target.value && cambiar({ hasta: e.target.value })} className={cn(CLASE_CAMPO, 'sm:w-[11.5rem]')} />
                            </div>
                        </>)}
                        {pestana === 'costos' && <Segmentos label="Vista de costos" opciones={vistasCosto} activa={vistaCosto} onCambiar={k => irA({ costo: k })} />}
                        <div className="ml-auto flex items-center gap-2">
                            {pestana !== 'trabajador' && filtrosActivos(usaCargo ? filtros : { ...filtros, cargo_id: '', categoria: '' }) > 0 && (
                                <Button size="sm" variant="ghost" leftIcon={<RotateCcw className="h-4 w-4" />} onClick={() => cambiar({ empresa_id: '', obra_id: '', cargo_id: '', categoria: '' })}>Limpiar</Button>
                            )}
                            <Button size="sm" variant="glass" leftIcon={<Download className="h-4 w-4" />} isLoading={exportando} disabled={!tablasExcel()} onClick={exportar}
                                title="Excel con las tablas de lo que se ve y los filtros usados">Excel</Button>
                        </div>
                    </div>
                    {pestana !== 'trabajador' && (
                        <div className={cn('mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4', usaCargo && 'lg:grid-cols-4')}>
                            <SelectFiltro id="an-empresa" label="Empresa" icono={Factory} value={filtros.empresa_id} opciones={empresas} todas="Todas las empresas" onChange={v => cambiar({ empresa_id: v })} />
                            <SelectFiltro id="an-obra" label="Obra" icono={Building2} value={filtros.obra_id} opciones={obras} todas="Todas las obras" onChange={v => cambiar({ obra_id: v })} />
                            {usaCargo && (<>
                                <SelectFiltro id="an-cargo" label="Cargo" icono={Briefcase} value={filtros.cargo_id} opciones={cargos} todas="Todos los cargos" onChange={v => cambiar({ cargo_id: v })} />
                                <SelectFiltro id="an-categoria" label="Categoría" icono={Tags} value={filtros.categoria} opciones={CATEGORIAS} todas="Todas las categorías" onChange={v => cambiar({ categoria: v })} />
                            </>)}
                        </div>
                    )}
                </section>

                {pestana !== 'trabajador' && (
                    <header className="flex items-start gap-4 px-1 pt-2">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-muted text-muted-foreground sm:h-14 sm:w-14"><Icono aria-hidden className="h-6 w-6 sm:h-7 sm:w-7" /></span>
                        <div className="flex min-w-0 flex-col gap-1">
                            <h2 className="text-title font-bold tracking-tight text-foreground">{PESTANAS.find(p => p.key === pestana)?.label}</h2>
                            <p className="text-body text-muted-foreground">{UI[pestana].pregunta}</p>
                            <p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">Viendo:</span> {textoFiltros}</p>
                            {pestana === 'perfil' && datos && <p className="text-sm text-muted-foreground">Solo cifras de los {fmtNum((datos as PerfilApi).activos)} activos con estos filtros: este apartado no muestra nombres ni datos personales.</p>}
                        </div>
                    </header>
                )}

                {pestana === 'trabajador' ? (
                    <div className={cn('flex flex-col gap-4', datos ? aparecer : '')}>
                        <PanelTrabajador id={trabajadorId} datos={datos as TrabajadorApi | undefined} error={principal.error} onReintentar={principal.reintentar}
                            indice={indice} recientes={recientes} onElegir={p => verPersona(p.id)} onAbrirFicha={onAbrirFicha} hoy={hoy} />
                    </div>
                ) : pestana === 'costos' && vistaCosto !== 'hoy' ? (
                    <div className="flex flex-col gap-4">
                        <CostoObras vista={vistaCosto} d={costoObras.data} error={costoObras.error} onReintentar={costoObras.reintentar} onVerStock={verStock} />
                    </div>
                ) : datos ? (
                    <div className={cn('flex flex-col gap-4', aparecer)}>
                        {pestana === 'dotacion' && <PanelDotacion d={datos as DotacionApi} verDim={verDim} ver={ver} />}
                        {pestana === 'rotacion' && <PanelRotacion d={datos as RotacionApi} verDim={verDim} ver={ver} salidas={{ activo: '', salida_desde: `${filtros.desde}-01`, salida_hasta: hoyFin(filtros.hasta, hoy) }} />}
                        {pestana === 'asistencia' && <PanelAsistencia d={datos as AsistenciaApi} verDim={verDim} verPersona={verPersona} />}
                        {pestana === 'perfil' && <PanelPerfil d={datos as PerfilApi} ver={ver} />}
                        {pestana === 'costos' && <PanelCostos d={datos as CostosApi} verDim={verDim} />}
                    </div>
                ) : principal.cargando || principal.error ? (
                    <EstadoCarga error={principal.error} reintentar={principal.reintentar} que="el análisis" cajas={['h-72', 'h-64']} />
                ) : <EmptyState icon={BarChart3} title="Sin datos" />}
            </div>
        </div>
    );
};

const SelectFiltro: React.FC<{ id: string; label: string; icono: LucideIcon; value: string; opciones: Opcion[]; todas: string; onChange: (v: string) => void }> = ({ id, label, icono: Icono, value, opciones, todas, onChange }) => (
    <div className="min-w-0">
        <label htmlFor={id} className="mb-1.5 flex items-center gap-1.5 text-label font-semibold text-muted-foreground"><Icono aria-hidden className="h-3.5 w-3.5" />{label}</label>
        <select id={id} value={value} onChange={e => onChange(e.target.value)} className={cn(CLASE_CAMPO, value && 'border-brand-primary/50 font-semibold')}>
            <option value="">{todas}</option>
            {/* Los catálogos de Gestiones traen su propio «Todas las …» con valor vacío: no repetirlo. */}
            {opciones.filter(o => String(o.value) !== '').map(o => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
        </select>
    </div>
);

type VerDim = (dim: Dimension, salidas?: boolean) => (b: Barra) => void;
type Ver = (extra: Record<string, string> | null) => void;
const aBarras = (xs: Grupo[]): Barra[] => xs.map(g => ({ id: g.id, etiqueta: g.etiqueta, valor: g.n, nota: g.finalizada ? 'Obra finalizada' : undefined }));
const conteo = (xs: { etiqueta: string; n: number }[]): Barra[] => xs.map(x => ({ etiqueta: x.etiqueta, valor: x.n }));
/** Valores mes a mes para el minigráfico del KPI (null → 0). */
const tendencia = <T,>(xs: T[], f: (x: T) => number | null | undefined) => xs.map(x => f(x) ?? 0);
/** Tarjeta con un ranking de barras (el caso más común). */
const Ranking: React.FC<{ titulo: string; icono: LucideIcon; datos: Barra[]; sub?: string } & Omit<React.ComponentProps<typeof BarrasH>, 'datos'>> = ({ titulo, icono, sub, ...barras }) => (
    <Tarjeta titulo={titulo} icono={icono} subtitulo={sub}><BarrasH {...barras} /></Tarjeta>
);

const PanelDotacion: React.FC<{ d: DotacionApi; verDim: VerDim; ver: Ver }> = ({ d, verDim, ver }) => {
    const cambio = d.variacion.hasta - d.variacion.desde;
    const reingresos = d.serie.reduce((s, m) => s + m.reingresos, 0);
    return (<>
        <FilaKpis>
            <Kpi label="Activos hoy" icono={Users} n={d.activos} tendencia={tendencia(d.serie, m => m.dotacion)} detalle="Con contrato vigente" onVer={() => ver({ activo: 'true' })} />
            <Kpi label="Cambio en el rango" icono={cambio < 0 ? TrendingDown : TrendingUp} texto={cambio > 0 ? `+${fmtNum(cambio)}` : fmtNum(cambio)}
                detalle={`${fmtNum(d.variacion.desde)} al cierre de ${mesCorto(sumarMeses(d.filtros.desde, -1))} → ${fmtNum(d.variacion.hasta)} ${d.serie[d.serie.length - 1]?.parcial ? 'hoy' : `al cierre de ${mesCorto(d.filtros.hasta)}`}`} />
            <Kpi label="Ingresos del rango" icono={UserPlus} n={d.serie.reduce((s, m) => s + m.ingresos, 0)} tendencia={tendencia(d.serie, m => m.ingresos)}
                detalle={reingresos ? `${fmtNum(reingresos)} fueron reingresos` : 'Ninguno fue reingreso'} />
            <Kpi label="En obra finalizada" icono={Building2} n={d.en_obra_finalizada} tono="aviso" detalle="Activos cuya obra ya cerró" />
        </FilaKpis>
        <Tarjeta titulo="Dotación al cierre de cada mes" icono={ChartLine} subtitulo="Personas con contrato vigente el último día del mes (el mes en curso, a hoy)." tabla={tablasDe('dotacion', d)[0]}>
            <SerieMeses datos={d.serie} series={[{ clave: 'dotacion', nombre: 'Dotación', tipo: 'linea' }]} alto={260} />
        </Tarjeta>
        <Rejilla>
            <Ranking titulo="Activos por obra" icono={Building2} sub="Toca una fila para ver a esas personas." datos={aBarras(d.por_obra)} participacion onElegir={verDim('obra')} />
            <Ranking titulo="Activos por cargo" icono={Briefcase} datos={aBarras(d.por_cargo)} participacion onElegir={verDim('cargo')} />
            <Ranking titulo="Activos por empresa" icono={Factory} datos={aBarras(d.por_empresa)} participacion onElegir={verDim('empresa')} />
            <Ranking titulo="Activos por categoría" icono={Tags} datos={aBarras(d.por_categoria).map(b => ({ ...b, etiqueta: etiquetaCategoria(b.etiqueta) }))} participacion onElegir={verDim('categoria')} />
        </Rejilla>
    </>);
};

const PanelRotacion: React.FC<{ d: RotacionApi; verDim: VerDim; ver: Ver; salidas: Record<string, string> }> = ({ d, verDim, ver, salidas }) => (<>
    <FilaKpis>
        <Kpi label="Ingresos" icono={UserPlus} n={d.ingresos} tendencia={tendencia(d.serie, m => m.ingresos)} detalle={d.reingresos ? `${fmtNum(d.reingresos)} reingresos` : 'Sin reingresos'} />
        <Kpi label="Salidas" icono={UserMinus} n={d.salidas} tendencia={tendencia(d.serie, m => m.salidas)} detalle="Desvinculaciones del rango" onVer={() => ver(salidas)} />
        <Kpi label="Rotación del rango" icono={Repeat} texto={fmtPct(d.tasa_rango)} tendencia={tendencia(d.serie, m => m.tasa)} detalle="Salidas ÷ dotación promedio" />
        <Kpi label="Permanencia (mediana)" icono={Hourglass} texto={fmtDuracion(d.permanencia.mediana_dias)}
            detalle={d.permanencia.con_dato ? `Promedio ${fmtDuracion(d.permanencia.promedio_dias)} · ${fmtNum(d.permanencia.con_dato)} salidas` : 'Sin salidas con fecha de ingreso'} />
        <Kpi label="Se fueron antes de 30 días" icono={Timer} n={d.salidas_antes_30} tono="aviso" detalle={`${fmtNum(d.salidas_antes_90)} antes de 90 días`} />
        <Kpi label="Marcados «No recontratar»" icono={Ban} n={d.no_recontratar} tono="malo" detalle="Salidas del rango con la marca"
            onVer={d.no_recontratar ? () => ver({ ...salidas, no_recontratar: 'true' }) : undefined} />
        <Kpi label="Ya volvieron" icono={Undo2} n={d.volvieron} detalle="Salidas del rango que luego reingresaron" />
    </FilaKpis>
    <Tarjeta titulo="Ingresos y salidas por mes" icono={ChartColumn} subtitulo="Un reingreso cuenta como ingreso." tabla={tablasDe('rotacion', d)[0]}>
        <SerieMeses datos={d.serie} series={[{ clave: 'ingresos', nombre: 'Ingresos', tipo: 'barra' }, { clave: 'salidas', nombre: 'Salidas', tipo: 'barra' }]} />
    </Tarjeta>
    <Tarjeta titulo="Rotación mensual" icono={ChartLine} subtitulo="Salidas del mes ÷ dotación promedio del mes.">
        <SerieMeses datos={d.serie.map(m => ({ ...m, tasa: m.tasa ?? 0 }))} series={[{ clave: 'tasa', nombre: 'Rotación', tipo: 'linea', color: COLOR_SERIE[1] }]} formato={fmtPct} alto={200} />
    </Tarjeta>
    <Rejilla>
        <Ranking titulo="Causales de salida" icono={FileX} datos={conteo(d.causales)} participacion />
        <Ranking titulo="Salidas por obra" icono={Building2} sub="Obra donde estaba al irse." datos={aBarras(d.por_obra)} onElegir={verDim('obra', true)} />
        <Ranking titulo="Salidas por cargo" icono={Briefcase} datos={aBarras(d.por_cargo)} onElegir={verDim('cargo', true)} />
        <Ranking titulo="Salidas por empresa" icono={Factory} datos={aBarras(d.por_empresa)} onElegir={verDim('empresa', true)} />
    </Rejilla>
</>);

const PanelAsistencia: React.FC<{ d: AsistenciaApi; verDim: VerDim; verPersona: (id: number) => void }> = ({ d, verDim, verPersona }) => {
    const pct = (xs: AsistenciaApi['por_obra']): Barra[] => xs.filter(x => x.registros > 0)
        .map(x => ({ id: x.id, etiqueta: x.etiqueta, valor: x.ausentismo ?? 0, nota: `${fmtNum(x.ausencias)} ausencias · ${fmtNum(x.faltas)} faltas de ${fmtNum(x.registros)} días` }));
    const hx = d.horas_extra;
    return (<>
        <FilaKpis>
            <Kpi label="Ausentismo" icono={Percent} texto={fmtPct(d.ausentismo)} tendencia={tendencia(d.serie, m => m.ausentismo)} detalle={`${fmtNum(d.ausencias)} ausencias en ${fmtNum(d.registros)} días`} />
            <Kpi label="Faltas" icono={CalendarX} n={d.faltas} tono="aviso" tendencia={tendencia(d.serie, m => m.faltas)} detalle="Días marcados F (lun. a vie.)" />
            <Kpi label="Días registrados" icono={CalendarDays} n={d.registros} tendencia={tendencia(d.serie, m => m.registros)} detalle="Lunes a viernes" />
            {hx ? <Kpi label="Horas extra" icono={Clock} texto={fmtNum(hx.total)} tendencia={tendencia(hx.serie, m => m.horas)} detalle="Suma del rango" />
                : <Kpi label="Estados distintos" icono={ListChecks} n={d.estados.length} />}
        </FilaKpis>
        <Tarjeta titulo="Ausentismo por mes" icono={ChartLine} subtitulo="Ausencias (todo lo que no es presente, salvo vacaciones) ÷ días registrados de lunes a viernes." tabla={tablasDe('asistencia', d)[0]}>
            <SerieMeses datos={d.serie.map(m => ({ ...m, ausentismo: m.ausentismo ?? 0 }))} series={[{ clave: 'ausentismo', nombre: 'Ausentismo', tipo: 'linea', color: COLOR_SERIE[1] }]} formato={fmtPct} alto={220} />
        </Tarjeta>
        <Rejilla>
            <Tarjeta titulo="Más faltas en el rango" icono={CalendarX} subtitulo="Las 10 personas con más días F. Toca para ver sus métricas.">
                <ListaPersonas onVer={verPersona} vacio="Nadie con faltas en el rango" filas={d.top_faltas.map(p => ({ id: p.trabajador_id, nombre: p.nombre, valor: fmtNum(p.faltas), n: p.faltas }))} />
            </Tarjeta>
            <Tarjeta titulo="Más ausentismo en el rango" icono={Percent} subtitulo={`Las 10 personas con mayor % de ausencias (con al menos ${d.min_dias_ranking ?? 10} días registrados).`}>
                <ListaPersonas onVer={verPersona} vacio="Nadie con ausencias en el rango" filas={(d.top_ausentismo ?? []).map(p => ({
                    id: p.trabajador_id, nombre: p.nombre, valor: fmtPct(p.ausentismo), n: p.ausentismo ?? 0, nota: `${fmtNum(p.ausencias)} de ${fmtNum(p.registros)} días`,
                }))} />
            </Tarjeta>
            <Ranking titulo="Días por estado" icono={ListChecks} datos={d.estados.map(e => ({ etiqueta: `${e.codigo} · ${e.nombre}`, valor: e.n }))} participacion />
            <Ranking titulo="Ausentismo por obra" icono={Building2} sub="Toca para ver a los activos de esa obra." datos={pct(d.por_obra)} formato={fmtPct} onElegir={verDim('obra')} />
            <Ranking titulo="Ausentismo por cargo" icono={Briefcase} datos={pct(d.por_cargo)} formato={fmtPct} onElegir={verDim('cargo')} />
        </Rejilla>
        {hx && (
            <Rejilla>
                <Tarjeta titulo="Horas extra por mes" icono={ChartColumn}>
                    <SerieMeses datos={hx.serie} series={[{ clave: 'horas', nombre: 'Horas extra', tipo: 'barra', color: COLOR_SERIE[1] }]} alto={200} />
                </Tarjeta>
                <Tarjeta titulo="Más horas extra" icono={Clock} subtitulo="Las 10 personas con más horas extra en el rango.">
                    <ListaPersonas onVer={verPersona} vacio="Nadie con horas extra en el rango" filas={(hx.top ?? []).map(p => ({ id: p.trabajador_id, nombre: p.nombre, valor: `${fmtNum(p.horas)} h`, n: p.horas }))} />
                </Tarjeta>
                <Ranking titulo="Horas extra por obra" icono={Building2} datos={aBarras(hx.por_obra)} participacion />
            </Rejilla>
        )}
    </>);
};

const PanelPerfil: React.FC<{ d: PerfilApi; ver: Ver }> = ({ d, ver }) => {
    const sol = d.solicitudes;
    const h = sol.horas_aprobacion;
    const falta = (k: string) => () => ver({ activo: 'true', falta_dato: k });
    return (<>
        <FilaKpis>
            <Kpi label="Sin datos del contrato" icono={FileWarning} n={d.fichas_incompletas.contrato} tono="aviso" onVer={falta('contrato')} />
            <Kpi label="Sin datos de pago" icono={Wallet} n={d.fichas_incompletas.pago} tono="aviso" onVer={falta('pago')} />
            <Kpi label="Sin tallas" icono={Shirt} n={d.fichas_incompletas.tallas} tono="aviso" onVer={falta('tallas')} />
            <Kpi label="Documentos vencidos" icono={FileX} n={d.documentos.vencidos} tono="aviso" onVer={() => ver({ activo: 'true', doc_vigencia: 'vencido' })} />
            <Kpi label={`Vencen en ${d.documentos.dias_por_vencer} días`} icono={FileClock} n={d.documentos.por_vencer} onVer={() => ver({ activo: 'true', doc_vigencia: '30' })} />
            <Kpi label="Contratos a plazo por vencer" icono={CalendarClock} n={d.contratos_vencen} detalle="Terminan en los próximos 30 días" />
            <Kpi label="Solicitudes de ingreso" icono={Inbox} n={sol.total} detalle={`${fmtNum(sol.aprobada)} aprobadas · ${fmtNum(sol.rechazada)} rechazadas · ${fmtNum(sol.pendiente)} pendientes`} />
            <Kpi label="Tiempo hasta aprobar" icono={Timer} texto={h == null ? '—' : h < 48 ? `${fmtNum(h)} h` : `${fmtNum(Math.round(h / 24))} días`} detalle="Promedio de las aprobadas en el rango" />
        </FilaKpis>
        <Ranking titulo="Documentos obligatorios completos por obra" icono={CircleCheck} formato={fmtPct}
            sub={`Activos con los ${fmtNum(d.documentos.obligatorios)} tipos obligatorios cargados. Toca una obra para ver a quién le falta.`}
            datos={d.documentos.por_obra.map(o => ({ id: o.id, etiqueta: o.etiqueta, valor: o.porcentaje ?? 0, nota: `${fmtNum(o.completos)} de ${fmtNum(o.trabajadores)}` }))}
            onElegir={b => ver(b.id == null ? null : { activo: 'true', obra_id: String(b.id), completitud: 'faltantes' })} />
        <Rejilla>
            {([['Edad', Users, d.edad], ['Antigüedad en el contrato actual', Hourglass, d.antiguedad], ['Nacionalidad', Globe, d.nacionalidad],
                ['Comuna', MapPin, d.comunas], ['AFP', Wallet, d.afp], ['Salud', HeartPulse, d.salud],
                ['Estado civil', User, d.estado_civil], ['Cargas familiares', Users, d.cargas]] as const).map(([titulo, icono, xs]) => (
                <Ranking key={titulo} titulo={titulo} icono={icono} sub={titulo === 'Comuna' ? 'Las 10 con más trabajadores.' : undefined} datos={conteo(xs)} participacion />
            ))}
        </Rejilla>
    </>);
};

const PanelCostos: React.FC<{ d: CostosApi; verDim: VerDim }> = ({ d, verDim }) => {
    const costo = (xs: CostosApi['por_obra']): Barra[] => xs.map(g => ({ id: g.id, etiqueta: g.etiqueta, valor: g.monto, nota: `${fmtNum(g.trabajadores)} trabajadores` }));
    return (<>
        <Aviso><strong>Estimado mensual</strong>: sueldo base + colación + movilización del cargo × trabajadores activos hoy. No es la liquidación
            (no incluye horas extra, bonos personales ni leyes sociales).</Aviso>
        <FilaKpis>
            <Kpi label="Costo mensual estimado" icono={Receipt} texto={fmtMoney(d.total_mensual)} detalle={`Solo sueldos base: ${fmtMoney(d.sueldo_base_total)}`} />
            <Kpi label="Promedio por trabajador" icono={User} texto={d.promedio_por_trabajador == null ? '—' : fmtMoney(d.promedio_por_trabajador)} />
            <Kpi label="Con sueldo del cargo" icono={CircleCheck} n={d.trabajadores_con_sueldo} />
            <Kpi label="Sin sueldo cargado" icono={CircleAlert} n={d.sin_dato} tono="aviso" detalle="Su cargo no tiene sueldo en Configuración" />
        </FilaKpis>
        <Rejilla>
            <Ranking titulo="Por obra" icono={Building2} datos={costo(d.por_obra)} formato={fmtMoney} participacion onElegir={verDim('obra')} />
            <Ranking titulo="Por cargo" icono={Briefcase} datos={costo(d.por_cargo)} formato={fmtMoney} participacion onElegir={verDim('cargo')} />
            <Ranking titulo="Por empresa" icono={Factory} datos={costo(d.por_empresa)} formato={fmtMoney} participacion onElegir={verDim('empresa')} />
            <Ranking titulo="Cargos sin sueldo cargado" icono={CircleAlert} sub="Personas activas cuyo cargo no tiene sueldo: no entran al total."
                datos={aBarras(d.cargos_sin_dato)} onElegir={verDim('cargo')} vacio="Todos los cargos tienen sueldo" />
        </Rejilla>
    </>);
};

export default AnalisisTrabajadores;
