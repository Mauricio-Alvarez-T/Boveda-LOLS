import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';

import { Input } from '../ui/Input';
import { useFormDirtyProtection } from '../../hooks/useFormDirtyProtection';
import { guardarCrud } from './guardarCrud';
import { PieGuardar } from './PieForm';

const schema = z.object({
    fecha: z.string().min(1, 'Fecha es requerida'),
    nombre: z.string().min(1, 'Nombre es requerido'),
    tipo: z.enum(['nacional', 'obra', 'patronal', 'otro']),
    irrenunciable: z.boolean(),
});

type FormData = z.infer<typeof schema>;

interface Props {
    initialData?: any; // The record to edit
    onSuccess: () => void;
    onCancel: () => void;
}

export const FeriadosForm: React.FC<Props> = ({
    initialData,
    onSuccess,
    onCancel
}) => {
    // Extraer solo YYYY-MM-DD
    const formatDateForInput = (dateStr?: string) => {
        if (!dateStr) return '';
        try {
            return new Date(dateStr).toISOString().split('T')[0];
        } catch {
            return dateStr.split('T')[0];
        }
    };

    const { register, handleSubmit, formState: { errors, isSubmitting, isDirty } } = useForm<FormData>({
        resolver: zodResolver(schema),
        defaultValues: {
            fecha: formatDateForInput(initialData?.fecha) || '',
            nombre: initialData?.nombre || '',
            tipo: initialData?.tipo || 'obra',
            irrenunciable: initialData?.irrenunciable || false,
        },
    });

    useFormDirtyProtection(isDirty);

    const onSubmit = async (data: FormData) => {
        await guardarCrud('/feriados', initialData?.id ? initialData : null, data, ['Feriado actualizado', 'Feriado creado', 'Error al guardar feriado'], onSuccess);
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                    type="date"
                    label="Fecha"
                    {...register('fecha')}
                    error={errors.fecha?.message}
                />

                <Input
                    label="Nombre del Feriado"
                    {...register('nombre')}
                    error={errors.nombre?.message}
                    placeholder="Ej: Feriado Local"
                />

                <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-brand-dark uppercase tracking-wider">Tipo</label>
                    <div className="relative">
                        <select
                            {...register('tipo')}
                            className="w-full px-3 py-2 bg-card border border-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary transition-colors appearance-none"
                        >
                            <option value="nacional">Nacional</option>
                            <option value="obra">Obra (Específico)</option>
                            <option value="patronal">Patronal</option>
                            <option value="otro">Otro</option>
                        </select>
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground">
                            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                        </div>
                    </div>
                </div>

                <div className="flex items-center mt-6">
                    <label className="flex items-center gap-2 cursor-pointer">
                        <input
                            type="checkbox"
                            {...register('irrenunciable')}
                            className="w-4 h-4 text-brand-primary bg-card border-border rounded focus:ring-brand-primary focus:ring-2"
                        />
                        <span className="text-sm text-brand-dark font-medium">Es Irrenunciable</span>
                    </label>
                </div>
            </div>

            <PieGuardar cargando={isSubmitting} onCancelar={onCancel} />
        </form>
    );
};
