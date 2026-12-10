import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Camera, CheckCircle2, Film, Upload, X, XCircle } from 'lucide-react';
import api from '../../../services/api';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { Input } from '../../ui/Input';
import { Modal } from '../../ui/Modal';
import { FormError } from '../../ui/FormError';
import { Skeleton } from '../../ui/Skeleton';
import { formatearTamano } from '../../../utils/archivos';
import { cn } from '../../../utils/cn';
import { useFotoUrl } from '../useFotoUrl';
import { mensajeError } from '../sitioWebConfig';
import { ALT_MIN, LARGOS } from '../reglas';
import type { FotoSitio } from '../tipos';
import { fmtDuracion, problemaVideo, tiempoPortada, VIDEO_MAX_BYTES } from './reglasVideo';

/** Lo que tarda como mucho el navegador en leer el video o en saltar a un cuadro antes de darlo por perdido. */
const PLAZO_MS = 15_000;

/** Espera un evento del <video> (o su error / el plazo). */
function esperar(v: HTMLVideoElement, evento: 'loadedmetadata' | 'seeked' | 'loadeddata'): Promise<void> {
    return new Promise((resolve, reject) => {
        const t = window.setTimeout(() => { limpiar(); reject(new Error('plazo')); }, PLAZO_MS);
        const ok = () => { limpiar(); resolve(); };
        const mal = () => { limpiar(); reject(new Error('error')); };
        const limpiar = () => { window.clearTimeout(t); v.removeEventListener(evento, ok); v.removeEventListener('error', mal); };
        v.addEventListener(evento, ok, { once: true });
        v.addEventListener('error', mal, { once: true });
    });
}

/** El cuadro que se ve en `v` como JPEG, del tamaño del video (como se ve: el navegador ya aplica el giro). */
function cuadro(v: HTMLVideoElement): Promise<Blob> {
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext('2d');
    if (!ctx) return Promise.reject(new Error('sin canvas'));
    ctx.drawImage(v, 0, 0, c.width, c.height);
    return new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error('sin cuadro'))), 'image/jpeg', 0.9));
}

const NO_SE_LEE = 'El navegador no pudo leer el video. Si lo grabaste con un iPhone, expórtalo como «Más compatible» (H.264) en MP4 y vuelve a intentarlo.';

/**
 * Subir un video del sitio (bloque 6). El MP4 se sube tal cual (la Bóveda le saca el audio y los datos del teléfono
 * sin recomprimirlo); la portada es el cuadro que se ve en la vista previa al tocar «Usar este cuadro» (de entrada, uno
 * a un cuarto del video). «No se reconoce a nadie» no aplica a los videos (dueño, 03-12-2026).
 */
