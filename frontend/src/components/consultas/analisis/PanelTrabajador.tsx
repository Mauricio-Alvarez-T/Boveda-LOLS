/**
 * Análisis → «Por trabajador»: todas las métricas de una persona (asistencia a fondo, historial laboral, papeles y
 * costo estimado) en el rango de meses elegido. Sin persona elegida: buscador con sugerencias + vistos recientemente.
 * Reglas: docs/reglas/rrhh-trabajadores.md § Análisis de trabajadores → Por trabajador.
 */
import React from 'react';
import {
    AlertTriangle, Briefcase, CalendarCheck, CalendarX, ChartColumn, Clock, FileCheck, FileText, Gavel, HeartPulse, History,
    IdCard, Percent, Receipt, Scale, UserSearch,
} from 'lucide-react';
import { cn } from '../../../utils/cn';
import { fmtMoney } from '../../../utils/format';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { Cargando, Skeleton } from '../../ui/Skeleton';
import {
    etiquetaCategoria, fechaCorta, fmtDuracion, fmtNum, fmtPct, nombreCompleto, tablasDe,
    type Persona, type PersonaIndexada, type Reciente, type Tabla, type TrabajadorApi,
} from './analisis';
import { BuscadorPersona } from './BuscadorPersona';
import { BarrasH, COLOR_CATEGORIA, FilaKpis, Kpi, Rejilla, SerieMeses, Tarjeta, type TablaVista } from './graficos';
import { PALETA } from './colores';

const vista = (t: Tabla | undefined, formato?: TablaVista['formato']): TablaVista | undefined =>
    (t ? { columnas: t.columnas, filas: t.filas, formato } : undefined);

/** Días entre dos 'YYYY-MM-DD' (para la duración de cada período). */
const dias = (desde: string, hasta: string) =>
    Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);

interface Props {
    id: number | null;
    datos: TrabajadorApi | undefined;
    error: string | null;
    onReintentar: () => void;
    indice: PersonaIndexada[] | null;
    recientes: Reciente[];
    onElegir: (p: Pick<Persona, 'id'> & Partial<Persona>) => void;
    onAbrirFicha?: (id: number) => void;
    hoy: string;
}

