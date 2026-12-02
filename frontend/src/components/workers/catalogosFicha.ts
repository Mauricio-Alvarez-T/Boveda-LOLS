/**
 * Empresas, obras y cargos para los selectores de las fichas de trabajador: Crear/editar trabajador
 * (WorkerForm), Ficha de ingreso (SolicitudIngresoForm), Revisar solicitud y Reingreso. Antes cada una
 * repetía las tres llamadas y los tres `map`.
 *
 * Obras con `incluir_prueba`: son superficies de gestión, deben poder mostrar/asignar obras de prueba
 * (p. ej. al editar o revertir un trabajador de prueba, su obra debe aparecer en el selector).
 */
import api from '../../services/api';
import type { ApiResponse } from '../../types';
import type { Cargo, Empresa, Obra } from '../../types/entities';

/** Igual a `SelectOption` de ui/Select (no se importa: ese archivo es .tsx y los tests corren sin JSX). */
export interface OpcionFicha {
    value: number;
    label: string;
}

export interface CatalogosFicha {
    empresas: OpcionFicha[];
    obras: OpcionFicha[];
    cargos: OpcionFicha[];
}

interface Opciones {
    /** false = no pide empresas (la Ficha de ingreso no las usa). */
    empresas?: boolean;
    /** Etiqueta «Razón social (RUT)»; false = solo la razón social (Reingreso). */
    empresaConRut?: boolean;
    /** true = la lista que falla queda vacía y las demás llegan (Reingreso). Si no, falla todo y el formulario avisa. */
    tolerante?: boolean;
}

export async function cargarCatalogosFicha({ empresas = true, empresaConRut = true, tolerante = false }: Opciones = {}): Promise<CatalogosFicha> {
    const pedir = <T,>(url: string): Promise<T[]> => {
        const p = api.get<ApiResponse<T[]>>(url).then(r => r.data.data);
        return tolerante ? p.catch(() => [] as T[]) : p;
    };
    const [emp, obr, car] = await Promise.all([
        empresas ? pedir<Empresa>('/empresas?activo=true') : Promise.resolve([] as Empresa[]),
        pedir<Obra>('/obras?activo=true&incluir_prueba=true'),
        pedir<Cargo>('/cargos?activo=true'),
    ]);
    return {
        empresas: emp.map(e => ({ value: e.id, label: empresaConRut ? `${e.razon_social} (${e.rut})` : e.razon_social })),
        obras: obr.map(o => ({ value: o.id, label: o.nombre })),
        cargos: car.map(c => ({ value: c.id, label: c.nombre })),
    };
}
