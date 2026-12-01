/**
 * Análisis → Costos → vistas «Por obra» (costo de cada obra desde su inicio, con detalle desplegable) y «Ociosos»
 * (arriendo que se paga sin uso). Reglas: docs/reglas/rrhh-trabajadores.md § Costo de cada obra.
 */
import React, { useState } from 'react';
import { Building2, ChartColumn, ChevronDown, CircleDollarSign, Layers, PackageOpen, PackageSearch, Users, Wallet } from 'lucide-react';
import { cn } from '../../../utils/cn';
import { fmtMoney, fmtMoneyCompacto } from '../../../utils/format';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Skeleton } from '../../ui/Skeleton';
import { fechaCorta, fmtNum, fmtPct, mesCorto, textoOcioso, type CostoObra, type CostoObraDetalle, type CostoObrasApi } from './analisis';
import { BarrasH, COLOR_SERIE, EstadoCarga, FilaKpis, Kpi, Leyenda, Rejilla, SerieMeses, Tarjeta, Vacio } from './graficos';
import { useCarga } from './useCarga';

/** Partes del costo con la paleta categórica de gráficos (verde LOLS, azul, gris). */
const PARTES = [
    { clave: 'sueldos', nombre: 'Sueldos (estimado)', barra: 'bg-brand-primary', color: COLOR_SERIE[0] },
    { clave: 'arriendo', nombre: 'Arriendo', barra: 'bg-brand-secondary', color: COLOR_SERIE[1] },
    { clave: 'otros', nombre: 'Otros gastos', barra: 'bg-muted-foreground', color: COLOR_SERIE[2] },
] as const;
type Partes = (typeof PARTES)[number][];
/** Presupuesto: rojo sobre 100 %, ámbar desde 90 %, si no verde LOLS. */
const tonoPresupuesto = (pct: number) => (pct > 100 ? ['bg-red-600', 'text-red-700 dark:text-red-400'] : pct >= 90 ? ['bg-amber-500', 'text-amber-700 dark:text-amber-400'] : ['bg-brand-primary', 'text-foreground']);

interface Props {
    vista: 'obras' | 'ociosos'; d: CostoObrasApi | undefined; error: string | null; onReintentar: () => void;
    /** Lleva al stock de la obra en Inventario (o a Obras Finalizadas si ya cerró). */
    onVerStock: (o: { obra_id: number; finalizada: boolean }) => void;
}

