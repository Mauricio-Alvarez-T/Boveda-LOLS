/**
 * Piezas de la pantalla Análisis de trabajadores: encabezado de pestaña, tarjeta, KPI (con minigráfico),
 * rankings de barras finas, ranking de personas y serie mensual. Colores con variables CSS (sin hex,
 * diseno.md), `isAnimationActive={!reduce}` en cada hijo animado de recharts, incluido el Tooltip (§9.1),
 * y cada gráfico se puede ver como tabla. Rediseño 2026-11-30 (dueño: «más diseño a la vista de Análisis»).
 */
import React, { createContext, useContext, useId, useState } from 'react';
import {
    Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, BarChart3, ChevronRight, Table2, type LucideIcon } from 'lucide-react';
import { cn } from '../../../utils/cn';
import { Button } from '../../ui/Button';
import { NumeroRodante } from '../../ui/NumeroRodante';
import { mesCorto, type Celda } from './analisis';
import { PALETA, type Color } from './colores';

/** Colores de serie en orden fijo (identidad, nunca por rango). */
export const COLOR_SERIE = ['var(--brand-primary)', 'var(--brand-secondary)', 'var(--muted-foreground)'] as const;

/**
 * Categorías de un mismo total (barras apiladas: faltas · licencias · vacaciones · otras). Tokens `--serie-1..4`
 * de index.css: paleta categórica validada con el validador de dataviz en claro y oscuro (en claro dos colores
 * quedan bajo 3:1 contra la tarjeta → siempre con leyenda y vista de tabla).
 */
export const COLOR_CATEGORIA = ['var(--serie-1)', 'var(--serie-2)', 'var(--serie-3)', 'var(--serie-4)'] as const;

const TICK = { fill: 'var(--muted-foreground)', fontSize: 11 };

const TILE = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl';

// ─── Color ──────────────────────────────────────────────────────────────────────────────────────

/** Color de la tarjeta en curso: lo heredan las barras y rankings de adentro. */
const ColorTarjeta = createContext<Color>('verde');

// ─── Encabezado de la pestaña ───────────────────────────────────────────────────────────────────

