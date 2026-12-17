/**
 * Modales de la página Gestiones que dependen de `modalType` (useConsultasActions) + el informe de actividades.
 * El estado sigue en la página y en el hook: acá solo se pintan. Se sacaron de pages/Consultas.tsx (2026-12-01).
 */
import React from 'react';
import { Save, Trash2, Eraser } from 'lucide-react';

import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { WorkerForm } from '../workers/WorkerForm';
import { DesvincularModal } from '../workers/DesvincularModal';
import { ReingresoModal } from '../workers/ReingresoModal';
import { EmpresaForm } from '../settings/EmpresaForm';
import { ObraForm } from '../settings/ObraForm';
import { CargoForm } from '../settings/CargoForm';
import { TipoDocumentoForm } from '../settings/TipoDocumentoForm';
import ActividadesSemana from '../dashboard/widgets/ActividadesSemana';
import { SolicitudIngresoForm } from './SolicitudIngresoForm';
import { MODALES_CATALOGO, type TipoModalCatalogo } from './consultas.modelo';
import type { useConsultasActions } from '../../hooks/consultas';
import type { Trabajador } from '../../types/entities';
import api from '../../services/api';
import { showApiError } from '../../utils/toastUtils';

interface Props {
    /** Qué modal está abierto y sobre qué trabajador (useConsultasActions). */
    acciones: ReturnType<typeof useConsultasActions>;
    informeAbierto: boolean;
    onCerrarInforme: () => void;
    /** Recarga la grilla tras crear o editar un trabajador. */
    onRecargar: () => void;
    /** Recarga los catálogos de los filtros tras crear empresa, obra o cargo. */
    onCatalogoCreado: () => void;
    onSolicitudEnviada: () => void;
    /** Abre «Editar Trabajador» con esta ficha (reingreso → corregir la ficha). */
    onEditar: (w: Trabajador) => void;
}

type FormCatalogo = React.ComponentType<{ hideActions?: boolean; onCancel: () => void; onSuccess: () => void }>;
const FORMULARIO: Record<TipoModalCatalogo, FormCatalogo> = {
    empresa: EmpresaForm, obra: ObraForm, cargo: CargoForm, tipodoc: TipoDocumentoForm,
};

/** Botón de la cabecera del modal: envía el formulario de adentro por su `id`. */
const botonEnviar = (formId: string, texto: string) => (
    <Button type="submit" form={formId} size="sm" leftIcon={<Save className="h-3.5 w-3.5" />}>
        {texto}
    </Button>
);

