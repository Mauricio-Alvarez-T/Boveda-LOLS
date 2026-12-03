import React, { useRef, useState } from 'react';
import { DownloadCloud, FileArchive, X } from 'lucide-react';
import api from '../../../services/api';
import { Modal } from '../../ui/Modal';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { FormError } from '../../ui/FormError';
import { MarcaEstado } from '../../ui/MarcaEstado';
import { formatearTamano } from '../../../utils/archivos';
import { TIMEOUT_PUBLICAR_MS, datosError, mensajeError } from '../sitioWebConfig';
import type { ModoSitio } from '../tipos';

const MAX_ZIP = 40 * 1024 * 1024;
type Resultado = { publicacion_id: number | null; importados: string[]; ya_estaban: number; avisos: string[] };

/**
 * «Importar textos del sitio» (Etapa B, `sitio_web.publicar`): los datos de la empresa y los textos de la portada
 * que hoy tiene lols.cl pasan a la Bóveda, con el contrato del sitio. Una vez por texto; se puede aunque ya se haya
 * publicado. Con el sitio real se leen del repositorio; en simulación, de un ZIP del repositorio.
 */
export const ImportarTextosModal: React.FC<{ modo: ModoSitio; repo: string; onClose: () => void; onImportado: () => void }> = ({ modo, repo, onClose, onImportado }) => {
    const archivoRef = useRef<HTMLInputElement>(null);
    const [zip, setZip] = useState<File | null>(null);
    const [importando, setImportando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [problemas, setProblemas] = useState<string[]>([]);
    const [resultado, setResultado] = useState<Resultado | null>(null);
    const simulacion = modo !== 'publicar';

    const elegir = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setError(null);
        if (!/\.zip$/i.test(f.name)) { setError('Tiene que ser un archivo .zip del repositorio lols.cl.'); return; }
        if (f.size > MAX_ZIP) { setError('El ZIP pasa de 40 MB: usa el de GitHub («Code → Download ZIP»).'); return; }
        setZip(f);
    };
    const importar = async () => {
        setImportando(true);
        setError(null);
        setProblemas([]);
        try {
            let cuerpo: FormData | Record<string, never> = {};
            if (simulacion && zip) { cuerpo = new FormData(); cuerpo.append('paquete', zip, 'lols-cl.zip'); }
            // Con ZIP, multipart explícito: si no, axios convierte el FormData en JSON (api.ts trae application/json por defecto).
            const res = await api.post<{ data: Resultado }>('/sitio-web/documentos/importar', cuerpo,
                { timeout: TIMEOUT_PUBLICAR_MS, ...(cuerpo instanceof FormData ? { headers: { 'Content-Type': 'multipart/form-data' } } : {}) });
            setResultado(res.data.data);
            onImportado();
        } catch (e) {
            setError(mensajeError(e, 'No se pudieron importar los textos.'));
            const p = datosError<string[]>(e, 'problemas');
            if (Array.isArray(p)) setProblemas(p);
        } finally {
            setImportando(false);
        }
    };

    return (
        <Modal isOpen onClose={importando ? () => { /* espera la respuesta */ } : onClose} size="md" icon={DownloadCloud}
            title="Importar textos del sitio" description={simulacion ? 'Simulación: desde un ZIP del repositorio' : `Desde ${repo}`}
            footer={resultado ? (
                <div className="flex w-full justify-end"><Button onClick={onClose}>Listo</Button></div>
            ) : (
                <div className="flex w-full justify-end gap-2">
                    <Button variant="ghost" onClick={onClose} disabled={importando}>Cancelar</Button>
                    <Button onClick={importar} isLoading={importando} disabled={simulacion && !zip} leftIcon={<DownloadCloud className="h-4 w-4" />}>Importar</Button>
                </div>
            )}>
            {resultado ? (
                <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                        <MarcaEstado estado="listo" tamano="md" />
                        <p className="text-base font-semibold text-brand-dark">
                            {resultado.importados.length ? `Importados: ${resultado.importados.join(', ')}` : 'No había textos nuevos'}
                        </p>
                    </div>
                    {resultado.ya_estaban > 0 && <p className="text-sm text-muted-foreground">{resultado.ya_estaban} ya estaban en la Bóveda y no se tocaron.</p>}
                    {resultado.avisos.length > 0 && <ul className="list-disc pl-5 text-sm text-muted-foreground">{resultado.avisos.map(a => <li key={a}>{a}</li>)}</ul>}
                </div>
            ) : (
                <div className="flex flex-col gap-4 text-sm text-brand-dark">
                    <p>Trae a la Bóveda los datos de la empresa y los textos de la portada tal como están hoy en el sitio. Desde ahí se editan solo aquí y salen al sitio con «Publicar».</p>
                    {simulacion ? (
                        <div className="flex flex-col gap-2">
                            <p className="text-muted-foreground">Este entorno no lee el repositorio: descarga el ZIP de <strong>{repo}</strong> en GitHub («Code → Download ZIP») y súbelo aquí.</p>
                            <input ref={archivoRef} type="file" accept=".zip,application/zip" className="hidden" onChange={elegir} />
                            {zip ? (
                                <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2">
                                    <FileArchive className="h-4 w-4 shrink-0 text-muted-foreground" />
                                    <span className="min-w-0 flex-1 truncate text-sm">{zip.name}</span>
                                    <span className="text-caption text-muted-foreground tabular-nums">{formatearTamano(zip.size)}</span>
                                    <IconButton icon={<X className="h-4 w-4" />} variant="danger" aria-label="Quitar el ZIP" onClick={() => setZip(null)} disabled={importando} />
                                </div>
                            ) : (
                                <Button variant="glass" onClick={() => archivoRef.current?.click()} leftIcon={<FileArchive className="h-4 w-4" />} className="self-start">Elegir el ZIP</Button>
                            )}
                        </div>
                    ) : (
                        <p className="text-muted-foreground">Se leen directo de la rama principal del repositorio.</p>
                    )}
                    <FormError message={error} />
                    {problemas.length > 0 && <ul className="list-disc pl-5 text-xs text-muted-foreground">{problemas.map(p => <li key={p}>{p}</li>)}</ul>}
                </div>
            )}
        </Modal>
    );
};

export default ImportarTextosModal;
