/**
 * Campos del panel de filtros de la grilla de Trabajadores.
 *
 * Rediseño 2026-09-16: de grid horizontal de 3 columnas a COLUMNA ÚNICA AGRUPADA, para vivir en el rail
 * vertical (`FiltrosRail`) y en la hoja móvil. El motivo lo dio el dueño: la pantalla se lee en vertical
 * (una fila = un trabajador), así que el panel no puede comerse el alto de la lista cada vez que se abre.
 *
 * Doce controles seguidos no se leen: van en cinco grupos plegables con contador, el patrón que coinciden
 * en recomendar Baymard, Pencil & Paper y Helios para filtros laterales. La estructura y el conteo están en
 * `filtrosPanel.ts` (puro, con test); acá solo se pintan.
 */
import React from 'react';
import {
    Building2, Briefcase, Users, UserCheck, FileText, CalendarPlus, CalendarMinus,
    ClipboardX, IdCard, CalendarClock, ChevronDown,
} from 'lucide-react';

import { FilterSelect, FilterToggle } from '../ui/Filters';
import { Button } from '../ui/Button';
import { cn } from '../../utils/cn';
import { GRUPOS, type GrupoFiltroId, type ValoresFiltros } from './filtrosPanel';

interface SelectOption {
    value: string | number;
    label: string;
}

interface FilterPanelProps {
    obras: SelectOption[];
    empresas: SelectOption[];
    cargos: SelectOption[];
    /** Tipos de documento obligatorios y activos, para "le falta este documento". */
    tiposObligatorios: SelectOption[];
    /** Valores de los controles y cómo cambiarlos (uno o varios a la vez). */
    filtros: ValoresFiltros;
    onCambio: (cambios: Partial<ValoresFiltros>) => void;
    /** Grupos desplegados y su contador de filtros puestos (los calcula `filtrosPanel.ts`). */
    abiertos: readonly GrupoFiltroId[];
    onToggleGrupo: (id: GrupoFiltroId) => void;
    conteos: Record<GrupoFiltroId, number>;
}

const INPUT_FECHA = "w-full border rounded-xl p-2.5 text-sm transition-all outline-none min-w-0 " +
    "bg-card border-border hover:border-brand-primary/40 text-brand-dark " +
    "focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary";

/** Rango de fechas apilado: dos date pickers nativos lado a lado no caben en una columna de 320px. */
const RangoFechas: React.FC<{
    icono: React.ReactNode;
    titulo: string;
    desde: string;
    hasta: string;
    setDesde: (v: string) => void;
    setHasta: (v: string) => void;
    ariaDesde: string;
    ariaHasta: string;
}> = ({ icono, titulo, desde, hasta, setDesde, setHasta, ariaDesde, ariaHasta }) => (
    <div className="space-y-2">
        <span className={cn(
            "text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-colors",
            (desde || hasta) ? "text-brand-primary" : "text-muted-foreground/60"
        )}>
            {icono} {titulo}
        </span>
        {([
            { valor: desde, set: setDesde, aria: ariaDesde, rotulo: 'Desde' },
            { valor: hasta, set: setHasta, aria: ariaHasta, rotulo: 'Hasta' },
        ] as const).map(({ valor, set, aria, rotulo }) => (
            <label key={aria} className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-caption font-semibold uppercase tracking-wider text-muted-foreground">{rotulo}</span>
                <input
                    type="date"
                    aria-label={aria}
                    value={valor}
                    onChange={(e) => set(e.target.value)}
                    className={cn(INPUT_FECHA, valor && "bg-brand-primary/[0.03] border-brand-primary ring-1 ring-brand-primary/20 text-brand-primary font-semibold")}
                />
            </label>
        ))}
    </div>
);

/** Cabecera plegable de un grupo, con el número de controles puestos adentro. */
const CabeceraGrupo: React.FC<{ titulo: string; abierto: boolean; conteo: number; onClick: () => void }> = ({ titulo, abierto, conteo, onClick }) => (
    <Button
        variant="ghost"
        size="sm"
        onClick={onClick}
        aria-expanded={abierto}
        className="w-full justify-between rounded-xl px-2 h-9 text-caption font-bold uppercase tracking-wider text-muted-foreground hover:text-brand-dark"
        rightIcon={<ChevronDown className={cn("h-4 w-4 transition-transform", abierto && "rotate-180")} />}
    >
        <span className="flex items-center gap-2 min-w-0">
            <span className="truncate">{titulo}</span>
            {conteo > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-primary px-1 text-micro font-bold text-white">
                    {conteo}
                </span>
            )}
        </span>
    </Button>
);

