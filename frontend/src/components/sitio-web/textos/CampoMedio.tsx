import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ImageIcon, ShieldAlert } from 'lucide-react';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Aviso } from '../../costos/piezas';
import { cn } from '../../../utils/cn';
import { FilaFoto, ModalesFoto, SubirFoto } from '../FotoPortada';
import { SubirVideo } from './VideoSitio';
import { useAccionesFoto } from '../useAccionesFoto';
import { Miniatura } from '../piezas';
import { REGLA_NADIE_RECONOCIBLE } from '../sitioWebConfig';
import type { MedioSitio } from '../tipos';
import type { CampoTexto } from './reglasTextos';

/**
 * Una foto del sitio (bloque 3a, docs/reglas/sitio-web.md § Fotos del sitio): un banner de página, la foto de un
 * servicio, de una categoría del equipamiento o de un tipo de andamio. Las mismas reglas que la portada de una obra:
 * quien sube confirma que no se reconoce a nadie y la describe; quien publica la revisa con zoom y la aprueba (puede
 * ser la misma persona); «Rechazar» la bloquea para siempre. Sin foto aprobada, el sitio sigue con su imagen de muestra.
 *
 * Cerrada es una fila: miniatura, título y estado. Abierta, la foto actual, las que esperan y «Subir».
 */
export const CampoMedio: React.FC<{
    campo: CampoTexto;
    documento: string;
    fotos: MedioSitio[];
    puedeEditar: boolean;
    puedePublicar: boolean;
    onCambio: () => void;
    /** Abierta de entrada (el panel del editor visual). */
    abierto?: boolean;
}> = ({ campo: c, documento, fotos, puedeEditar, puedePublicar, onCambio, abierto = false }) => {
    const [abierta, setAbierta] = useState(abierto);
    const acc = useAccionesFoto('medios', onCambio, c.video ? 'Video aprobado: sale al sitio con la próxima publicación.' : 'Foto aprobada: sale al sitio con la próxima publicación.');
    const vigente = fotos.find(f => f.vigente) || null;
    const otras = fotos.filter(f => !f.vigente);
    const esperan = otras.filter(f => f.estado === 'por_aprobar' || f.estado === 'sin_confirmar').length;
    const anchoMin = c.anchoMin ?? 800;
    // Bloque 6: un lugar de video (portada, Empresa, Trabaja con nosotros). Mismas filas y aprobación; otra subida.
    const esVideo = !!c.video;
    const muestra = esVideo ? 'video de muestra' : 'imagen de muestra';

    const estado = vigente
        ? (vigente.publicada ? <Chip tone="success" label="En el sitio" /> : <Chip tone="info" label={esVideo ? 'Aprobado · sale al publicar' : 'Aprobada · sale al publicar'} />)
        : <Chip tone="neutral" label={esVideo ? 'Video de muestra' : 'Imagen de muestra'} />;

    return (
        <div className="flex flex-col gap-3 rounded-xl border border-border p-3 md:col-span-2">
            <div className="flex items-center gap-3">
                {vigente
                    ? <Miniatura fotoId={vigente.id} referencia={null} estado="terminado" alt={vigente.alt || ''} className="h-14 w-20" recurso="medios" />
                    : (
                        <span className="flex h-14 w-20 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl bg-muted px-1 text-center" title={esVideo ? 'El sitio muestra un video de muestra marcado como referencial' : 'El sitio muestra una imagen de muestra marcada como referencial'}>
                            <ImageIcon className="h-4 w-4 text-muted-foreground" />
                            <span className="text-micro font-semibold leading-tight text-muted-foreground">Muestra</span>
                        </span>
                    )}
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-brand-dark">{c.titulo}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {estado}
                        {esperan > 0 && <Chip tone="warning" label={`${esperan} por aprobar`} />}
                    </div>
                </div>
                {!abierto && (
                    <Button size="sm" variant="ghost" onClick={() => setAbierta(a => !a)} aria-expanded={abierta}
                        leftIcon={abierta ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}>
                        {abierta ? 'Cerrar' : puedeEditar ? 'Cambiar' : 'Ver'}
                    </Button>
                )}
            </div>

            {abierta && (
                <div className={cn('flex flex-col gap-4', !abierto && 'border-t border-border pt-3')}>
                    {c.ayuda && <p className="text-caption text-muted-foreground">{c.ayuda}</p>}
                    {puedeEditar && !esVideo && (
                        <Aviso icon={ShieldAlert}>
                            <p className="font-semibold">{REGLA_NADIE_RECONOCIBLE}</p>
                            <p>Lo que se publica queda para siempre en el historial público del sitio. Si dudas, no la subas.</p>
                        </Aviso>
                    )}
                    {vigente ? (
                        <FilaFoto foto={vigente} grande={!abierto} puedeEditar={puedeEditar} puedePublicar={puedePublicar} onAccion={acc.setAccion} onCambio={acc.despues} recurso="medios" />
                    ) : (
                        <p className="text-sm text-muted-foreground">{esVideo
                            ? `Sin video propio: el sitio muestra un ${muestra} marcado como referencial. Al aprobarse un video, lo reemplaza.`
                            : `Sin foto propia: el sitio muestra una ${muestra} marcada como referencial. Al aprobarse una foto, la reemplaza.`}</p>
                    )}
                    {otras.length > 0 && (
                        <ul className="flex flex-col divide-y divide-border">
                            {otras.map(f => (
                                <li key={f.id} className="py-3 first:pt-0 last:pb-0">
                                    <FilaFoto foto={f} puedeEditar={puedeEditar} puedePublicar={puedePublicar} onAccion={acc.setAccion} onCambio={acc.despues} recurso="medios" />
                                </li>
                            ))}
                        </ul>
                    )}
                    {puedeEditar && esVideo && (
                        <SubirVideo documento={documento} campo={c.puntero} anchoMin={anchoMin} hayVigente={!!vigente} puedePublicar={puedePublicar} onSubida={acc.despues} />
                    )}
                    {puedeEditar && !esVideo && (
                        <SubirFoto puedePublicar={puedePublicar} onSubida={acc.despues} destino={{
                            url: '/sitio-web/medios', campos: { documento, campo: c.puntero }, minAncho: anchoMin, nombreArchivo: 'foto',
                            titulo: vigente ? 'Subir otra foto' : 'Subir una foto',
                            ayuda: vigente ? 'Queda esperando aprobación; al aprobarse reemplaza a la actual.' : 'Queda esperando aprobación; al aprobarse reemplaza a la imagen de muestra.',
                            okPublica: 'Foto subida. Revísala con zoom y apruébala para que salga al sitio.', okEdita: 'Foto subida. Espera la aprobación de quien publica.',
                        }} />
                    )}
                </div>
            )}

            <ModalesFoto acc={acc} recurso="medios" nombreObra={c.titulo} titulo={c.titulo} puedePublicar={puedePublicar} textos={{
                vigenteRechazo: vigente?.publicada
                    ? `Hoy está en el sitio: la próxima publicación ${esVideo ? 'lo' : 'la'} saca y el lugar vuelve ${esVideo ? 'al video' : 'a la imagen'} de muestra.`
                    : esVideo
                        ? 'Está aprobado pero todavía no sale al sitio: queda descartado y el sitio sigue como está.'
                        : 'Está aprobada pero todavía no sale al sitio: queda descartada y el sitio sigue como está.',
            }} />
        </div>
    );
};

export default CampoMedio;
