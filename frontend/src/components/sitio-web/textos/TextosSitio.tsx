import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, DownloadCloud, FileText, Lock, Plus, RefreshCw, RotateCcw, Save, X } from 'lucide-react';
import api from '../../../services/api';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { IconButton } from '../../ui/IconButton';
import { Input } from '../../ui/Input';
import { Select } from '../../ui/Select';
import { Skeleton } from '../../ui/Skeleton';
import { codigoError, mensajeError } from '../sitioWebConfig';
import { fmtFecha } from '../../../utils/format';
import { camposDe, cambiosEntre, elementoVacio, escribir, leer, pendientesDe, problemaDe, type CampoTexto, type EsquemaJson, type Objeto, type Valor } from './reglasTextos';
import { ImportarTextosModal } from './ImportarTextosModal';
import { CampoMedio } from './CampoMedio';
import { useMediosSitio, type MediosSitio } from './useMediosSitio';
import type { ModoSitio } from '../tipos';

type Documento = {
    clave: string;
    titulo: string;
    borrador: Record<string, unknown>;
    publicado: Record<string, unknown> | null;
    faltantes: string[];
    cambiado: boolean;
    en_el_sitio: boolean;
    updated_at: string | null;
    publicado_at: string | null;
};
type Respuesta = {
    esquema: { version: number; sha: string; documentos: Record<string, EsquemaJson> } | null;
    documentos: Documento[];
    sin_importar: string[];
};
export type PermisosTextos = { editar: boolean; publicar: boolean; administrar: boolean; verComo: boolean };

/**
 * «Textos» del sitio (Etapa B, mig 166, docs/reglas/sitio-web.md § Textos del sitio): los datos de la empresa y los
 * textos de la portada de lols.cl, cada uno como formulario armado desde el contrato del sitio. Se guarda aquí y sale
 * al sitio con «Publicar» (junto con las obras). Los datos legales y de contacto piden «Datos legales y de contacto
 * del sitio» (sitio_web.administrar).
 */
export const TextosSitio: React.FC<{ modo: ModoSitio; repo: string; permisos: PermisosTextos; onCambio: () => void }> = ({ modo, repo, permisos, onCambio }) => {
    const [datos, setDatos] = useState<Respuesta | null>(null);
    const [falla, setFalla] = useState<string | null>(null);
    const [importando, setImportando] = useState(false);
    const cargar = useCallback(() => {
        api.get<{ data: Respuesta }>('/sitio-web/documentos')
            .then(r => { setDatos(r.data.data); setFalla(null); })
            .catch(e => setFalla(mensajeError(e, 'No se pudieron cargar los textos del sitio.')));
    }, []);
    useEffect(() => { cargar(); }, [cargar]);
    // Bloque 3a: las fotos del sitio (sus propias filas; no pasan por el borrador del documento).
    const medios = useMediosSitio();

    const puedeImportar = permisos.publicar && !permisos.verComo;
    if (falla) {
        return <EmptyState icon={FileText} title="No se pudieron cargar los textos" description={falla}
            action={<Button variant="glass" onClick={cargar} leftIcon={<RefreshCw className="h-4 w-4" />}>Reintentar</Button>} />;
    }
    if (!datos) return <div className="flex flex-col gap-3"><Skeleton className="h-40 w-full rounded-2xl" /><Skeleton className="h-64 w-full rounded-2xl" /></div>;

    const modal = importando && (
        <ImportarTextosModal modo={modo} repo={repo} onClose={() => setImportando(false)} onImportado={() => { cargar(); onCambio(); }} />
    );
    const esquemas = datos.esquema?.documentos;
    const contenido = !esquemas || (!datos.documentos.length && !datos.sin_importar.length) ? (
        <EmptyState icon={FileText} title="Los textos del sitio todavía no están aquí"
            description={puedeImportar
                ? 'Trae los datos de la empresa y los textos de la portada que hoy muestra lols.cl. Después se editan solo desde aquí.'
                : 'Quien publica en lols.cl tiene que importarlos primero.'}
            action={puedeImportar ? <Button onClick={() => setImportando(true)} leftIcon={<DownloadCloud className="h-4 w-4" />}>Importar textos del sitio</Button> : undefined} />
    ) : (
        <div className="flex flex-col gap-4">
            {datos.sin_importar.length > 0 && puedeImportar && (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
                    <span className="text-muted-foreground">El sitio tiene textos que todavía no están aquí: {datos.sin_importar.join(', ')}.</span>
                    <Button size="sm" variant="glass" onClick={() => setImportando(true)} leftIcon={<DownloadCloud className="h-4 w-4" />}>Importar</Button>
                </div>
            )}
            {datos.documentos.map(d => (
                <FormDocumento key={`${d.clave}:${d.updated_at}`} doc={d} esquema={esquemas[d.clave]} permisos={permisos} medios={medios}
                    onFoto={() => { void medios.recargar(); onCambio(); }} onGuardado={() => { cargar(); onCambio(); }} />
            ))}
            {/* La Bóveda conoce los textos del contrato que leyó al importar: si el sitio suma textos nuevos (otra página
                editable), recién los ve al volver a leerlo. Por eso el botón está siempre para quien publica. */}
            {puedeImportar && !datos.sin_importar.length && (
                <div className="flex justify-center">
                    <Button variant="ghost" size="sm" onClick={() => setImportando(true)} leftIcon={<DownloadCloud className="h-4 w-4" />}>
                        Buscar textos nuevos en el sitio
                    </Button>
                </div>
            )}
        </div>
    );
    // El modal va SIEMPRE en el mismo lugar del árbol: al importar, la pantalla pasa de vacía a formularios y, si el
    // modal estuviera dentro de cada rama, React lo volvería a montar y se perdería el resultado de la importación.
    return <>{contenido}{modal}</>;
};

