import React from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Calendar, CheckSquare, Users, BarChart3, Search, X, ClipboardList } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { NumeroRodante } from '../../ui/NumeroRodante';
import { BordeScroll } from '../../ui/BordeScroll';
import { useBordesScroll } from '../../../hooks/useBordesScroll';
import { useTheme } from '../../../context/ThemeContext';
import { fechaCorta } from '../cabeceraFecha';
import type { EstadoAsistencia } from '../../../types/entities';

// Estilo de los chips de estado. En claro el texto se oscurece sobre tinte pálido;
// en oscuro el tinte se hace más opaco y el texto se aclara para mantener contraste.
const chipStyle = (color: string, isActive: boolean, isDark: boolean): React.CSSProperties => ({
    backgroundColor: `color-mix(in srgb, ${color}, transparent ${isActive ? (isDark ? '60%' : '80%') : (isDark ? '80%' : '90%')})`,
    borderColor: `color-mix(in srgb, ${color}, transparent ${isActive ? (isDark ? '15%' : '30%') : (isDark ? '45%' : '60%')})`,
    color: isDark ? `color-mix(in srgb, ${color}, white 32%)` : `color-mix(in srgb, ${color}, black 45%)`,
    '--tw-ring-color': color,
} as React.CSSProperties);

interface AttendanceSummaryRowProps {
    date: string;
    setDate: (d: string) => void;
    navigateDate: (offset: number) => void;
    summary: {
        total: number;
        presentes: number;
        porcentaje: number;
        desglose: { count: number; estado: EstadoAsistencia }[];
    };
    hasActiveContext: boolean;
    statusFilter: number | null;
    onStatusFilter: (estadoId: number | null) => void;
    searchQuery: string;
    setSearchQuery: (val: string) => void;
    /** Callback para ir a la pestaña Actividades sugeridas. Si no se pasa, no se muestra el ícono. */
    onGoActividades?: () => void;
    /**
     * Celular (Marcos 2026-12-15): plegada (false) = fecha corta y contadores en una sola línea, como parte siempre;
     * abierta = selector de fecha con flechas arriba de los contadores. Se abre y se cierra con `onAlternarFecha`.
     */
    fechaAbierta?: boolean;
    onAlternarFecha?: () => void;
}

/** Lo que se lee en la cabecera plegada del celular: «Mar 15-12 ⌄». También lo dibuja la silueta de carga. */
export const RotuloFechaCorta: React.FC<{ date: string }> = ({ date }) => (
    <>
        <Calendar className="h-3.5 w-3.5 text-brand-primary/60" aria-hidden />
        {fechaCorta(date)}
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
    </>
);
/** Alto de 36 px a la vista; el `before` agranda la zona que se toca a 44 px. */
export const CLASE_FECHA_CORTA = "relative flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-1 text-sm font-black text-brand-dark before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']";

