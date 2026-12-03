import React from 'react';
import { FileText, X } from 'lucide-react';
import { IconButton } from '../../ui/IconButton';
import { Campo } from '../textos/TextosSitio';
import { campoDePuntero, leer } from '../textos/reglasTextos';
import { CampoMedio } from '../textos/CampoMedio';
import type { MediosSitio } from '../textos/useMediosSitio';
import type { TextosEditor } from './useTextosEditor';

/**
 * Panel del editor visual cuando se toca un texto del sitio (etapa B): el campo tocado y los de su grupo (una línea del
 * manifiesto, una cifra, los datos de contacto…). Un derivado (la línea con su parte verde, el número de una cifra) se
 * cambia aquí; un texto simple, también en el sitio. Los campos de administración van con candado sin el permiso.
 */
export const PanelTexto: React.FC<{
    t: TextosEditor;
    doc: string;
    campo: string;
    puedeEditar: boolean;
    puedeAdministrar: boolean;
    /** Bloque 3a: una foto del sitio tocada abre su lugar (subir, aprobar, rechazar). */
    medios: MediosSitio;
    puedePublicar: boolean;
    onCambio: () => void;
    onCerrar: () => void;
}> = ({ t, doc, campo, puedeEditar, puedeAdministrar, medios, puedePublicar, onCambio, onCerrar }) => {
    const campos = t.campos[doc] ?? [];
    // Un derivado de una línea del manifiesto apunta a la línea entera (/manifiesto/2): sus campos son los de adentro.
    // El campo tocado; un ítem de lista abre su lista; un derivado de una línea entera (/manifiesto/2), sus campos.
    const elegido = campoDePuntero(campos, campo)?.campo ?? campos.find(c => c.puntero.startsWith(`${campo}/`));
    const grupo = elegido?.grupo;
    // Una foto se muestra sola (sus vecinas de grupo son otras fotos, cada una con su panel).
    const lista = elegido ? (grupo && elegido.tipo !== 'medio' ? campos.filter(c => c.grupo === grupo && c.tipo !== 'medio') : [elegido]) : [];
    const pendientes = t.cambiosDe(doc).length;
    return (
        <div className="flex flex-col gap-4">
            <div className="flex items-start gap-2">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-brand-dark">{t.titulo(doc)}</p>
                    {grupo && <p className="text-caption text-muted-foreground">{grupo}</p>}
                </div>
                <IconButton icon={<X className="h-4 w-4" />} aria-label="Cerrar" onClick={onCerrar} />
            </div>
            {lista.length ? lista.map(c => c.tipo === 'medio' ? (
                <CampoMedio key={c.puntero} campo={c} documento={doc} fotos={medios.de(doc, c.puntero)} abierto
                    puedeEditar={puedeEditar} puedePublicar={puedePublicar} onCambio={() => void medios.recargar()} />
            ) : (
                <Campo key={c.puntero} campo={c} valor={leer(t.borradores[doc], c.puntero)}
                    bloqueado={!puedeEditar || (c.admin && !puedeAdministrar)}
                    onChange={v => { if (t.cambiar(doc, c.puntero, v)) onCambio(); }} />
            )) : <p className="text-sm text-muted-foreground">Este texto no se edita desde aquí.</p>}
            {pendientes > 0 && <p className="text-caption text-muted-foreground">{pendientes} cambio{pendientes === 1 ? '' : 's'} sin guardar en «{t.titulo(doc)}».</p>}
            <p className="text-caption text-muted-foreground">
                {elegido?.tipo === 'medio' ? 'La foto aprobada se ve aquí al tiro; el sitio cambia recién al publicar.' : 'Queda como borrador hasta «Guardar». El sitio cambia recién al publicar.'}
            </p>
        </div>
    );
};

export default PanelTexto;