/** Pregunta que responde la pestaña + los filtros vigentes (jerarquía por tipografía, no por color). */
export const EncabezadoPanel: React.FC<{ titulo: string; pregunta: string; filtros?: string; icono?: LucideIcon; color?: Color; children?: React.ReactNode }> = ({ titulo, pregunta, filtros, icono: Icono, color = 'verde', children }) => (
    <header className="flex items-start gap-4 px-1 pt-2">
        {Icono && (
            <span className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-sm sm:h-14 sm:w-14', PALETA[color].circulo)}>
                <Icono aria-hidden className="h-6 w-6 sm:h-7 sm:w-7" />
            </span>
        )}
        <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-title font-bold tracking-tight text-foreground">{titulo}</h2>
            <p className="text-body text-muted-foreground">{pregunta}</p>
            {filtros && <p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">Viendo:</span> {filtros}</p>}
            {children}
        </div>
    </header>
);

// ─── Tarjeta ────────────────────────────────────────────────────────────────────────────────────

export interface TablaVista { columnas: string[]; filas: Celda[][]; formato?: (v: Celda, col: number) => string }

export const Tarjeta: React.FC<{
    titulo: string;
    subtitulo?: React.ReactNode;
    icono?: LucideIcon;
    /** Color del ícono, la franja y lo que va adentro (barras, rankings). */
    color?: Color;
    className?: string;
    /** Si se da, la tarjeta ofrece «Tabla / Gráfico» (el gráfico nunca es la única forma de leer el dato). */
    tabla?: TablaVista;
    children: React.ReactNode;
}> = ({ titulo, subtitulo, icono: Icono, color = 'verde', className, tabla, children }) => {
    const [verTabla, setVerTabla] = useState(false);
    return (
        <ColorTarjeta.Provider value={color}>
        <section className={cn('relative min-w-0 overflow-hidden rounded-3xl border border-border bg-card p-4 sm:p-6', className)}>
            <span aria-hidden className={cn('pointer-events-none absolute inset-x-0 top-0 h-1', PALETA[color].franja)} />
            <header className="mb-4 flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                    {Icono && <span className={cn(TILE, 'h-8 w-8 rounded-full sm:h-9 sm:w-9', PALETA[color].circulo)}><Icono aria-hidden className="h-4 w-4 sm:h-[18px] sm:w-[18px]" /></span>}
                    <div className="min-w-0">
                        <h3 className="text-base font-semibold leading-snug text-foreground">{titulo}</h3>
                        {subtitulo && <p className="mt-0.5 text-sm text-muted-foreground">{subtitulo}</p>}
                    </div>
                </div>
                {tabla && (
                    <div role="group" aria-label="Forma de ver los datos" className="flex shrink-0 items-center rounded-full bg-muted p-0.5">
                        {([['grafico', 'Gráfico', BarChart3], ['tabla', 'Tabla', Table2]] as const).map(([k, txt, Ic]) => {
                            const activo = (k === 'tabla') === verTabla;
                            return (
                                <Button key={k} variant="ghost" size="sm" aria-pressed={activo} onClick={() => setVerTabla(k === 'tabla')}
                                    title={k === 'tabla' ? 'Ver los datos en una tabla' : 'Volver al gráfico'}
                                    className={cn('h-7 gap-1 px-2.5 text-label font-semibold focus-visible:ring-offset-0',
                                        activo ? 'bg-card text-foreground shadow-sm hover:bg-card' : 'text-muted-foreground hover:bg-transparent hover:text-foreground')}>
                                    <Ic aria-hidden className="h-3.5 w-3.5" /><span className="hidden sm:inline">{txt}</span>
                                </Button>
                            );
                        })}
                    </div>
                )}
            </header>
            {tabla && verTabla ? <TablaSimple {...tabla} /> : children}
        </section>
        </ColorTarjeta.Provider>
    );
};

const TablaSimple: React.FC<TablaVista> = ({ columnas, filas, formato }) => (
    <div className="max-h-80 overflow-auto rounded-2xl border border-border">
        <table className="w-full text-sm">
            <thead className="sticky top-0 bg-brand-primary text-white">
                <tr>{columnas.map((c, i) => <th key={i} className={cn('px-3 py-2 text-label font-semibold', i === 0 ? 'text-left' : 'text-right')}>{c}</th>)}</tr>
            </thead>
            <tbody>
                {filas.map((f, r) => (
                    <tr key={r} className="border-t border-border">
                        {f.map((v, c) => (
                            <td key={c} className={cn('px-3 py-2', c === 0 ? 'text-left text-foreground' : 'text-right tabular-nums text-foreground')}>
                                {formato ? formato(v, c) : typeof v === 'number' ? v.toLocaleString('es-CL') : (v ?? '—')}
                            </td>
                        ))}
                    </tr>
                ))}
                {!filas.length && <tr><td colSpan={columnas.length} className="px-3 py-4 text-center text-muted-foreground">Sin datos</td></tr>}
            </tbody>
        </table>
    </div>
);

// ─── KPI ────────────────────────────────────────────────────────────────────────────────────────

/** Minigráfico de la tendencia del rango (decorativo: la cifra y la tarjeta con tabla dicen el dato). */
const Minigrafico: React.FC<{ valores: number[]; color: Color }> = ({ valores, color }) => {
    const id = useId().replace(/:/g, '');
    const min = Math.min(...valores), max = Math.max(...valores);
    // Plano (p. ej. todo 0): una raya no dice nada, mejor nada.
    if (valores.length < 2 || max === min) return null;
    const W = 96, H = 36, P = 3;
    const span = max - min;
    const pts = valores.map((v, i) => [P + (i * (W - 2 * P)) / (valores.length - 1), H - P - ((v - min) / span) * (H - 2 * P)] as const);
    const linea = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const [ux, uy] = pts[pts.length - 1];
    return (
        <svg aria-hidden viewBox={`0 0 ${W} ${H}`} className={cn('hidden h-10 w-28 shrink-0 overflow-visible sm:block', PALETA[color].trazo)}>
            <defs>
                <linearGradient id={`mg-${id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="currentColor" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
                </linearGradient>
            </defs>
            <path d={`${linea} L${ux.toFixed(1)},${H} L${pts[0][0].toFixed(1)},${H} Z`} fill={`url(#mg-${id})`} />
            <path d={linea} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={ux} cy={uy} r={3.25} fill="currentColor" stroke="var(--card)" strokeWidth={1.5} />
        </svg>
    );
};

export const Kpi: React.FC<{
    label: string;
    icono?: LucideIcon;
    /** Número que rueda (enteros). */
    n?: number | null;
    /** Texto ya formateado (porcentajes, montos, duraciones): no rueda. */
    texto?: string;
    detalle?: React.ReactNode;
    /** «aviso»: ámbar si hay algo (> 0, es un pendiente) y verde si está en 0 (al día); ignora `color`. */
    tono?: 'neutro' | 'aviso';
    color?: Color;
    /** Valores del rango, mes a mes, para el minigráfico. */
    tendencia?: number[];
    /** Lleva a la grilla de Trabajadores con el filtro que explica la cifra. */
    onVer?: () => void;
}> = ({ label, icono: Icono, n, texto, detalle, tono = 'neutro', color = 'verde', tendencia, onVer }) => {
    const cifra = texto ?? (n == null ? '—' : null);
    const c: Color = tono === 'aviso' ? (n == null ? 'neutro' : n > 0 ? 'ambar' : 'verde') : color;
    const p = PALETA[c];
    const contenido = (
        <>
            <span className="flex w-full items-center gap-2.5">
                {Icono && (
                    <span className={cn(TILE, 'rounded-full shadow-sm', p.circulo)}>
                        <Icono aria-hidden className="h-4 w-4" />
                    </span>
                )}
                <span className="min-w-0 flex-1 text-sm font-medium leading-tight text-muted-foreground">{label}</span>
                {onVer && <ArrowUpRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground opacity-50 transition-opacity duration-200 group-hover:opacity-100 group-hover:text-brand-primary" />}
            </span>
            <span className="mt-3 flex w-full items-end justify-between gap-2">
                {/* Montos largos ($752.888.416) se achican según el ancho de la tarjeta (container query) en vez de
                    cortarse o partirse: un monto nunca se abrevia. */}
                <span className={cn('block min-w-0 whitespace-nowrap font-bold tabular-nums leading-none tracking-tight',
                    (cifra?.length ?? 0) > 9
                        ? 'text-base @[9rem]:text-lg @[11rem]:text-title-sm @[13rem]:text-title @[16rem]:text-headline'
                        : 'text-title sm:text-headline', p.cifra)}>
                    {cifra ?? <NumeroRodante value={n as number} />}
                </span>
                {tendencia && <Minigrafico valores={tendencia} color={c} />}
            </span>
            {detalle && <span className="mt-2 block text-sm leading-snug text-muted-foreground">{detalle}</span>}
        </>
    );
    const base = cn('@container relative flex min-w-0 flex-col items-start overflow-hidden rounded-3xl border border-border bg-card bg-gradient-to-br to-transparent to-60% p-4 pt-5 text-left sm:p-5 sm:pt-6', p.tinte);
    const conFranja = (<>
        <span aria-hidden className={cn('pointer-events-none absolute inset-x-0 top-0 h-1', p.franja)} />
        {contenido}
    </>);
    if (!onVer) return <div className={base}>{conFranja}</div>;
    return (
        <Button variant="ghost" onClick={onVer} title="Ver estos trabajadores"
            className={cn(base, 'group h-auto justify-start whitespace-normal font-normal hover:bg-card hover:shadow-[var(--shadow-md)] focus-visible:ring-offset-0')}>
            {conFranja}
        </Button>
    );
};

export const FilaKpis: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>
);

/** Tarjetas en dos columnas tipo mampostería: una lista corta no deja un hueco al lado de una larga. */
export const Rejilla: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="-mb-4 gap-4 md:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">{children}</div>
);

// ─── Tooltip ────────────────────────────────────────────────────────────────────────────────────

interface ItemTooltip { name?: string; value?: number | string; color?: string; dataKey?: string | number; payload?: Record<string, unknown> }
const CajaTooltip: React.FC<{ titulo: string; items: { nombre: string; valor: string; color?: string }[]; pie?: string }> = ({ titulo, items, pie }) => (
    <div className="rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-[var(--shadow-md)]">
        <p className="mb-1 font-semibold text-foreground">{titulo}</p>
        {items.map(it => (
            <p key={it.nombre} className="flex items-center gap-2 text-muted-foreground">
                {it.color && <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: it.color }} />}
                <span>{it.nombre}:</span><span className="font-semibold tabular-nums text-foreground">{it.valor}</span>
            </p>
        ))}
        {pie && <p className="mt-1 text-label text-muted-foreground">{pie}</p>}
    </div>
);

