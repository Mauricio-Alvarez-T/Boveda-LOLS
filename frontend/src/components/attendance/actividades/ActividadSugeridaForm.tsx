import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Save, X, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../ui/Button';
import { Select } from '../../ui/Select';
import api from '../../../services/api';
import { useObra } from '../../../context/ObraContext';
import { useActividadesSugeridas } from '../../../hooks/attendance/useActividadesSugeridas';
import { flagOff } from '../../../utils/flags';
import { aIso, lunesDeSemana, opcionesSemanas } from '../../../utils/semanas';
import WorkerCheckList from './WorkerCheckList';
import AddFromOtherObraModal from './AddFromOtherObraModal';
import type { Obra, Trabajador } from '../../../types/entities';

interface Props {
    /** Llamada cuando la lista se creó OK; recibe el id para navegar al detalle */
    onCreated: (id: number) => void;
    onCancel: () => void;
    /** Dentro de la hoja del celular: en «Todas las obras» la obra se elige aquí mismo, sin cambiar la de pasar lista. */
    enHoja?: boolean;
    /** Avisa si hay algo a medio armar (la hoja del celular pregunta antes de salir). */
    onSucio?: (sucio: boolean) => void;
}

/**
 * Form para armar una lista nueva de trabajadores en actividades sugeridas.
 * Inputs:
 *   - semana (selector: desde la semana pasada —dueño 2026-10-21— y por defecto la en curso;
 *     valor = lunes YYYY-MM-DD).
 *     Jefatura 2026-09-21: la lista NO fija un día.
 *   - obra anfitriona (del contexto, read-only)
 *   - selector de trabajadores (de la obra + opción "agregar de otra obra")
 *   - actividad sugerida por cargo (1 input por cargo con seleccionados)
 *   - observación global (textarea)
 * Sin horas (jefatura 2026-08-17): solo se registra asistió / no asistió.
 */
