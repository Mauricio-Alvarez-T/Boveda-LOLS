import React from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { ThemeToggle } from '../ui/ThemeToggle';

/**
 * «Mi cuenta» en el celular (diseno.md §9.22): se abre con la inicial de arriba a la izquierda y trae lo que estaba al pie
 * del menú: quién es, el tema y la salida.
 */
export const HojaCuenta: React.FC<{ abierta: boolean; onCerrar: () => void }> = ({ abierta, onCerrar }) => {
    const { user, logout, verComo } = useAuth();
    return (
        <Modal isOpen={abierta} onClose={onCerrar} title="Mi cuenta" size="sm">
            <div className="space-y-4 pb-2">
                <div className="flex items-center gap-3">
                    <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-primary text-lg font-semibold text-white">
                        {user?.nombre?.charAt(0).toUpperCase() ?? 'U'}
                    </span>
                    <div className="min-w-0">
                        <p className="break-words text-base font-bold leading-tight text-foreground">{user?.nombre}</p>
                        <p className="break-words text-sm text-muted-foreground">{user?.rol}</p>
                    </div>
                </div>
                <ThemeToggle conTexto className="flex w-full" />
                <Button variant="destructive" onClick={() => { onCerrar(); logout(); }} leftIcon={<LogOut className="h-5 w-5" aria-hidden />} className="h-12 w-full text-base font-bold">
                    {/* Con «ver como» (Soporte · usuarios) cierra solo la sesión prestada y vuelve a la propia. */}
                    {verComo ? 'Volver a mi cuenta' : 'Cerrar sesión'}
                </Button>
            </div>
        </Modal>
    );
};