// ─── Barras horizontales (rankings) ─────────────────────────────────────────────────────────────

export interface Barra { id?: number | string | null; etiqueta: string; valor: number; nota?: string }

/**
 * Ranking en barras finas (HTML): nombre completo arriba, valor a la derecha y la barra debajo, sobre un
 * riel neutro. Si `onElegir` existe, cada fila con id es un botón que lleva a la grilla filtrada. Máx. `max`
 * filas; el resto se suma en «Otras» (sin destino). `participacion` agrega el % del total junto al valor.
 */
export const BarrasH: React.FC<{
    datos: Barra[];
    formato?: (n: number) => string;
    onElegir?: (b: Barra) => void;
    max?: number;
    color?: string;
    vacio?: string;
    participacion?: boolean;
}> = ({ datos, formato = n => n.toLocaleString('es-CL'), onElegir, max = 12, color, vacio = 'Sin datos con estos filtros', participacion = false }) => {
    const reduce = useReducedMotion();
    const claseBarra = PALETA[useContext(ColorTarjeta)].barra;
    if (!datos.length) return <p className="py-8 text-center text-sm text-muted-foreground">{vacio}</p>;
    const visibles: Barra[] = datos.length > max
        ? [...datos.slice(0, max - 1), { id: null, etiqueta: `Otras (${datos.length - max + 1})`, valor: datos.slice(max - 1).reduce((s, d) => s + d.valor, 0) }]
        : datos;
    const tope = Math.max(...visibles.map(b => b.valor), 0);
    const total = datos.reduce((s, d) => s + d.valor, 0);
    const clicable = (b: Barra) => !!onElegir && b.id != null && b.id !== '';
    return (
        <ol className="-mx-2 flex flex-col">
            {visibles.map((b, i) => {
                const pct = tope > 0 ? Math.max((b.valor / tope) * 100, b.valor > 0 ? 1.5 : 0) : 0;
                const otras = b.id === null && b.etiqueta.startsWith('Otras');
                const fila = (
                    <>
                        <span className="flex w-full items-baseline justify-between gap-3">
                            <span className="min-w-0 truncate text-sm text-foreground" title={b.etiqueta}>{b.etiqueta}</span>
                            <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                                {participacion && total > 0 && (
                                    <span className="text-label text-muted-foreground">{Math.round((b.valor / total) * 100)}%</span>
                                )}
                                <span className="text-sm font-semibold text-foreground">{formato(b.valor)}</span>
                                {clicable(b) && <ChevronRight aria-hidden className="h-3.5 w-3.5 self-center text-muted-foreground opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />}
                            </span>
                        </span>
                        <span className="mt-1.5 block h-2.5 w-full overflow-hidden rounded-full bg-muted">
                            <motion.span className={cn('block h-full origin-left rounded-full', !color && (otras ? PALETA.neutro.barra : claseBarra))}
                                style={{ width: `${pct}%`, background: color ? (otras ? 'var(--muted-foreground)' : color) : undefined }}
                                initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }}
                                transition={{ duration: 0.5, delay: Math.min(i * 0.03, 0.3), ease: [0.23, 1, 0.32, 1] }} />
                        </span>
                        {b.nota && <span className="mt-1 block text-label text-muted-foreground">{b.nota}</span>}
                    </>
                );
                return (
                    <li key={`${b.id ?? 'x'}-${b.etiqueta}`}>
                        {clicable(b) ? (
                            <Button variant="ghost" onClick={() => onElegir?.(b)} title="Ver a estas personas"
                                className="group block h-auto w-full rounded-xl px-2 py-2 text-left font-normal hover:bg-muted/60 focus-visible:ring-offset-0">
                                {fila}
                            </Button>
                        ) : <div className="px-2 py-2">{fila}</div>}
                    </li>
                );
            })}
        </ol>
    );
};

