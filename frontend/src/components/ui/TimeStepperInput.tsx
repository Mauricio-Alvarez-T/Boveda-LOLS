import React from 'react';
import { ChevronUp, ChevronDown, Minus, Plus } from 'lucide-react';
import { cn } from '../../utils/cn';
import { FieldError } from './FieldError';

interface TimeStepperInputProps {
    value: string; // format "HH:MM"
    onChange: (value: string) => void;
    disabled?: boolean;
    className?: string;
    label?: string;
    error?: string;
}

export const TimeStepperInput: React.FC<TimeStepperInputProps> = ({
    value,
    onChange,
    disabled = false,
    className,
    label,
    error
}) => {
    // "HH:MM" -> add or subtract 1 hour
    const adjustHour = (amount: number) => {
        if (!value || disabled) return;

        const [hoursStr, minutesStr] = value.split(':');
        let h = parseInt(hoursStr, 10);
        const m = parseInt(minutesStr, 10);

        if (isNaN(h) || isNaN(m)) return;

        h = (h + amount) % 24;
        if (h < 0) h = 24 + h; // Handle negative modulo

        const newHH = h.toString().padStart(2, '0');
        const newMM = m.toString().padStart(2, '0');

        onChange(`${newHH}:${newMM}`);
    };

    return (
        <div className={cn("flex flex-col gap-1.5", className)}>
            {label && (
                <label className="text-caption font-bold text-muted-foreground uppercase tracking-wider">
                    {label}
                </label>
            )}
            <div className="relative flex items-center gap-1 md:gap-0">
                {/* Teléfono: «−1 h» y «+1 h» a los lados, de 44 px. Las flechitas apiladas medían 31×18 px y no se
                    acertaban con el dedo (análisis celular 2026-12-15). Desde md quedan las flechitas de siempre. */}
                {/* eslint-disable-next-line no-restricted-syntax -- control compuesto del stepper (teléfono) */}
                <button
                    type="button"
                    onClick={(e) => { e.preventDefault(); adjustHour(-1); }}
                    disabled={disabled}
                    aria-label={label ? `${label}: una hora menos` : 'Una hora menos'}
                    className="md:hidden flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground active:bg-background disabled:opacity-50"
                    tabIndex={-1}
                >
                    <Minus className="h-4 w-4" strokeWidth={2.5} />
                </button>
                <input
                    type="time"
                    value={value || ''}
                    onChange={(e) => onChange(e.target.value)}
                    disabled={disabled}
                    className={cn(
                        "w-full min-w-0 h-11 px-1 text-center md:h-10 md:px-3 md:pr-10 md:text-left rounded-xl border border-border bg-card text-sm text-brand-dark transition-all focus:outline-none focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary disabled:bg-background disabled:text-muted disabled:cursor-not-allowed",
                        error && "border-destructive focus:ring-destructive/20 focus:border-destructive",
                        // Ocultamos el icono de reloj nativo de WebKit/Blink ya que los nuestros de flechas irán encima
                        "[&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-0 [&::-webkit-calendar-picker-indicator]:w-8 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:z-10"
                    )}
                />

                {/* Stepper Buttons Overlay */}
                <div className="absolute right-[2px] top-[2px] bottom-[2px] hidden md:flex flex-col items-center justify-center w-8 bg-card/80 backdrop-blur-sm rounded-r-lg border-l border-border overflow-hidden z-20">
                    {/* eslint-disable-next-line no-restricted-syntax -- control compuesto stepper overlay */}
                    <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); adjustHour(1); }}
                        disabled={disabled}
                        className="flex-1 flex items-center justify-center w-full hover:bg-background text-muted-foreground hover:text-brand-primary disabled:opacity-50 transition-colors"
                        tabIndex={-1}
                    >
                        <ChevronUp className="h-3 w-3" strokeWidth={3} />
                    </button>
                    <div className="h-[1px] w-full bg-muted" />
                    {/* eslint-disable-next-line no-restricted-syntax -- control compuesto stepper overlay */}
                    <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); adjustHour(-1); }}
                        disabled={disabled}
                        className="flex-1 flex items-center justify-center w-full hover:bg-background text-muted-foreground hover:text-brand-primary disabled:opacity-50 transition-colors"
                        tabIndex={-1}
                    >
                        <ChevronDown className="h-3 w-3" strokeWidth={3} />
                    </button>
                </div>
                {/* eslint-disable-next-line no-restricted-syntax -- control compuesto del stepper (teléfono) */}
                <button
                    type="button"
                    onClick={(e) => { e.preventDefault(); adjustHour(1); }}
                    disabled={disabled}
                    aria-label={label ? `${label}: una hora más` : 'Una hora más'}
                    className="md:hidden flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground active:bg-background disabled:opacity-50"
                    tabIndex={-1}
                >
                    <Plus className="h-4 w-4" strokeWidth={2.5} />
                </button>
            </div>
            <FieldError message={error} />
        </div>
    );
};
