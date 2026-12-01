import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { Input } from '../ui/Input';
import { useFormDirtyProtection } from '../../hooks/useFormDirtyProtection';
import { guardarCrud } from './guardarCrud';
import { PieGuardar } from './PieForm';

interface EstadoFormData {
    nombre: string;
    codigo: string;
    color: string;
    es_presente: boolean;
    cuenta_dia_trabajado: boolean;
}

interface Props {
    initialData?: any;
    onSuccess: () => void;
    onCancel: () => void;
}

export const EstadoAsistenciaForm: React.FC<Props> = ({ initialData, onSuccess, onCancel }) => {
    const { register, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = useForm<EstadoFormData>({
        defaultValues: {
            nombre: '',
            codigo: '',
            color: '#34C759',
            es_presente: false,
            cuenta_dia_trabajado: false
        }
    });

    useEffect(() => {
        if (initialData) {
            reset({
                nombre: initialData.nombre || '',
                codigo: initialData.codigo || '',
                color: initialData.color || '#34C759',
                es_presente: initialData.es_presente || false,
                cuenta_dia_trabajado: initialData.cuenta_dia_trabajado || false
            });
        }
    }, [initialData, reset]);

    useFormDirtyProtection(isDirty);

    const onSubmit = async (data: EstadoFormData) => {
        await guardarCrud('/estados-asistencia', initialData, data, ['Estado de asistencia actualizado', 'Estado de asistencia creado', 'Error al guardar estado'], onSuccess);
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input
                label="Nombre"
                placeholder="Ej: Presente, Ausente..."
                {...register('nombre', { required: 'Nombre es requerido' })}
                error={errors.nombre?.message}
            />
            <Input
                label="Código"
                placeholder="Ej: P, A, AT, LM..."
                {...register('codigo', { required: 'Código es requerido' })}
                error={errors.codigo?.message}
            />
            <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1.5">Color</label>
                <input
                    type="color"
                    {...register('color')}
                    className="w-full h-10 rounded-lg border border-border cursor-pointer"
                />
            </div>
            <div className="flex items-center gap-2">
                <input
                    type="checkbox"
                    id="es_presente"
                    {...register('es_presente')}
                    className="h-4 w-4 rounded border-border text-brand-primary focus:ring-brand-primary"
                />
                <label htmlFor="es_presente" className="text-xs text-brand-dark font-medium">
                    Cuenta como presente (asistencia física)
                </label>
            </div>
            <div className="flex items-center gap-2">
                <input
                    type="checkbox"
                    id="cuenta_dia_trabajado"
                    {...register('cuenta_dia_trabajado')}
                    className="h-4 w-4 rounded border-border text-brand-primary focus:ring-brand-primary"
                />
                <label htmlFor="cuenta_dia_trabajado" className="text-xs text-brand-dark font-medium">
                    Cuenta como día trabajado (paga nómina)
                </label>
            </div>
            <p className="text-caption text-muted-foreground -mt-2">
                Tip: Vacaciones / Nacimiento / Defunción / Matrimonio tienen "presente=No" pero "día trabajado=Sí".
            </p>

            <PieGuardar cargando={isSubmitting} />
        </form>
    );
};
