/**
 * Piezas del Análisis de trabajadores: tarjeta (con «Tabla»), KPI con minigráfico, rankings de barras finas, ranking de
 * personas y serie mensual. Neutro (diseno.md): color solo para ámbar = pendiente, rojo = malo y series de gráficos.
 * `isAnimationActive={!reduce}` en cada hijo animado de recharts, incluido el Tooltip (§9.1).
 */
import React, { useId, useState } from 'react';
import { Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, ArrowUpRight, BarChart3, ChevronRight, Table2, type LucideIcon } from 'lucide-react';
import { cn } from '../../../utils/cn';
import { fmtMoney } from '../../../utils/format';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Cargando, Skeleton } from '../../ui/Skeleton';
import { NumeroRodante } from '../../ui/NumeroRodante';
import { fmtNum, fmtPct, iniciales, mesCorto, type Tabla } from './analisis';

/** Colores de serie en orden fijo (identidad, nunca por rango). */
export const COLOR_SERIE = ['var(--brand-primary)', 'var(--brand-secondary)', 'var(--muted-foreground)'] as const;
/** Partes de un mismo total (barras apiladas): tokens `--serie-1..4`, validados en claro y oscuro (con leyenda y tabla). */
export const COLOR_CATEGORIA = ['var(--serie-1)', 'var(--serie-2)', 'var(--serie-3)', 'var(--serie-4)'] as const;
const TICK = { fill: 'var(--muted-foreground)', fontSize: 11 };
const TILE = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full';
const FILA_BTN = 'group h-auto w-full rounded-xl px-2 py-2 text-left font-normal hover:bg-muted/60 focus-visible:ring-offset-0';
export const Vacio: React.FC<{ texto: string }> = ({ texto }) => <p className="py-8 text-center text-sm text-muted-foreground">{texto}</p>;
/** Aviso ámbar (estimados, datos que faltan). */
export const Aviso: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="flex items-start gap-3 rounded-3xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-foreground">
        <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" /><p>{children}</p>
    </div>
);
export const FilaKpis: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>;
/** Dos columnas tipo mampostería: una lista corta no deja un hueco al lado de una larga. */
export const Rejilla: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="-mb-4 gap-4 md:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">{children}</div>;
export const Leyenda: React.FC<{ items: { nombre: string; color: string; linea?: boolean }[] }> = ({ items }) => (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {items.map(s => (
            <li key={s.nombre} className="flex items-center gap-1.5">
                <span aria-hidden className={cn('inline-block', s.linea ? 'h-0.5 w-4 rounded-full' : 'h-2.5 w-2.5 rounded-sm')} style={{ background: s.color }} />{s.nombre}
            </li>
        ))}
    </ul>
);

/** Formato de una celda según la tabla (pesos, %, número o texto). */
const celda = (t: Tabla, v: Tabla['filas'][number][number], c: number) =>
    (t.pesos?.includes(c) ? fmtMoney(Number(v) || 0) : t.pct?.includes(c) ? fmtPct(v as number | null) : typeof v === 'number' ? fmtNum(v) : (v ?? '—'));