export const FilterPanel: React.FC<FilterPanelProps> = ({
    obras, empresas, cargos, tiposObligatorios, filtros, onCambio, abiertos, onToggleGrupo, conteos,
}) => {
    const contenido: Record<GrupoFiltroId, React.ReactNode> = {
        trabajo: (<>
            <FilterSelect
                label={<><Building2 className="h-4 w-4" /> Obra / Proyecto</>}
                options={obras}
                value={filtros.obra}
                onChange={(e) => onCambio({ obra: e.target.value })}
                placeholder="Todas las Obras"
            />
            <FilterSelect
                label={<><Building2 className="h-4 w-4" /> Empresa</>}
                options={empresas}
                value={filtros.empresa}
                onChange={(e) => onCambio({ empresa: e.target.value })}
                placeholder="Todas las Empresas"
            />
            <FilterSelect
                label={<><Briefcase className="h-4 w-4" /> Cargo</>}
                options={cargos}
                value={filtros.cargo}
                onChange={(e) => onCambio({ cargo: e.target.value })}
                placeholder="Todos los Cargos"
            />
            <FilterSelect
                label={<><Users className="h-4 w-4" /> Categoría</>}
                options={[
                    { value: 'obra', label: 'Personal de Obra' },
                    { value: 'operaciones', label: 'Operaciones' },
                    { value: 'rotativo', label: 'Personal Rotativo' }
                ]}
                value={filtros.categoria}
                onChange={(e) => onCambio({ categoria: e.target.value })}
                placeholder="Todas las Categorías"
            />
        </>),

        situacion: (<>
            <FilterSelect
                label={<><UserCheck className="h-4 w-4" /> Estado Contractual</>}
                options={[
                    { value: 'true', label: 'Solo Activos' },
                    { value: 'false', label: 'Solo Finiquitados' }
                ]}
                value={filtros.activo}
                onChange={(e) => onCambio({ activo: e.target.value })}
                placeholder="Todos los Estados"
            />
            {/* Antes era un toggle dibujado a mano acá; ahora usa la primitiva del DS. */}
            <FilterToggle
                label="Ausentes hoy"
                checked={filtros.ausentes}
                onChange={(v) => onCambio({ ausentes: v })}
            />
        </>),

        papeles: (<>
            <FilterSelect
                label={<><FileText className="h-4 w-4" /> Papeles obligatorios</>}
                options={[
                    { value: '100', label: 'Completos' },
                    { value: 'faltantes', label: 'Le faltan alguno' }
                ]}
                value={filtros.completitud}
                onChange={(e) => onCambio({ completitud: e.target.value })}
                placeholder="Cualquier estado"
            />
            {/* "Le faltan papeles" no es una tarea; "le falta LA ODI" sí. */}
            <FilterSelect
                label={<><ClipboardX className="h-4 w-4" /> Le falta este documento</>}
                value={filtros.docTipoFalta}
                onChange={(e) => onCambio({ docTipoFalta: e.target.value })}
                options={[{ value: '', label: 'Cualquiera' }, ...tiposObligatorios]}
                placeholder="Cualquiera"
            />
            {/* Vigencia ≠ completitud: "¿está el papel?" y "¿sirve el papel?" son dos preguntas.
                Cubre cualquier tipo con vigencia configurada, igual que la alerta del Inicio. */}
            <FilterSelect
                label={<><CalendarClock className="h-4 w-4" /> Vigencia de papeles</>}
                value={filtros.docVigencia}
                onChange={(e) => onCambio({ docVigencia: e.target.value })}
                options={[
                    { value: '', label: 'No filtrar' },
                    { value: 'vencido', label: 'Con alguno vencido' },
                    { value: '30', label: 'Vence en 30 días' },
                    { value: '60', label: 'Vence en 60 días' },
                    { value: '90', label: 'Vence en 90 días' },
                ]}
                placeholder="No filtrar"
            />
        </>),

        ficha: (
            /* Qué dato bloquea una gestión concreta. NO dice "listo para emitir": el contrato
               exige además representante de la empresa y sueldo del cargo, que no se pueden
               mirar desde este endpoint sin romper el gate de cargos.sueldo.ver. */
            <FilterSelect
                label={<><IdCard className="h-4 w-4" /> Falta en la ficha</>}
                value={filtros.faltaDato}
                onChange={(e) => onCambio({ faltaDato: e.target.value })}
                options={[
                    { value: '', label: 'No filtrar' },
                    { value: 'contrato', label: 'Datos personales del contrato' },
                    { value: 'pago', label: 'Datos para transferir' },
                    { value: 'tallas', label: 'Tallas de EPP' },
                ]}
                placeholder="No filtrar"
            />
        ),

        fechas: (<>
            <RangoFechas
                icono={<CalendarPlus className="h-4 w-4" />}
                titulo="Entró entre"
                desde={filtros.ingresoDesde} hasta={filtros.ingresoHasta}
                setDesde={(v) => onCambio({ ingresoDesde: v })} setHasta={(v) => onCambio({ ingresoHasta: v })}
                ariaDesde="Ingreso desde" ariaHasta="Ingreso hasta"
            />
            {/* Bajas del período. Además acota "finiquito pendiente" para que la lista sea manejable. */}
            <RangoFechas
                icono={<CalendarMinus className="h-4 w-4" />}
                titulo="Salió entre"
                desde={filtros.salidaDesde} hasta={filtros.salidaHasta}
                setDesde={(v) => onCambio({ salidaDesde: v })} setHasta={(v) => onCambio({ salidaHasta: v })}
                ariaDesde="Salida desde" ariaHasta="Salida hasta"
            />
        </>),
    };

    return (
        <div className="flex flex-col gap-1">
            {GRUPOS.map(grupo => {
                const abierto = abiertos.includes(grupo.id);
                return (
                    <div key={grupo.id} className="border-b border-border/60 last:border-b-0 pb-1">
                        <CabeceraGrupo
                            titulo={grupo.titulo}
                            abierto={abierto}
                            conteo={conteos[grupo.id]}
                            onClick={() => onToggleGrupo(grupo.id)}
                        />
                        {abierto && (
                            <div className="flex flex-col gap-4 px-1 pt-1 pb-4">
                                {contenido[grupo.id]}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
};