export const SubirVideo: React.FC<{
    documento: string;
    campo: string;
    anchoMin: number;
    hayVigente: boolean;
    puedePublicar: boolean;
    onSubida: () => void;
}> = ({ documento, campo, anchoMin, hayVigente, puedePublicar, onSubida }) => {
    const entradaRef = useRef<HTMLInputElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const [archivo, setArchivo] = useState<File | null>(null);
    const [url, setUrl] = useState<string | null>(null);
    const [meta, setMeta] = useState<{ duracion: number; ancho: number; alto: number } | null>(null);
    const [portada, setPortada] = useState<{ blob: Blob; url: string; segundo: number } | null>(null);
    const [alt, setAlt] = useState('');
    const [leyendo, setLeyendo] = useState(false);
    const [subiendo, setSubiendo] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
    useEffect(() => () => { if (portada) URL.revokeObjectURL(portada.url); }, [portada]);

    const quitar = () => {
        setArchivo(null);
        setMeta(null);
        setUrl(null);
        setPortada(null);
    };

    const tomarCuadro = async (v: HTMLVideoElement) => {
        const blob = await cuadro(v);
        setPortada({ blob, url: URL.createObjectURL(blob), segundo: v.currentTime });
    };

    const elegir = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setError(null);
        quitar();
        if (f.type && f.type !== 'video/mp4') {
            setError(f.type === 'video/quicktime'
                ? 'Es un video .MOV: expórtalo o compártelo como MP4 (en el iPhone: Ajustes → Cámara → Formatos → «Más compatible»).'
                : 'Tiene que ser un video MP4.');
            return;
        }
        if (f.size > VIDEO_MAX_BYTES) {
            setError(problemaVideo({ bytes: f.size, duracion: 10, ancho: anchoMin, alto: anchoMin }, anchoMin));
            return;
        }
        setLeyendo(true);
        setArchivo(f);
        setUrl(URL.createObjectURL(f));
    };

    // Con el <video> montado: medidas, duración y la portada de entrada (un cuadro a un cuarto del video).
    useEffect(() => {
        const v = videoRef.current;
        if (!url || !v || !archivo) return;
        let vivo = true;
        (async () => {
            try {
                if (v.readyState < 1) await esperar(v, 'loadedmetadata');
                const m = { duracion: v.duration, ancho: v.videoWidth, alto: v.videoHeight };
                const problema = problemaVideo({ bytes: archivo.size, ...m }, anchoMin);
                if (!vivo) return;
                if (problema) { setError(problema); quitar(); return; }
                setMeta(m);
                v.currentTime = tiempoPortada(m.duracion);
                await esperar(v, 'seeked');
                if (vivo) await tomarCuadro(v);
            } catch {
                if (vivo) { setError(NO_SE_LEE); quitar(); }
            } finally {
                if (vivo) setLeyendo(false);
            }
        })();
        return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al elegir un archivo nuevo
    }, [url]);

    const usarEsteCuadro = async () => {
        const v = videoRef.current;
        if (!v) return;
        try { await tomarCuadro(v); } catch { setError('No se pudo tomar ese cuadro. Prueba con otro momento del video.'); }
    };

    const altOk = alt.trim().length >= ALT_MIN;
    const listo = !!archivo && !!meta && !!portada && altOk && subiendo === null;

    const subir = async () => {
        if (!archivo || !portada || !meta || !listo) return;
        setError(null);
        setSubiendo(0);
        try {
            const fd = new FormData();
            // Nombres fijos: el del teléfono puede traer el nombre de una persona (el servidor igual lo descarta).
            fd.append('video', archivo, 'video.mp4');
            fd.append('poster', portada.blob, 'portada.jpg');
            fd.append('documento', documento);
            fd.append('campo', campo);
            fd.append('alt', alt.trim());
            // Sin este encabezado, axios convierte el FormData en JSON y el video no llega (RUNBOOK § 6).
            await api.post('/sitio-web/medios/video', fd, {
                headers: { 'Content-Type': 'multipart/form-data' },
                timeout: 180_000,
                onUploadProgress: ev => { if (ev.total) setSubiendo(Math.round((ev.loaded / ev.total) * 100)); },
            });
            toast.success(puedePublicar ? 'Video subido. Míralo entero y apruébalo para que salga al sitio.' : 'Video subido. Espera la aprobación de quien publica.');
            quitar();
            setAlt('');
            onSubida();
        } catch (e) {
            setError(mensajeError(e, 'No se pudo subir el video.'));
        } finally {
            setSubiendo(null);
        }
    };

    return (
        <section className="flex flex-col gap-4 rounded-card border border-border bg-card p-4 md:p-5">
            <div>
                <h3 className="text-sm font-semibold text-foreground">{hayVigente ? 'Subir otro video' : 'Subir un video'}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                    {hayVigente ? 'Queda esperando aprobación; al aprobarse reemplaza al actual.' : 'Queda esperando aprobación; al aprobarse reemplaza al video de muestra.'}
                    {` MP4 de ${anchoMin} px de ancho o más, de 2 a 60 segundos y hasta 5 MB. Sale sin sonido: la Bóveda le saca el audio y los datos del teléfono.`}
                </p>
            </div>
            <input ref={entradaRef} type="file" accept="video/mp4" className="hidden" onChange={elegir} />

            {archivo && url ? (
                <div className="overflow-hidden rounded-xl border border-border">
                    <video ref={videoRef} src={url} controls muted playsInline preload="auto" className="block max-h-72 w-full bg-black object-contain"
                        aria-label="Vista previa del video elegido" />
                    <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2">
                        <span className="min-w-0 flex-1 text-xs text-muted-foreground tabular-nums">
                            {meta ? `${meta.ancho}×${meta.alto} px · ${fmtDuracion(meta.duracion)} · ` : leyendo ? 'Leyendo el video… · ' : ''}{formatearTamano(archivo.size)}
                        </span>
                        <IconButton icon={<X className="h-4 w-4" />} variant="danger" aria-label="Quitar el video elegido" onClick={quitar} disabled={subiendo !== null} />
                    </div>
                </div>
            ) : (
                <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-border bg-muted/40 px-3 py-5 text-center">
                    <Film className="h-6 w-6 text-muted-foreground" />
                    <Button variant="glass" size="sm" className="h-11 md:h-9" onClick={() => entradaRef.current?.click()} isLoading={leyendo}
                        leftIcon={<Film className="h-4 w-4" />}>Elegir video</Button>
                </div>
            )}

            {meta && (
                <div className="flex flex-col gap-2">
                    <p className="text-sm font-medium text-brand-dark">Portada del video</p>
                    <p className="text-caption text-muted-foreground">Es lo que se ve mientras el video carga (y en celulares con ahorro de datos). Mueve el video hasta el momento que quieras y toca «Usar este cuadro».</p>
                    <div className="flex items-center gap-3">
                        {portada
                            ? <img src={portada.url} alt="Portada elegida" className="h-16 w-28 shrink-0 rounded-lg object-cover" />
                            : <Skeleton className="h-16 w-28 shrink-0 rounded-lg" />}
                        <Button variant="secondary" size="sm" className="h-11 md:h-9" onClick={usarEsteCuadro} leftIcon={<Camera className="h-4 w-4" />}>Usar este cuadro</Button>
                        {portada && <span className="text-caption text-muted-foreground tabular-nums">en {fmtDuracion(portada.segundo)}</span>}
                    </div>
                </div>
            )}

            <Input label="Qué se ve en el video *" value={alt} onChange={e => setAlt(e.target.value)} maxLength={LARGOS.alt}
                placeholder="Ej.: Grúa levantando una viga en la obra"
                helperText={`Para quien no puede ver el video (entre ${ALT_MIN} y ${LARGOS.alt} letras).`} />

            <FormError message={error} />

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                {!listo && subiendo === null && (
                    <span className="text-xs text-muted-foreground sm:mr-auto">
                        {!archivo ? 'Elige un video.' : !meta || !portada ? 'Leyendo el video…' : 'Escribe qué se ve en el video.'}
                    </span>
                )}
                <Button onClick={subir} isLoading={subiendo !== null} disabled={!listo} leftIcon={<Upload className="h-4 w-4" />}>
                    {subiendo !== null ? `Subiendo… ${subiendo} %` : 'Subir video'}
                </Button>
            </div>
        </section>
    );
};