export const Tarjeta: React.FC<{
    titulo: string; subtitulo?: React.ReactNode; icono?: LucideIcon;
    /** Si se da, ofrece «Gráfico / Tabla» (el gráfico nunca es la única forma de leer el dato). */
    tabla?: Tabla;
    children: React.ReactNode;
}> = ({ titulo, subtitulo, icono: Icono, tabla, children }) => {
    const [verTabla, setVerTabla] = useState(false);
    return (
        <section className="min-w-0 rounded-3xl border border-border bg-card p-4 sm:p-6">
            <header className="mb-4 flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                    {Icono && <span className={cn(TILE, 'h-8 w-8 bg-muted text-muted-foreground sm:h-9 sm:w-9')}><Icono aria-hidden className="h-4 w-4 sm:h-[18px] sm:w-[18px]" /></span>}
                    <div className="min-w-0">
                        <h3 className="text-base font-semibold leading-snug text-foreground">{titulo}</h3>
                        {subtitulo && <p className="mt-0.5 text-sm text-muted-foreground">{subtitulo}</p>}
                    </div>
                </div>
                {tabla && (
                    <div role="group" aria-label="Forma de ver los datos" className="flex shrink-0 items-center rounded-full bg-muted p-0.5">
                        {([[false, 'Gráfico', BarChart3, 'Volver al gráfico'], [true, 'Tabla', Table2, 'Ver los datos en una tabla']] as const).map(([k, txt, Ic, title]) => (
                            <Button key={txt} variant="ghost" size="sm" aria-pressed={verTabla === k} onClick={() => setVerTabla(k)} title={title}
                                className={cn('h-7 gap-1 px-2.5 text-label font-semibold focus-visible:ring-offset-0',
                                    verTabla === k ? 'bg-card text-foreground shadow-sm hover:bg-card' : 'text-muted-foreground hover:bg-transparent hover:text-foreground')}>
                                <Ic aria-hidden className="h-3.5 w-3.5" /><span className="hidden sm:inline">{txt}</span>
                            </Button>
                        ))}
                    </div>
                )}
            </header>
            {tabla && verTabla ? (
                <div className="max-h-80 overflow-auto rounded-2xl border border-border">
                    <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-brand-primary text-white">
                            <tr>{tabla.columnas.map((c, i) => <th key={i} className={cn('px-3 py-2 text-label font-semibold', i === 0 ? 'text-left' : 'text-right')}>{c || (i === 0 ? tabla.nombre : '')}</th>)}</tr>
                        </thead>
                        <tbody>
                            {tabla.filas.map((f, r) => (
                                <tr key={r} className="border-t border-border">
                                    {f.map((v, c) => <td key={c} className={cn('px-3 py-2 text-foreground', c === 0 ? 'text-left' : 'text-right tabular-nums')}>{celda(tabla, v, c)}</td>)}
                                </tr>
                            ))}
                            {!tabla.filas.length && <tr><td colSpan={tabla.columnas.length} className="px-3 py-4 text-center text-muted-foreground">Sin datos</td></tr>}
                        </tbody>
                    </table>
                </div>
            ) : children}
        </section>
    );
};