export const PanelTrabajador: React.FC<Props> = ({ id, datos, error, onReintentar, indice, recientes, onElegir, onAbrirFicha, hoy }) => {
    if (id == null) {
        return (
            <section className="rounded-3xl border border-border bg-card p-5 sm:p-8">
                <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
                    <span className={cn('flex h-14 w-14 items-center justify-center rounded-2xl shadow-sm', PALETA.verde.circulo)}>
                        <UserSearch aria-hidden className="h-7 w-7" />
                    </span>
                    <div>
                        <h2 className="text-title font-bold tracking-tight text-foreground">Métricas de un trabajador</h2>
                        <p className="mt-1.5 text-body text-muted-foreground">
                            Asistencia, historial, papeles y costo de una persona en el rango elegido. Busca por nombre o RUT
                            (sin puntos ni tildes); también desvinculados.
                        </p>
                    </div>
                    <BuscadorPersona indice={indice} onElegir={onElegir} autoFocus />
                    <Recientes recientes={recientes} onElegir={onElegir} />
                    <p className="text-sm text-muted-foreground">
                        También llegas desde los rankings de la pestaña Asistencia o con «Métricas» en la ficha del trabajador.
                    </p>
                </div>
            </section>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            <Cabecera datos={datos} indice={indice} onElegir={onElegir} onAbrirFicha={onAbrirFicha} id={id} />
            {error ? (
                <EmptyState icon={AlertTriangle} title="No se pudo cargar" description={error}
                    action={<Button variant="glass" onClick={onReintentar}>Reintentar</Button>} />
            ) : !datos ? (
                <Cargando que="las métricas del trabajador" className="flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <Skeleton key={i} className="h-36 rounded-3xl" />)}
                    </div>
                    <Skeleton className="h-72 rounded-3xl" />
                </Cargando>
            ) : (
                <Metricas d={datos} hoy={hoy} />
            )}
        </div>
    );
};

const Recientes: React.FC<{ recientes: Reciente[]; onElegir: Props['onElegir'] }> = ({ recientes, onElegir }) => {
    if (!recientes.length) return null;
    return (
        <div className="w-full text-left">
            <p className="mb-2 flex items-center gap-1.5 text-label font-semibold uppercase tracking-wider text-muted-foreground">
                <Clock aria-hidden className="h-3.5 w-3.5" /> Vistos recientemente
            </p>
            <div className="flex flex-wrap gap-2">
                {recientes.map(r => (
                    <Button key={r.id} size="sm" variant="glass" onClick={() => onElegir({ id: r.id })} title={r.detalle || undefined}
                        className="max-w-full">
                        <span className="truncate">{r.nombre}</span>
                    </Button>
                ))}
            </div>
        </div>
    );
};

const Cabecera: React.FC<{
    id: number; datos: TrabajadorApi | undefined; indice: PersonaIndexada[] | null;
    onElegir: Props['onElegir']; onAbrirFicha?: (id: number) => void;
}> = ({ id, datos, indice, onElegir, onAbrirFicha }) => {
    const t = datos?.trabajador;
    return (
        <section className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
                {t ? (<>
                    <span aria-hidden className={cn('flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-title-sm font-bold',
                        t.activo ? PALETA.verde.circulo : 'bg-muted text-muted-foreground', 'shadow-sm')}>
                        {iniciales(nombreCompleto(t))}
                    </span>
                    <div className="min-w-0">
                    <h2 className="text-title font-bold leading-tight tracking-tight text-foreground">{nombreCompleto(t)}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {[t.rut, t.cargo, t.obra, t.empresa, t.categoria ? etiquetaCategoria(t.categoria) : null].filter(Boolean).join(' · ')}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                        {t.activo
                            ? <Chip tone="success" label="Activo" />
                            : <Chip tone="neutral" label={`Desvinculado ${fechaCorta(t.fecha_desvinculacion)}${t.causal_actual ? ` · ${t.causal_actual}` : ''}`} />}
                        {t.no_recontratar && <Chip tone="danger" label="No recontratar" />}
                        {t.obra_finalizada && <Chip tone="warning" label="Obra finalizada" />}
                        {t.fecha_termino_contrato && <Chip tone="info" label={`Contrato a plazo hasta ${fechaCorta(t.fecha_termino_contrato)}`} />}
                    </div>
                    </div>
                </>) : (
                    <Skeleton className="h-14 w-64 rounded-xl" />
                )}
            </div>
            <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center lg:w-auto">
                <BuscadorPersona indice={indice} onElegir={onElegir} compacto />
                {onAbrirFicha && (
                    <Button size="sm" variant="glass" leftIcon={<IdCard className="h-4 w-4" />} onClick={() => onAbrirFicha(id)}
                        className="shrink-0">Abrir ficha</Button>
                )}
            </div>
        </section>
    );
};

const iniciales = (nombre: string) => nombre.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]?.toUpperCase() ?? '').join('');

