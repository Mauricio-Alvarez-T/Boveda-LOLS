import React, { useState } from 'react';
import { Save, MoreHorizontal, FileDown, CalendarRange, CopyPlus, Eraser, CircleCheck, Lock, TreePalm } from 'lucide-react';
import { Button } from '../../ui/Button';
import { MarcaEstado, type EstadoMarca } from '../../ui/MarcaEstado';
import type { EstadoBotonGuardar } from '../listaGuardada';
import RequirePermission from '../../auth/RequirePermission';
import WhatsAppIcon from '../../ui/WhatsAppIcon';
import { cn } from '../../../utils/cn';
import { useCierreExterno } from '../../../hooks/useCierreExterno';

/**
 * Guardar según el estado de la lista del día (Marcos 2026-11-27, vista previa aprobada). Rojo a pedido suyo, aunque el
 * DS reserva el rojo para errores: «para que en terreno sepan y les recuerde el color». Reemplaza la luz ámbar de
 * «falta guardar» (`ui/AvisoPendiente`) que había en este botón desde el 2026-10-20.
 */
const COLOR_GUARDAR: Record<EstadoBotonGuardar, string> = {
    sin_guardar: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 shadow-red-600/20',
    guardada: '',
    cerrado: 'bg-muted text-muted-foreground border border-border shadow-none hover:bg-muted pointer-events-none',
    normal: '',
};
const TITULO_GUARDAR: Record<EstadoBotonGuardar, string> = {
    sin_guardar: 'Guardar: la lista de este día no está guardada',
    guardada: 'Lista guardada',
    cerrado: 'Día cerrado: solo RR.HH. puede marcarlo o corregirlo',
    normal: 'Guardar',
};

interface AttendanceHeaderActionsProps {
    handleShareWhatsApp: () => void;
    handleExportExcel: () => void;
    toggleFeriado: () => void;
    handleSave: () => void;
    saving: boolean;
    /** Resultado del último Guardar: en vez del ícono, el botón gira / dibuja check / dibuja cruz. */
    saveStatus: 'idle' | EstadoMarca;
    /** Color del Guardar (Marcos 2026-11-27): rojo sin guardar, verde guardada, gris con candado en día cerrado. */
    estadoGuardar?: EstadoBotonGuardar;
    loading: boolean;
    hasWorkers: boolean;
    hasPermission: (p: string) => boolean;
    isFeriado: boolean;
    isWeekend: boolean;
    selectedEmpresaId: number | null;
    setSelectedEmpresaId: (val: number | null) => void;
    availableEmpresas: { id: number, nombre: string }[];
    repetirDiaAnterior?: () => void;
    repeating?: boolean;
    isGlobal?: boolean;
    /** Abre el modal de borrado correctivo (goma de borrar) del día visible. */
    onBorrarAsistencia?: () => void;
    /** Abre «Vacaciones masivas» (mig 175: RR.HH.). */
    onVacaciones?: () => void;
}

/**
 * Header actions for the Attendance page.
 *
 * Layout strategy by breakpoint:
 *   - Mobile (<md):    Nada: la página va sin barra de arriba. Empresa, Reporte, Guardar, la lupa y el WhatsApp viven
 *                      en la isla de abajo de la lista y su menú (IslaGuardarMovil + MenuIslaMovil, 2026-12-15).
 *   - Tablet (md-lg):  Overflow "..." menu (holds WhatsApp/Excel/Repeat/Feriado/Empresa) + Save
 *   - Desktop (lg+):   Inline empresa filter + all action buttons + Save
 *
 * El buscador vive en <AttendanceSummaryRow /> para md+ y se abre con la lupa de la isla en mobile.
 */