/** Minigráfico de la tendencia del rango (decorativo: la cifra y la tarjeta con tabla dicen el dato). Plano → nada. */
const Minigrafico: React.FC<{ valores: number[] }> = ({ valores }) => {
    const id = useId().replace(/:/g, '');
    const min = Math.min(...valores), max = Math.max(...valores);
    if (valores.length < 2 || max === min) return null;
    const W = 96, H = 36, P = 3;
    const pts = valores.map((v, i) => [P + (i * (W - 2 * P)) / (valores.length - 1), H - P - ((v - min) / (max - min)) * (H - 2 * P)] as const);
    const linea = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const [ux, uy] = pts[pts.length - 1];
    return (
        <svg aria-hidden viewBox={`0 0 ${W} ${H}`} className="hidden h-10 w-28 shrink-0 overflow-visible text-muted-foreground sm:block">
            <defs><linearGradient id={`mg-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity={0.3} /><stop offset="100%" stopColor="currentColor" stopOpacity={0} /></linearGradient></defs>
            <path d={`${linea} L${ux.toFixed(1)},${H} L${pts[0][0].toFixed(1)},${H} Z`} fill={`url(#mg-${id})`} />
            <path d={linea} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={ux} cy={uy} r={3.25} fill="currentColor" stroke="var(--card)" strokeWidth={1.5} />
        </svg>
    );
};

const TONO = {
    neutro: { tile: 'bg-muted text-muted-foreground', cifra: 'text-foreground' },
    aviso: { tile: 'bg-amber-500/15 text-amber-700 dark:text-amber-400', cifra: 'text-amber-700 dark:text-amber-400' },
    malo: { tile: 'bg-red-500/15 text-red-700 dark:text-red-400', cifra: 'text-red-700 dark:text-red-400' },
};

export const Kpi: React.FC<{
    label: string; icono?: LucideIcon;
    /** Número que rueda (enteros) o `texto` ya formateado (%, montos, duraciones). */
    n?: number | null; texto?: string; detalle?: React.ReactNode;
    /** «aviso» = ámbar y «malo» = rojo, solo si hay algo (> 0); `alerta` fuerza el ámbar (montos). */
    tono?: 'aviso' | 'malo'; alerta?: boolean;
    /** Valores del rango, mes a mes, para el minigráfico. */
    tendencia?: number[];
    /** Lleva a la grilla de Trabajadores con el filtro que explica la cifra. */
    onVer?: () => void;
}> = ({ label, icono: Icono, n, texto, detalle, tono, alerta, tendencia, onVer }) => {
    const cifra = texto ?? (n == null ? '—' : null);
    const t = TONO[alerta ? 'aviso' : tono && (n ?? 0) > 0 ? tono : 'neutro'];
    const contenido = (<>
        <span className="flex w-full items-center gap-2.5">
            {Icono && <span className={cn(TILE, t.tile)}><Icono aria-hidden className="h-4 w-4" /></span>}
            <span className="min-w-0 flex-1 text-sm font-medium leading-tight text-muted-foreground">{label}</span>
            {onVer && <ArrowUpRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground opacity-50 transition-opacity duration-200 group-hover:opacity-100 group-hover:text-brand-primary" />}
        </span>
        <span className="mt-3 flex w-full items-end justify-between gap-2">
            {/* Montos largos se achican según el ancho de la tarjeta (container query): un monto nunca se abrevia ni se parte. */}
            <span className={cn('block min-w-0 whitespace-nowrap font-bold tabular-nums leading-none tracking-tight', t.cifra, (cifra?.length ?? 0) > 9
                ? 'text-base @[9rem]:text-lg @[11rem]:text-title-sm @[13rem]:text-title @[16rem]:text-headline' : 'text-title sm:text-headline')}>
                {cifra ?? <NumeroRodante value={n as number} />}
            </span>
            {tendencia && <Minigrafico valores={tendencia} />}
        </span>
        {detalle && <span className="mt-2 block text-sm leading-snug text-muted-foreground">{detalle}</span>}
    </>);
    const base = '@container relative flex min-w-0 flex-col items-start rounded-3xl border border-border bg-card p-4 text-left sm:p-5';
    return onVer
        ? <Button variant="ghost" onClick={onVer} title="Ver estos trabajadores" className={cn(base, 'group h-auto justify-start whitespace-normal font-normal hover:bg-card hover:shadow-[var(--shadow-md)] focus-visible:ring-offset-0')}>{contenido}</Button>
        : <div className={base}>{contenido}</div>;
};

export interface Barra { id?: number | string | null; etiqueta: string; valor: number; nota?: string }

/**
 * Ranking en barras finas: nombre arriba, valor a la derecha y la barra debajo. Con `onElegir`, cada fila con id es un
 * botón a la grilla filtrada. Máx. 12 filas; el resto se suma en «Otras». `participacion` = % del total junto al valor.
 */
export const BarrasH: React.FC<{
    datos: Barra[]; formato?: (n: number) => string; onElegir?: (b: Barra) => void; vacio?: string; participacion?: boolean;
}> = ({ datos, formato = fmtNum, onElegir, vacio = 'Sin datos con estos filtros', participacion = false }) => {
    const reduce = useReducedMotion();
    if (!datos.length) return <Vacio texto={vacio} />;
    const visibles: Barra[] = datos.length > 12
        ? [...datos.slice(0, 11), { id: null, etiqueta: `Otras (${datos.length - 11})`, valor: datos.slice(11).reduce((s, d) => s + d.valor, 0) }]
        : datos;
    const tope = Math.max(...visibles.map(b => b.valor), 0);
    const total = datos.reduce((s, d) => s + d.valor, 0);
    return (
        <ol className="-mx-2 flex flex-col">
            {visibles.map((b, i) => {
                const clicable = !!onElegir && b.id != null && b.id !== '';
                const fila = (<>
                    <span className="flex w-full items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate text-sm text-foreground" title={b.etiqueta}>{b.etiqueta}</span>
                        <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                            {participacion && total > 0 && <span className="text-label text-muted-foreground">{Math.round((b.valor / total) * 100)}%</span>}
                            <span className="text-sm font-semibold text-foreground">{formato(b.valor)}</span>
                            {clicable && <ChevronRight aria-hidden className="h-3.5 w-3.5 self-center text-muted-foreground opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />}
                        </span>
                    </span>
                    <span className="mt-1.5 block h-2.5 w-full overflow-hidden rounded-full bg-muted">
                        <motion.span className={cn('block h-full origin-left rounded-full', b.id === null && b.etiqueta.startsWith('Otras') ? 'bg-muted-foreground/60' : 'bg-brand-primary')}
                            style={{ width: `${tope > 0 ? Math.max((b.valor / tope) * 100, b.valor > 0 ? 1.5 : 0) : 0}%` }}
                            initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.5, delay: Math.min(i * 0.03, 0.3), ease: [0.23, 1, 0.32, 1] }} />
                    </span>
                    {b.nota && <span className="mt-1 block text-label text-muted-foreground">{b.nota}</span>}
                </>);
                return (
                    <li key={`${b.id ?? 'x'}-${b.etiqueta}`}>
                        {clicable ? <Button variant="ghost" onClick={() => onElegir?.(b)} title="Ver a estas personas" className={cn(FILA_BTN, 'block')}>{fila}</Button> : <div className="px-2 py-2">{fila}</div>}
                    </li>
                );
            })}
        </ol>
    );
};

/** Ranking de personas: cada fila abre «Por trabajador» de esa persona; `n` dibuja la barra relativa al primero. */
export const ListaPersonas: React.FC<{ filas: { id: number; nombre: string; valor: string; n: number; nota?: string }[]; onVer: (id: number) => void; vacio: string }> = ({ filas, onVer, vacio }) => {
    if (!filas.length) return <Vacio texto={vacio} />;
    const tope = Math.max(...filas.map(f => f.n), 0);
    return (
        <ol className="-mx-2 flex flex-col">
            {filas.map((p, i) => (
                <li key={p.id}>
                    <Button variant="ghost" onClick={() => onVer(p.id)} title="Ver todas sus métricas" className={cn(FILA_BTN, 'justify-start gap-3')}>
                        <span aria-hidden className={cn(TILE, 'bg-muted text-label font-bold text-muted-foreground')}>{iniciales(p.nombre)}</span>
                        <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-3">
                                <span className="min-w-0 truncate text-sm font-medium text-foreground group-hover:text-brand-primary"><span className="sr-only">{i + 1}. </span>{p.nombre}</span>
                                <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{p.valor}</span>
                            </span>
                            <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                <span className="block h-full rounded-full bg-brand-primary" style={{ width: `${tope > 0 ? (p.n / tope) * 100 : 0}%` }} />
                            </span>
                            {p.nota && <span className="mt-1 block text-label text-muted-foreground">{p.nota}</span>}
                        </span>
                        <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-brand-primary" />
                    </Button>
                </li>
            ))}
        </ol>
    );
};

export interface Serie { clave: string; nombre: string; tipo: 'barra' | 'linea'; color?: string }
interface ItemTooltip { name?: string; value?: number | string; color?: string; payload?: { mes: string; parcial?: boolean } }

/**
 * Serie por mes con UN solo eje (nunca dos escalas): barras (agrupadas o apiladas) y/o líneas con área suave y punto en el
 * último mes. Con ≥ 2 series lleva leyenda; el mes en curso dice «(en curso)» en el tooltip.
 */
export const SerieMeses: React.FC<{
    datos: (Record<string, unknown> & { mes: string; parcial?: boolean })[]; series: Serie[];
    formato?: (n: number) => string; formatoEje?: (n: number) => string; alto?: number; apilar?: boolean;
}> = ({ datos, series, formato = fmtNum, formatoEje, alto = 240, apilar = false }) => {
    const reduce = useReducedMotion();
    const uid = useId().replace(/:/g, '');
    const filas = datos.map(d => ({ ...d, etiqueta: mesCorto(d.mes) }));
    const col = series.map((s, i) => s.color ?? COLOR_SERIE[i % COLOR_SERIE.length]);
    return (
        <div>
            {series.length > 1 && <Leyenda items={series.map((s, i) => ({ nombre: s.nombre, color: col[i], linea: s.tipo === 'linea' }))} />}
            <div style={{ height: alto }} className="w-full [&_*:focus:not(:focus-visible)]:outline-none">
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={filas} margin={{ top: 10, right: 10, bottom: 0, left: 0 }} barGap={2}>
                        <defs>
                            {series.map((s, i) => s.tipo === 'linea' && (
                                <linearGradient key={s.clave} id={`area-${uid}-${s.clave}`} x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor={col[i]} stopOpacity={0.22} /><stop offset="100%" stopColor={col[i]} stopOpacity={0} />
                                </linearGradient>
                            ))}
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                        <XAxis dataKey="etiqueta" axisLine={false} tickLine={false} tick={TICK} interval="preserveStartEnd" minTickGap={8} dy={4} />
                        <YAxis axisLine={false} tickLine={false} width={formatoEje ? 56 : 40} tick={TICK} allowDecimals={false} tickFormatter={(v: number) => (formatoEje ?? formato)(v)} />
                        <Tooltip isAnimationActive={!reduce} cursor={{ fill: 'var(--muted)', opacity: 0.4, stroke: 'var(--border)' }}
                            content={({ active, payload }) => {
                                const items = (payload ?? []) as ItemTooltip[];
                                const f = items[0]?.payload;
                                if (!active || !f) return null;
                                return (
                                    <div className="rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-[var(--shadow-md)]">
                                        <p className="mb-1 font-semibold text-foreground">{mesCorto(f.mes)}{f.parcial ? ' (en curso)' : ''}</p>
                                        {items.map(p => (
                                            <p key={String(p.name)} className="flex items-center gap-2 text-muted-foreground">
                                                <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: p.color }} />
                                                <span>{p.name}:</span><span className="font-semibold tabular-nums text-foreground">{formato(Number(p.value) || 0)}</span>
                                            </p>
                                        ))}
                                    </div>
                                );
                            }} />
                        {series.map((s, i) => s.tipo === 'barra' ? (
                            <Bar key={s.clave} dataKey={s.clave} name={s.nombre} fill={col[i]} maxBarSize={apilar ? 26 : 18} stackId={apilar ? 'pila' : undefined}
                                radius={!apilar || i === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                                stroke={apilar ? 'var(--card)' : undefined} strokeWidth={apilar ? 2 : 0} isAnimationActive={!reduce} animationDuration={500} />
                        ) : (
                            <Area key={s.clave} dataKey={s.clave} name={s.nombre} type="monotone" stroke={col[i]} strokeWidth={2} fill={`url(#area-${uid}-${s.clave})`}
                                dot={(p: { index?: number; cx?: number; cy?: number }) => (p.index === filas.length - 1 && p.cx != null && p.cy != null
                                    ? <circle key={`u-${s.clave}`} cx={p.cx} cy={p.cy} r={4.5} fill={col[i]} stroke="var(--card)" strokeWidth={2} />
                                    : <g key={`d-${s.clave}-${p.index}`} />)}
                                activeDot={{ r: 5, fill: col[i], stroke: 'var(--card)', strokeWidth: 2 }} connectNulls isAnimationActive={!reduce} animationDuration={500} />
                        ))}
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
};

/** Error con «Reintentar» o la silueta de carga (`cajas` = alturas de las cajas grises). */
export const EstadoCarga: React.FC<{ error: string | null; reintentar: () => void; que: string; kpis?: number; cajas?: string[] }> = ({ error, reintentar, que, kpis = 4, cajas = ['h-72'] }) => (error
    ? <EmptyState icon={AlertTriangle} title="No se pudo cargar" description={error} action={<Button variant="glass" onClick={reintentar}>Reintentar</Button>} />
    : (
        <Cargando que={que} className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: kpis }, (_, i) => <Skeleton key={i} className="h-36 rounded-3xl" />)}</div>
            {cajas.map((h, i) => <Skeleton key={i} className={`${h} rounded-3xl`} />)}
        </Cargando>
    ));