const FormDocumento: React.FC<{
    doc: Documento; esquema: EsquemaJson | undefined; permisos: PermisosTextos; medios: MediosSitio; onFoto: () => void; onGuardado: () => void;
}> = ({ doc, esquema, permisos, medios, onFoto, onGuardado }) => {
    const campos = useMemo(() => (esquema ? camposDe(esquema) : []), [esquema]);
    const [borrador, setBorrador] = useState(doc.borrador);
    const [guardando, setGuardando] = useState(false);
    const cambios = cambiosEntre(doc.borrador, borrador, campos);
    const escribe = permisos.editar && !permisos.verComo && !!esquema;
    // Un documento solo de fotos (bloque 3a) no tiene nada que «Guardar»: cada foto se sube y se aprueba sola.
    const soloFotos = campos.length > 0 && campos.every(c => c.tipo === 'medio');
    const grupos = useMemo(() => {
        const m = new Map<string, CampoTexto[]>();
        for (const c of campos) { const g = c.grupo || ''; if (!m.has(g)) m.set(g, []); m.get(g)!.push(c); }
        return [...m];
    }, [campos]);

    const guardar = async () => {
        setGuardando(true);
        try {
            await api.put(`/sitio-web/documentos/${doc.clave}`, { updated_at: doc.updated_at, cambios });
            toast.success(`«${doc.titulo}» guardado. Sale al sitio con «Publicar».`);
            onGuardado();
        } catch (e) {
            toast.error(mensajeError(e, 'No se pudo guardar.'));
            if (codigoError(e) === 'SITIO_WEB_EDITADA_POR_OTRO') onGuardado();
        } finally {
            setGuardando(false);
        }
    };
    const descartar = async () => {
        setGuardando(true);
        try {
            await api.post(`/sitio-web/documentos/${doc.clave}/descartar`);
            toast.success('Volvió a lo que está publicado.');
            onGuardado();
        } catch (e) {
            toast.error(mensajeError(e, 'No se pudo descartar.'));
        } finally {
            setGuardando(false);
        }
    };

    const pendientes = pendientesDe(campos, doc.borrador).length;
    // Una foto aprobada que todavía no sale al sitio no cambia el borrador (bloque 3a), pero sí es algo por publicar.
    const fotoPorPublicar = campos.some(c => c.tipo === 'medio' && medios.de(doc.clave, c.puntero).some(m => m.vigente && !m.publicada));
    const estado = !doc.en_el_sitio ? <Chip tone="danger" label="El sitio ya no lo usa" />
        : doc.faltantes.length ? <Chip tone="warning" label={`Le falta${doc.faltantes.length === 1 ? '' : 'n'} ${doc.faltantes.length}`} />
            : doc.cambiado || fotoPorPublicar ? <Chip tone="info" label="Cambios sin publicar" />
                : <Chip tone="success" label="Publicado" />;

    return (
        <section className="rounded-2xl border border-border bg-card">
            <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
                <h2 className="mr-auto text-base font-semibold text-brand-dark">{doc.titulo}</h2>
                {estado}
                {pendientes > 0 && <Chip tone="warning" label={`${pendientes} pendiente${pendientes === 1 ? '' : 's'}`} />}
                {doc.publicado_at && <span className="text-caption text-muted-foreground">Publicado {fmtFecha(doc.publicado_at)}</span>}
            </header>
            {/* min-w-0 + grid-cols-1 en cada grupo: un <fieldset> mide al menos lo que su contenido (min-content) y una
                grilla sin columnas se estira al ítem más ancho → a 360 px las categorías se salían de la pantalla (2026-12-15). */}
            <div className="flex flex-col gap-5 px-4 py-4">
                {grupos.map(([grupo, lista]) => (
                    <fieldset key={grupo || 'raiz'} className="flex min-w-0 flex-col gap-3">
                        {grupo && <legend className="mb-1 text-sm font-semibold text-brand-dark">{grupo}</legend>}
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            {lista.map(c => c.tipo === 'medio' ? (
                                <CampoMedio key={c.puntero} campo={c} documento={doc.clave} fotos={medios.de(doc.clave, c.puntero)}
                                    puedeEditar={escribe} puedePublicar={permisos.publicar && !permisos.verComo} onCambio={onFoto} />
                            ) : (
                                <Campo key={c.puntero} campo={c} valor={leer(borrador, c.puntero)}
                                    bloqueado={!escribe || (c.admin && !permisos.administrar)}
                                    onChange={v => setBorrador(b => escribir(b, c.puntero, v))} />
                            ))}
                        </div>
                    </fieldset>
                ))}
            </div>
            {escribe && !soloFotos && (
                <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3">
                    {cambios.length > 0 && <span className="mr-auto text-caption text-muted-foreground">{cambios.length} cambio{cambios.length === 1 ? '' : 's'} sin guardar</span>}
                    {cambios.length > 0 && <Button variant="ghost" onClick={() => setBorrador(doc.borrador)} disabled={guardando}>Deshacer</Button>}
                    {!cambios.length && doc.cambiado && doc.publicado && (
                        <Button variant="ghost" onClick={descartar} isLoading={guardando} leftIcon={<RotateCcw className="h-4 w-4" />}>Volver a lo publicado</Button>
                    )}
                    <Button onClick={guardar} isLoading={guardando} disabled={!cambios.length} leftIcon={<Save className="h-4 w-4" />}>Guardar</Button>
                </footer>
            )}
        </section>
    );
};

