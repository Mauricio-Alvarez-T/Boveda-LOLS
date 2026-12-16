/**
 * Un registro de la lista del Historial, como las cards de Gestiones → Solicitudes (2026-12-16).
 *
 * TODA la card abre el detalle (el dueño: «ir a pinchar ese botón al final es medio XD»). No es un <button>
 * que envuelve otros botones (HTML inválido, y el clic en «quién» abriría el detalle): el título es el botón
 * principal y se ESTIRA sobre la card con `after:absolute after:inset-0`. Quién lo hizo, el módulo y la lupa
 * de la entidad van encima (`relative z-10`) y filtran sin abrir el detalle.
 */
import React from 'react';
import {
    Plus, Pencil, Trash2, Download, Printer, FileSignature, Upload, Mail, LogIn, Eye, CheckCircle2, UserMinus,
    UserPlus, PackageOpen, PackageCheck, Ban, ShieldCheck, ChevronRight, Search, UserRound, type LucideIcon,
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '../../utils/cn';
import { IconButton } from '../ui/IconButton';
import { normalizeLogDetail, getModuloLabel } from '../../utils/logNormalizer';
import { describirAccion, resumenRegistro, fechaHoraCompleta, CLASES_TONO, type AccionVisible } from '../../utils/historialRegistro';
import type { LogHistorial } from './tipos';

/** Ícono por la etiqueta del badge (el verbo real, no el ENUM). */
const ICONO: Record<string, LucideIcon> = {
    CREAR: Plus, EDITAR: Pencil, BORRAR: Trash2, DESCARGAR: Download, IMPRIMIR: Printer, EMITIR: FileSignature,
    SUBIR: Upload, CORREO: Mail, ACCESO: LogIn, 'VER COMO': Eye, APROBAR: CheckCircle2, DESVINCULAR: UserMinus,
    REINGRESAR: UserPlus, RETIRAR: PackageOpen, RECIBIR: PackageCheck, ANULAR: Ban, PERMISOS: ShieldCheck,
};

/**
 * Cuadro del ícono. Color SOLO cuando significa algo (diseno.md, regla 4): rojo = borró/anuló/desvinculó,
 * verde = creó/emitió/aprobó, marca = acceso. Editar y leer van neutros: son la mayoría de las filas y en
 * ámbar la lista entera quedaría pintada (el badge ya dice EDITAR).
 */
const CLASES_ICONO: Record<AccionVisible['tono'], string> = {
    crear: 'bg-brand-accent/10 text-brand-accent',
    editar: 'bg-muted text-muted-foreground',
    borrar: 'bg-destructive/10 text-destructive',
    leer: 'bg-muted text-muted-foreground',
    acceso: 'bg-brand-primary/10 text-brand-primary',
    otro: 'bg-muted text-muted-foreground',
};

/** Enlace de texto que filtra (quién / módulo). Por encima del botón estirado. */
const EnlaceFiltro: React.FC<{ onClick: () => void; title: string; children: React.ReactNode }> = ({ onClick, title, children }) => (
    // eslint-disable-next-line no-restricted-syntax -- enlace de texto inline que filtra la lista; no es CTA ni botón-icono
    <button
        type="button"
        onClick={onClick}
        title={title}
        className="relative z-10 inline-flex min-w-0 max-w-full items-center gap-1 rounded-md font-semibold text-muted-foreground transition-colors hover:text-brand-primary hover:underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
    >
        {children}
    </button>
);

interface Props {
    log: LogHistorial;
    seleccionado: boolean;
    onAbrir: (log: LogHistorial) => void;
    onPersona: (usuarioId: number) => void;
    onModulo: (modulo: string) => void;
    onEntidad: (label: string) => void;
}

export const FilaRegistro: React.FC<Props> = React.memo(({ log, seleccionado, onAbrir, onPersona, onModulo, onEntidad }) => {
    const parsed = normalizeLogDetail(log.detalle);
    const accion = describirAccion(log, parsed);
    const resumen = resumenRegistro(log, parsed);
    const modulo = getModuloLabel(log.modulo);
    const titulo = log.entidad_label || modulo;
    const quien = log.usuario_nombre || 'Sistema';
    const fecha = new Date(log.created_at);
    const hora = Number.isNaN(fecha.getTime()) ? '' : format(fecha, 'HH:mm');
    const Icono = ICONO[accion.etiqueta] ?? Pencil;

    return (
        <article
            data-registro={log.id}
            className={cn(
                'group relative rounded-2xl border bg-card p-3 shadow-sm transition-[border-color,box-shadow,background-color] duration-150',
                seleccionado
                    ? 'border-brand-primary bg-brand-primary/5 shadow-md'
                    : 'border-border hover:border-brand-primary/40 hover:shadow-md',
            )}
        >
            {/* Compacta (2026-12-16): la lista es para mirar rápido; el detalle completo va en el panel. */}
            <div className="flex items-start gap-2.5">
                <span aria-hidden className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', CLASES_ICONO[accion.tono])}>
                    <Icono className="h-4 w-4" />
                </span>

                <div className="min-w-0 flex-1">
                    {/* El nombre puede ocupar dos líneas: cortado en «JUAN PÉRE…» no se identifica (celular). */}
                    <div className="flex min-w-0 items-start gap-2">
                        <span className={cn('mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-micro font-bold uppercase tracking-wider', CLASES_TONO[accion.tono])}>
                            {accion.etiqueta}
                        </span>
                        {/* eslint-disable-next-line no-restricted-syntax -- botón principal ESTIRADO sobre toda la card (after:inset-0): la card entera abre el detalle */}
                        <button
                            type="button"
                            onClick={() => onAbrir(log)}
                            aria-current={seleccionado ? 'true' : undefined}
                            className="min-w-0 line-clamp-2 break-words text-left text-ui font-semibold text-brand-dark focus:outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-brand-primary/50"
                        >
                            {titulo}
                            <span className="sr-only">: {accion.verbo.toLowerCase()} por {quien}. Ver detalle</span>
                        </button>
                    </div>

                    {resumen && (
                        <p className="mt-0.5 truncate text-label text-muted-foreground" title={resumen}>{resumen}</p>
                    )}

                    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-caption">
                        {log.usuario_id ? (
                            <EnlaceFiltro onClick={() => onPersona(log.usuario_id!)} title={`Ver todo lo que hizo ${quien}`}>
                                <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                <span className="truncate">{quien}</span>
                            </EnlaceFiltro>
                        ) : (
                            <span className="font-semibold text-muted-foreground">{quien}</span>
                        )}
                        {log.entidad_label && (
                            <>
                                <span aria-hidden className="text-muted-foreground/60">·</span>
                                <EnlaceFiltro onClick={() => onModulo(log.modulo)} title={`Ver todo en ${modulo}`}>
                                    <span className="truncate">{modulo}</span>
                                </EnlaceFiltro>
                            </>
                        )}
                    </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="text-caption font-semibold tabular-nums text-brand-dark" title={fechaHoraCompleta(log.created_at)}>{hora}</span>
                    <div className="flex items-center gap-0.5">
                        {log.entidad_label && (
                            <IconButton
                                size="sm"
                                onClick={() => onEntidad(log.entidad_label!)}
                                title={`Ver todo sobre «${log.entidad_label}»`}
                                aria-label={`Ver todo sobre ${log.entidad_label}`}
                                className="relative z-10 h-7 w-7"
                                icon={<Search className="h-3.5 w-3.5" />}
                            />
                        )}
                        <ChevronRight aria-hidden className={cn('h-4 w-4 transition-transform', seleccionado ? 'text-brand-primary' : 'text-muted-foreground group-hover:translate-x-0.5')} />
                    </div>
                </div>
            </div>
        </article>
    );
});
FilaRegistro.displayName = 'FilaRegistro';
