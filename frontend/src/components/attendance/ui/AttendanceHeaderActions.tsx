import React, { useState } from 'react';
import { Save, MoreHorizontal, FileDown, CalendarRange, CopyPlus, Plus, Building2, Check, Eraser, CircleCheck, Lock, TreePalm } from 'lucide-react';
import { Button } from '../../ui/Button';
import { MarcaEstado, type EstadoMarca } from '../../ui/MarcaEstado';
import type { EstadoBotonGuardar } from '../listaGuardada';
import RequirePermission from '../../auth/RequirePermission';
import WhatsAppIcon from '../../ui/WhatsAppIcon';
import { cn } from '../../../utils/cn';
import { usePosicionFlotante } from '../../../hooks/usePosicionFlotante';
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
    /** Reporte mensual — selección de período + exportar (botón compacto en mobile). */
    reportMonth: string;
    reportYear: string;
    setReportMonth: (val: string) => void;
    setReportYear: (val: string) => void;
    /** Abre «Vacaciones masivas» (mig 175: RR.HH.). */
    onVacaciones?: () => void;
}

/**
 * Header actions for the Attendance page.
 *
 * Layout strategy by breakpoint:
 *   - Mobile (<md):    Filtros (+) + Reporte (solo iconos). Guardar, la lupa y el WhatsApp viven en la isla
 *                      de abajo de la lista (IslaGuardarMovil, 2026-12-15).
 *                      El "+" abre un popover con el selector de empresa.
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
    reportMonth,
    reportYear,
    setReportMonth,
    setReportYear,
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
            {/*  MOBILE (<md): Filtros (+) + Reporte               */}
            {/*  Resto (Excel, Feriado, Repetir) viven en la       */}
            {/*  pestaña "Más" del header de tabs.                 */}
            {/* ═══════════════════════════════════════════ */}
            <div className="flex md:hidden items-center gap-1.5 h-full">
                <MobileFilterMenu
                    selectedEmpresaId={selectedEmpresaId}
                    setSelectedEmpresaId={setSelectedEmpresaId}
                    availableEmpresas={availableEmpresas}
                />

                {hasPermission('asistencia.exportar_excel') && (
                    <MobileReportMenu
                        reportMonth={reportMonth}
                        reportYear={reportYear}
                        setReportMonth={setReportMonth}
                        setReportYear={setReportYear}
                        handleExportExcel={handleExportExcel}
                    />
                )}

                {/* WhatsApp y la lupa bajaron a la isla de abajo (IslaGuardarMovil, 2026-12-15): el WhatsApp se activa al guardar. */}
            </div>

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

                {onVacaciones && (
                    <RequirePermission permiso="asistencia.vacaciones_masivas">
                        <Button
                            onClick={onVacaciones}
                            variant="glass"
                            disabled={loading || !hasWorkers}
                            title="Vacaciones: ponerlas a varios trabajadores a la vez"
                            aria-label="Vacaciones a varios trabajadores"
                            className="hidden lg:flex h-9 w-9 2xl:w-auto p-0 2xl:px-3 items-center justify-center gap-1.5 rounded-xl bg-card border border-border text-muted-foreground shadow-sm hover:text-brand-primary"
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
                            <TreePalm className="h-4 w-4 text-muted-foreground" />
                            Vacaciones a varios
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

/* ------------------------------------------------------------------ */
/*  MobileFilterMenu — botón "+" visible solo en mobile (<md).        */
/*  Despliega un popover con el selector de empresa, sin navegar      */
/*  a la pestaña "Más".                                               */
/* ------------------------------------------------------------------ */
interface MobileFilterMenuProps {
    selectedEmpresaId: number | null;
    setSelectedEmpresaId: (val: number | null) => void;
    availableEmpresas: { id: number; nombre: string }[];
}

const MobileFilterMenu: React.FC<MobileFilterMenuProps> = ({
    selectedEmpresaId, setSelectedEmpresaId, availableEmpresas
}) => {
    const [open, setOpen] = useState(false);
    const cerrar = () => setOpen(false);

    // El popover es `fixed left-3 right-3`: el ancho lo pone el CSS (a propósito, en mobile ocupa el
    // viewport) y de la aritmética solo se usa la vertical → variante 'hoja'. Antes el `top` se medía UNA
    // vez al abrir y el menú se quedaba clavado al viewport mientras la página scrolleaba debajo.
    const { disparadorRef: buttonRef, flotanteRef: popoverRef, estilo, medir } =
        usePosicionFlotante<HTMLButtonElement>({ abierto: open, alCerrar: cerrar, variante: 'hoja', separacion: 8 });
    const wrapperRef = useCierreExterno({ abierto: open, alCerrar: cerrar, extras: [popoverRef], escape: true });

    const hasActiveFilter = selectedEmpresaId !== null;

    const handleSelect = (id: number | null) => {
        setSelectedEmpresaId(id);
        setOpen(false);
    };

    return (
        <div ref={wrapperRef} className="relative md:hidden">
            {/* eslint-disable-next-line no-restricted-syntax -- trigger "+" de popover con badge de filtro activo + ref de posición; IconButton (sin badge/ref) no aplica */}
            <button
                ref={buttonRef}
                onClick={() => { if (open) cerrar(); else { medir(); setOpen(true); } }}
                className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-xl border transition-all shrink-0 relative",
                    open
                        ? "bg-brand-dark text-white border-transparent shadow-lg"
                        : hasActiveFilter
                            ? "bg-brand-primary text-white border-transparent shadow-md"
                            : "bg-card text-brand-primary border-border shadow-sm hover:border-brand-primary/30"
                )}
                title="Filtros"
            >
                <Plus className={cn("h-5 w-5 transition-transform duration-200", open && "rotate-45")} />
                {hasActiveFilter && !open && (
                    <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 bg-brand-primary rounded-full border-2 border-card" />
                )}
            </button>

            {open && estilo && (
                /* Popover: position fixed con left/right pegados al viewport → centrado natural en mobile */
                <div
                    ref={popoverRef}
                    style={estilo}
                    className="fixed left-3 right-3 bg-card rounded-2xl border border-border shadow-2xl z-[200] overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150 max-h-[70vh] flex flex-col"
                >
                    <div className="flex items-center gap-1.5 px-4 pt-3 pb-2 border-b border-border">
                        <Building2 className="h-3.5 w-3.5 text-muted-foreground/60" />
                        <label className="text-caption font-black uppercase text-muted-foreground/70 tracking-wider">Filtrar por empresa</label>
                    </div>

                    {/* `overscroll-contain`: al llegar al final la rueda no sigue scrolleando lo de atrás (regla §8.10). */}
                    <div className="flex-1 overflow-y-auto overscroll-contain py-1.5">
                        {/* eslint-disable-next-line no-restricted-syntax -- opción de menú radio (left-align texto + check); Button centra y rompe el patrón */}
                        <button
                            onClick={() => handleSelect(null)}
                            className={cn(
                                "w-full flex items-center justify-between gap-2 px-4 py-2.5 text-xs font-bold transition-colors",
                                selectedEmpresaId === null
                                    ? "bg-brand-primary/10 text-brand-primary"
                                    : "text-brand-dark hover:bg-background active:bg-background"
                            )}
                        >
                            <span className="truncate text-left">Todas las empresas</span>
                            {selectedEmpresaId === null && <Check className="h-4 w-4 shrink-0 text-brand-primary" />}
                        </button>

                        {availableEmpresas.map(emp => {
                            const isActive = selectedEmpresaId === emp.id;
                            return (
                                // eslint-disable-next-line no-restricted-syntax -- opción de menú radio (left-align texto + check); Button centra y rompe el patrón
                                <button
                                    key={emp.id}
                                    onClick={() => handleSelect(emp.id)}
                                    className={cn(
                                        "w-full flex items-center justify-between gap-2 px-4 py-2.5 text-xs font-bold transition-colors",
                                        isActive
                                            ? "bg-brand-primary/10 text-brand-primary"
                                            : "text-brand-dark hover:bg-background active:bg-background"
                                    )}
                                >
                                    <span className="truncate text-left">{emp.nombre}</span>
                                    {isActive && <Check className="h-4 w-4 shrink-0 text-brand-primary" />}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
};

/* ------------------------------------------------------------------ */
/*  MobileReportMenu — botón compacto (FileDown) visible solo en       */
/*  mobile (<md), junto al filtro de empresa. Despliega un popover con */
/*  los selectores Mes/Año + Exportar Excel. Rescata la funcionalidad  */
/*  de "Reporte Mensual" que antes vivía en la pestaña "Más".          */
/* ------------------------------------------------------------------ */
interface MobileReportMenuProps {
    reportMonth: string;
    reportYear: string;
    setReportMonth: (val: string) => void;
    setReportYear: (val: string) => void;
    handleExportExcel: () => void;
}

const MobileReportMenu: React.FC<MobileReportMenuProps> = ({
    reportMonth, reportYear, setReportMonth, setReportYear, handleExportExcel
}) => {
    const [open, setOpen] = useState(false);
    const cerrar = () => setOpen(false);

    // Mismo patrón que MobileFilterMenu: `fixed left-3 right-3` → solo la vertical (variante 'hoja').
    // `altoMax` ≈ el alto real del panel mes/año + botón; solo decide si hay que voltear hacia arriba.
    const { disparadorRef: buttonRef, flotanteRef: popoverRef, estilo, medir } = usePosicionFlotante<HTMLButtonElement>({
        abierto: open, alCerrar: cerrar, variante: 'hoja', separacion: 8, altoMax: 260,
    });
    const wrapperRef = useCierreExterno({ abierto: open, alCerrar: cerrar, extras: [popoverRef], escape: true });

    return (
        <div ref={wrapperRef} className="relative md:hidden">
            {/* eslint-disable-next-line no-restricted-syntax -- trigger de popover con ref de posición (igual que MobileFilterMenu); IconButton no expone ref/estado */}
            <button
                ref={buttonRef}
                onClick={() => { if (open) cerrar(); else { medir(); setOpen(true); } }}
                className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-xl border transition-all shrink-0",
                    open
                        ? "bg-brand-dark text-white border-transparent shadow-lg"
                        : "bg-card text-muted-foreground border-border shadow-sm hover:border-brand-primary/30"
                )}
                title="Reporte mensual"
            >
                <FileDown className="h-4 w-4" />
            </button>

            {open && estilo && (
                <div
                    ref={popoverRef}
                    style={estilo}
                    className="fixed left-3 right-3 bg-card rounded-2xl border border-border shadow-2xl z-[200] overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150"
                >
                    <div className="flex items-center gap-1.5 px-4 pt-3 pb-2 border-b border-border">
                        <FileDown className="h-3.5 w-3.5 text-muted-foreground/60" />
                        <label className="text-caption font-black uppercase text-muted-foreground/70 tracking-wider">Reporte mensual</label>
                    </div>

                    <div className="p-4 space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                            <label className="block">
                                <span className="text-caption font-bold uppercase tracking-wider text-muted-foreground/70 mb-1.5 block">Mes</span>
                                <select
                                    value={reportMonth}
                                    onChange={(e) => setReportMonth(e.target.value)}
                                    className="w-full h-11 bg-muted border border-border rounded-xl text-sm font-medium text-brand-dark px-3 outline-none focus:border-brand-primary cursor-pointer"
                                >
                                    {[
                                        ['01', 'Enero'], ['02', 'Febrero'], ['03', 'Marzo'], ['04', 'Abril'],
                                        ['05', 'Mayo'], ['06', 'Junio'], ['07', 'Julio'], ['08', 'Agosto'],
                                        ['09', 'Septiembre'], ['10', 'Octubre'], ['11', 'Noviembre'], ['12', 'Diciembre'],
                                    ].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                </select>
                            </label>
                            <label className="block">
                                <span className="text-caption font-bold uppercase tracking-wider text-muted-foreground/70 mb-1.5 block">Año</span>
                                <select
                                    value={reportYear}
                                    onChange={(e) => setReportYear(e.target.value)}
                                    className="w-full h-11 bg-muted border border-border rounded-xl text-sm font-medium text-brand-dark px-3 outline-none focus:border-brand-primary cursor-pointer"
                                >
                                    {['2024', '2025', '2026', '2027'].map(y => <option key={y} value={y}>{y}</option>)}
                                </select>
                            </label>
                        </div>
                        <Button
                            variant="primary"
                            onClick={() => { handleExportExcel(); setOpen(false); }}
                            leftIcon={<FileDown className="h-4 w-4" />}
                            className="w-full h-12 font-black uppercase tracking-wider text-xs shadow-md"
                        >
                            Exportar Excel
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
};