/**
 * Ver un video del sitio entero antes de aprobarlo (bloque 6). Se baja el MP4 limpio (el mismo que se publica, sin
 * audio): «Aprobar» se enciende recién cuando el video se puede reproducir.
 */
export const RevisarVideo: React.FC<{
    foto: FotoSitio;
    titulo: string;
    puedePublicar: boolean;
    trabajando: boolean;
    onAprobar: () => void;
    onRechazar: () => void;
    onClose: () => void;
}> = ({ foto: f, titulo, puedePublicar, trabajando, onAprobar, onRechazar, onClose }) => {
    const { url, error, cargando } = useFotoUrl(f.id, 'video', true, 'medios');
    const [listo, setListo] = useState(false);
    const [noSeVe, setNoSeVe] = useState(false);
    const porAprobar = f.estado === 'por_aprobar' || f.estado === 'sin_confirmar';
    const pie = puedePublicar && f.estado !== 'rechazada' ? (
        <div className="flex w-full flex-col gap-2">
            {porAprobar && (
                <p className={cn('text-xs', error || noSeVe ? 'text-amber-800 dark:text-amber-300' : 'text-muted-foreground')}>
                    {error || noSeVe ? 'No se puede aprobar sin haberlo visto: vuelve a abrirlo.' : 'Míralo entero antes de aprobar: así sale al sitio (sin sonido).'}
                </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
                <Button variant="destructive" onClick={onRechazar} disabled={trabajando} leftIcon={<XCircle className="h-4 w-4" />}>Rechazar</Button>
                {porAprobar && (
                    <Button onClick={onAprobar} isLoading={trabajando} disabled={!listo} leftIcon={<CheckCircle2 className="h-4 w-4" />}>Aprobar video</Button>
                )}
            </div>
        </div>
    ) : undefined;
    return (
        <Modal isOpen onClose={onClose} size="xl" icon={Film} title={titulo}
            description={<span>{f.alt || 'Sin descripción'} · {f.ancho}×{f.alto}{f.duracion_ms ? ` · ${fmtDuracion(f.duracion_ms / 1000)}` : ''}{f.tamano_bytes ? ` · ${formatearTamano(f.tamano_bytes)}` : ''}</span>}
            footer={pie}>
            <div className="overflow-hidden rounded-xl bg-black">
                {cargando || (!url && !error) ? (
                    <Skeleton className="h-[50dvh] w-full rounded-none" />
                ) : error || noSeVe ? (
                    <p className="flex h-[30dvh] items-center justify-center px-6 text-center text-sm text-white/80">No se pudo abrir el video. Vuelve a intentarlo.</p>
                ) : (
                    <video src={url ?? undefined} controls autoPlay muted playsInline className="block max-h-[70dvh] w-full object-contain"
                        onCanPlay={() => setListo(true)} onError={() => setNoSeVe(true)} aria-label={f.alt || titulo} />
                )}
            </div>
        </Modal>
    );
};