// ─── Ranking de personas ────────────────────────────────────────────────────────────────────────

const iniciales = (nombre: string) => nombre.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() ?? '').join('');

/** Ranking de personas: cada fila abre «Por trabajador» de esa persona. `n` dibuja la barra relativa al primero. */
export const ListaPersonas: React.FC<{
    filas: { id: number; nombre: string; valor: string; n: number; nota?: string }[];
    onVer: (id: number) => void;
    vacio: string;
}> = ({ filas, onVer, vacio }) => {
    const pal = PALETA[useContext(ColorTarjeta)];
    if (!filas.length) return <p className="py-8 text-center text-sm text-muted-foreground">{vacio}</p>;
    const tope = Math.max(...filas.map(f => f.n), 0);
    return (
        <ol className="-mx-2 flex flex-col">
            {filas.map((p, i) => (
                <li key={p.id}>
                    <Button variant="ghost" onClick={() => onVer(p.id)} title="Ver todas sus métricas"
                        className="group h-auto w-full justify-start gap-3 rounded-xl px-2 py-2 text-left font-normal hover:bg-muted/60 focus-visible:ring-offset-0">
                        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-label font-bold',
                            i < 3 ? pal.circulo : 'bg-muted text-muted-foreground')} aria-hidden>
                            {iniciales(p.nombre)}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-3">
                                <span className="min-w-0 truncate text-sm font-medium text-foreground group-hover:text-brand-primary">
                                    <span className="sr-only">{i + 1}. </span>{p.nombre}
                                </span>
                                <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{p.valor}</span>
                            </span>
                            <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                <span className={cn('block h-full rounded-full', pal.barra)} style={{ width: `${tope > 0 ? (p.n / tope) * 100 : 0}%` }} />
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

// ─── Serie mensual ──────────────────────────────────────────────────────────────────────────────

export interface Serie { clave: string; nombre: string; tipo: 'barra' | 'linea'; color?: string }

/**
 * Serie por mes con UN solo eje (nunca dos escalas). Barras agrupadas y/o líneas (área suave debajo y punto
 * solo en el último mes). Con ≥ 2 series lleva leyenda. El mes en curso se marca «(en curso)» en el tooltip.
 */
export const SerieMeses: React.FC<{
    datos: (Record<string, unknown> & { mes: string; parcial?: boolean })[];
    series: Serie[];
    formato?: (n: number) => string;
    formatoEje?: (n: number) => string;
    alto?: number;
    /** Barras apiladas (partes de un mismo total). Con 2 px de separación entre segmentos. */
    apilar?: boolean;
}> = ({ datos, series, formato = n => n.toLocaleString('es-CL'), formatoEje, alto = 240, apilar = false }) => {
    const reduce = useReducedMotion();
    const uid = useId().replace(/:/g, '');
    const filas = datos.map(d => ({ ...d, etiqueta: mesCorto(d.mes) }));
    const colorDe = (s: Serie, i: number) => s.color ?? COLOR_SERIE[i % COLOR_SERIE.length];
    const ultimo = filas.length - 1;
    return (
        <div>
            {series.length > 1 && (
                <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    {series.map((s, i) => (
                        <li key={s.clave} className="flex items-center gap-1.5">
                            <span aria-hidden className={cn('inline-block', s.tipo === 'linea' ? 'h-0.5 w-4 rounded-full' : 'h-2.5 w-2.5 rounded-sm')} style={{ background: colorDe(s, i) }} />
                            {s.nombre}
                        </li>
                    ))}
                </ul>
            )}
            <div style={{ height: alto }} className="w-full [&_*:focus:not(:focus-visible)]:outline-none">
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={filas} margin={{ top: 10, right: 10, bottom: 0, left: 0 }} barGap={2}>
                        <defs>
                            {series.map((s, i) => s.tipo === 'linea' && (
                                <linearGradient key={s.clave} id={`area-${uid}-${s.clave}`} x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor={colorDe(s, i)} stopOpacity={0.22} />
                                    <stop offset="100%" stopColor={colorDe(s, i)} stopOpacity={0} />
                                </linearGradient>
                            ))}
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                        <XAxis dataKey="etiqueta" axisLine={false} tickLine={false} tick={TICK} interval="preserveStartEnd" minTickGap={8} dy={4} />
                        <YAxis axisLine={false} tickLine={false} width={formatoEje ? 56 : 40} tick={TICK} allowDecimals={false}
                            tickFormatter={(v: number) => (formatoEje ?? formato)(v)} />
                        <Tooltip isAnimationActive={!reduce} cursor={{ fill: 'var(--muted)', opacity: 0.4, stroke: 'var(--border)' }}
                            content={({ active, payload }) => {
                                if (!active || !payload?.length) return null;
                                const fila = (payload[0] as ItemTooltip).payload as { mes: string; parcial?: boolean };
                                return <CajaTooltip titulo={`${mesCorto(fila.mes)}${fila.parcial ? ' (en curso)' : ''}`}
                                    items={(payload as ItemTooltip[]).map(p => ({ nombre: String(p.name), valor: formato(Number(p.value) || 0), color: p.color }))} />;
                            }} />
                        {series.map((s, i) => s.tipo === 'barra' ? (
                            <Bar key={s.clave} dataKey={s.clave} name={s.nombre} fill={colorDe(s, i)} maxBarSize={apilar ? 26 : 18}
                                stackId={apilar ? 'pila' : undefined}
                                radius={!apilar || i === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                                stroke={apilar ? 'var(--card)' : undefined} strokeWidth={apilar ? 2 : 0}
                                isAnimationActive={!reduce} animationDuration={500} />
                        ) : (
                            <Area key={s.clave} dataKey={s.clave} name={s.nombre} type="monotone" stroke={colorDe(s, i)} strokeWidth={2}
                                fill={`url(#area-${uid}-${s.clave})`}
                                dot={(p: { index?: number; cx?: number; cy?: number }) => (p.index === ultimo && p.cx != null && p.cy != null
                                    ? <circle key={`u-${s.clave}`} cx={p.cx} cy={p.cy} r={4.5} fill={colorDe(s, i)} stroke="var(--card)" strokeWidth={2} />
                                    : <g key={`d-${s.clave}-${p.index}`} />)}
                                activeDot={{ r: 5, fill: colorDe(s, i), stroke: 'var(--card)', strokeWidth: 2 }}
                                connectNulls isAnimationActive={!reduce} animationDuration={500} />
                        ))}
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
};
