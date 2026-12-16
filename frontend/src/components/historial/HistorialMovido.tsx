/**
 * Lo que queda en Configuración → Sistema & Correo → Historial de Actividad: el Historial se mudó a su sección
 * propia del menú (2026-12-16). La pestaña se conserva para que los enlaces y la costumbre lleven allá.
 */
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, History } from 'lucide-react';
import { Button } from '../ui/Button';

export const HistorialMovido: React.FC = () => {
    const navigate = useNavigate();
    return (
        <div className="flex flex-col items-start gap-4 rounded-3xl border border-border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
            <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-primary/10">
                <History className="h-6 w-6 text-brand-primary" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-ui font-bold text-brand-dark">El Historial ahora tiene su propia sección</p>
                <p className="mt-1 text-sm text-muted-foreground">
                    Está en el menú (en el celular, en «Todo»), a pantalla completa: atajos de un clic, cifras, detalle al costado y Excel.
                </p>
            </div>
            <Button onClick={() => navigate('/historial')} rightIcon={<ArrowRight className="h-4 w-4" />} className="shrink-0">
                Abrir Historial
            </Button>
        </div>
    );
};
