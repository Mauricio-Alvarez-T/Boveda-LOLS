/**
 * Análisis → Costos → «Costo de cada obra, desde su inicio» (pedido Daphne 2026-12-01): sueldos ESTIMADOS por
 * asistencia, arriendo de Inventario a mes completo y (con Costos de obra) otros gastos y presupuesto, más
 * proyección, costo por persona-día y arriendo ocioso. Tocar una obra la despliega en el lugar.
 * Reglas: docs/reglas/rrhh-trabajadores.md § Análisis → Costo de cada obra.
 */
import React, { useEffect, useState } from 'react';
import {
    AlertTriangle, Building2, ChartColumn, ChevronDown, CircleDollarSign, Hourglass, Layers, PackageOpen,
    PackageSearch, Users, Wallet,
} from 'lucide-react';
import api from '../../../services/api';
import { cn } from '../../../utils/cn';
import { fmtMoney, fmtMoneyCompacto } from '../../../utils/format';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { Cargando, Skeleton } from '../../ui/Skeleton';
import {
    fechaCorta, fmtNum, fmtPct, mesCorto, textoOcioso,
    type CostoObra, type CostoObraDetalle, type CostoObrasApi,
} from './analisis';
import { PALETA, type Color } from './colores';
import { BarrasH, COLOR_SERIE, FilaKpis, Kpi, Rejilla, SerieMeses, Tarjeta } from './graficos';

/**
 * Color fijo de cada parte del costo (identidad, igual en barras, leyenda y gráfico): la paleta categórica de
 * gráficos (`COLOR_SERIE`: verde LOLS, azul, gris), independiente de la paleta de temas de Análisis.
 */
const PARTES: { clave: 'sueldos' | 'arriendo' | 'otros'; nombre: string; barra: string; css: string }[] = [
    { clave: 'sueldos', nombre: 'Sueldos (estimado)', barra: 'bg-brand-primary', css: COLOR_SERIE[0] },
    { clave: 'arriendo', nombre: 'Arriendo', barra: 'bg-brand-secondary', css: COLOR_SERIE[1] },
    { clave: 'otros', nombre: 'Otros gastos', barra: 'bg-muted-foreground', css: COLOR_SERIE[2] },
];

const colorPresupuesto = (pct: number): Color => (pct > 100 ? 'rojo' : pct >= 90 ? 'ambar' : 'verde');

interface Props {
    d: CostoObrasApi | undefined;
    error: string | null;
    onReintentar: () => void;
    /** Lleva al stock de la obra en Inventario (o a Obras Finalizadas si ya cerró). */
    onVerStock: (o: { obra_id: number; finalizada: boolean }) => void;
}