const Metricas: React.FC<{ d: TrabajadorApi; hoy: string }> = ({ d, hoy }) => {
    const t = tablasDe('trabajador', d);
    const a = d.asistencia;
    const h = d.historial;
    const p = d.papeles;
    const fi = p.ficha_incompleta;
    const faltaFicha = [fi.contrato && 'datos del contrato', fi.pago && 'datos de pago', fi.tallas && 'tallas'].filter(Boolean) as string[];
    const comparacion = [
        { etiqueta: 'Este trabajador', valor: a.ausentismo ?? 0 },
        ...(a.ausentismo_obra != null ? [{ etiqueta: `Su obra${d.trabajador.obra ? ` (${d.trabajador.obra})` : ''}`, valor: a.ausentismo_obra }] : []),
        ...(a.ausentismo_cargo != null ? [{ etiqueta: `Su cargo${d.trabajador.cargo ? ` (${d.trabajador.cargo})` : ''}`, valor: a.ausentismo_cargo }] : []),
    ];
    const porcentaje = (v: unknown, c: number, cols: number[]) => (cols.includes(c) ? fmtPct(v as number | null) : typeof v === 'number' ? fmtNum(v) : String(v ?? '—'));

    return (<>
        <p className="px-1 text-sm text-muted-foreground">
            Asistencia de lunes a viernes con la fila vigente, como el resto del Análisis: puede diferir de la ficha, que cuenta todos los días.
        </p>
        <FilaKpis>
            <Kpi label="Ausentismo" color="azul" icono={Percent} tendencia={a.serie.map(m => m.ausentismo ?? 0)} texto={fmtPct(a.ausentismo)}
                detalle={`${fmtNum(a.ausencias)} de ${fmtNum(a.registros)} días · su obra ${fmtPct(a.ausentismo_obra)} · su cargo ${fmtPct(a.ausentismo_cargo)}`} />
            <Kpi label="Faltas" icono={CalendarX} tendencia={a.serie.map(m => m.faltas)} n={a.faltas} tono="aviso"
                detalle={a.racha_faltas
                    ? `Racha más larga: ${a.racha_faltas.dias} ${a.racha_faltas.dias === 1 ? 'día' : 'días'} · última ${fechaCorta(a.ultima_falta)}`
                    : 'Sin faltas en el rango'} />
            <Kpi label="Licencias" color="rosa" icono={HeartPulse} n={a.licencias} detalle={`${fmtNum(a.vacaciones)} días de vacaciones · ${fmtNum(a.otras)} otras ausencias`} />
            <Kpi label="Antigüedad" color="violeta" icono={Briefcase} texto={fmtDuracion(h.antiguedad_actual_dias)}
                detalle={`Total ${fmtDuracion(h.antiguedad_total_dias)}${h.reingresos ? ` · ${h.reingresos} ${h.reingresos === 1 ? 'reingreso' : 'reingresos'}` : ''}`} />
            <Kpi label="Documentos obligatorios" color="verde" icono={FileCheck} texto={`${fmtNum(p.obligatorios_cargados)} de ${fmtNum(p.obligatorios)}`}
                detalle={`${fmtNum(p.vencidos)} vencidos · ${fmtNum(p.por_vencer)} vencen en ${p.dias_por_vencer} días`} />
            <Kpi label="Amonestaciones" icono={Gavel} n={p.amonestaciones} tono="aviso" detalle={`${fmtNum(p.amonestaciones_rango)} en el rango`} />
            {a.horas_extra != null && <Kpi label="Horas extra" color="violeta" icono={Clock} tendencia={a.serie.map(m => m.horas_extra ?? 0)} texto={fmtNum(a.horas_extra)} detalle="Suma del rango" />}
            {d.costo && (
                <Kpi label="Costo mensual estimado" color="cian" icono={Receipt} texto={d.costo.sin_dato ? '—' : fmtMoney(d.costo.total_mensual)}
                    detalle={d.costo.sin_dato ? 'Su cargo no tiene sueldo en Configuración' : 'Sueldo del cargo: base + colación + movilización'} />
            )}
        </FilaKpis>

        {faltaFicha.length > 0 && (
            <div className="flex items-start gap-3 rounded-3xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-foreground">
                <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <p>A la ficha le faltan {faltaFicha.join(', ')}.</p>
            </div>
        )}

        <Tarjeta titulo="Ausencias por mes" color="azul" icono={ChartColumn} subtitulo="Días de lunes a viernes sin asistir, por motivo."
            tabla={vista(t[1], (v, c) => porcentaje(v, c, [6]))}>
            <SerieMeses datos={a.serie as never} apilar series={[
                { clave: 'faltas', nombre: 'Faltas', tipo: 'barra', color: COLOR_CATEGORIA[0] },
                { clave: 'licencias', nombre: 'Licencias', tipo: 'barra', color: COLOR_CATEGORIA[1] },
                { clave: 'vacaciones', nombre: 'Vacaciones', tipo: 'barra', color: COLOR_CATEGORIA[2] },
                { clave: 'otras', nombre: 'Otras', tipo: 'barra', color: COLOR_CATEGORIA[3] },
            ]} />
        </Tarjeta>

        <Rejilla>
            <Tarjeta titulo="Faltas por día de la semana" color="ambar" icono={CalendarCheck} subtitulo="Si se juntan en lunes o viernes, es un patrón."
                tabla={vista(t[2])}>
                <BarrasH datos={a.faltas_por_dia.map(x => ({ etiqueta: x.etiqueta, valor: x.n }))} participacion vacio="Sin faltas en el rango" />
            </Tarjeta>
            <Tarjeta titulo="Ausentismo comparado" color="azul" icono={Scale} subtitulo="Mismo rango, mismas reglas.">
                <BarrasH datos={comparacion} formato={n => fmtPct(n)} />
            </Tarjeta>
        </Rejilla>

        {/* Sin horas extra en el rango el gráfico sería un eje vacío: basta el KPI en 0. */}
        {a.horas_extra != null && a.horas_extra > 0 && (
            <Tarjeta titulo="Horas extra por mes" color="violeta" icono={Clock}>
                <SerieMeses datos={a.serie as never} series={[{ clave: 'horas_extra', nombre: 'Horas extra', tipo: 'barra', color: PALETA.violeta.css }]} alto={200} />
            </Tarjeta>
        )}

        <Rejilla>
            <Tarjeta titulo="Historial laboral" color="verde" icono={History} subtitulo={`${fmtNum(h.salidas)} ${h.salidas === 1 ? 'salida registrada' : 'salidas registradas'}.`}
                tabla={vista(t[3])}>
                <ol className="relative flex flex-col gap-3 border-l-2 border-border pl-4">
                    {[...h.periodos].reverse().map((pe, i) => (
                        <li key={`${pe.desde}-${i}`} className="relative">
                            <span aria-hidden className={cn('absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-card',
                                pe.hasta ? 'bg-muted-foreground' : 'bg-brand-primary')} />
                            <p className="text-ui font-semibold text-foreground">
                                {fechaCorta(pe.desde)} → {pe.hasta ? fechaCorta(pe.hasta) : 'en curso'}
                                {pe.desde && <span className="ml-2 text-sm font-normal text-muted-foreground">{fmtDuracion(dias(pe.desde, pe.hasta ?? hoy))}</span>}
                            </p>
                            <p className="text-sm text-muted-foreground">{[pe.cargo, pe.obra, pe.empresa].filter(Boolean).join(' · ') || 'Sin datos de obra/cargo'}</p>
                            {(pe.causal || pe.volvio || pe.no_recontratar) && (
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                    {pe.causal && <Chip label={pe.causal} />}
                                    {pe.volvio && <Chip tone="info" label="Volvió" />}
                                    {pe.no_recontratar && <Chip tone="danger" label="No recontratar" />}
                                </div>
                            )}
                        </li>
                    ))}
                </ol>
            </Tarjeta>
            <Tarjeta titulo="Documentos emitidos por Bóveda" color="cian" icono={FileText} subtitulo="Contratos, amonestaciones, finiquitos, cartas y otros." tabla={vista(t[4])}>
                {p.emitidos.length ? (
                    <ul className="divide-y divide-border">
                        {p.emitidos.map(e => (
                            <li key={`${e.codigo}-${e.nombre}`} className="flex items-center justify-between gap-3 py-2">
                                <span className="min-w-0">
                                    <span className="block truncate text-ui text-foreground">{e.nombre}</span>
                                    <span className="block text-sm text-muted-foreground">
                                        {fmtNum(e.firmados)} firmados · último {fechaCorta(e.ultimo)}{e.en_rango ? ` · ${fmtNum(e.en_rango)} en el rango` : ''}
                                    </span>
                                </span>
                                <span className="shrink-0 text-ui font-semibold tabular-nums">{fmtNum(e.total)}</span>
                            </li>
                        ))}
                    </ul>
                ) : <p className="py-8 text-center text-sm text-muted-foreground">Bóveda no ha emitido documentos para esta persona</p>}
            </Tarjeta>
        </Rejilla>
    </>);
};
