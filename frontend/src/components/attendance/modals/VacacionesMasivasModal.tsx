import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, Search, TreePalm } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '../../ui/Modal';
import { Button } from '../../ui/Button';
import { EmpresaBadge } from '../ui/EmpresaBadge';
import { cn } from '../../../utils/cn';
import { conDuracion } from '../../../utils/avisos';
import { fmtFechaBarras } from '../../../utils/fechas';
import { useFormDirtyProtection } from '../../../hooks/useFormDirtyProtection';
import api from '../../../services/api';
import type { Trabajador } from '../../../types/entities';
import { enTandas, notasDe, type OmitidoVacaciones, type RevisionVacaciones } from '../vacacionesMasivas';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    /** Los de la lista en pantalla (la obra elegida, o todas). */
    trabajadores: Trabajador[];
    /** Día que se está mirando: propone la fecha de inicio. */
    fecha: string;
    /** null = todas las obras. */
    obraNombre: string | null;
    onSuccess: () => void;
}

const RUTA = '/asistencias/periodos/vacaciones-masivas';
const CLASE_FECHA = 'h-11 w-full rounded-control border border-border bg-card px-3 text-sm font-semibold text-foreground outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20';
const mensajeDe = (e: unknown, porDefecto: string) =>
    (e as { response?: { data?: { error?: string } } })?.response?.data?.error || porDefecto;
const nombreDe = (t: Trabajador) => [t.apellido_paterno, t.apellido_materno, t.nombres].filter(Boolean).join(' ');
const cuantos = (n: number) => (n === 1 ? '1 trabajador' : `${n} trabajadores`);

/**
 * Las mismas vacaciones a varios trabajadores (pedido de Daphne, 2026-12-23). Se eligen las fechas una vez y se marca a la
 * gente. La selección parte VACÍA, como en la goma de borrar; «Seleccionar todos» cubre la obra completa en un clic.
 * Quien ya tiene un período en esas fechas sale bloqueado con el motivo: aquí nunca se reemplaza uno (se corrige en su
 * calendario). El servidor lo vuelve a revisar al guardar.
 */
export const VacacionesMasivasModal: React.FC<Props> = (props) => (
    // El contenido se monta al abrir: cada vez parte limpio, sin efectos de reinicio.
    props.isOpen ? <Contenido {...props} /> : null
);

