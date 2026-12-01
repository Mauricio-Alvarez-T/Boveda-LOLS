import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';

import { Input } from '../ui/Input';
import type { TipoDocumento } from '../../types/entities';
import { useFormDirtyProtection } from '../../hooks/useFormDirtyProtection';
import { guardarCrud } from './guardarCrud';
import { PieGuardar } from './PieForm';

const schema = z.object({
    nombre: z.string().min(1, 'Nombre es requerido'),
    dias_vigencia: z.preprocess((val) => val === '' || val === null || val === undefined ? null : Number(val), z.number().nullable().optional()),
    obligatorio: z.boolean().optional(),
});

type FormData = {
    nombre: string;
    dias_vigencia?: number | null;
    obligatorio?: boolean;
};

interface Props {
    initialData?: TipoDocumento | null;
    onSuccess: () => void;
    onCancel: () => void;
    /** Si true, oculta el botón Guardar interno (cuando el Modal padre lo expone vía headerAction). */
    hideActions?: boolean;
}

export const TipoDocumentoForm: React.FC<Props> = ({ initialData, onSuccess, onCancel: _onCancel, hideActions = false }) => {
    const { register, handleSubmit, formState: { errors, isSubmitting, isDirty } } = useForm<FormData>({
        resolver: zodResolver(schema) as any,
        defaultValues: {
            nombre: initialData?.nombre || '',
            dias_vigencia: initialData?.dias_vigencia ?? null,
            obligatorio: initialData?.obligatorio ?? false,
        },
    });

    useFormDirtyProtection(isDirty);

    const onSubmit = async (data: FormData) => {
        const payload = {
            ...data,
            dias_vigencia: data.dias_vigencia || null,
            obligatorio: data.obligatorio ?? false,
        };
        await guardarCrud('/documentos/tipos', initialData, payload, ['Tipo de documento actualizado', 'Tipo de documento creado', 'Error al guardar tipo de documento'], onSuccess);
    };

    return (
        <form id="tipodoc-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input label="Nombre" {...register('nombre')} error={errors.nombre?.message} placeholder="Contrato de Trabajo" />
            <Input
                label="Días de Vigencia"
                type="number"
                {...register('dias_vigencia')}
                error={errors.dias_vigencia?.message}
                placeholder="365 (vacío = sin vencimiento)"
            />
            <div className="py-4">
                <div className="flex flex-col gap-1.5">
                    <label className="flex items-start gap-3 cursor-pointer">
                        <div className="pt-0.5">
                            <input
                                type="checkbox"
                                id="obligatorio"
                                {...register('obligatorio')}
                                className="h-5 w-5 rounded border-border text-brand-primary focus:ring-brand-primary cursor-pointer"
                            />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-sm font-semibold text-brand-dark">
                                Documento Obligatorio
                            </span>
                            <span className="text-xs text-muted-foreground mt-0.5">
                                Si está marcado, se exigirá este documento a todos los trabajadores. La falta del mismo afectará el nivel de cumplimiento y emitirá alertas.
                            </span>
                        </div>
                    </label>
                </div>
            </div>

            {!hideActions && <PieGuardar cargando={isSubmitting} />}
        </form>
    );
};