export const AttendanceSummaryRow: React.FC<AttendanceSummaryRowProps> = ({
    date,
    setDate,
    navigateDate,
    summary,
    hasActiveContext,
    statusFilter,
    onStatusFilter,
    searchQuery,
    setSearchQuery,
    onGoActividades,
    fechaAbierta = false,
    onAlternarFecha,
}) => {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === 'dark';
    // Franja de chips mobile: en 360 px los últimos estados quedan tras el borde derecho sin
    // barra visible; el degradado avisa que hay más (diseno.md §9). La firma son los ids, no la cantidad:
    // si el último TO pasa a ser el primer LM, el chip nuevo (de otro ancho) también se observa.
    const chips = useBordesScroll<HTMLDivElement>(summary.desglose.map(d => d.estado.id).join(','));

    // Tope: máximo 30 días futuros para selección de fecha (regla operativa).
    // Pasado no se limita. El navegador deshabilita días posteriores en el calendario.
    const maxFecha = new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];

    return (
        <>
            {/* Sub-header Móvil: Selector de Fecha y Estadísticas */}
            <div className={`md:hidden flex flex-col gap-2 px-4 bg-card border-b border-border shrink-0 ${fechaAbierta ? 'pt-4 pb-3' : 'py-2'}`}>
                {/* Entra con un fundido corto y sin animar el alto (la lista de abajo puede traer 183 filas). `initial={false}`:
                    al cambiar de día con el selector abierto la cabecera se monta de nuevo y no debe repetirlo. */}
                <AnimatePresence initial={false}>
                {fechaAbierta && (
                <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="flex items-center justify-between bg-card rounded-2xl p-1 border border-border shadow-sm">
                    <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-brand-primary active:bg-brand-primary/10 rounded-xl shrink-0" onClick={() => navigateDate(-1)}>
                        <ChevronLeft className="h-5 w-5" />
                    </Button>
                    <div className="flex-1 flex items-center justify-center gap-2">
                        <Calendar className="h-3.5 w-3.5 text-brand-primary/60" />
                        <input
                            type="date"
                            value={date}
                            max={maxFecha}
                            onChange={(e) => setDate(e.target.value)}
                            className="bg-transparent text-sm text-brand-dark font-black focus:outline-none text-center cursor-pointer uppercase tracking-tight"
                        />
                    </div>
                    <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-brand-primary active:bg-brand-primary/10 rounded-xl shrink-0" onClick={() => navigateDate(1)}>
                        <ChevronRight className="h-5 w-5" />
                    </Button>
                </motion.div>
                )}
                </AnimatePresence>

                <div className="relative flex items-center gap-2">
                    {!fechaAbierta && (
                        // eslint-disable-next-line no-restricted-syntax -- fecha corta de la cabecera plegada: texto que despliega el selector, no un botón de acción
                        <button type="button" onClick={onAlternarFecha} aria-expanded={false} aria-label={`${fechaCorta(date)}: cambiar la fecha`} className={CLASE_FECHA_CORTA}>
                            <RotuloFechaCorta date={date} />
                        </button>
                    )}
                    <div className="relative min-w-0 flex-1">
                    <div ref={chips.ref} className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
                        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-dark/5 rounded-xl border border-brand-dark/10 shrink-0">
                            <span className="text-xs font-black text-brand-dark tabular-nums"><NumeroRodante value={summary.total} /></span>
                            <span className="text-micro font-bold text-brand-dark/40 uppercase tracking-tighter">Total</span>
                        </div>
                        {summary.desglose.map(({ count, estado }) => {
                            const isActive = statusFilter === estado.id;
                            return (
                                <div
                                    key={estado.id}
                                    onClick={() => onStatusFilter(isActive ? null : estado.id)}
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-all shrink-0 cursor-pointer ${isActive ? 'ring-2 ring-offset-1 ring-offset-background shadow-md' : ''}`}
                                    style={chipStyle(estado.color, isActive, isDark)}
                                >
                                    <span className="text-micro font-black opacity-60 uppercase">{estado.codigo}</span>
                                    <span className="text-xs font-black tabular-nums"><NumeroRodante value={count} /></span>
                                </div>
                            );
                        })}
                    </div>
                    {/* Superficie del padre = bg-card, el degradado sale de `card` y se funde en ambos temas. */}
                    <BordeScroll lado="inicio" visible={chips.antes} />
                    <BordeScroll lado="fin" visible={chips.despues} />
                    </div>
                    {fechaAbierta && (
                        <IconButton
                            onClick={onAlternarFecha}
                            aria-expanded
                            aria-label="Cerrar el selector de fecha"
                            className="relative h-9 w-9 shrink-0 rounded-xl text-muted-foreground before:absolute before:-inset-1 before:content-['']"
                            icon={<ChevronUp className="h-5 w-5" />}
                        />
                    )}
                </div>
            </div>

            {/* Desktop:
                Izquierda (estática): icon + título + date picker + KPIs Total/Porcentaje.
                Derecha (dinámica):   chips clickeables de estados.
                Esto evita que la fecha cambie de posición según haya más o menos estados. */}
            <div className="min-h-[48px] border-b border-border bg-card/50 px-4 lg:px-5 py-2 shrink-0 hidden md:flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 shrink-0 flex-wrap">
                    <div className="flex items-center gap-3 shrink-0">
                        <div className="h-7 w-7 lg:h-8 lg:w-8 rounded-xl bg-muted flex items-center justify-center">
                            <CheckSquare className="h-3.5 w-3.5 lg:h-4 lg:w-4 text-muted-foreground" />
                        </div>
                        <h2 className="text-xs lg:text-sm font-bold text-brand-dark whitespace-nowrap">Registro Diario</h2>
                    </div>

                    {hasActiveContext && (
                        <>
                            {/* Date picker — siempre en posición fija junto al título */}
                            <div className="flex items-center bg-card/50 backdrop-blur-sm border border-border rounded-xl p-0.5 shadow-sm shrink-0">
                                <Button variant="ghost" size="icon" className="h-7 w-7 lg:h-8 lg:w-8 text-muted-foreground hover:text-brand-primary shrink-0" onClick={() => navigateDate(-1)}>
                                    <ChevronLeft className="h-4 w-4" />
                                </Button>
                                <div className="relative group flex items-center px-0.5">
                                    <input
                                        type="date"
                                        value={date}
                                        max={maxFecha}
                                        onChange={(e) => setDate(e.target.value)}
                                        className="w-[105px] lg:w-[115px] bg-transparent text-caption lg:text-label text-brand-dark font-black focus:outline-none text-center cursor-pointer"
                                    />
                                </div>
                                <Button variant="ghost" size="icon" className="h-7 w-7 lg:h-8 lg:w-8 text-muted-foreground hover:text-brand-primary shrink-0" onClick={() => navigateDate(1)}>
                                    <ChevronRight className="h-4 w-4" />
                                </Button>
                            </div>

                            {/* KPIs estáticos: Total + Porcentaje */}
                            <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
                                <div className="flex items-center gap-1 px-2 lg:px-3 py-1 bg-brand-dark/5 rounded-lg lg:rounded-xl border border-brand-dark/10 shrink-0">
                                    <Users className="h-3 w-3 lg:h-3.5 lg:w-3.5 text-brand-dark/60" />
                                    <span className="text-label lg:text-section font-black text-brand-dark uppercase tabular-nums"><NumeroRodante value={summary.total} /></span>
                                    <span className="text-micro lg:text-micro font-bold text-brand-dark/40 uppercase tracking-tighter hidden lg:inline">Total</span>
                                </div>
                                <div className="flex items-center gap-1 px-2 py-1 bg-brand-dark/5 rounded-lg lg:rounded-xl border border-brand-dark/10 shrink-0">
                                    <BarChart3 className="h-3 w-3 lg:h-3.5 lg:w-3.5 text-brand-dark/60" />
                                    <span className="text-label lg:text-section font-black text-brand-dark uppercase tabular-nums"><NumeroRodante value={summary.porcentaje} />%</span>
                                </div>
                            </div>

                            {/* Buscador + ícono Actividades sugeridas */}
                            <div className="flex items-center gap-1.5 shrink-0">
                                <div className="relative group">
                                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/60 transition-colors group-focus-within:text-brand-primary pointer-events-none" />
                                    <input
                                        type="text"
                                        placeholder="Buscar..."
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        className="h-7 lg:h-8 pl-8 pr-7 bg-card/50 backdrop-blur-sm border border-border rounded-lg lg:rounded-xl shadow-sm text-caption lg:text-label font-medium focus:outline-none focus:border-brand-primary/40 focus:ring-2 focus:ring-brand-primary/5 transition-all w-[150px] lg:w-[200px]"
                                    />
                                    {searchQuery && (
                                        <IconButton
                                            onClick={() => setSearchQuery('')}
                                            aria-label="Limpiar búsqueda"
                                            title="Limpiar búsqueda"
                                            className="absolute right-2 top-1/2 -translate-y-1/2 h-5 w-5 bg-muted-foreground/10 text-muted-foreground hover:bg-muted-foreground/20"
                                            icon={<X className="h-2.5 w-2.5" />}
                                        />
                                    )}
                                </div>
                                {/* Ícono Actividades sugeridas — solo visible si la pestaña está disponible */}
                                {onGoActividades && (
                                    <IconButton
                                        onClick={onGoActividades}
                                        aria-label="Actividades sugeridas"
                                        title="Actividades sugeridas"
                                        className="h-7 lg:h-8 w-7 lg:w-8 shrink-0 bg-card/50 backdrop-blur-sm border border-border rounded-lg lg:rounded-xl shadow-sm text-muted-foreground hover:text-brand-primary hover:border-brand-primary/40"
                                        icon={<ClipboardList className="h-3.5 w-3.5" />}
                                    />
                                )}
                            </div>
                        </>
                    )}
                </div>

                {/* Chips dinámicos de filtro por estado — al final, no afectan posición de la izq */}
                {hasActiveContext && summary.desglose.length > 0 && (
                    <div className="flex items-center gap-1.5 lg:gap-2 flex-wrap min-w-0 justify-end">
                        {summary.desglose.map(({ count, estado }) => {
                            const isActive = statusFilter === estado.id;
                            return (
                                <motion.div
                                    key={estado.id}
                                    initial={false}
                                    onClick={() => onStatusFilter(isActive ? null : estado.id)}
                                    className={`flex items-center gap-1 px-2 py-1 rounded-lg lg:rounded-xl border transition-all shrink-0 shadow-sm cursor-pointer hover:brightness-90 hover:shadow-md ${isActive ? 'ring-2 ring-offset-1 ring-offset-background shadow-md' : ''}`}
                                    style={chipStyle(estado.color, isActive, isDark)}
                                >
                                    <span className="text-micro lg:text-caption font-black opacity-70 uppercase tracking-widest">{estado.codigo}</span>
                                    <span className="text-label lg:text-section font-black tabular-nums"><NumeroRodante value={count} /></span>
                                </motion.div>
                            );
                        })}
                    </div>
                )}
            </div>
        </>
    );
};