export const ConsultasModales: React.FC<Props> = ({
    acciones, informeAbierto, onCerrarInforme, onRecargar, onCatalogoCreado, onSolicitudEnviada, onEditar,
}) => {
    const {
        modalType, setModalType, selectedWorkerForAction: worker, handleAccionCompletada,
        confirmDepurar, depurarConfirmationRut, setDepurarConfirmationRut,
    } = acciones;
    const cerrar = () => setModalType(null);

    return (
        <>
            <Modal isOpen={informeAbierto} onClose={onCerrarInforme} title="Asistencia a actividades sugeridas" size="lg">
                {informeAbierto && <ActividadesSemana />}
            </Modal>

            {/* Trabajador: crear o editar */}
            <Modal
                isOpen={modalType === 'form'}
                onClose={cerrar}
                title={worker ? "Editar Trabajador" : "Registrar Nuevo Trabajador"}
                size="md"
                movil="pagina"
                headerAction={modalType === 'form' ? botonEnviar('worker-form', 'Guardar') : undefined}
            >
                {modalType === 'form' && (
                    <WorkerForm
                        initialData={worker}
                        onCancel={cerrar}
                        onSuccess={() => { cerrar(); onRecargar(); }}
                    />
                )}
            </Modal>

            {/* Solicitud de ingreso (ficha digital): terreno la envía, la oficina la revisa en la pestaña Solicitudes */}
            <Modal isOpen={modalType === 'solicitud'} onClose={cerrar} title="Nuevo ingreso · Ficha de solicitud" size="lg" movil="pagina">
                {modalType === 'solicitud' && (
                    // onEnviada: la solicitud ya existe → refrescar badge y lista aunque el usuario cierre
                    // el modal con la X en vez de "Cerrar".
                    <SolicitudIngresoForm onCancel={cerrar} onEnviada={onSolicitudEnviada} onClose={cerrar} />
                )}
            </Modal>

            {/* Desvincular / Reactivar (plan Gestiones B4): causal obligatoria + historial; la marca solo advierte */}
            <DesvincularModal isOpen={modalType === 'finiquito'} worker={worker} onClose={cerrar} onDone={handleAccionCompletada} />
            <ReingresoModal
                isOpen={modalType === 'reactivar'}
                worker={worker}
                onClose={cerrar}
                onDone={async (opts) => {
                    handleAccionCompletada();
                    if (!opts?.editarFicha || !worker) return;
                    // La fila de la grilla quedó vieja (inactivo, ingreso anterior): Editar con la ficha recién leída,
                    // si no WorkerForm reenviaría la fecha vieja y el backend la rechazaría por solaparse.
                    try {
                        const res = await api.get(`/trabajadores/${worker.id}`);
                        onEditar(((res.data as { data?: Trabajador }).data ?? res.data) as Trabajador);
                    } catch (e) {
                        showApiError(e, 'No se pudo abrir la ficha para editar');
                    }
                }}
            />

            {/* Depurar */}
            {modalType === 'depurar' && worker && (
                <Modal isOpen={true} onClose={cerrar} title="Depurar Registro de Trabajador">
                    <div className="p-6">
                        <div className="bg-amber-50 dark:bg-amber-500/10 text-amber-950 dark:text-amber-200 p-5 rounded-2xl border border-amber-200 dark:border-amber-800/60 mb-6 flex items-start gap-4">
                            <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-amber-500/15 flex items-center justify-center shrink-0 text-amber-700 dark:text-amber-300">
                                <Eraser className="h-6 w-6" />
                            </div>
                            <div>
                                <h4 className="font-bold text-amber-900 dark:text-amber-200 mb-1">Confirmar Limpieza de Registro</h4>
                                <p className="text-sm text-amber-800 dark:text-amber-300 leading-relaxed">
                                    Estás a punto de eliminar definitivamente a <strong className="text-amber-950 dark:text-amber-100 font-black">{worker.nombres} {worker.apellido_paterno}</strong> de la base de datos.
                                    Esta acción es **irreversible** y borrará todos sus documentos y registros de asistencia.
                                </p>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <p className="text-sm text-brand-dark font-medium">
                                Para confirmar esta acción, escribe el RUT del trabajador: <strong className="select-none font-semibold text-foreground">{worker.rut}</strong>
                            </p>
                            <Input
                                placeholder="Escribe el RUT para confirmar"
                                value={depurarConfirmationRut}
                                onChange={(e) => setDepurarConfirmationRut(e.target.value)}
                                className="h-12 text-lg font-mono text-center tracking-widest text-brand-dark font-black bg-muted border-2 border-border focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10 transition-all placeholder:font-sans placeholder:font-normal placeholder:tracking-normal"
                            />
                        </div>

                        <div className="flex gap-3 pt-6 mt-6 border-t border-border">
                            <Button variant="outline" onClick={cerrar} className="flex-1">Cancelar</Button>
                            <Button
                                variant="destructive"
                                className="flex-1 font-bold"
                                disabled={depurarConfirmationRut !== worker.rut}
                                onClick={confirmDepurar}
                                leftIcon={<Trash2 className="h-4 w-4" />}
                            >
                                Depurar Definitivamente
                            </Button>
                        </div>
                    </div>
                </Modal>
            )}

            {/* Crear empresa, obra, cargo o tipo de documento: el formulario de Configuración dentro de un modal */}
            {MODALES_CATALOGO.map(m => {
                const Formulario = FORMULARIO[m.tipo];
                const abierto = modalType === m.tipo;
                return (
                    <Modal
                        key={m.tipo}
                        isOpen={abierto}
                        onClose={cerrar}
                        title={m.titulo}
                        size="md"
                        headerAction={abierto ? botonEnviar(m.formId, m.boton) : undefined}
                    >
                        <Formulario
                            hideActions
                            onCancel={cerrar}
                            onSuccess={() => { cerrar(); if (m.recargaCatalogos) onCatalogoCreado(); }}
                        />
                    </Modal>
                );
            })}
        </>
    );
};