const Contenido: React.FC<Props> = ({ isOpen, onClose, trabajadores, fecha, obraNombre, onSuccess }) => {
    const [desde, setDesde] = useState(fecha);
    const [hasta, setHasta] = useState('');
    const [query, setQuery] = useState('');
    const [marcados, setMarcados] = useState<Set<number>>(new Set());
    const [revision, setRevision] = useState<{ clave: string; filas: Map<number, RevisionVacaciones> } | null>(null);
    const [error, setError] = useState<{ clave: string; texto: string } | null>(null);
    const [omitidos, setOmitidos] = useState<OmitidoVacaciones[]>([]);
    const [guardando, setGuardando] = useState<{ hechos: number; total: number } | null>(null);

    const rangoValido = !!desde && !!hasta && hasta >= desde;
    const [intento, setIntento] = useState(0);
    const clave = rangoValido ? `${desde}|${hasta}|${intento}` : null;

    // La respuesta se guarda con su clave: al cambiar las fechas, la vieja deja de valer sola. La lista se congela al abrir.
    const [lista] = useState(trabajadores);
    useEffect(() => {
        if (!clave) return;
        let vivo = true;
        const t = setTimeout(() => {
            api.post<{ data: RevisionVacaciones[] }>(`${RUTA}/revisar`, {
                trabajador_ids: lista.map(x => x.id), fecha_inicio: desde, fecha_fin: hasta,
            })
                .then(res => { if (vivo) setRevision({ clave, filas: new Map(res.data.data.map(r => [r.trabajador_id, r])) }); })
                .catch(e => { if (vivo) setError({ clave, texto: mensajeDe(e, 'No se pudo revisar a los trabajadores') }); });
        }, 300);
        return () => { vivo = false; clearTimeout(t); };
    }, [clave, lista, desde, hasta]);

    const filas = revision && revision.clave === clave ? revision.filas : null;
    const fallo = error && error.clave === clave ? error.texto : null;
    const bloqueado = useCallback((id: number) => !!filas && (!filas.has(id) || !!filas.get(id)?.bloqueo), [filas]);

    const visibles = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return lista;
        return lista.filter(t => `${nombreDe(t)} ${t.nombres} ${t.apellido_paterno} ${t.rut} ${t.cargo_nombre ?? ''} ${t.empresa_nombre ?? ''} ${t.obra_nombre ?? ''}`.toLowerCase().includes(q));
    }, [lista, query]);
    const elegibles = visibles.filter(t => !bloqueado(t.id));
    const seleccion = lista.filter(t => marcados.has(t.id) && !bloqueado(t.id)).map(t => t.id);
    const todos = elegibles.length > 0 && elegibles.every(t => marcados.has(t.id));
    const habiles = filas ? Math.max(0, ...[...filas.values()].map(f => f.habiles)) : null;
    const corridos = rangoValido ? Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000) + 1 : 0;

    useFormDirtyProtection(marcados.size > 0 || !!hasta);

    const alternar = (id: number) => setMarcados(prev => {
        const s = new Set(prev);
        if (s.has(id)) s.delete(id); else s.add(id);
        return s;
    });
    const alternarTodos = () => setMarcados(prev => {
        const s = new Set(prev);
        elegibles.forEach(t => { if (todos) s.delete(t.id); else s.add(t.id); });
        return s;
    });

    const guardar = async () => {
        if (!filas || !seleccion.length || guardando) return;
        const ids = [...seleccion];
        let creados = 0;
        const fuera: OmitidoVacaciones[] = [];
        setOmitidos([]);
        setGuardando({ hechos: 0, total: ids.length });
        let corte: string | null = null;
        for (const tanda of enTandas(ids)) {
            try {
                const res = await api.post<{ data: { creados: unknown[]; omitidos: OmitidoVacaciones[] } }>(RUTA, {
                    trabajador_ids: tanda, fecha_inicio: desde, fecha_fin: hasta,
                });
                creados += res.data.data.creados.length;
                fuera.push(...res.data.data.omitidos);
                setGuardando(g => g && { ...g, hechos: g.hechos + tanda.length });
            } catch (e) {
                corte = mensajeDe(e, 'Se cortó la conexión');
                break;
            }
        }
        setGuardando(null);
        if (creados > 0 || corte) onSuccess();
        if (creados > 0) {
            toast.success(`Vacaciones del ${fmtFechaBarras(desde)} al ${fmtFechaBarras(hasta)} para ${cuantos(creados)}`, { ...conDuracion(6000) });
        }
        if (!corte && fuera.length === 0) { onClose(); return; }
        // Quedó gente afuera: la ventana sigue abierta y se vuelve a revisar (a quien ya se le puso sale con su período).
        if (corte) toast.error(`${corte}. Revisa la lista: quienes ya quedaron con vacaciones salen bloqueados; guarda de nuevo para los demás.`, { ...conDuracion(9000) });
        setOmitidos(fuera);
        setIntento(i => i + 1);
    };

    const revisando = !!clave && !filas && !fallo;

    return (
        <Modal
            isOpen={isOpen}
            onClose={() => { if (!guardando) onClose(); }}
            size="lg"
            movil="pagina"
            icon={TreePalm}
            title="Vacaciones a varios trabajadores"
            description={obraNombre ?? 'Todas las obras'}
            footer={
                <div className="flex w-full flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
                        {guardando ? `Guardando ${guardando.hechos} de ${guardando.total}…`
                            : rangoValido ? <><b className="text-foreground">{seleccion.length}</b> de {lista.length} marcados</>
                                : 'Elige las fechas para continuar'}
                    </p>
                    <div className="flex items-center gap-2">
                        <Button variant="ghost" onClick={onClose} disabled={!!guardando}>Cancelar</Button>
                        <Button onClick={() => { void guardar(); }} disabled={!filas || !seleccion.length || !!guardando}
                            leftIcon={guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <TreePalm className="h-4 w-4" />}>
                            {seleccion.length && filas ? `Poner vacaciones a ${seleccion.length}` : 'Poner vacaciones'}
                        </Button>
                    </div>
                </div>
            }
        >
            <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1.5">
                        <span className="block text-sm font-semibold text-foreground">Primer día</span>
                        <input type="date" value={desde} max={hasta || undefined} disabled={!!guardando} onChange={e => setDesde(e.target.value)} className={CLASE_FECHA} />
                    </label>
                    <label className="block space-y-1.5">
                        <span className="block text-sm font-semibold text-foreground">Último día</span>
                        <input type="date" value={hasta} min={desde || undefined} disabled={!!guardando} onChange={e => setHasta(e.target.value)} className={CLASE_FECHA} />
                    </label>
                </div>
                <p className={cn('text-sm', desde && hasta && !rangoValido ? 'text-destructive' : 'text-muted-foreground')} aria-live="polite">
                    {desde && hasta && !rangoValido ? 'El último día no puede ser anterior al primero.'
                        : !rangoValido ? 'Se ponen las mismas fechas a todos los que marques.'
                            : <>{corridos === 1 ? '1 día corrido' : `${corridos} días corridos`}{habiles !== null && <> · descuenta <b className="text-foreground">{habiles === 1 ? '1 día hábil' : `${habiles} días hábiles`}</b> a cada uno</>}</>}
                </p>

                {fallo && (
                    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2">
                        <p className="min-w-0 flex-1 text-sm text-foreground">{fallo}</p>
                        <Button variant="secondary" size="sm" onClick={() => setIntento(i => i + 1)}>Reintentar</Button>
                    </div>
                )}
                {omitidos.length > 0 && (
                    <div role="alert" className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                        <div className="min-w-0 text-sm text-foreground">
                            <p className="font-semibold">{omitidos.length === 1 ? 'Uno quedó sin vacaciones:' : `${omitidos.length} quedaron sin vacaciones:`}</p>
                            <ul>{omitidos.map(o => <li key={o.trabajador_id}>{o.nombre}: {o.motivo}</li>)}</ul>
                        </div>
                    </div>
                )}

                <div className="flex items-center gap-2">
                    <div className="relative min-w-0 flex-1">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <input type="text" value={query} onChange={e => setQuery(e.target.value)} aria-label="Buscar trabajador"
                            placeholder={obraNombre ? 'Buscar nombre, RUT o cargo…' : 'Buscar nombre, RUT, cargo u obra…'}
                            className="h-10 w-full rounded-control border border-border bg-card pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-brand-primary/20" />
                    </div>
                    <Button variant="secondary" size="sm" onClick={alternarTodos} disabled={!elegibles.length || !!guardando} className="h-10 shrink-0">
                        {todos ? 'Quitar todos' : `Seleccionar todos (${elegibles.length})`}
                    </Button>
                </div>

                <div aria-busy={revisando} className="divide-y divide-border/60 overflow-y-auto rounded-xl border border-border md:max-h-[42vh]">
                    {visibles.map(t => {
                        const r = filas?.get(t.id);
                        const bloqueo = filas ? (r ? r.bloqueo : 'Ya no está en Bóveda') : null;
                        return (
                            <label key={t.id} className={cn('flex min-h-14 select-none items-center gap-3 px-3 py-2 transition-colors',
                                bloqueo ? 'cursor-not-allowed bg-muted/50' : marcados.has(t.id) ? 'cursor-pointer bg-brand-primary/5' : 'cursor-pointer hover:bg-muted/50')}>
                                <input type="checkbox" checked={marcados.has(t.id) && !bloqueo} disabled={!!bloqueo || !!guardando} onChange={() => alternar(t.id)}
                                    className="h-5 w-5 shrink-0 accent-brand-primary" />
                                <span className="min-w-0 flex-1 md:flex md:items-center md:gap-4">
                                    <span className="block min-w-0 md:flex-1">
                                        <span className={cn('block text-sm font-semibold md:truncate', bloqueo ? 'text-muted-foreground' : 'text-foreground')}>{nombreDe(t)}</span>
                                        <span className="flex items-center gap-1.5 text-caption text-muted-foreground">
                                            <EmpresaBadge empresaNombre={t.empresa_nombre} />
                                            <span className="truncate">{[t.rut, t.cargo_nombre, obraNombre ? null : t.obra_nombre].filter(Boolean).join(' · ')}</span>
                                        </span>
                                    </span>
                                    <span className="block text-caption md:max-w-[45%] md:text-right">
                                        {bloqueo ? <span className="text-muted-foreground">{bloqueo}</span>
                                            : r && notasDe(r).map(n => (
                                                <span key={n.texto} className={cn('block', n.tono === 'aviso' ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-muted-foreground')}>{n.texto}</span>
                                            ))}
                                    </span>
                                </span>
                            </label>
                        );
                    })}
                    {visibles.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Nadie coincide con «{query}»</p>}
                </div>
            </div>
        </Modal>
    );
};