export const Campo: React.FC<{ campo: CampoTexto; valor: Valor | undefined; bloqueado: boolean; onChange: (v: Valor) => void }> = ({ campo: c, valor, bloqueado, onChange }) => {
    const problema = problemaDe(c, valor);
    const etiqueta = c.admin ? `${c.titulo} 🔒` : c.titulo;
    const ayuda = c.admin && bloqueado ? 'Lo cambia quien tiene «Datos legales y de contacto del sitio».' : c.ayuda;
    if (c.tipo === 'lista') return <CampoLista campo={c} valor={Array.isArray(valor) ? (valor as string[]) : []} bloqueado={bloqueado} ayuda={ayuda} problema={problema} onChange={onChange} />;
    if (c.tipo === 'objetos') return <CampoObjetos campo={c} valor={Array.isArray(valor) ? (valor as Objeto[]) : []} bloqueado={bloqueado} ayuda={ayuda} problema={problema} onChange={onChange} />;
    if (c.tipo === 'booleano') {
        return (
            <label className="flex items-start gap-2 rounded-xl border border-border px-3 py-2 text-sm">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-green-700" checked={valor === true} disabled={bloqueado} onChange={e => onChange(e.target.checked)} />
                <span>
                    <span className="font-medium text-brand-dark">{c.titulo}</span>{c.admin && <Lock className="ml-1 inline h-3 w-3 text-muted-foreground" />}
                    {ayuda && <span className="block text-caption text-muted-foreground">{ayuda}</span>}
                </span>
            </label>
        );
    }
    if (c.tipo === 'opcion') {
        return (
            <Select label={etiqueta} value={String(valor ?? '')} disabled={bloqueado} helperText={ayuda}
                options={(c.opciones || []).map(o => ({ value: String(o ?? ''), label: o === '' || o === null ? 'Nada' : String(o) }))}
                onChange={e => onChange(e.target.value)} />
        );
    }
    if (c.tipo === 'entero') {
        return (
            <Input label={etiqueta} type="number" inputMode="numeric" step={1} min={c.min} max={c.max} disabled={bloqueado}
                value={valor === null || valor === undefined ? '' : String(valor)} helperText={problema ? undefined : ayuda} error={problema || undefined}
                onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))} />
        );
    }
    const largo = typeof valor === 'string' ? [...valor].length : 0;
    return (
        <Input label={etiqueta} value={typeof valor === 'string' ? valor : ''} disabled={bloqueado} maxLength={c.max}
            helperText={problema ? undefined : [ayuda, c.max ? `${largo}/${c.max}` : null].filter(Boolean).join(' · ')}
            error={problema || undefined} onChange={e => onChange(e.target.value)} />
    );
};

