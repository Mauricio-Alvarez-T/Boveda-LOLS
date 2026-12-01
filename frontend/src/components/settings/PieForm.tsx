import React from 'react';
import { Save } from 'lucide-react';
import { Button } from '../ui/Button';

/** Pie pegado al fondo del modal con «Guardar» (y «Cancelar» si se pasa `onCancelar`). */
export const PieGuardar: React.FC<{ cargando: boolean; onCancelar?: () => void }> = ({ cargando, onCancelar }) => (
    <div className="sticky -bottom-6 -mx-6 px-6 py-4 bg-background border-t border-border flex justify-end gap-3 mt-6 z-10">
        {onCancelar && <Button type="button" variant="outline" onClick={onCancelar} className="w-full sm:w-auto">Cancelar</Button>}
        <Button type="submit" isLoading={cargando} leftIcon={<Save className="h-4 w-4" />} className="w-full sm:w-auto">Guardar</Button>
    </div>
);

/** Botones «Cancelar» + «Crear / Actualizar» al final del formulario. */
export const AccionesForm: React.FC<{ cargando: boolean; editar: boolean; onCancelar: () => void }> = ({ cargando, editar, onCancelar }) => (
    <div className="flex justify-end gap-3 pt-4 border-t border-white/10">
        <Button type="button" variant="glass" onClick={onCancelar}>Cancelar</Button>
        <Button type="submit" isLoading={cargando} leftIcon={<Save className="h-4 w-4" />}>{editar ? 'Actualizar' : 'Crear'}</Button>
    </div>
);
