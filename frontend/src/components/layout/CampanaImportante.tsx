/**
 * Campana «Importante» junto al nombre (Marcos 2026-11-18, opción A del lienzo: «que le llegue a su perfil importante
 * si alguien se olvidó de pasar lista»). La ve quien puede marcar días pasados (`asistencia.dias_pasados`, RR.HH.):
 * solo aparece si alguna obra no pasó la lista en el último mes, roja y con el número de obras. Al abrirla, cada obra
 * con sus días, el encargado, «Pasar la lista» (Asistencia en esa obra y el día más reciente) y «Pedir la lista» por
 * WhatsApp. Se queda hasta que la lista se guarde: vuelve a preguntar al cambiar de pantalla, al guardar la
 * asistencia y cada 5 minutos. No sale en «Ver como».
 *
 * También avisa las obras «En preparación» que ya tienen trabajadores (Marcos 2026-11-20, mig 156: «que a Daphne
 * también le llegue un mensaje de advertencia sobre una obra que está en preparación»), en ámbar: «Ya empezó…» abre
 * las tres opciones de asistencia de la obra (para poner desde qué día pasa lista) y «Preguntarle» por WhatsApp.
 *
 * Super Administrador (Marcos y Mauricio, por control; 2026-11-26: «no tiene que quedarse a vivir el número»): al abrirla
 * el número rojo se va y la campana queda gris; vuelve roja solo con un aviso nuevo (`campanaVistos`).
 *
 * Los datos salen de `useAvisosImportantes` y la lista de `ListaImportante`: los comparte el menú de la isla de
 * Asistencia en el celular, que va sin esta barra (Marcos 2026-12-15).
 */
import React, { useState } from 'react';
import { Bell } from 'lucide-react';

import { useCierreExterno } from '../../hooks/useCierreExterno';
import { cn } from '../../utils/cn';
import type { ObraEnPreparacion } from '../dashboard/widgets/resumenSinLista';
import { ListaImportante, VentanaYaEmpezo } from './ListaImportante';
import { useAvisosImportantes } from './useAvisosImportantes';

export const CampanaImportante: React.FC = () => {
    const avisos = useAvisosImportantes();
    const { n, nuevos, texto } = avisos;
    /** Obra en preparación a la que se le está poniendo desde qué día pasa lista («Ya empezó…»). */
    const [yaEmpezo, setYaEmpezo] = useState<ObraEnPreparacion | null>(null);
    const [abierta, setAbierta] = useState(false);
    const ref = useCierreExterno({ abierto: abierta, alCerrar: () => setAbierta(false), escape: true, tactil: true });

    // La ventana de «Ya empezó…» se queda abierta aunque la campana se cierre (o se vaya al guardar).
    const ventana = <VentanaYaEmpezo obra={yaEmpezo} hoy={avisos.hoyPreparacion} onCerrar={() => setYaEmpezo(null)} />;
    if (n === 0) return ventana;
    const alAbrir = () => {
        if (!abierta) avisos.marcarVistos();
        setAbierta(v => !v);
    };

    return (
        <div className="relative shrink-0" ref={ref}>
            {/* eslint-disable-next-line no-restricted-syntax -- campana del encabezado (círculo con número) */}
            <button type="button" onClick={alAbrir} aria-expanded={abierta} aria-haspopup="true"
                aria-label={`Importante: ${texto}${nuevos === 0 ? ' (ya visto)' : ''}`}
                title={nuevos === 0 ? 'Importante (ya lo vio)' : 'Importante'}
                className={cn('relative flex h-10 w-10 items-center justify-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40',
                    nuevos > 0
                        ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/50'
                        : 'border-border bg-card text-muted-foreground hover:bg-muted')}>
                <Bell className="h-5 w-5" aria-hidden />
                {nuevos > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-card bg-red-600 px-1 text-label font-bold text-white tabular-nums" aria-hidden>
                        {nuevos}
                    </span>
                )}
            </button>

            {abierta && (
                <section aria-label="Importante"
                    className="absolute right-0 top-full z-[60] mt-2 w-[min(23rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-border bg-popover text-foreground shadow-[var(--shadow-lg)]">
                    <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                        <h2 className="text-sm font-bold">Importante</h2>
                        <span className="rounded-full bg-red-600 px-2 py-0.5 text-label font-bold text-white tabular-nums">{n}</span>
                    </div>
                    <ListaImportante avisos={avisos} onCerrar={() => setAbierta(false)} onYaEmpezo={setYaEmpezo} />
                </section>
            )}
            {ventana}
        </div>
    );
};

export default CampanaImportante;