/**
 * Una lista de textos (bloque 4: ítems del equipamiento): cada ítem en su línea, con subir, bajar y quitar, y
 * «Agregar ítem» hasta el máximo del contrato. En el sitio cada ítem también se escribe en el lugar.
 */
const CampoLista: React.FC<{ campo: CampoTexto; valor: string[]; bloqueado: boolean; ayuda?: string; problema: string | null; onChange: (v: Valor) => void }> = ({ campo: c, valor, bloqueado, ayuda, problema, onChange }) => {
    const cambiar = (i: number, t: string) => onChange(valor.map((x, k) => (k === i ? t : x)));
    const mover = (i: number, d: -1 | 1) => { const n = [...valor]; [n[i], n[i + d]] = [n[i + d], n[i]]; onChange(n); };
    const lleno = c.maxItems !== undefined && valor.length >= c.maxItems;
    const minimo = c.minItems !== undefined && valor.length <= c.minItems;
    const largo = (c.max ?? 0) > 200;
    return (
        <div className="flex flex-col gap-2 md:col-span-2">
            <span className="ml-0.5 text-sm font-medium text-muted-foreground">{c.titulo}</span>
            <ol className="flex flex-col gap-1.5">
                {valor.map((t, i) => (
                    <li key={i} className="flex items-center gap-1.5">
                        <span className="w-5 shrink-0 text-right text-caption tabular-nums text-muted-foreground">{i + 1}</span>
                        {largo ? (
                            // Un párrafo (bloque 6): varias líneas a la vista, pero el valor sigue siendo UNA línea (sin saltos).
                            <textarea value={t} disabled={bloqueado} maxLength={c.max} rows={4} onChange={e => cambiar(i, e.target.value.replace(/[\r\n]+/g, ' '))}
                                aria-label={`${c.titulo}, ítem ${i + 1}`}
                                className="min-w-0 flex-1 resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm text-brand-dark disabled:opacity-60" />
                        ) : (
                            <input value={t} disabled={bloqueado} maxLength={c.max} onChange={e => cambiar(i, e.target.value)} aria-label={`${c.titulo}, ítem ${i + 1}`}
                                className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm text-brand-dark disabled:opacity-60" />
                        )}
                        {!bloqueado && (
                            <>
                                <IconButton icon={<ArrowUp className="h-4 w-4" />} aria-label="Subir" onClick={() => mover(i, -1)} disabled={i === 0} />
                                <IconButton icon={<ArrowDown className="h-4 w-4" />} aria-label="Bajar" onClick={() => mover(i, 1)} disabled={i === valor.length - 1} />
                                <IconButton icon={<X className="h-4 w-4" />} variant="danger" aria-label="Quitar" onClick={() => onChange(valor.filter((_, k) => k !== i))} disabled={minimo} />
                            </>
                        )}
                    </li>
                ))}
            </ol>
            {!bloqueado && (
                <Button variant="ghost" size="sm" className="self-start" disabled={lleno} onClick={() => onChange([...valor, ''])} leftIcon={<Plus className="h-4 w-4" />}>
                    {largo ? 'Agregar párrafo' : 'Agregar ítem'}
                </Button>
            )}
            {problema ? <p className="text-caption text-destructive">{problema}</p> : ayuda && <p className="text-caption text-muted-foreground">{ayuda}</p>}
        </div>
    );
};

