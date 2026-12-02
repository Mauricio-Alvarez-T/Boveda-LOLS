/**
 * «Cómo permitir los avisos»: los pasos para SU equipo (iPhone, Android, Mac o Windows; Safari o Chrome; app instalada
 * o pestaña), con la opción de ver los de otro equipo (Marcos 2026-12-02: «en base a lo que cada uno utilice le haga una
 * guía paso a paso por si esto vuelve a suceder»). Se abre desde la franja de avisos bloqueados (ActivarAvisos) y desde
 * Soporte. Los textos viven en services/guiaAvisos.ts.
 */
import React, { useMemo, useState } from 'react';
import { BellRing, Info, RotateCw } from 'lucide-react';

import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { cn } from '../../utils/cn';
import { GUIAS_A_ELEGIR, claveGuia, equipoActual, guiaDe, type ClaveGuia, type Equipo } from '../../services/guiaAvisos';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    /** Para la vista previa: forzar un equipo. Si no, el del navegador. */
    equipo?: Equipo;
}

export const GuiaAvisosModal: React.FC<Props> = ({ isOpen, onClose, equipo }) => {
    const suyo = useMemo(() => equipo ?? equipoActual(), [equipo]);
    const claveSuya = claveGuia(suyo);
    // La que eligió a mano («¿Es otro equipo?»); al cerrar vuelve a la de su equipo.
    const [elegida, setElegida] = useState<ClaveGuia | null>(null);
    const clave = elegida ?? claveSuya;
    const setClave = setElegida;
    const cerrar = () => { setElegida(null); onClose(); };

    const guia = guiaDe(clave, suyo.navegador, typeof window !== 'undefined' ? window.location.host : 'boveda.lols.cl');
    const esLaSuya = clave === claveSuya;

    const footer = (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={cerrar} className="h-11 sm:h-10">Cerrar</Button>
            <Button leftIcon={<RotateCw className="h-4 w-4" />} onClick={() => window.location.reload()} className="h-11 sm:h-10">
                Ya lo hice: recargar Bóveda
            </Button>
        </div>
    );

    return (
        <Modal isOpen={isOpen} onClose={cerrar} title="Cómo permitir los avisos" icon={BellRing} size="lg" footer={footer}
            description={esLaSuya ? `Pasos para su equipo: ${guia.equipo}` : `Pasos para: ${guia.equipo}`}>
            <div className="space-y-5">
                <ol className="space-y-3">
                    {guia.pasos.map((paso, i) => (
                        <li key={i} className="flex gap-3">
                            <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold text-foreground">
                                {i + 1}
                            </span>
                            <p className="pt-0.5 text-sm leading-relaxed text-foreground">{paso}</p>
                        </li>
                    ))}
                </ol>

                {guia.siAunNo && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-border bg-background px-3.5 py-3 text-sm">
                        <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                        <p className="text-muted-foreground"><b className="text-foreground">Si aún no le llegan:</b> {guia.siAunNo}</p>
                    </div>
                )}

                <div className="space-y-2 border-t border-border pt-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">¿Es otro equipo?</p>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Elegir otro equipo">
                        {GUIAS_A_ELEGIR.map(g => {
                            const activo = g.clave === clave;
                            return (
                                // eslint-disable-next-line no-restricted-syntax -- chip de selección (qué guía se muestra)
                                <button key={g.clave} type="button" aria-pressed={activo} onClick={() => setClave(g.clave)}
                                    className={cn('inline-flex min-h-11 items-center rounded-full border px-3.5 text-xs font-semibold transition-colors md:min-h-9',
                                        'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40',
                                        activo ? 'border-brand-primary bg-brand-primary/10 text-foreground' : 'border-border bg-card text-muted-foreground hover:bg-muted')}>
                                    {g.corto}{g.clave === claveSuya && <span className="ml-1 font-normal opacity-70">(este)</span>}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        </Modal>
    );
};

export default GuiaAvisosModal;