export const CostoObras: React.FC<Props> = ({ d, error, onReintentar, onVerStock }) => {
    const [abierta, setAbierta] = useState<number | null>(null);
    const [verFinalizadas, setVerFinalizadas] = useState(false);

    if (error) {
        return <EmptyState icon={AlertTriangle} title="No se pudo cargar el costo por obra" description={error}
            action={<Button variant="glass" onClick={onReintentar}>Reintentar</Button>} />;
    }
    if (!d) {
        return (
            <Cargando que="el costo de cada obra" className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-36 rounded-3xl" />)}</div>
                <Skeleton className="h-96 rounded-3xl" />
            </Cargando>
        );
    }

    const partes = PARTES.filter(p => p.clave === 'sueldos' || (p.clave === 'arriendo' ? d.ver_arriendo : d.ver_costos));
    const enCurso = d.obras.filter(o => !o.finalizada);
    const finalizadas = d.obras.filter(o => o.finalizada);
    const tope = Math.max(...d.obras.map(o => o.total), 0);
    const t = d.totales;

    return (
        <section aria-labelledby="costo-obras-titulo" className="flex flex-col gap-4">
            <header className="flex flex-col gap-1 px-1 pt-4">
                <h3 id="costo-obras-titulo" className="text-title-sm font-bold tracking-tight text-foreground">Costo de cada obra, desde su inicio</h3>
                <p className="text-sm text-muted-foreground">
                    Cada obra se cuenta desde que partió hasta su término u hoy: el rango de meses de arriba no aplica (sí los filtros de
                    empresa y obra). Sueldos <strong>estimados</strong> con el sueldo del cargo y los días pagados en la asistencia.
                    {d.ver_arriendo && ' Arriendo de Inventario a mes completo, sin consumibles ni ítems de LOLS.'}
                    {d.ver_costos && ' Otros gastos y presupuesto: módulo Costos de obra.'}
                </p>
            </header>

            <FilaKpis>
                <Kpi label="Gastado en obras en curso" icono={CircleDollarSign} color="verde" texto={fmtMoney(t.gastado_en_curso)}
                    detalle={`${fmtNum(t.obras_en_curso)} en curso · ${fmtNum(t.obras_finalizadas)} finalizadas`} />
                <Kpi label="Costo por persona-día" icono={Users} color="azul" texto={t.costo_persona_dia == null ? '—' : fmtMoney(t.costo_persona_dia)}
                    detalle={t.dias_sin_sueldo > 0
                        ? `Gastado ÷ días pagados en obra. ${fmtNum(t.dias_sin_sueldo)} días-persona de cargos sin sueldo no cuentan.`
                        : 'Todo lo gastado ÷ días pagados en obra'} />
                {t.arriendo_ocioso_mensual != null && (
                    <Kpi label="Arriendo ocioso al mes" icono={PackageOpen} color={t.arriendo_ocioso_mensual > 0 ? 'ambar' : 'verde'}
                        texto={fmtMoney(t.arriendo_ocioso_mensual)}
                        detalle={t.arriendo_ocioso_mensual > 0 ? 'Stock en obras cerradas o paradas' : 'Nada pagándose sin uso'} />
                )}
                {t.obras_sobre_90 != null && (
                    <Kpi label="Obras sobre 90 % del presupuesto" icono={Wallet} tono="aviso" n={t.obras_sobre_90}
                        detalle="Obras en curso con presupuesto cargado" />
                )}
            </FilaKpis>

            {d.ociosas && d.ociosas.length > 0 && (
                <Tarjeta titulo="Arriendo ocioso" icono={PackageSearch} color="ambar"
                    subtitulo="Arriendo que se sigue pagando por ítems en obras que cerraron o no tienen asistencia hace más de 30 días.">
                    <ul className="-mx-2 flex flex-col">
                        {d.ociosas.map(o => (
                            <li key={o.obra_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-2">
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium text-foreground">{o.nombre}</span>
                                    <span className="block text-label text-muted-foreground">{textoOcioso(o)}</span>
                                </span>
                                <span className="flex items-center gap-3">
                                    <span className="text-sm font-semibold tabular-nums text-foreground">{fmtMoney(o.arriendo_mensual)}<span className="font-normal text-muted-foreground"> /mes</span></span>
                                    <Button size="sm" variant="glass" leftIcon={<PackageSearch className="h-4 w-4" />}
                                        onClick={() => onVerStock({ obra_id: o.obra_id, finalizada: o.motivo === 'finalizada' })}>Ver stock</Button>
                                </span>
                            </li>
                        ))}
                    </ul>
                </Tarjeta>
            )}

            <Tarjeta titulo="Obras en curso" icono={Building2} color="verde"
                subtitulo="Ordenadas por lo gastado. Toca una obra para ver el detalle mes a mes.">
                <Leyenda partes={partes} />
                <ListaObras obras={enCurso} partes={partes} tope={tope} abierta={abierta} onAbrir={setAbierta} vacio="No hay obras en curso con estos filtros" />
            </Tarjeta>

            {finalizadas.length > 0 && (
                <Tarjeta titulo="Obras finalizadas" icono={Hourglass} color="neutro" subtitulo="Costo total de su vida completa.">
                    {verFinalizadas ? (<>
                        <Leyenda partes={partes} />
                        <ListaObras obras={finalizadas} partes={partes} tope={tope} abierta={abierta} onAbrir={setAbierta} vacio="" />
                    </>) : (
                        <Button variant="glass" size="sm" onClick={() => setVerFinalizadas(true)}>Ver las {fmtNum(finalizadas.length)} obras finalizadas</Button>
                    )}
                </Tarjeta>
            )}
        </section>
    );
};

const Leyenda: React.FC<{ partes: typeof PARTES }> = ({ partes }) => (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {partes.map(p => (
            <li key={p.clave} className="flex items-center gap-1.5">
                <span aria-hidden className={cn('inline-block h-2.5 w-2.5 rounded-sm', p.barra)} />{p.nombre}
            </li>
        ))}
    </ul>
);

const ListaObras: React.FC<{
    obras: CostoObra[]; partes: typeof PARTES; tope: number; abierta: number | null; onAbrir: (id: number | null) => void; vacio: string;
}> = ({ obras, partes, tope, abierta, onAbrir, vacio }) => {
    if (!obras.length) return <p className="py-8 text-center text-sm text-muted-foreground">{vacio}</p>;
    return (
        <ol className="-mx-2 flex flex-col divide-y divide-border">
            {obras.map(o => (
                <li key={o.obra_id}>
                    <FilaObra o={o} partes={partes} tope={tope} abierta={abierta === o.obra_id}
                        onToggle={() => onAbrir(abierta === o.obra_id ? null : o.obra_id)} />
                    {abierta === o.obra_id && <DetalleObra o={o} partes={partes} />}
                </li>
            ))}
        </ol>
    );
};

const FilaObra: React.FC<{ o: CostoObra; partes: typeof PARTES; tope: number; abierta: boolean; onToggle: () => void }> = ({ o, partes, tope, abierta, onToggle }) => {
    const ancho = tope > 0 ? (o.total / tope) * 100 : 0;
    return (
        <Button variant="ghost" onClick={onToggle} aria-expanded={abierta}
            className="group block h-auto w-full rounded-xl px-2 py-3 text-left font-normal hover:bg-muted/60 focus-visible:ring-offset-0">
            <span className="flex w-full flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="truncate text-base font-semibold text-foreground">{o.nombre}</span>
                    {o.finalizada && <Chip label="Finalizada" />}
                    {o.arriendo_desde && <Chip tone="info" label={`Arriendo desde ${fechaCorta(o.arriendo_desde)}`} />}
                </span>
                <span className="flex items-center gap-2">
                    <span className="text-base font-bold tabular-nums text-foreground">{fmtMoney(o.total)}</span>
                    <ChevronDown aria-hidden className={cn('h-4 w-4 text-muted-foreground transition-transform duration-200', abierta && 'rotate-180')} />
                </span>
            </span>
            <span className="mt-0.5 block text-sm text-muted-foreground">
                {fechaCorta(o.inicio)} → {o.finalizada ? fechaCorta(o.fin) : 'hoy'} · {fmtNum(o.meses)} {o.meses === 1 ? 'mes' : 'meses'}
                {o.costo_persona_dia != null && ` · ${fmtMoney(o.costo_persona_dia)} por persona-día`}
            </span>
            {/* Barra apilada: el largo compara obras entre sí; los tramos, en qué se fue la plata. */}
            <span className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <span className="flex h-full gap-0.5" style={{ width: `${ancho}%` }}>
                    {partes.map(p => {
                        const v = o[p.clave] ?? 0;
                        return v > 0 && o.total > 0
                            ? <span key={p.clave} className={cn('h-full first:rounded-l-full last:rounded-r-full', p.barra)} style={{ width: `${(v / o.total) * 100}%` }} title={`${p.nombre}: ${fmtMoney(v)}`} />
                            : null;
                    })}
                </span>
            </span>
            <span className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-label text-muted-foreground">
                {partes.map(p => o[p.clave] != null && (
                    <span key={p.clave}>{p.nombre}: <span className="font-semibold tabular-nums text-foreground">{fmtMoney(o[p.clave] ?? 0)}</span></span>
                ))}
            </span>
            {o.pct_presupuesto != null && o.presupuesto != null && <BarraPresupuesto o={o} />}
            {!o.finalizada && o.ritmo_mensual != null && (
                <span className="mt-1.5 block text-label text-muted-foreground">
                    Ritmo {fmtMoney(o.ritmo_mensual)}/mes (últimos 3 meses)
                    {o.mes_agota && ` · al ritmo actual el presupuesto se acaba en ${mesCorto(o.mes_agota)}`}
                    {o.total_al_termino != null && o.fecha_termino_prevista && ` · al ${fechaCorta(o.fecha_termino_prevista)} sumaría ${fmtMoney(o.total_al_termino)}`}
                </span>
            )}
        </Button>
    );
};

const BarraPresupuesto: React.FC<{ o: CostoObra }> = ({ o }) => {
    const pct = o.pct_presupuesto ?? 0;
    const c = colorPresupuesto(pct);
    return (
        <span className="mt-2 block">
            <span className="flex items-baseline justify-between gap-3 text-label">
                <span className="text-muted-foreground">Presupuesto {fmtMoney(o.presupuesto ?? 0)}</span>
                <span className={cn('font-semibold tabular-nums', PALETA[c].cifra)}>{fmtPct(pct)} usado</span>
            </span>
            <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <span className={cn('block h-full rounded-full', PALETA[c].barra)} style={{ width: `${Math.min(pct, 100)}%` }} />
            </span>
        </span>
    );
};

/** Detalle de una obra: se pide al desplegarla (serie mensual, por cargo, arriendo por categoría, ítems). */
const DetalleObra: React.FC<{ o: CostoObra; partes: typeof PARTES }> = ({ o, partes }) => {
    const [det, setDet] = useState<{ id: number; data: CostoObraDetalle | null; error: boolean } | null>(null);
    useEffect(() => {
        let vivo = true;
        api.get<{ data: CostoObraDetalle }>(`/analisis-trabajadores/costos/obras/${o.obra_id}`)
            .then(r => { if (vivo) setDet({ id: o.obra_id, data: r.data.data, error: false }); })
            .catch(() => { if (vivo) setDet({ id: o.obra_id, data: null, error: true }); });
        return () => { vivo = false; };
    }, [o.obra_id]);
    const d = det?.id === o.obra_id ? det : null;

    return (
        <div className="flex flex-col gap-4 px-2 pb-5 pt-1">
            <Tarjeta titulo="Gasto por mes" icono={ChartColumn} color="verde"
                subtitulo={o.presupuesto ? `Total del mes por tipo de gasto. Presupuesto: ${fmtMoney(o.presupuesto)}.` : 'Total del mes por tipo de gasto.'}
                tabla={{
                    columnas: ['Mes', ...partes.map(p => p.nombre), 'Total', 'Acumulado'],
                    filas: o.serie.map(m => [mesCorto(m.mes), ...partes.map(p => m[p.clave]), m.total, m.acumulado]),
                    formato: (v, c) => (c === 0 ? String(v) : fmtMoney(Number(v) || 0)),
                }}>
                <SerieMeses datos={o.serie as never} apilar formato={fmtMoney} formatoEje={n => fmtMoneyCompacto(n)} alto={240}
                    series={partes.map(p => ({ clave: p.clave, nombre: p.nombre, tipo: 'barra' as const, color: p.css }))} />
            </Tarjeta>
            {!d ? (
                <Skeleton className="h-48 rounded-3xl" />
            ) : d.error || !d.data ? (
                <p className="text-sm text-muted-foreground">No se pudo cargar el detalle de esta obra.</p>
            ) : (
                <Rejilla>
                    <Tarjeta titulo="Sueldos por cargo" icono={Users} color="verde"
                        subtitulo={d.data.dias_sin_sueldo > 0 ? `${fmtNum(d.data.dias_sin_sueldo)} días-persona de cargos sin sueldo cargado no suman.` : 'Sueldo del cargo actual × días pagados.'}>
                        <BarrasH datos={d.data.por_cargo.map(c => ({ etiqueta: c.etiqueta, valor: c.monto, nota: `${fmtNum(c.dias)} días-persona${c.sin_sueldo ? ' · cargo sin sueldo' : ''}` }))}
                            formato={fmtMoney} participacion vacio="Sin días pagados en esta obra" />
                    </Tarjeta>
                    {d.data.arriendo_por_categoria && (
                        <Tarjeta titulo="Arriendo por categoría" icono={Layers} color="azul">
                            <BarrasH datos={d.data.arriendo_por_categoria.map(c => ({ etiqueta: c.etiqueta, valor: c.monto }))}
                                formato={fmtMoney} participacion vacio="Sin arriendo registrado" />
                        </Tarjeta>
                    )}
                    {d.data.top_items && (
                        <Tarjeta titulo="Ítems que más han costado" icono={PackageSearch} color="azul" subtitulo="Arriendo acumulado de cada ítem en esta obra.">
                            <BarrasH datos={d.data.top_items.map(i => ({ etiqueta: i.etiqueta, valor: i.monto, nota: `${fmtNum(i.meses)} ${i.meses === 1 ? 'mes' : 'meses'} · hoy ${fmtNum(i.cantidad_hoy)}${i.categoria ? ` · ${i.categoria}` : ''}` }))}
                                formato={fmtMoney} vacio="Sin arriendo registrado" />
                        </Tarjeta>
                    )}
                </Rejilla>
            )}
            <p className="px-1 text-label text-muted-foreground">
                Estimado: usa el cargo y el sueldo de hoy (no hay historial), sin leyes sociales ni horas extra; antes de que la obra
                tomara asistencia no hay sueldos.{o.arriendo_desde ? ` El arriendo se cuenta desde ${fechaCorta(o.arriendo_desde)}, cuando parte el registro de movimientos de Inventario.` : ''}
            </p>
        </div>
    );
};