/**
 * Una lista de objetos (bloque 6: las secciones de la política de privacidad): cada elemento en su tarjeta con sus
 * campos (título y párrafos), subir, bajar y quitar, y «Agregar sección» hasta el máximo del contrato. En el sitio el
 * título de cada elemento también se escribe en el lugar.
 */
const CampoObjetos: React.FC<{ campo: CampoTexto; valor: Objeto[]; bloqueado: boolean; ayuda?: string; problema: string | null; onChange: (v: Valor) => void }> = ({ campo: c, valor, bloqueado, ayuda, problema, onChange }) => {
    const mover = (i: number, d: -1 | 1) => { const n = [...valor]; [n[i], n[i + d]] = [n[i + d], n[i]]; onChange(n); };
    const lleno = c.maxItems !== undefined && valor.length >= c.maxItems;
    const minimo = c.minItems !== undefined && valor.length <= c.minItems;
    const nombre = c.tituloItem || 'Elemento';
    return (
        <div className="flex flex-col gap-3 md:col-span-2">
            <span className="ml-0.5 text-sm font-medium text-muted-foreground">{c.titulo}{c.admin && <Lock className="ml-1 inline h-3 w-3" />}</span>
            <ol className="flex flex-col gap-3">
                {valor.map((item, i) => (
                    <li key={i} className="flex flex-col gap-3 rounded-xl border border-border p-3">
                        <div className="flex items-center gap-1.5">
                            <span className="mr-auto text-sm font-semibold text-brand-dark">{nombre} {i + 1}</span>
                            {!bloqueado && (
                                <>
                                    <IconButton icon={<ArrowUp className="h-4 w-4" />} aria-label={`Subir ${nombre.toLowerCase()} ${i + 1}`} onClick={() => mover(i, -1)} disabled={i === 0} />
                                    <IconButton icon={<ArrowDown className="h-4 w-4" />} aria-label={`Bajar ${nombre.toLowerCase()} ${i + 1}`} onClick={() => mover(i, 1)} disabled={i === valor.length - 1} />
                                    <IconButton icon={<X className="h-4 w-4" />} variant="danger" aria-label={`Quitar ${nombre.toLowerCase()} ${i + 1}`}
                                        onClick={() => onChange(valor.filter((_, k) => k !== i))} disabled={minimo} />
                                </>
                            )}
                        </div>
                        {(c.subcampos || []).map(sc => (
                            <Campo key={sc.puntero} campo={sc} valor={leer(item, sc.puntero)} bloqueado={bloqueado}
                                onChange={v => onChange(valor.map((x, k) => (k === i ? escribir(x, sc.puntero, v) : x)))} />
                        ))}
                    </li>
                ))}
            </ol>
            {!bloqueado && (
                <Button variant="ghost" size="sm" className="self-start" disabled={lleno} onClick={() => onChange([...valor, elementoVacio(c)])} leftIcon={<Plus className="h-4 w-4" />}>
                    Agregar {nombre.toLowerCase()}
                </Button>
            )}
            {problema ? <p className="text-caption text-destructive">{problema}</p> : ayuda && <p className="text-caption text-muted-foreground">{ayuda}</p>}
        </div>
    );
};

export default TextosSitio;
