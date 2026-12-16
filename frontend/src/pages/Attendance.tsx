import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'framer-motion';
import { useSearchParams } from 'react-router-dom';
import { CheckSquare, ClipboardList } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useObra } from '../context/ObraContext';
import { useSinBarraMovil } from '../context/PageHeaderContext';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { cn } from '../utils/cn';
import { flagOff } from '../utils/flags';
import { asistenciaSinBarra } from '../components/attendance/islaGuardar';
import AttendanceDailyTab from '../components/attendance/AttendanceDailyTab';
import ActividadesSugeridasTab from '../components/attendance/actividades/ActividadesSugeridasTab';
import ActividadesErrorBoundary from '../components/attendance/actividades/ActividadesErrorBoundary';
import HojaActividades from '../components/attendance/actividades/HojaActividades';
import { useHojaActividades } from '../components/attendance/actividades/useHojaActividades';
import { PestanasElasticas } from '../components/ui/PestanasElasticas';

type TabKey = 'diaria' | 'actividades';

interface TabDef {
    key: TabKey;
    label: string;
    shortLabel: string;
    icon: React.ElementType;
    show: boolean;
}

/**
 * Página Asistencia con sistema de tabs.
 *
 * Tabs:
 *   - "Asistencia"  → toda la funcionalidad original (AttendanceDailyTab).
 *                     El Reporte Mensual vive en un botón compacto del header
 *                     (AttendanceHeaderActions), junto al filtro de empresa.
 *   - "Actividades" → lista de trabajadores en actividades sugeridas, por obra y
 *                     semana (requiere permiso asistencia.actividades_sugeridas.ver
 *                     y obra seleccionada para crear/editar).
 *
 * En el celular «Actividades» no es otra pestaña: es una hoja que sube sobre la lista de asistencia (HojaActividades,
 * Marcos 2026-12-16). La lista queda montada detrás, con lo que se estaba marcando.
 *
 * La pestaña activa se persiste en query param `?tab=` para permitir
 * deep-link y recargar manteniendo el contexto.
 */
const AttendancePage: React.FC = () => {
    const { hasPermission } = useAuth();
    const { selectedObra, isLoading: cargandoObras } = useObra();
    const [searchParams, setSearchParams] = useSearchParams();
    const rawTab = searchParams.get('tab') as TabKey | null;
    const activeTab: TabKey = rawTab === 'actividades' ? rawTab : 'diaria';

    const esCelular = useMediaQuery('(max-width: 767.98px)');
    const hoja = useHojaActividades();

    const setActiveTab = (t: TabKey) => {
        if (esCelular) {
            if (t === 'actividades') hoja.abrir();
            return;
        }
        // actividadId solo aplica a la pestaña de actividades
        if (t !== 'actividades') searchParams.delete('actividadId');
        searchParams.set('tab', t);
        setSearchParams(searchParams, { replace: false });
    };

    // En el celular está también en «Todas las obras» (Marcos 2026-12-16: «no veo el botón de actividades»), para quien puede
    // ver todas. Espera a que carguen las obras: si no, pediría las listas de todas y al rato las de la obra guardada.
    const actividadesSinObra = esCelular && !cargandoObras && hasPermission('asistencia.tomar.global');
    const tabs: TabDef[] = [
        { key: 'diaria', label: 'Asistencia', shortLabel: 'Asistencia', icon: CheckSquare, show: true },
        {
            key: 'actividades',
            label: 'Actividades sugeridas',
            shortLabel: 'Actividades',
            icon: ClipboardList,
            show: hasPermission('asistencia.actividades_sugeridas.ver') && (!!selectedObra || actividadesSinObra),
        },
    ];
    const visibleTabs = tabs.filter(t => t.show);

    // Si la tab activa no es visible (ej: actividades sin permiso), forzar diaria
    const tabElegida: TabKey = visibleTabs.find(t => t.key === activeTab)
        ? activeTab
        : 'diaria';
    const hojaAbierta = esCelular && tabElegida === 'actividades';
    const effectiveTab: TabKey = hojaAbierta ? 'diaria' : tabElegida;

    // Celular: pasar lista va sin barra arriba ni pestañas (9A, Marcos 2026-12-15); todo está en la isla de abajo.
    const sinBarra = effectiveTab === 'diaria' && asistenciaSinBarra({
        obra: selectedObra && { participa: !flagOff(selectedObra.participa_asistencia) },
        puedeGlobal: hasPermission('asistencia.tomar.global'),
    });
    useSinBarraMovil(sinBarra);

    return (
        <div className="flex flex-col flex-1 min-h-0 md:hasta-abajo gap-2">
            {/* Tab bar — solo en MÓVIL (en desktop el ícono de Actividades vive en AttendanceSummaryRow) y solo donde hay
                barra arriba: al pasar lista, «Actividades» está en el menú de la isla. */}
            {visibleTabs.length > 1 && !sinBarra && (
                <div className="md:hidden flex items-center p-1 bg-card/95 backdrop-blur-xl rounded-2xl border border-border shrink-0 overflow-x-auto scrollbar-none">
                    <PestanasElasticas
                        opciones={visibleTabs}
                        activa={effectiveTab}
                        onCambiar={setActiveTab}
                        aria-label="Secciones de asistencia"
                        claseFila="gap-0.5 w-full"
                        // `text-base`: el tamaño que siempre se vio (el `text-label` lo borraba `cn()` antes de
                        // conocer los tamaños propios); igual que las pestañas de Inventario.
                        claseOpcion="flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-base font-bold uppercase tracking-wider whitespace-nowrap"
                        claseInactiva="text-muted-foreground hover:bg-background hover:text-brand-dark"
                        render={(tab) => {
                            const TabIcon = tab.icon;
                            return (
                                <>
                                    <TabIcon className="h-4 w-4 shrink-0" />
                                    <span>{tab.shortLabel}</span>
                                </>
                            );
                        }}
                    />
                </div>
            )}

            {/* Tab content con remount al cambiar tab. Sin fundido ni salida (dueño 2026-10-22): arrancaba en blanco
                al entrar a Asistencia y, con `mode="wait"`, dejaba un hueco al cambiar de pestaña — en Chrome, parpadeo. */}
                <div
                    key={effectiveTab}
                    // Con la hoja de Actividades arriba, la lista se aleja un poco y no se puede tocar. Sin la hoja no lleva
                    // `scale` ni `translate`: harían que los `fixed` de adentro se midieran contra esta caja.
                    inert={hojaAbierta}
                    className={cn(
                        'flex-1 min-h-0 flex flex-col max-md:origin-top max-md:transition-[scale,translate] max-md:duration-[420ms] max-md:ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
                        hojaAbierta && 'scale-[0.94] translate-y-2'
                    )}
                >
                    {effectiveTab === 'diaria' && (
                        <AttendanceDailyTab
                            sinBarra={sinBarra}
                            onGoActividades={
                                visibleTabs.some(t => t.key === 'actividades')
                                    ? () => setActiveTab('actividades')
                                    : undefined
                            }
                        />
                    )}
                    {effectiveTab === 'actividades' && (
                        <ActividadesErrorBoundary>
                            <ActividadesSugeridasTab />
                        </ActividadesErrorBoundary>
                    )}
                </div>

            {createPortal(
                <AnimatePresence>
                    {hojaAbierta && <HojaActividades key="actividades" nav={hoja} obraNombre={selectedObra?.nombre ?? null} />}
                </AnimatePresence>,
                document.body
            )}
        </div>
    );
};

export default AttendancePage;
