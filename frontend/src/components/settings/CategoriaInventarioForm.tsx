import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';

import { Input } from '../ui/Input';
import type { CategoriaInventario } from '../../types/entities';
import { useFormDirtyProtection } from '../../hooks/useFormDirtyProtection';
import { guardarCrud } from './guardarCrud';
import { PieGuardar } from './PieForm';

const schema = z.object({
    nombre: z.string().min(1, 'Nombre es requerido'),
    orden: z.coerce.number().int().min(0, 'Orden debe ser >= 0'),
});

type FormData = z.infer<typeof schema>;

interface Props {
    initialData?: CategoriaInventario | null;
    onSuccess: () => void;
    onCancel: () => void;
}

export const CategoriaInventarioForm: React.FC<Props> = ({ initialData, onSuccess, onCancel }) => {
    const { register, handleSubmit, formState: { errors, isSubmitting, isDirty } } = useForm<FormData>({
        resolver: zodResolver(schema) as any,
        defaultValues: {
            nombre: initialData?.nombre || '',
            orden: initialData?.orden ?? 0,
        },
    });

    useFormDirtyProtection(isDirty);

    const onSubmit = async (data: FormData) => {
        await guardarCrud('/categorias-inventario', initialData, data, ['Categoría actualizada', 'Categoría creada', 'Error al guardar categoría'], onSuccess);
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input label="Nombre" {...register('nombre')} error={errors.nombre?.message} placeholder="ANDAMIOS" />
            <Input label="Orden" type="number" {...register('orden')} error={errors.orden?.message} placeholder="1" />

            <PieGuardar cargando={isSubmitting} />
        </form>
    );
};
