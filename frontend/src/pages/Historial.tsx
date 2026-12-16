/**
 * Sección Historial (2026-12-16): antes vivía en Configuración → Sistema & Correo → Historial de Actividad.
 * Las rutas no tienen guardia de permiso: la página la pone (el servidor exige el mismo `sistema.logs.ver`).
 */
import React from 'react';
import { History } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStandardHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { HistorialActividad } from '../components/historial/HistorialActividad';

const HistorialPage: React.FC = () => {
    useStandardHeader({ title: 'Historial', icon: History });
    const { hasPermission } = useAuth();
    if (!hasPermission('sistema.logs.ver')) {
        return (
            <EmptyState icon={History} title="Sin acceso al Historial"
                description="Tu rol no tiene permiso para ver el historial de actividad. Pide a administración que lo revise." />
        );
    }
    return <HistorialActividad />;
};

export default HistorialPage;
