/** Una fila de `logs_actividad` como la entrega GET /api/logs (con el nombre de quien la hizo). */
export interface LogHistorial {
    id: number;
    usuario_id: number | null;
    usuario_nombre: string | null;
    modulo: string;
    accion: 'CREATE' | 'UPDATE' | 'DELETE' | 'LOGIN' | 'UPLOAD' | 'EMAIL';
    item_id: string | null;
    entidad_tipo: string | null;
    entidad_label: string | null;
    detalle: string | null;
    ip?: string | null;
    user_agent?: string | null;
    created_at: string;
}

/** GET /api/logs/filtros: lo que llena los selects del panel de filtros. */
export interface OpcionesFiltroHistorial {
    usuarios: { id: number; nombre: string }[];
    modulos: string[];
    entidad_tipos: string[];
    acciones: string[];
}

/** GET /api/logs/resumen: cifras de lo que se está mirando. */
export interface ResumenHistorial {
    total: number;
    borrados: number;
    personas: number;
    top_usuarios: { usuario_id: number; nombre: string; n: number }[];
}
