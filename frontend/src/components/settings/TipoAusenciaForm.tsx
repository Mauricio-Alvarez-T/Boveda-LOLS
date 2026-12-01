import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { Input } from '../ui/Input';
import { useFormDirtyProtection } from '../../hooks/useFormDirtyProtection';
import { guardarCrud } from './guardarCrud';
import { PieGuardar } from './PieForm';

interface TipoAusenciaFormData {
    nombre: string;
    es_justificada: boolean;
}

interface Props {
    initialData?: any;
    onSuccess: () => void;
    onCancel: () => void;
}

export const TipoAusenciaForm: React.FC<Props> = ({ initialData, onSuccess, onCancel }) => {
    const { register, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = useForm<TipoAusenciaFormData>({
        defaultValues: {
            nombre: '',
            es_justificada: false
        }
    });

    useEffect(() => {
        if (initialData) {
            reset({
                nombre: initialData.nombre || '',
                es_justificada: initialData.es_justificada || false
            });
        }
    }, [initialData, reset]);

    useFormDirtyProtection(isDirty);

    const onSubmit = async (data: TipoAusenciaFormData) => {
        await guardarCrud('/tipos-ausencia', initialData, data, ['Tipo de ausencia actualizado', 'Tipo de ausencia creado', 'Error al guardar tipo de ausencia'], onSuccess);
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input
                label="Nombre"
                placeholder="Ej: Licencia Médica, Vacaciones..."
                {...register('nombre', { required: 'Nombre es requerido' })}
                error={errors.nombre?.message}
            />
            <div className="flex items-center gap-2">
                <input
                    type="checkbox"
                    id="es_justificada"
                    {...register('es_justificada')}
                    className="h-4 w-4 rounded border-border text-brand-primary focus:ring-brand-primary"
                />
                <label htmlFor="es_justificada" className="text-xs text-brand-dark font-medium">
                    Es justificada
                </label>
            </div>
            <PieGuardar cargando={isSubmitting} />
        </form>
    );
};
