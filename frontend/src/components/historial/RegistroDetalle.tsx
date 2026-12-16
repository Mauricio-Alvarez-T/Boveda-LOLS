/**
 * Detalle de un registro del Historial: la ficha (qué · sobre qué · quién · cuándo), lo propio de cada tipo
 * (cambios campo a campo, lista de asistencia o campos) y las referencias técnicas al pie.
 * Se movió desde settings/ActivityLogsPanel.tsx al pasar el Historial a su sección propia (2026-12-16).
 */
import React, { useState } from 'react';
import { History, User, Clock, Building2, Users, ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn';
import { normalizeLogDetail, getLabel, getModuloLabel, type BulkAsistenciaTrabajador } from '../../utils/logNormalizer';
import {
    describirAccion, resumenRegistro, camposDetalle, fechaHoraCompleta, etiquetaTipoEntidad, equipoLegible, CLASES_TONO,
    type AccionVisible, type Campo,
} from '../../utils/historialRegistro';
import type { LogHistorial } from './tipos';

/* eslint-disable @typescript-eslint/no-explicit-any -- los visores reciben el JSON libre de `detalle` (cada service guarda su forma) */

const CompactDiffViewer: React.FC<{ cambios: Record<string, { de: any, a: any }>, trabajador?: string, fecha?: string, responsable?: string }> = ({ cambios, trabajador, fecha, responsable }) => {
    const keys = Object.keys(cambios);
    if (keys.length === 0) return (
        <div className="flex flex-col items-center justify-center p-8 text-center bg-background rounded-2xl border border-dashed border-border">
            <History className="h-8 w-8 text-muted-foreground mb-2 opacity-50" />
            <p className="text-sm text-muted-foreground font-medium italic">Sin cambios detectados en este registro</p>
        </div>
    );

    return (
        <div className="space-y-6">
            <div className="bg-card p-4 rounded-2xl border border-border shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="h-10 w-10 bg-brand-primary/5 rounded-full flex items-center justify-center">
                        <History className="h-5 w-5 text-brand-primary" />
                    </div>
                    <div>
                        <h4 className="text-sm font-bold text-brand-dark uppercase tracking-tight">Detalle de Cambios</h4>
                        <p className="text-xs text-muted-foreground font-medium">Comparativa de valores modificados</p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    {responsable && (
                        <div className="flex items-center gap-2 bg-brand-primary/5 px-3 py-1.5 rounded-full border border-brand-primary/10">
                            <span className="text-caption font-bold text-brand-primary uppercase tracking-tighter">Hecho por:</span>
                            <span className="text-xs font-bold text-brand-dark">{responsable}</span>
                        </div>
                    )}
                    {trabajador && (
                        <div className="flex items-center gap-2 bg-background px-3 py-1.5 rounded-full border border-border/50">
                            <User className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="text-xs font-semibold text-brand-dark">{trabajador}</span>
                        </div>
                    )}
                    {fecha && (
                        <div className="flex items-center gap-2 bg-background px-3 py-1.5 rounded-full border border-border/50">
                            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="text-xs font-semibold text-brand-dark">{fecha}</span>
                        </div>
                    )}
                </div>
            </div>

            <div className="space-y-3">
                {keys.map(key => (
                    <div key={key} className="bg-card rounded-2xl border border-border overflow-hidden">
                        <div className="px-5 py-3 bg-background border-b border-border flex items-center justify-between">
                            <span className="text-xs font-black text-brand-dark uppercase tracking-widest opacity-80">{getLabel(key)}</span>
                            <div className="h-2 w-2 rounded-full bg-brand-primary opacity-50" />
                        </div>
                        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="flex flex-col gap-2">
                                <div className="flex items-center gap-2 mb-0.5">
                                    <div className="h-2 w-2 rounded-full bg-destructive opacity-40" />
                                    <span className="text-caption font-black text-brand-dark uppercase tracking-widest">Valor Anterior</span>
                                </div>
                                <div className="bg-destructive/5 p-4 rounded-xl border border-destructive/10 min-h-[56px] flex items-center">
                                    <span className="text-base text-destructive font-medium line-through decoration-destructive/30 underline-offset-4 decoration-2">
                                        {cambios[key].de ?? '—'}
                                    </span>
                                </div>
                            </div>
                            <div className="flex flex-col gap-2">
                                <div className="flex items-center gap-2 mb-0.5">
                                    <div className="h-2 w-2 rounded-full bg-brand-accent opacity-40" />
                                    <span className="text-caption font-black text-brand-dark uppercase tracking-widest">Valor Actualizado</span>
                                </div>
                                <div className="bg-brand-accent/5 p-4 rounded-xl border border-brand-accent/10 min-h-[56px] flex items-center">
                                    <span className="text-base text-brand-dark font-bold">
                                        {cambios[key].a ?? '—'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

const LegacyDiffViewer: React.FC<{ antes: any, nuevo: any, responsable?: string }> = ({ antes, nuevo, responsable }) => {
    const ignoredKeys = new Set(['id', 'created_at', 'updated_at', 'usuario_id', 'password', 'password_hash']);
    const allKeys = Array.from(new Set([...Object.keys(antes || {}), ...Object.keys(nuevo || {})]));
    const normalize = (v: any) => (v === null || v === undefined || v === '') ? null : v;
    const changedKeys = allKeys.filter(k => {
        if (ignoredKeys.has(k)) return false;
        return JSON.stringify(normalize(antes?.[k])) !== JSON.stringify(normalize(nuevo?.[k]));
    });

    if (changedKeys.length === 0) return <p className="text-sm font-medium text-muted-foreground italic">Sin cambios detectados</p>;

    const cambios: Record<string, { de: any, a: any }> = {};
    for (const k of changedKeys) {
        cambios[k] = { de: antes?.[k] ?? null, a: nuevo?.[k] ?? null };
    }
    return <CompactDiffViewer cambios={cambios} responsable={responsable} />;
};

/* ─────────────── Ficha del registro: cabecera única para TODOS los detalles ─────────────── */

/**
 * Responde de un vistazo QUÉ pasó (badge con el verbo real), SOBRE QUÉ (entidad), QUIÉN y CUÁNDO.
 * Antes cada visor armaba su propia cabecera («Datos del registro», «Hecho por», «Tomada por»), la
 * fecha no aparecía y una descarga se veía como «Editó».
 */
const CabeceraRegistro: React.FC<{ log: LogHistorial; accion: AccionVisible; resumen: string }> = ({ log, accion, resumen }) => {
    const modulo = getModuloLabel(log.modulo);
    const titulo = log.entidad_label || modulo;
    const tipo = log.entidad_label ? etiquetaTipoEntidad(log.entidad_tipo) : '';
    const subtitulo = [tipo, modulo].filter((s, i, arr) => s && arr.indexOf(s) === i).join(' · ');
    return (
        <div className="bg-card rounded-2xl border border-border p-4 sm:p-5 space-y-3">
            <div className="flex items-start gap-3">
                <span className={cn('text-micro font-bold px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0 mt-1', CLASES_TONO[accion.tono])}>
                    {accion.etiqueta}
                </span>
                <div className="min-w-0">
                    <p className="text-base font-bold text-brand-dark break-words">{titulo}</p>
                    {subtitulo && subtitulo !== titulo && <p className="text-xs text-muted-foreground">{subtitulo}</p>}
                </div>
            </div>
            {resumen && <p className="text-sm text-brand-dark break-words">{resumen}</p>}
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-border">
                <div className="flex items-start gap-2 min-w-0">
                    <User className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                    <div className="min-w-0">
                        <dt className="text-caption font-bold uppercase tracking-wider text-muted-foreground">Quién</dt>
                        <dd className="text-sm font-semibold text-brand-dark break-words">
                            {log.usuario_nombre || 'Sistema'} <span className="font-normal text-muted-foreground">· {accion.verbo.toLowerCase()}</span>
                        </dd>
                    </div>
                </div>
                <div className="flex items-start gap-2 min-w-0">
                    <Clock className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                    <div className="min-w-0">
                        <dt className="text-caption font-bold uppercase tracking-wider text-muted-foreground">Cuándo</dt>
                        <dd className="text-sm font-semibold text-brand-dark first-letter:uppercase">{fechaHoraCompleta(log.created_at)}</dd>
                    </div>
                </div>
            </dl>
        </div>
    );
};

/** Campos legibles del registro. Con número impar, el último ocupa el ancho completo (antes quedaba una celda vacía). */
const CamposRegistro: React.FC<{ campos: Campo[] }> = ({ campos }) => (
    // Líneas divisorias con gap-px sobre fondo de borde: sin cálculo de bordes por celda.
    <div className="rounded-2xl border border-border overflow-hidden">
        <dl className="grid grid-cols-1 md:grid-cols-2 gap-px bg-border">
            {campos.map((c, i) => (
                <div key={c.clave} className={cn(
                    'bg-card p-4 flex flex-col gap-1',
                    campos.length % 2 === 1 && i === campos.length - 1 && 'md:col-span-2',
                )}>
                    <dt className="text-caption font-bold text-muted-foreground uppercase tracking-wider">{c.etiqueta}</dt>
                    <dd className="text-sm text-brand-dark font-semibold break-words">{c.valor}</dd>
                </div>
            ))}
        </dl>
    </div>
);

/** Pie técnico en gris: n° de registro, ids internos, IP y equipo. Sirve para soporte; no compite con lo de arriba. */
const PieRegistro: React.FC<{ log: LogHistorial; referencias: Campo[] }> = ({ log, referencias }) => {
    const partes = [
        `Registro N° ${log.id}`,
        log.item_id ? `ID ${log.item_id}` : null,
        ...referencias.map(r => `${r.etiqueta} ${r.valor}`),
        log.ip ? `IP ${log.ip}` : null,
        equipoLegible(log.user_agent) || null,
    ].filter(Boolean) as string[];
    return (
        <p className="text-caption text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 px-1" title={log.user_agent || undefined}>
            {partes.map(p => <span key={p}>{p}</span>)}
        </p>
    );
};

interface BulkAsistenciaPayload {
    type: 'bulk_asistencia';
    obra_id: number | null;
    obra_nombre: string;
    fecha_asistencia: string;
    total: number;
    creados: number;
    actualizados: number;
    trabajadores: BulkAsistenciaTrabajador[];
    resumen?: string;
}

const formatFechaAsistencia = (raw: string): string => {
    if (!raw) return '';
    const parts = raw.split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : raw;
};

const BulkAsistenciaViewer: React.FC<{ data: BulkAsistenciaPayload; responsable?: string }> = ({ data, responsable }) => {
    const [expanded, setExpanded] = useState<Record<number, boolean>>({});
    const toggle = (i: number) => setExpanded(p => ({ ...p, [i]: !p[i] }));

    return (
        <div className="space-y-5">
            <div className="bg-card p-4 rounded-2xl border border-border shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="h-10 w-10 bg-brand-primary/5 rounded-full flex items-center justify-center">
                        <Building2 className="h-5 w-5 text-brand-primary" />
                    </div>
                    <div>
                        <h4 className="text-sm font-bold text-brand-dark uppercase tracking-tight">{data.obra_nombre}</h4>
                        <p className="text-xs text-muted-foreground font-medium">Toma de asistencia • {formatFechaAsistencia(data.fecha_asistencia)}</p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {responsable && (
                        <div className="flex items-center gap-2 bg-brand-primary/5 px-3 py-1.5 rounded-full border border-brand-primary/10">
                            <span className="text-caption font-bold text-brand-primary uppercase tracking-tighter">Tomada por:</span>
                            <span className="text-xs font-bold text-brand-dark">{responsable}</span>
                        </div>
                    )}
                    <div className="flex items-center gap-2 bg-background px-3 py-1.5 rounded-full border border-border/50">
                        <Users className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="text-xs font-semibold text-brand-dark">{data.total} trabajadores</span>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div className="bg-brand-accent/5 border border-brand-accent/15 rounded-2xl p-3 flex items-center justify-between">
                    <span className="text-caption font-black text-brand-dark uppercase tracking-widest">Registrados</span>
                    <span className="text-xl font-black text-brand-accent tabular-nums">{data.creados}</span>
                </div>
                <div className="bg-warning/5 border border-warning/15 rounded-2xl p-3 flex items-center justify-between">
                    <span className="text-caption font-black text-brand-dark uppercase tracking-widest">Modificados</span>
                    <span className="text-xl font-black text-warning tabular-nums">{data.actualizados}</span>
                </div>
            </div>

            <div className="bg-card rounded-2xl border border-border overflow-hidden">
                <div className="px-4 py-2.5 bg-brand-primary border-b border-border">
                    <span className="text-label font-black text-white uppercase tracking-widest opacity-80">Trabajadores</span>
                </div>
                <div className="max-h-[420px] overflow-y-auto divide-y divide-border/50">
                    {data.trabajadores.map((t, i) => {
                        const hasCambios = t.cambios && Object.keys(t.cambios).length > 0;
                        const isOpen = !!expanded[i];
                        return (
                            <div key={i} className="px-4 py-2.5">
                                <div className={cn("flex items-center justify-between gap-3", hasCambios && "cursor-pointer")} onClick={() => hasCambios && toggle(i)}>
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className={cn(
                                            "text-micro font-black px-1.5 py-0.5 rounded",
                                            t.accion === 'CREATE' ? "bg-brand-accent/10 text-brand-accent" : "bg-warning/10 text-warning"
                                        )}>
                                            {t.accion === 'CREATE' ? 'NUEVO' : 'EDITADO'}
                                        </span>
                                        <span className="text-xs font-semibold text-brand-dark truncate">{t.nombre}</span>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {t.estado && (
                                            <span className="text-caption font-bold bg-background border border-border/50 px-2 py-0.5 rounded-full text-brand-dark">{t.estado}</span>
                                        )}
                                        {hasCambios && (
                                            <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
                                        )}
                                    </div>
                                </div>
                                {hasCambios && isOpen && (
                                    <div className="mt-2 ml-4 space-y-1">
                                        {Object.entries(t.cambios!).map(([campo, val]) => (
                                            <div key={campo} className="flex items-center gap-2 text-caption">
                                                <span className="font-black uppercase tracking-wider text-muted-foreground">{campo}:</span>
                                                <span className="text-destructive line-through decoration-destructive/30">{val.de ?? '—'}</span>
                                                <span className="text-muted-foreground">→</span>
                                                <span className="text-brand-dark font-bold">{val.a ?? '—'}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

/**
 * Detalle de un registro (panel lateral o ventana): siempre la misma cabecera (qué · sobre qué · quién · cuándo), después el
 * contenido propio del tipo (cambios campo a campo, lista de asistencia o campos) y al pie las
 * referencias técnicas. Quién lo hizo va solo en la cabecera (antes cada visor lo repetía).
 */
export const DetalleRegistro: React.FC<{ log: LogHistorial }> = ({ log }) => {
    const parsed = normalizeLogDetail(log.detalle);
    const obj = parsed && typeof parsed === 'object' ? (parsed as any) : null;
    const accion = describirAccion(log, parsed);
    const { principales, referencias } = camposDetalle(obj);

    let resumen = resumenRegistro(log, parsed);
    let cuerpo: React.ReactNode = null;
    if (obj?.type === 'bulk_asistencia') {
        cuerpo = <BulkAsistenciaViewer data={obj as BulkAsistenciaPayload} />;
    } else if (obj?.type === 'compact' || obj?.type === 'diff') {
        // El resumen de un diff repite los cambios que se listan abajo: en la cabecera, solo qué campos.
        const keys = Object.keys(obj.type === 'compact' ? (obj.cambios || {}) : { ...obj.antes, ...obj.nuevo });
        resumen = keys.length ? `Cambió: ${keys.slice(0, 4).map(getLabel).join(', ')}${keys.length > 4 ? ` y ${keys.length - 4} más` : ''}` : resumen;
        cuerpo = obj.type === 'compact'
            ? <CompactDiffViewer cambios={obj.cambios || {}} trabajador={obj.trabajador} fecha={obj.fecha} />
            : <LegacyDiffViewer antes={obj.antes} nuevo={obj.nuevo} />;
    } else if (principales.length > 0) {
        cuerpo = <CamposRegistro campos={principales} />;
        // Sin resumen guardado, el de la fila se arma con estos mismos campos: no repetirlo arriba.
        if (!(typeof obj?.resumen === 'string' && obj.resumen.trim())) resumen = '';
    }

    return (
        <div className="space-y-4">
            <CabeceraRegistro log={log} accion={accion} resumen={resumen} />
            {cuerpo}
            <PieRegistro log={log} referencias={referencias} />
        </div>
    );
};
