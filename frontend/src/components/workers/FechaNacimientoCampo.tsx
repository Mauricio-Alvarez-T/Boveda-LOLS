/**
 * Campo «Fecha de nacimiento» con la fecha ESCRITA y la edad debajo (caso real 2026-12-14: dos solicitudes
 * llegaron desde un Android con el año en curso — 12-03-2026 en vez de 1985 — y el contrato salió «nacido
 * el 12 de marzo de 2026»). Leer «12 de marzo de 2026 · 0 años» hace evidente el error antes de guardar.
 *
 * Mismo campo en la solicitud de terreno, la revisión de la oficina, Editar trabajador y el kit de ingreso.
 * Sirve con `register()` de react-hook-form (pasa `valor` desde un `useWatch`) o controlado (`value`).
 * La regla vive en utils/fechaNacimiento (espejo del servidor): fuera de rango = rojo y no se guarda.
 * Menor de 18 = rojo, salvo con cargo de practicante (RR.HH. 2026-12-15): ahí se acepta desde 15 y solo se
 * dice que es menor de edad, sin alarma.
 */
import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Input, type InputProps } from '../ui/Input';
import { hoyChile } from '../../utils/fechaChile';
import { leerFechaNacimiento } from '../../utils/fechaNacimiento';

interface Props extends Omit<InputProps, 'type'> {
    /** Valor actual (YYYY-MM-DD). Con `register()` no llega en `value`: pásalo desde `useWatch`. */
    valor?: string | null;
    /** El cargo elegido es de practicante: se acepta desde 15 años (si no, desde 18). */
    practicante?: boolean;
}

export const FechaNacimientoCampo = React.forwardRef<HTMLInputElement, Props>(
    ({ valor, practicante = false, error, label = 'Fecha de nacimiento', value, ...rest }, ref) => {
        const actual = valor ?? (typeof value === 'string' ? value : null);
        const lectura = leerFechaNacimiento(actual, undefined, { practicante });
        return (
            <div className="w-full">
                {/* max = hoy: el calendario no ofrece días futuros. */}
                <Input ref={ref} type="date" label={label} max={hoyChile()} error={error} value={value} {...rest} />
                {!error && lectura && (
                    lectura.problema ? (
                        <p role="alert" className="mt-1.5 ml-0.5 flex items-start gap-1.5 text-sm font-medium text-destructive">
                            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                            <span>{lectura.problema}</span>
                        </p>
                    ) : lectura.menor ? (
                        <p className="mt-1.5 ml-0.5 text-sm text-foreground">
                            Nació el <b>{lectura.texto}</b> · {lectura.edad} años · menor de edad, cargo de practicante
                        </p>
                    ) : (
                        <p className="mt-1.5 ml-0.5 text-sm text-foreground">
                            Nació el <b>{lectura.texto}</b> · {lectura.edad} años
                        </p>
                    )
                )}
            </div>
        );
    }
);

FechaNacimientoCampo.displayName = 'FechaNacimientoCampo';
