import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ClipboardX, HardHat } from 'lucide-react';

import { usePasarLista } from '../../hooks/usePasarLista';
import { shareViaWhatsApp } from '../../utils/whatsappShare';
import { cn } from '../../utils/cn';
import WhatsAppIcon from '../ui/WhatsAppIcon';
import { mensajeSinLista } from '../dashboard/widgets/mensajesWhatsApp';
import {
    cuando, cuandoDias, mensajePreguntarPreparacion, queEPaso, trabajadores, type ObraEnPreparacion,
} from '../dashboard/widgets/resumenSinLista';
import { Modal } from '../ui/Modal';
import { PanelAsistenciaObra } from '../settings/EditorAsistenciaObra';
import type { AvisosImportantes } from './useAvisosImportantes';

const mayuscula = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * Los avisos de «Importante» con sus botones y el pie. Va dentro del panel de la campana (barra de arriba) y del menú de
 * la isla de Asistencia en el celular.
 */
export const ListaImportante: React.FC<{
    avisos: AvisosImportantes;
    onCerrar: () => void;
    /** «Ya empezó…» de una obra en preparación: abre `VentanaYaEmpezo` (la pone quien usa la lista, que se cierra). */
    onYaEmpezo: (o: ObraEnPreparacion) => void;
}> = ({ avisos, onCerrar, onYaEmpezo }) => {
    const navigate = useNavigate();
    const pasarLista = usePasarLista();
    return (
        <>
            <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">
                {avisos.obras.map(o => (
                    <li key={o.obra_id} className="space-y-3 px-4 py-3">
                        <div className="flex gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300" aria-hidden>
                                <ClipboardX className="h-4 w-4" />
                            </span>
                            <div className="min-w-0 space-y-0.5">
                                <p className="truncate text-sm font-semibold">{o.obra} no pasó la lista</p>
                                <p className="text-xs text-foreground/80">
                                    {mayuscula(cuandoDias(o.dias, avisos.hoy))}
                                    {o.dias.length > 2 ? ` · el último, ${cuando(o.dias[0].fecha, avisos.hoy)}` : ''}
                                    {o.dias.length === 1 ? ` · ${queEPaso(o.dias[0]).toLowerCase()}` : ''}
                                </p>
                                {o.encargado && <p className="truncate text-xs text-muted-foreground">Encargado: {o.encargado}</p>}
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {/* eslint-disable-next-line no-restricted-syntax -- acción de la fila del panel */}
                            <button type="button" onClick={() => { onCerrar(); pasarLista(o, o.dias[0].fecha); }}
                                className="inline-flex min-h-9 flex-1 basis-32 items-center justify-center gap-1.5 rounded-full bg-brand-primary px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-primary/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 focus-visible:ring-offset-1">
                                Pasar la lista <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            {/* eslint-disable-next-line no-restricted-syntax -- acción secundaria de la fila del panel */}
                            <button type="button" onClick={() => { void shareViaWhatsApp(mensajeSinLista(o.obra, [...o.dias].reverse().map(d => d.fecha))); }}
                                className="inline-flex min-h-9 flex-1 basis-32 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40">
                                <WhatsAppIcon className="h-3.5 w-3.5 shrink-0 text-green-700 dark:text-green-300" /> Pedir la lista
                            </button>
                        </div>
                    </li>
                ))}
                {avisos.enPrep.map(o => (
                    <li key={`prep-${o.obra_id}`} className="space-y-3 px-4 py-3">
                        <div className="flex gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300" aria-hidden>
                                <HardHat className="h-4 w-4" />
                            </span>
                            <div className="min-w-0 space-y-0.5">
                                <p className="text-sm font-semibold">{o.obra} sigue en preparación</p>
                                <p className="text-xs text-foreground/80">Tiene {trabajadores(o.dotacion)} y nadie ha pasado la lista todavía</p>
                                {o.encargado && <p className="truncate text-xs text-muted-foreground">Encargado: {o.encargado}</p>}
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {/* eslint-disable-next-line no-restricted-syntax -- acción de la fila del panel */}
                            <button type="button" onClick={() => { onCerrar(); onYaEmpezo(o); }}
                                className="inline-flex min-h-9 flex-1 basis-32 items-center justify-center gap-1.5 rounded-full bg-brand-primary px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-primary/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 focus-visible:ring-offset-1">
                                Ya empezó… <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            {/* eslint-disable-next-line no-restricted-syntax -- acción secundaria de la fila del panel */}
                            <button type="button" onClick={() => { void shareViaWhatsApp(mensajePreguntarPreparacion(o.obra)); }}
                                className="inline-flex min-h-9 flex-1 basis-32 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40">
                                <WhatsAppIcon className="h-3.5 w-3.5 shrink-0 text-green-700 dark:text-green-300" /> Preguntarle
                            </button>
                        </div>
                    </li>
                ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/50 px-4 py-2.5">
                <p className="text-xs text-muted-foreground">Se queda aquí hasta que la lista se guarde.</p>
                {/* eslint-disable-next-line no-restricted-syntax -- enlace del pie del panel */}
                <button type="button" onClick={() => { onCerrar(); navigate('/', { state: { abrirInicio: 'asistencia' } }); }}
                    className={cn('rounded-md text-xs font-semibold text-green-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 dark:text-green-300')}>
                    Ver el detalle
                </button>
            </div>
        </>
    );
};

/** Desde qué día pasa lista una obra «En preparación» («Ya empezó…»). Sigue abierta aunque la campana se cierre. */
export const VentanaYaEmpezo: React.FC<{ obra: ObraEnPreparacion | null; hoy: string; onCerrar: () => void }> = ({ obra, hoy, onCerrar }) => obra && (
    <Modal isOpen onClose={onCerrar} title={`Asistencia · ${obra.obra}`} size="sm"
        description="Ponga desde qué día pasa lista: desde ahí avisa si un día queda sin lista.">
        <PanelAsistenciaObra sinTitulo obraId={obra.obra_id} obraNombre={obra.obra}
            inicial={{ estado: 'desde', fecha: hoy }} onCerrar={onCerrar} />
    </Modal>
);