const ActividadSugeridaForm: React.FC<Props> = ({ onCreated, onCancel, enHoja = false, onSucio }) => {
    const { selectedObra: obraDeArriba, obras } = useObra();
    const [obraElegida, setObraElegida] = useState<Obra | null>(null);
    const selectedObra = obraDeArriba ?? obraElegida;
    const { crearLista } = useActividadesSugeridas();

    const hoy = aIso(new Date());
    const semanas = useMemo(() => opcionesSemanas(hoy), [hoy]);
    const [semana, setSemana] = useState<string>(() => lunesDeSemana(hoy));
    const [observacionesGlobales, setObservacionesGlobales] = useState('');
    const [observacionesPorCargo, setObservacionesPorCargo] = useState<Record<string, string>>({});
    const [workers, setWorkers] = useState<Trabajador[]>([]);
    const [externalWorkers, setExternalWorkers] = useState<Trabajador[]>([]);
    const [selected, setSelected] = useState<Set<number>>(new Set());
    const [showAddOther, setShowAddOther] = useState(false);
    const [saving, setSaving] = useState(false);

    const sucio = selected.size > 0 || externalWorkers.length > 0 || observacionesGlobales.trim() !== ''
        || Object.values(observacionesPorCargo).some(v => v.trim() !== '');
    useEffect(() => { onSucio?.(sucio); }, [sucio, onSucio]);

    // Cargar trabajadores de la obra anfitriona
    useEffect(() => {
        if (!selectedObra) return;
        api.get<{ data: Trabajador[] }>('/trabajadores', {
            params: { obra_id: selectedObra.id, activo: true, limit: 5000 }
        })
            .then(res => setWorkers(res.data.data))
            .catch(() => setWorkers([]));
    }, [selectedObra]);

    // Lista combinada (obra + externos)
    const allWorkers = useMemo(() => [...workers, ...externalWorkers], [workers, externalWorkers]);
    const allWorkerIds = useMemo(() => new Set(allWorkers.map(w => w.id)), [allWorkers]);

    // Cargos con al menos un trabajador seleccionado
    const cargosConSeleccion = useMemo(() => {
        const map: Record<number, string> = {};  // cargo_id -> cargo_nombre
        allWorkers.forEach(w => {
            if (selected.has(w.id) && w.cargo_id) {
                map[w.cargo_id] = w.cargo_nombre || `Cargo #${w.cargo_id}`;
            }
        });
        return Object.entries(map)
            .map(([id, nombre]) => ({ id: Number(id), nombre }))
            .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    }, [allWorkers, selected]);

    const toggleWorker = (id: number) => {
        setSelected(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const handleAddExternal = (newWorkers: Trabajador[]) => {
        // Agregar a la lista de externos sin duplicar
        const existing = new Set(allWorkerIds);
        const fresh = newWorkers.filter(w => !existing.has(w.id));
        setExternalWorkers(prev => [...prev, ...fresh]);
        // Auto-seleccionarlos
        setSelected(prev => {
            const next = new Set(prev);
            fresh.forEach(w => next.add(w.id));
            return next;
        });
    };

    const removeExternal = (id: number) => {
        setExternalWorkers(prev => prev.filter(w => w.id !== id));
        setSelected(prev => {
            const next = new Set(prev);
            next.delete(id);
            return next;
        });
    };

    const handleSave = async () => {
        if (!selectedObra) {
            toast.error('Selecciona una obra antes de continuar');
            return;
        }
        if (!semana) {
            toast.error('Selecciona la semana');
            return;
        }
        if (selected.size === 0) {
            toast.error('Selecciona al menos un trabajador');
            return;
        }

        const trabajadores = allWorkers
            .filter(w => selected.has(w.id))
            .map(w => ({
                trabajador_id: w.id,
                obra_origen_id: w.obra_id,
            }));

        // Solo guardar actividades por cargo si tienen texto
        const obsPorCargo: Record<string, string> = {};
        Object.entries(observacionesPorCargo).forEach(([k, v]) => {
            if (v && v.trim()) obsPorCargo[k] = v.trim();
        });

        setSaving(true);
        const result = await crearLista({
            obra_id: selectedObra.id,
            semana,
            observaciones_globales: observacionesGlobales.trim() || null,
            observaciones_por_cargo: Object.keys(obsPorCargo).length > 0 ? obsPorCargo : null,
            trabajadores,
        });
        setSaving(false);

        if (!result) return;
        if ('id' in result) {
            onCreated(result.id);
        } else if ('conflictExistingId' in result) {
            // Ya existe una lista para esa obra y semana: abrir la existente
            onCreated(result.conflictExistingId);
        }
    };

    if (!selectedObra && enHoja) {
        return (
            <Select
                label="¿Para qué obra es la lista?"
                aria-label="Obra de la lista"
                options={[{ value: '', label: 'Elige la obra' }, ...obras.filter(o => !flagOff(o.participa_asistencia)).map(o => ({ value: o.id, label: o.nombre }))]}
                value=""
                onChange={e => setObraElegida(obras.find(o => o.id === Number(e.target.value)) ?? null)}
            />
        );
    }

    if (!selectedObra) {
        return (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-2xl p-6 flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                    <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">Selecciona una obra</h3>
                    <p className="text-xs text-amber-800 dark:text-amber-300 mt-1">
                        Para armar una lista de trabajadores en actividades sugeridas debes tener una obra seleccionada en el header.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-5">
            {/* Cabecera: semana + obra (sin horas: jefatura 2026-08-17) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                    <Select
                        label="Semana"
                        options={semanas}
                        value={semana}
                        onChange={e => setSemana(e.target.value)}
                        helperText="La lista se asigna a una semana (lunes a viernes), no a un día. Si se te pasó, puedes armar la de la semana pasada."
                    />
                </div>
                <div>
                    <label className="text-label font-black uppercase tracking-wider text-brand-dark mb-1.5 block">
                        Obra anfitriona
                    </label>
                    <div className="h-10 px-3 bg-muted border border-border rounded-xl text-sm font-bold text-brand-dark flex items-center">
                        {selectedObra.nombre}
                    </div>
                </div>
            </div>

            {/* Lista trabajadores */}
            <div>
                <div className="flex items-baseline justify-between mb-2">
                    <h3 className="text-sm font-black text-brand-dark uppercase tracking-wider">
                        Trabajadores ({selected.size} seleccionados)
                    </h3>
                </div>
                <WorkerCheckList
                    workers={allWorkers}
                    selected={selected}
                    onToggle={toggleWorker}
                    obraAnfitrionaId={selectedObra.id}
                />
                {externalWorkers.length > 0 && (
                    <div className="mt-3 p-3 bg-muted/50 border border-border rounded-xl">
                        <p className="text-caption font-bold uppercase text-muted-foreground mb-2">Externos agregados</p>
                        <div className="flex flex-wrap gap-1.5">
                            {externalWorkers.map(w => (
                                <span key={w.id} className="inline-flex items-center gap-1 px-2 py-1 bg-card border border-border rounded-lg text-label font-semibold">
                                    {w.apellido_paterno} {w.nombres}
                                    {/* eslint-disable-next-line no-restricted-syntax -- X de quitar dentro de chip-tag (icono inline mínimo); IconButton fijo lo agranda */}
                                    <button onClick={() => removeExternal(w.id)} className="ml-0.5 hover:text-destructive">
                                        <X className="h-3 w-3" />
                                    </button>
                                </span>
                            ))}
                        </div>
                    </div>
                )}
                {/* eslint-disable-next-line no-restricted-syntax -- afordancia "agregar" dashed full-width (border punteado, patrón propio); Button no replica el dashed */}
                <button
                    type="button"
                    onClick={() => setShowAddOther(true)}
                    className="mt-3 w-full flex items-center justify-center gap-2 py-2.5 px-4 border-2 border-dashed border-border rounded-xl text-sm font-semibold text-muted-foreground hover:border-brand-primary hover:text-brand-primary transition-colors"
                >
                    <Plus className="h-4 w-4" />
                    Agregar trabajadores de otra obra
                </button>
            </div>

            {/* Actividades sugeridas por cargo (si hay seleccionados) */}
            {cargosConSeleccion.length > 0 && (
                <div>
                    <h3 className="text-sm font-black text-brand-dark uppercase tracking-wider mb-2">
                        Actividades sugeridas (por cargo)
                    </h3>
                    <p className="text-label text-muted-foreground mb-3">
                        Opcional. Lo que escribas acá aparecerá en el mensaje de WhatsApp agrupado por cargo.
                    </p>
                    <div className="flex flex-col gap-2">
                        {cargosConSeleccion.map(c => (
                            <div key={c.id}>
                                <label className="text-caption font-bold uppercase text-muted-foreground mb-1 block">
                                    {c.nombre}
                                </label>
                                <input
                                    type="text"
                                    placeholder={`Actividades para ${c.nombre.toLowerCase()}...`}
                                    value={observacionesPorCargo[String(c.id)] || ''}
                                    onChange={e => setObservacionesPorCargo(prev => ({ ...prev, [String(c.id)]: e.target.value }))}
                                    className="w-full h-9 px-3 bg-card border border-border rounded-lg text-sm font-medium focus:outline-none focus:border-brand-primary"
                                />
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Observación global */}
            <div>
                <label className="text-label font-black uppercase tracking-wider text-brand-dark mb-1.5 block">
                    Observación general (opcional)
                </label>
                <textarea
                    value={observacionesGlobales}
                    onChange={e => setObservacionesGlobales(e.target.value)}
                    rows={2}
                    placeholder="Comentario adicional que aparecerá al final del mensaje..."
                    className="w-full px-3 py-2 bg-card border border-border rounded-xl text-sm font-medium focus:outline-none focus:border-brand-primary resize-none"
                />
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <Button variant="secondary" onClick={onCancel} disabled={saving}>
                    Cancelar
                </Button>
                <Button
                    variant="primary"
                    onClick={handleSave}
                    disabled={saving || !semana || selected.size === 0}
                    leftIcon={<Save className="h-4 w-4" />}
                >
                    {saving ? 'Guardando...' : 'Crear lista'}
                </Button>
            </div>

            <AddFromOtherObraModal
                isOpen={showAddOther}
                onClose={() => setShowAddOther(false)}
                obras={obras}
                obraAnfitrionaId={selectedObra.id}
                excludeWorkerIds={allWorkerIds}
                onConfirm={handleAddExternal}
            />
        </div>
    );
};

export default ActividadSugeridaForm;