export const AttendanceHeaderActions: React.FC<AttendanceHeaderActionsProps> = ({
    handleShareWhatsApp,
    handleExportExcel,
    toggleFeriado,
    handleSave,
    saving,
    saveStatus,
    estadoGuardar = 'normal',
    loading,
    hasWorkers,
    hasPermission,
    isFeriado,
    isWeekend,
    selectedEmpresaId,
    setSelectedEmpresaId,
    availableEmpresas,
    repetirDiaAnterior,
    repeating = false,
    isGlobal = false,
    onBorrarAsistencia,
    onVacaciones,
}) => {
    const isSaveDisabled = saving || loading || !hasWorkers || !hasPermission('asistencia.guardar') || isFeriado || isWeekend;
    const isRepeatDisabled = repeating || saving || loading || !hasWorkers || !hasPermission('asistencia.guardar') || isFeriado || isWeekend || !repetirDiaAnterior;
    const canSendWhatsApp = hasPermission('asistencia.enviar_whatsapp') && !isGlobal;
    // Guardar muestra el resultado donde el capataz está mirando (diseno.md §9). Sin
    // isLoading: el Button lo cambiaría por su propio Loader2 y taparía la marca.
    const marcandoGuardado = saveStatus !== 'idle';
    // Color del botón (Marcos 2026-11-27): rojo sin guardar, verde con visto guardada, gris con candado en un día
    // cerrado. Es el único recordatorio (sin franjas fijas). Mientras dibuja el resultado de un guardado manda ese
    // resultado: listo = verde, fallo = rojo.
    const estado: EstadoBotonGuardar = saveStatus === 'listo' ? 'guardada' : saveStatus === 'fallo' ? 'sin_guardar' : estadoGuardar;
    const iconoGuardar = marcandoGuardado
        ? <MarcaEstado estado={saveStatus} className="h-4 w-4" />
        : estado === 'guardada' ? <CircleCheck className="h-4 w-4" />
            : estado === 'cerrado' ? <Lock className="h-4 w-4" /> : <Save className="h-4 w-4" />;
    const textoGuardar = estado === 'guardada' ? 'Guardada' : estado === 'cerrado' ? 'Cerrado' : 'Guardar';
    const tituloGuardar = TITULO_GUARDAR[estado];
    const colorGuardar = COLOR_GUARDAR[estado];
    // Deshabilitado se agrisa como siempre; el día cerrado no: se lee entero (gris con candado).
    const apagarGuardar = isSaveDisabled && !marcandoGuardado && estado !== 'cerrado';

    return (
        <div className="flex items-center gap-2">
            {/* ═══════════════════════════════════════════ */}
            {/*  DESKTOP (lg+): filtro empresa              */}
            {/*  (Buscador ahora vive en AttendanceSummaryRow) */}
            {/* ═══════════════════════════════════════════ */}
            <div className="hidden lg:flex items-center gap-2 shrink-0">
                {/* Filtro empresa — caja propia */}
                <div className="bg-card/50 backdrop-blur-sm border border-border rounded-xl shadow-sm overflow-hidden shrink-0">
                    <select
                        value={selectedEmpresaId || ""}
                        onChange={(e) => setSelectedEmpresaId(e.target.value ? parseInt(e.target.value) : null)}
                        className="h-9 bg-transparent text-caption font-black uppercase text-muted-foreground/80 px-3 pr-8 min-w-[140px] max-w-[180px] 2xl:max-w-none truncate appearance-none cursor-pointer outline-none focus:text-brand-primary"
                        style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`, backgroundPosition: 'right 10px center', backgroundRepeat: 'no-repeat' }}
                    >
                        <option value="">Todas las Empresas</option>
                        {availableEmpresas.map(emp => (
                            <option key={emp.id} value={emp.id}>{emp.nombre}</option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="h-8 w-px bg-border/40 mx-0.5 hidden lg:block" />

            {/* ═══════════════════════════════════════════ */}
            {/*  DESKTOP (md+): action buttons             */}
            {/* ═══════════════════════════════════════════ */}
            <div className="hidden md:flex items-center gap-1">
                {/* Inline actions — visible only at lg+ */}
                <Button
                    onClick={handleShareWhatsApp}
                    variant="glass"
                    disabled={!canSendWhatsApp}
                    className={cn(
                        "hidden lg:flex h-9 w-9 p-0 items-center justify-center rounded-xl bg-card border border-border text-brand-primary shadow-sm",
                        canSendWhatsApp ? "hover:bg-brand-primary/5" : "opacity-40 grayscale pointer-events-none"
                    )}
                    title={isGlobal ? "Disponible al seleccionar una obra" : "Compartir por WhatsApp"}
                >
                    <WhatsAppIcon className="h-4 w-4 shrink-0" />
                </Button>
                <Button
                    onClick={handleExportExcel}
                    variant="glass"
                    disabled={!hasPermission('asistencia.exportar_excel')}
                    className={cn(
                        "hidden lg:flex h-9 w-9 p-0 items-center justify-center rounded-xl bg-card border border-border text-muted-foreground shadow-sm",
                        hasPermission('asistencia.exportar_excel') ? "hover:bg-background" : "opacity-40 grayscale pointer-events-none"
                    )}
                    title="Reporte Mensual"
                >
                    <FileDown className="h-4 w-4" />
                </Button>
                {repetirDiaAnterior && (
                    <Button
                        onClick={repetirDiaAnterior}
                        isLoading={repeating}
                        variant="glass"
                        disabled={isRepeatDisabled}
                        className={cn(
                            "hidden lg:flex h-9 w-9 p-0 items-center justify-center rounded-xl bg-card border border-border text-brand-primary shadow-sm transition-all",
                            isRepeatDisabled ? "opacity-40 grayscale pointer-events-none" : "hover:bg-brand-primary/5"
                        )}
                        title="Repetir día anterior: copiar el último día laboral registrado a este día (sin guardar)"
                    >
                        <CopyPlus className="h-4 w-4" />
                    </Button>
                )}
                <RequirePermission permiso="asistencia.feriado.gestionar">
                    <Button
                        onClick={toggleFeriado}
                        variant="glass"
                        disabled={isGlobal}
                        className={cn(
                            "hidden lg:flex h-9 w-9 p-0 items-center justify-center rounded-xl transition-all shadow-sm border relative",
                            "bg-card border-border text-muted-foreground",
                            isFeriado ? "hover:text-destructive hover:bg-destructive/10" : "hover:text-brand-primary",
                            isGlobal && "opacity-40 grayscale pointer-events-none"
                        )}
                        title={isGlobal ? "Disponible al seleccionar una obra" : (isFeriado ? "Quitar Feriado" : "Marcar Feriado")}
                    >
                        <CalendarRange className="h-4 w-4" />
                        {/* Regla de iconos: estado activo por badge, no por relleno del botón */}
                        {isFeriado && <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 bg-destructive rounded-full border-2 border-card" />}
                    </Button>
                </RequirePermission>

                {/* Amarillo a pedido de Daphne (2026-12-23): el color del estado V en la lista. */}
                {onVacaciones && (
                    <RequirePermission permiso="asistencia.vacaciones_masivas">
                        <Button
                            onClick={onVacaciones}
                            variant="glass"
                            disabled={loading || !hasWorkers}
                            title="Vacaciones: ponerlas a varios trabajadores a la vez"
                            aria-label="Vacaciones a varios trabajadores"
                            className="hidden lg:flex h-9 w-9 2xl:w-auto p-0 2xl:px-3 items-center justify-center gap-1.5 rounded-xl bg-yellow-300 border border-yellow-400 text-black shadow-sm hover:bg-yellow-400"
                        >
                            <TreePalm className="h-4 w-4 shrink-0" />
                            <span className="hidden 2xl:inline text-sm font-semibold">Vacaciones</span>
                        </Button>
                    </RequirePermission>
                )}

                {/* Overflow menu — visible at md only (below lg) */}
                <DesktopOverflowMenu
                    handleShareWhatsApp={handleShareWhatsApp}
                    handleExportExcel={handleExportExcel}
                    toggleFeriado={toggleFeriado}
                    repetirDiaAnterior={repetirDiaAnterior}
                    hasPermission={hasPermission}
                    isFeriado={isFeriado}
                    isRepeatDisabled={!!isRepeatDisabled}
                    repeating={repeating}
                    isGlobal={isGlobal}
                    selectedEmpresaId={selectedEmpresaId}
                    setSelectedEmpresaId={setSelectedEmpresaId}
                    availableEmpresas={availableEmpresas}
                    onVacaciones={hasWorkers && !loading ? onVacaciones : undefined}
                />

                {/* En el computador lleva texto: al lado está la goma (roja) y no deben confundirse. */}
                <Button
                    onClick={handleSave}
                    disabled={isSaveDisabled}
                    title={tituloGuardar}
                    aria-label={tituloGuardar}
                    className={cn(
                        "h-9 px-3 justify-center rounded-xl text-sm font-semibold shadow-lg shadow-brand-primary/20 shrink-0",
                        colorGuardar,
                        apagarGuardar && "opacity-40 grayscale pointer-events-none",
                        (marcandoGuardado || estado === 'cerrado') && "disabled:opacity-100"
                    )}
                >
                    {iconoGuardar}
                    <span>{textoGuardar}</span>
                </Button>

                {/* Goma de borrar: borrado correctivo de la asistencia guardada del día.
                    Misma gate que Guardar (quien guarda corrige). No se bloquea en
                    feriado/finde: el error que se corrige puede estar en cualquier día. */}
                {onBorrarAsistencia && (
                    <RequirePermission permiso="asistencia.guardar">
                        <Button
                            variant="ghost"
                            onClick={onBorrarAsistencia}
                            disabled={saving || loading || !hasWorkers}
                            title="Borrar asistencia del día (corrección)"
                            aria-label="Borrar asistencia del día"
                            className="h-9 w-9 p-0 justify-center rounded-xl text-destructive hover:text-destructive hover:bg-destructive/10"
                        >
                            <Eraser className="h-4 w-4" />
                        </Button>
                    </RequirePermission>
                )}
            </div>
        </div>
    );
};

/* ------------------------------------------------------------------ */
/*  Overflow menu for md-only (below lg) — holds actions + filters    */
/*  that are inline at lg+ but need to collapse to save space.        */
/* ------------------------------------------------------------------ */
interface DesktopOverflowMenuProps {
    handleShareWhatsApp: () => void;
    handleExportExcel: () => void;
    toggleFeriado: () => void;
    repetirDiaAnterior?: () => void;
    hasPermission: (p: string) => boolean;
    isFeriado: boolean;
    isRepeatDisabled: boolean;
    repeating: boolean;
    isGlobal?: boolean;
    selectedEmpresaId: number | null;
    setSelectedEmpresaId: (val: number | null) => void;
    availableEmpresas: { id: number; nombre: string }[];
    onVacaciones?: () => void;
}

const DesktopOverflowMenu: React.FC<DesktopOverflowMenuProps> = ({
    handleShareWhatsApp, handleExportExcel, toggleFeriado,
    repetirDiaAnterior, hasPermission, isFeriado, isRepeatDisabled, repeating, isGlobal = false,
    selectedEmpresaId, setSelectedEmpresaId, availableEmpresas, onVacaciones
}) => {
    const [open, setOpen] = useState(false);
    // Menú `absolute` dentro de un `relative`: no necesita colocación, solo cerrarse al tocar fuera.
    const ref = useCierreExterno({ abierto: open, alCerrar: () => setOpen(false) });

    return (
        <div ref={ref} className="relative lg:hidden">
            {/* eslint-disable-next-line no-restricted-syntax -- trigger de dropdown (estado abierto/cerrado, shape rounded-xl custom); IconButton no encaja */}
            <button
                onClick={() => setOpen(v => !v)}
                className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-xl border transition-all",
                    open
                        ? "bg-brand-primary text-white border-transparent shadow-lg"
                        : "bg-card text-muted-foreground border-border shadow-sm hover:border-brand-primary/30"
                )}
            >
                <MoreHorizontal className="h-5 w-5" />
            </button>

            {open && (
                <div className="absolute top-full right-0 mt-2 w-56 bg-card rounded-xl border border-border shadow-xl z-[200] py-1.5 animate-in fade-in slide-in-from-top-2 duration-150">
                    {/* Empresa selector — only shown here below lg */}
                    <div className="px-3 py-2 border-b border-border">
                        <label className="text-micro font-black uppercase text-muted-foreground/60 tracking-wider block mb-1">Empresa</label>
                        <select
                            value={selectedEmpresaId || ""}
                            onChange={(e) => { setSelectedEmpresaId(e.target.value ? parseInt(e.target.value) : null); }}
                            className="w-full h-8 bg-muted border border-border rounded-lg text-label font-bold text-brand-dark px-2 outline-none focus:border-brand-primary cursor-pointer"
                        >
                            <option value="">Todas las Empresas</option>
                            {availableEmpresas.map(emp => (
                                <option key={emp.id} value={emp.id}>{emp.nombre}</option>
                            ))}
                        </select>
                    </div>

                    {/* eslint-disable-next-line no-restricted-syntax -- fila de menú dropdown (left-align icono+texto); Button centra y rompe el patrón de menú */}
                    <button
                        onClick={() => { handleShareWhatsApp(); setOpen(false); }}
                        disabled={!hasPermission('asistencia.enviar_whatsapp') || isGlobal}
                        title={isGlobal ? "Disponible al seleccionar una obra" : undefined}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-brand-dark hover:bg-background transition-colors disabled:opacity-40 disabled:pointer-events-none"
                    >
                        <WhatsAppIcon className="h-4 w-4 shrink-0 text-brand-primary" />
                        Compartir WhatsApp
                    </button>
                    {/* eslint-disable-next-line no-restricted-syntax -- fila de menú dropdown (left-align icono+texto); Button centra y rompe el patrón de menú */}
                    <button
                        onClick={() => { handleExportExcel(); setOpen(false); }}
                        disabled={!hasPermission('asistencia.exportar_excel')}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-brand-dark hover:bg-background transition-colors disabled:opacity-40 disabled:pointer-events-none"
                    >
                        <FileDown className="h-4 w-4 text-muted-foreground" />
                        Reporte Mensual
                    </button>
                    {repetirDiaAnterior && (
                        // eslint-disable-next-line no-restricted-syntax -- fila de menú dropdown (left-align icono+texto); Button centra y rompe el patrón de menú
                        <button
                            onClick={() => { repetirDiaAnterior(); setOpen(false); }}
                            disabled={isRepeatDisabled}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-brand-dark hover:bg-background transition-colors disabled:opacity-40 disabled:pointer-events-none"
                        >
                            <CopyPlus className="h-4 w-4 text-brand-primary" />
                            {repeating ? 'Copiando...' : 'Repetir día anterior'}
                        </button>
                    )}
                    {hasPermission('asistencia.feriado.gestionar') && (
                        // eslint-disable-next-line no-restricted-syntax -- fila de menú dropdown (left-align icono+texto); Button centra y rompe el patrón de menú
                        <button
                            onClick={() => { toggleFeriado(); setOpen(false); }}
                            disabled={isGlobal}
                            title={isGlobal ? "Disponible al seleccionar una obra" : undefined}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-brand-dark hover:bg-background transition-colors disabled:opacity-40 disabled:pointer-events-none"
                        >
                            <CalendarRange className={cn("h-4 w-4", isFeriado ? "text-destructive" : "text-muted-foreground")} />
                            {isFeriado ? 'Quitar Feriado' : 'Marcar Feriado'}
                        </button>
                    )}
                    {onVacaciones && hasPermission('asistencia.vacaciones_masivas') && (
                        // eslint-disable-next-line no-restricted-syntax -- fila de menú dropdown (left-align icono+texto); Button centra y rompe el patrón de menú
                        <button
                            onClick={() => { onVacaciones(); setOpen(false); }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-brand-dark hover:bg-background transition-colors"
                        >
                            <TreePalm className="h-4 w-4 text-yellow-600 dark:text-yellow-300" />
                            Vacaciones a varios
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};