export const CostoObras: React.FC<Props> = ({ vista, d, error, onReintentar, onVerStock }) => {
    const [abierta, setAbierta] = useState<number | null>(null);
    const [finalizadas, setFinalizadas] = useState(false);
    if (!d || error) return <EstadoCarga error={error} reintentar={onReintentar} que="el costo de cada obra" cajas={['h-96']} />;
    const t = d.totales;

    if (vista === 'ociosos') {
        const monto = t.arriendo_ocioso_mensual ?? 0;
        return (<>
            <FilaKpis>
                <Kpi label="Arriendo ocioso al mes" icono={PackageOpen} alerta={monto > 0} texto={fmtMoney(monto)}
                    detalle={monto > 0 ? 'Stock en obras cerradas o sin asistencia hace más de 30 días' : 'Nada pagándose sin uso'} />
            </FilaKpis>
            <Tarjeta titulo="Obras con arriendo ocioso" icono={PackageSearch} subtitulo="Lo que conviene devolver: toca «Ver stock» para ver qué hay en la obra.">
                {d.ociosas?.length ? (
                    <ul className="-mx-2 flex flex-col">
                        {d.ociosas.map(o => (
                            <li key={o.obra_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-2">
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium text-foreground">{o.nombre}</span>
                                    <span className="block text-label text-muted-foreground">{textoOcioso(o)}</span>
                                </span>
                                <span className="flex items-center gap-3">
                                    <span className="text-sm font-semibold tabular-nums text-foreground">{fmtMoney(o.arriendo_mensual)}<span className="font-normal text-muted-foreground"> /mes</span></span>
                                    <Button size="sm" variant="glass" leftIcon={<PackageSearch className="h-4 w-4" />} onClick={() => onVerStock({ obra_id: o.obra_id, finalizada: o.motivo === 'finalizada' })}>Ver stock</Button>
                                </span>
                            </li>
                        ))}
                    </ul>
                ) : <Vacio texto="Nada pagándose sin uso" />}
            </Tarjeta>
        </>);
    }

    const partes: Partes = PARTES.filter(p => p.clave === 'sueldos' || (p.clave === 'arriendo' ? d.ver_arriendo : d.ver_costos));
    const lista = d.obras.filter(o => o.finalizada === finalizadas);
    const tope = Math.max(...d.obras.map(o => o.total), 0);
    return (<>
        <FilaKpis>
            <Kpi label="Gastado en obras en curso" icono={CircleDollarSign} texto={fmtMoney(t.gastado_en_curso)} detalle={`${fmtNum(t.obras_en_curso)} en curso · ${fmtNum(t.obras_finalizadas)} finalizadas`} />
            <Kpi label="Costo por persona-día" icono={Users} texto={t.costo_persona_dia == null ? '—' : fmtMoney(t.costo_persona_dia)}
                detalle={t.dias_sin_sueldo > 0 ? `Gastado ÷ días pagados en obra. ${fmtNum(t.dias_sin_sueldo)} días-persona de cargos sin sueldo no cuentan.` : 'Todo lo gastado ÷ días pagados en obra'} />
            {t.obras_sobre_90 != null && <Kpi label="Obras sobre 90 % del presupuesto" icono={Wallet} tono="aviso" n={t.obras_sobre_90} detalle="Obras en curso con presupuesto cargado" />}
        </FilaKpis>
        <p className="px-1 text-sm text-muted-foreground">
            Cada obra se cuenta desde que partió hasta su término u hoy. Sueldos <strong>estimados</strong> con el sueldo del cargo y los días pagados en la asistencia.
            {d.ver_arriendo && ' Arriendo de Inventario a mes completo, sin consumibles ni ítems de LOLS.'}{d.ver_costos && ' Otros gastos y presupuesto: módulo Costos de obra.'}
        </p>
        <Tarjeta titulo={finalizadas ? 'Obras finalizadas' : 'Obras en curso'} icono={Building2} subtitulo="Ordenadas por lo gastado. Toca una obra para ver el detalle mes a mes.">
            <div role="group" aria-label="Obras a mostrar" className="mb-3 inline-flex rounded-full bg-muted p-0.5">
                {([false, true] as const).map(f => (
                    <Button key={String(f)} variant="ghost" size="sm" aria-pressed={finalizadas === f} onClick={() => setFinalizadas(f)}
                        className={cn('h-7 px-3 text-label font-semibold focus-visible:ring-offset-0', finalizadas === f ? 'bg-card text-foreground shadow-sm hover:bg-card' : 'text-muted-foreground hover:bg-transparent hover:text-foreground')}>
                        {f ? `Finalizadas (${t.obras_finalizadas})` : `En curso (${t.obras_en_curso})`}
                    </Button>
                ))}
            </div>
            <Leyenda items={partes.map(p => ({ nombre: p.nombre, color: p.color }))} />
            {lista.length ? (
                <ol className="-mx-2 flex flex-col divide-y divide-border">
                    {lista.map(o => (
                        <li key={o.obra_id}>
                            <FilaObra o={o} partes={partes} tope={tope} abierta={abierta === o.obra_id} onToggle={() => setAbierta(abierta === o.obra_id ? null : o.obra_id)} />
                            {abierta === o.obra_id && <DetalleObra o={o} partes={partes} />}
                        </li>
                    ))}
                </ol>
            ) : <Vacio texto={finalizadas ? 'No hay obras finalizadas con estos filtros' : 'No hay obras en curso con estos filtros'} />}
        </Tarjeta>
    </>);
};

const FilaObra: React.FC<{ o: CostoObra; partes: Partes; tope: number; abierta: boolean; onToggle: () => void }> = ({ o, partes, tope, abierta, onToggle }) => {
    const [barra, texto] = tonoPresupuesto(o.pct_presupuesto ?? 0);
    return (
        <Button variant="ghost" onClick={onToggle} aria-expanded={abierta} className="group block h-auto w-full rounded-xl px-2 py-3 text-left font-normal hover:bg-muted/60 focus-visible:ring-offset-0">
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
            {/* El largo compara obras entre sí; los tramos, en qué se fue la plata. */}
            <span className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <span className="flex h-full gap-0.5" style={{ width: `${tope > 0 ? (o.total / tope) * 100 : 0}%` }}>
                    {partes.map(p => (o[p.clave] ?? 0) > 0 && o.total > 0 && (
                        <span key={p.clave} className={cn('h-full first:rounded-l-full last:rounded-r-full', p.barra)} style={{ width: `${((o[p.clave] ?? 0) / o.total) * 100}%` }} title={`${p.nombre}: ${fmtMoney(o[p.clave] ?? 0)}`} />
                    ))}
                </span>
            </span>
            <span className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-label text-muted-foreground">
                {partes.map(p => <span key={p.clave}>{p.nombre}: <span className="font-semibold tabular-nums text-foreground">{fmtMoney(o[p.clave] ?? 0)}</span></span>)}
            </span>
            {o.pct_presupuesto != null && o.presupuesto != null && (
                <span className="mt-2 block">
                    <span className="flex items-baseline justify-between gap-3 text-label">
                        <span className="text-muted-foreground">Presupuesto {fmtMoney(o.presupuesto)}</span>
                        <span className={cn('font-semibold tabular-nums', texto)}>{fmtPct(o.pct_presupuesto)} usado</span>
                    </span>
                    <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-muted"><span className={cn('block h-full rounded-full', barra)} style={{ width: `${Math.min(o.pct_presupuesto, 100)}%` }} /></span>
                </span>
            )}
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

/** Detalle al desplegar: gasto por mes (de la lista) + por cargo, arriendo por categoría e ítems (se piden a la API). */
const DetalleObra: React.FC<{ o: CostoObra; partes: Partes }> = ({ o, partes }) => {
    const { data, error } = useCarga<CostoObraDetalle>(`/analisis-trabajadores/costos/obras/${o.obra_id}`);
    const cols = ['Mes', ...partes.map(p => p.nombre), 'Total', 'Acumulado'];
    return (
        <div className="flex flex-col gap-4 px-2 pb-5 pt-1">
            <Tarjeta titulo="Gasto por mes" icono={ChartColumn} subtitulo={`Total del mes por tipo de gasto.${o.presupuesto ? ` Presupuesto: ${fmtMoney(o.presupuesto)}.` : ''}`}
                tabla={{ nombre: 'Gasto por mes', columnas: cols, filas: o.serie.map(m => [mesCorto(m.mes), ...partes.map(p => m[p.clave]), m.total, m.acumulado]), pesos: cols.map((_, i) => i).slice(1) }}>
                <SerieMeses datos={o.serie as never} apilar formato={fmtMoney} formatoEje={fmtMoneyCompacto} series={partes.map(p => ({ clave: p.clave, nombre: p.nombre, tipo: 'barra' as const, color: p.color }))} />
            </Tarjeta>
            {error ? <p className="text-sm text-muted-foreground">No se pudo cargar el detalle de esta obra.</p> : !data ? <Skeleton className="h-48 rounded-3xl" /> : (
                <Rejilla>
                    <Tarjeta titulo="Sueldos por cargo" icono={Users}
                        subtitulo={data.dias_sin_sueldo > 0 ? `${fmtNum(data.dias_sin_sueldo)} días-persona de cargos sin sueldo cargado no suman.` : 'Sueldo del cargo actual × días pagados.'}>
                        <BarrasH datos={data.por_cargo.map(c => ({ etiqueta: c.etiqueta, valor: c.monto, nota: `${fmtNum(c.dias)} días-persona${c.sin_sueldo ? ' · cargo sin sueldo' : ''}` }))}
                            formato={fmtMoney} participacion vacio="Sin días pagados en esta obra" />
                    </Tarjeta>
                    {data.arriendo_por_categoria && (
                        <Tarjeta titulo="Arriendo por categoría" icono={Layers}>
                            <BarrasH datos={data.arriendo_por_categoria.map(c => ({ etiqueta: c.etiqueta, valor: c.monto }))} formato={fmtMoney} participacion vacio="Sin arriendo registrado" />
                        </Tarjeta>
                    )}
                    {data.top_items && (
                        <Tarjeta titulo="Ítems que más han costado" icono={PackageSearch} subtitulo="Arriendo acumulado de cada ítem en esta obra.">
                            <BarrasH datos={data.top_items.map(i => ({ etiqueta: i.etiqueta, valor: i.monto, nota: `${fmtNum(i.meses)} ${i.meses === 1 ? 'mes' : 'meses'} · hoy ${fmtNum(i.cantidad_hoy)}${i.categoria ? ` · ${i.categoria}` : ''}` }))}
                                formato={fmtMoney} vacio="Sin arriendo registrado" />
                        </Tarjeta>
                    )}
                </Rejilla>
            )}
            <p className="px-1 text-label text-muted-foreground">
                Estimado: usa el cargo y el sueldo de hoy (no hay historial), sin leyes sociales ni horas extra; antes de que la obra tomara asistencia no hay sueldos.
                {o.arriendo_desde ? ` El arriendo se cuenta desde ${fechaCorta(o.arriendo_desde)}, cuando parte el registro de movimientos de Inventario.` : ''}
            </p>
        </div>
    );
};
