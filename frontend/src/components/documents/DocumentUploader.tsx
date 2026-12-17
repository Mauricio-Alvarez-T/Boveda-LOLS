import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { toast } from 'sonner';
import { Upload, FileText, X } from 'lucide-react';

import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Select } from '../ui/Select';
import { Input } from '../ui/Input';
import api from '../../services/api';
import type { TipoDocumento } from '../../types/entities';
import type { ApiResponse } from '../../types';
import { useFormDirtyProtection } from '../../hooks/useFormDirtyProtection';
import { compressImage } from '../../utils/compressImage';
import { conDuracion } from '../../utils/avisos';

const uploadSchema = z.object({
    tipo_documento_id: z.coerce.number().min(1, 'Selecciona un tipo de documento'),
    fecha_vencimiento: z.string().optional(),
});

type UploadFormData = z.infer<typeof uploadSchema>;

interface DocumentUploaderProps {
    trabajadorId: number;
    onSuccess: () => void;
    onCancel: () => void;
}

export const DocumentUploader: React.FC<DocumentUploaderProps> = ({ trabajadorId, onSuccess, onCancel }) => {
    const [loading, setLoading] = useState(false);
    const [tipos, setTipos] = useState<{ value: number; label: string }[]>([]);
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);

    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<UploadFormData>({
        resolver: zodResolver(uploadSchema) as any,
    });

    const isDirty = file !== null || Object.keys(errors).length > 0;
    useFormDirtyProtection(isDirty);

    useEffect(() => {
        const fetchTipos = async () => {
            try {
                const res = await api.get<ApiResponse<TipoDocumento[]>>('/documentos/tipos?activo=true');
                setTipos(res.data.data.map(t => ({ value: t.id, label: t.nombre })));
            } catch (err) {
                toast.error('Error al cargar tipos de documento');
            }
        };
        fetchTipos();
    }, []);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const selectedFile = e.target.files?.[0];
        if (selectedFile) {
            if (selectedFile.size > 10 * 1024 * 1024) {
                toast.error('El archivo excede los 10MB');
                return;
            }
            setFile(selectedFile);

            if (selectedFile.type.startsWith('image/')) {
                const reader = new FileReader();
                reader.onloadend = () => setPreview(reader.result as string);
                reader.readAsDataURL(selectedFile);
            } else {
                setPreview(null);
            }
        }
    };

    const onSubmit = async (data: UploadFormData) => {
        if (!file) {
            toast.error('Debes seleccionar un archivo');
            return;
        }

        setLoading(true);
        // Las imágenes se comprimen en el navegador (objetivo ≤ 500 KB) para ahorrar
        // espacio; PDF/TXT van tal cual. Mismo criterio que el módulo Vehículos.
        const archivo = await compressImage(file, { maxBytes: 500 * 1024 });
        const formData = new FormData();
        formData.append('archivo', archivo);
        formData.append('tipo_documento_id', data.tipo_documento_id.toString());
        if (data.fecha_vencimiento) formData.append('fecha_vencimiento', data.fecha_vencimiento);

        try {
            await api.post(`/documentos/upload/${trabajadorId}`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            toast.success('Documento subido y procesado exitosamente');
            onSuccess();
        } catch (err: any) {
            const errorMsg = err.response?.data?.error || 'Error al subir documento';
            toast.error(errorMsg, {
                description: 'Verifica el tipo de archivo y que no exceda 10MB.',
                ...conDuracion(6000),
            });
        } finally {
            setLoading(false);
        }
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div className="space-y-4">
                <Select
                    label="Tipo de Documento"
                    options={tipos}
                    error={errors.tipo_documento_id?.message}
                    {...register('tipo_documento_id') as any}
                />

                <Input
                    label="Fecha de Vencimiento (Opcional)"
                    type="date"
                    error={errors.fecha_vencimiento?.message}
                    {...register('fecha_vencimiento') as any}
                />

                <div className="space-y-2">
                    <label className="text-base font-medium text-muted-foreground ml-1">Archivo (PDF, imagen, TXT o Word)</label>
                    <div
                        className={`relative h-48 rounded-2xl border-2 border-dashed transition-all flex flex-col items-center justify-center p-4 cursor-pointer
              ${file ? 'border-brand-primary bg-brand-primary/5' : 'border-border hover:border-brand-primary/50 hover:bg-background'}`}
                    >
                        <input
                            type="file"
                            onChange={handleFileChange}
                            className="absolute inset-0 opacity-0 cursor-pointer"
                            accept=".pdf,image/*,.txt,.doc,.docx"
                        />

                        {file ? (
                            <div className="text-center space-y-2">
                                {preview ? (
                                    <img src={preview} alt="Vista previa" className="h-20 w-20 object-cover rounded-lg mx-auto border border-border" />
                                ) : (
                                    <FileText className="h-12 w-12 text-brand-primary mx-auto" />
                                )}
                                <div className="flex items-center gap-2 justify-center">
                                    <span className="text-sm font-semibold text-brand-dark truncate max-w-[200px]">{file.name}</span>
                                    <IconButton
                                        variant="danger"
                                        size="sm"
                                        aria-label="Quitar archivo"
                                        className="h-6 w-6"
                                        onClick={() => { setFile(null); setPreview(null); }}
                                        icon={<X className="h-4 w-4" />}
                                    />
                                </div>
                                <p className="text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                            </div>
                        ) : (
                            <div className="text-center space-y-2">
                                <div className="h-12 w-12 rounded-full bg-background flex items-center justify-center mx-auto">
                                    <Upload className="h-6 w-6 text-muted-foreground" />
                                </div>
                                <div>
                                    <p className="text-base font-medium text-brand-dark">Haz clic o arrastra un archivo</p>
                                    <p className="text-sm text-muted-foreground text-center">PDF, PNG, JPG, TXT, DOC/DOCX (máx. 10 MB) · las imágenes se comprimen a ≤ 500 KB</p>
                                </div>
                                <p className="text-xs text-muted-foreground font-bold bg-muted px-3 py-1 rounded-full inline-block">
                                    Imágenes y TXT se convierten a PDF; Word se guarda tal cual
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Pegado abajo: en el computador calza con el relleno del Modal (p-6); en el celular, con el de la página completa
                (px-4, y abajo la franja del iPhone, `ui/PaginaMovil`). */}
            <div className="sticky -bottom-6 -mx-6 px-6 py-4 max-md:-mx-4 max-md:px-4 max-md:-bottom-[max(1rem,env(safe-area-inset-bottom))] max-md:pb-[max(1rem,env(safe-area-inset-bottom))] bg-background border-t border-border flex justify-end gap-3 mt-6 z-10">
                <Button
                    type="submit"
                    isLoading={loading}
                    disabled={!file}
                    leftIcon={<Upload className="h-5 w-5" />}
                    className="w-full sm:w-auto bg-brand-primary text-white hover:bg-[#027A3B]"
                >
                    Subir Documento
                </Button>
            </div>
        </form>
    );
};
