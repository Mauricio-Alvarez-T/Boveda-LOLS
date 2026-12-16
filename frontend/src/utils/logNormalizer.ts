/**
 * Utilidad para normalizar los detalles de los logs.
 * Soporta el nuevo formato compacto { cambios, resumen } y el legacy.
 */

const labelMap: Record<string, string> = {
    nombre: 'Nombre',
    email: 'Correo',
    email_corporativo: 'Correo Corp.',
    rol_id: 'Rol',
    obra_id: 'Obra',
    descripcion: 'Descripción',
    permisos: 'Permisos',
    trabajador_ids: 'Trabajadores',
    codigo: 'Código',
    activo: 'Estado',
    asunto: 'Asunto',
    destinatario_email: 'Enviar a',
    registros: 'Registros',
    fecha: 'Fecha',
    motivo: 'Motivo',
    monto: 'Monto',
    tipo_documento_id: 'Tipo Doc',
    rut: 'RUT',
    razon_social: 'Razón Social',
    direccion: 'Dirección',
    telefono: 'Teléfono',
    apellido_paterno: 'Apellido P.',
    apellido_materno: 'Apellido M.',
    nombres: 'Nombres',
    cargo_id: 'Cargo',
    empresa_id: 'Empresa',
    empresa: 'Empresa',
    obra: 'Obra',
    cargo: 'Cargo',
    fecha_nacimiento: 'F. Nacimiento',
    fecha_ingreso: 'F. Ingreso',
    estado_id: 'Estado',
    tipo_ausencia_id: 'Tipo Ausencia',
    observacion: 'Observación',
    hora_entrada: 'Hora Entrada',
    hora_salida: 'Hora Salida',
    horas_extra: 'Horas Extra',
    categoria_reporte: 'Categoría',
    trabajador_id: 'Trabajador',
    trabajador: 'Trabajador',
    obra_origen: 'Obra Origen',
    obra_destino: 'Obra Destino',
    comentario: 'Comentario',
    fecha_vencimiento: 'F. Vencimiento',
    resumen: 'Resumen',
    cambios: 'Cambios',
    // Inventario / transferencias / vehículos — keys que antes salían crudas.
    item_ids: 'Ítems', items: 'Ítems', cantidad: 'Cantidad',
    cantidad_solicitada: 'Cant. solicitada', cantidad_enviada: 'Cant. enviada',
    cantidad_recibida: 'Cant. recibida', tipo_flujo: 'Tipo', tipo: 'Tipo',
    unidad: 'Unidad', fuente: 'Origen', detalles: 'Ítems',
    origen_obra_id: 'Obra origen', destino_obra_id: 'Obra destino',
    origen_bodega_id: 'Bodega origen', destino_bodega_id: 'Bodega destino',
    patente: 'Patente', marca: 'Marca', modelo: 'Modelo', anio: 'Año',
    color: 'Color', kilometraje_actual: 'Kilómetros',
    // Facturas de inventario.
    numero_factura: 'N° factura', proveedor: 'Proveedor', fecha_factura: 'Fecha factura',
    monto_neto: 'Monto neto', precio_unitario: 'Precio unitario', bodega_id: 'Bodega',
    // Claves de los logs manuales (eventos): antes salían «Fecha desvinculacion», «Plantilla version»…
    // Espejo de LABEL_MAP en backend/src/config/log-config.js.
    fecha_desvinculacion: 'F. desvinculación', causal: 'Causal', causal_codigo: 'Causal',
    causal_desvinculacion: 'Causal', no_recontratar: 'No recontratar',
    fecha_ingreso_anterior: 'Ingreso anterior', tenia_marca_no_recontratar: 'Tenía marca «no recontratar»',
    quitar_marca_no_recontratar: 'Quitar marca «no recontratar»', reingreso: 'Reingreso',
    plantilla_version: 'Versión plantilla', solicitud_id: 'Solicitud', reemplaza_documento_id: 'Reemplaza documento',
    estado: 'Estado', portador_id: 'Portador', lote_id: 'Lote', documentos: 'Documentos',
    recibidos: 'Recibidos', no_entregados: 'No entregados', firmados: 'Firmados', sin_firma: 'Sin firma',
    en_terreno: 'En terreno', liberados: 'Liberados', cambio_montos: 'Cambió montos',
    minutos: 'Minutos', usuario: 'Usuario', usuario_id: 'Usuario', rol: 'Rol', overrides: 'Permisos propios',
    fecha_inicio: 'Desde', fecha_fin: 'Hasta', fecha_asistencia: 'Fecha', obra_nombre: 'Obra',
    tipo_trabajo: 'Trabajo', tipo_bomba: 'Tipo de bomba', hora_inicio: 'Hora inicio', toma_muestras: 'Toma de muestras',
    categoria: 'Categoría', observaciones: 'Observaciones', comuna: 'Comuna', nacionalidad: 'Nacionalidad',
    estado_civil: 'Estado civil', afp: 'AFP', salud: 'Salud', semana: 'Semana', eliminada: 'Eliminada',
    items_custom: 'Ítems extra', schedules: 'Horarios'
};

/** Nombres legibles de módulo (slug del path → etiqueta). Desconocido → prettify. */
const moduloLabels: Record<string, string> = {
    'items-inventario': 'Inventario', inventario: 'Inventario',
    transferencias: 'Solicitudes', asistencias: 'Asistencia',
    trabajadores: 'Trabajadores', usuarios: 'Usuarios', empresas: 'Empresas',
    obras: 'Obras', cargos: 'Cargos', 'tipos-ausencia': 'Tipos de ausencia',
    'estados-asistencia': 'Estados de asistencia', bodegas: 'Bodegas',
    'actividades-sugeridas': 'Actividades sugeridas',
    // Slug histórico del mismo módulo (filas de logs_actividad anteriores a la mig 116).
    'sabados-extra': 'Actividades sugeridas',
    documentos: 'Documentos',
    vehiculos: 'Vehículos', 'empresas-vehiculos': 'Empresas de flota',
    conductores: 'Conductores', feriados: 'Feriados', roles: 'Roles',
    'bombas-hormigon': 'Bombas de hormigón', sistema: 'Sistema',
    'facturas-inventario': 'Facturas',
    // Sin esta entrada el Historial mostraba «Documentos lotes» (prettify del slug).
    'documentos-lotes': 'Documentos físicos',
    // «<Super Admin> vio como <usuario>» (Soporte · usuarios, 2026-10-23; va con accion LOGIN: la columna es un ENUM).
    soporte: 'Soporte · ver como',
    // Slugs presentes en producción (2026-12-16) que salían con el prettify del slug.
    // Dos slugs del mismo módulo (ruta y tabla) llevan el mismo nombre: el filtro los junta en una opción.
    'solicitudes-ingreso': 'Solicitudes de ingreso', solicitudes_ingreso: 'Solicitudes de ingreso',
    periodos_ausencia: 'Ausencias y vacaciones', traslado_obra: 'Traslados de obra',
    'cargo-sueldos': 'Sueldos por cargo', 'config-horarios': 'Horarios',
    'categorias-inventario': 'Categorías de inventario', 'facturas-marcas': 'Facturas',
    'documentos-alertas': 'Alertas de documentos', 'documentos-laborales': 'Documentos',
    sitio_web: 'Sitio web', 'sitio-web': 'Sitio web', acceso: 'Inicio de sesión',
    'tutoriales-progreso': 'Centro de ayuda', reportes: 'Reportes', ideas: 'Ideas', costos: 'Costos',
};

/** Verbo legible por acción (para encabezados del detalle). */
const accionVerbo: Record<string, string> = {
    CREATE: 'Creó', UPDATE: 'Editó', DELETE: 'Eliminó',
    LOGIN: 'Inició sesión', UPLOAD: 'Subió', EMAIL: 'Envió correo',
};

/** snake_case / kebab → "Title case" (fallback de etiquetas sin mapear). */
const prettify = (key: string): string => {
    const s = String(key).replace(/[_-]+/g, ' ').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : key;
};

export const getModuloLabel = (modulo: string | null | undefined): string =>
    modulo ? (moduloLabels[modulo] || prettify(modulo)) : 'Sistema';

export const describeAccion = (accion: string): string => accionVerbo[accion] || accion;

/**
 * Intenta reparar un JSON truncado cerrando llaves y corchetes pendientes.
 */
const repairTruncatedJson = (str: string): string => {
    if (!str) return "";
    try { JSON.parse(str); return str; } catch { /* proceed */ }

    let result = str.trim();

    // Manejar comillas abiertas
    let inString = false;
    let escaped = false;
    for (let i = 0; i < result.length; i++) {
        if (result[i] === '"' && !escaped) inString = !inString;
        escaped = result[i] === '\\' && !escaped;
    }
    if (inString) result += '"';

    result = result.replace(/,(\s*)$/, '$1').replace(/:(\s*)$/, '$1');

    // Balancear estructuras
    const stack: string[] = [];
    inString = false; escaped = false;
    for (let i = 0; i < result.length; i++) {
        if (result[i] === '"' && !escaped) inString = !inString;
        escaped = result[i] === '\\' && !escaped;
        if (!inString) {
            if (result[i] === '{') stack.push('}');
            else if (result[i] === '[') stack.push(']');
            else if (result[i] === '}' || result[i] === ']') stack.pop();
        }
    }
    while (stack.length > 0) result += stack.pop();

    try { JSON.parse(result); return result; } catch {
        const finalAttempt = result.replace(/,(\s*[}\]])/g, '$1');
        try { JSON.parse(finalAttempt); return finalAttempt; } catch { return str; }
    }
};

export interface BulkAsistenciaTrabajador {
    nombre: string;
    accion: 'CREATE' | 'UPDATE';
    estado?: string | null;
    cambios?: Record<string, { de: any; a: any }>;
}

export type LogDetail =
    | { type: 'compact'; cambios: Record<string, { de: any; a: any }>; resumen?: string; trabajador?: string; fecha?: string }
    | { type: 'summary'; resumen: string; datos?: Record<string, unknown> }
    | { type: 'diff'; antes: Record<string, any>; nuevo: Record<string, any> }
    | { type: 'bulk_asistencia'; obra_id: number | null; obra_nombre: string; fecha_asistencia: string;
        total: number; creados: number; actualizados: number;
        trabajadores: BulkAsistenciaTrabajador[]; resumen?: string }
    | Record<string, unknown>
    | string
    | null;

/**
 * Tipo de resultado normalizado:
 * - 'compact': Nuevo formato { cambios, resumen }
 * - 'summary': Solo resumen (CREATE, DELETE)
 * - 'diff': Legacy formato { antes, nuevo } (logs viejos con diff)
 * - 'object': Datos planos (CREATE legacy)
 * - 'string': Texto plano
 */
export const normalizeLogDetail = (detail: string | object | null): LogDetail => {
    if (!detail) return null;

    if (typeof detail === 'object') {
        const parsed = detail as any;
        if (parsed.type === 'bulk_asistencia') return parsed as LogDetail;
        if ('cambios' in parsed && parsed.cambios) return { type: 'compact', ...parsed } as LogDetail;
        if ('resumen' in parsed && !('cambios' in parsed) && Object.keys(parsed).length <= 3) {
            return { type: 'summary', resumen: parsed.resumen, datos: parsed.datos } as LogDetail;
        }
        if ('antes' in parsed && 'nuevo' in parsed) return { type: 'diff', antes: parsed.antes, nuevo: parsed.nuevo } as LogDetail;
        return parsed as LogDetail;
    }

    if (typeof detail !== 'string') return detail as LogDetail;
    if (detail.length > 50000) return "Detalle demasiado largo para parsear." as LogDetail;

    let parsed: any;
    try {
        parsed = JSON.parse(detail);
        // Parsear recursivamente si está doble-escapado
        let depth = 0;
        while (typeof parsed === 'string' && (parsed.trim().startsWith('{') || parsed.trim().startsWith('[')) && depth < 3) {
            try { parsed = JSON.parse(parsed); depth++; } catch { break; }
        }
    } catch {
        if (detail.includes('{') || detail.includes('[')) {
            try { 
                const repaired = repairTruncatedJson(detail);
                parsed = JSON.parse(repaired); 
            } catch { return detail; }
        } else {
            return detail;
        }
    }

    if (typeof parsed === 'string') return parsed;

    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        // BULK ASISTENCIA: { type: 'bulk_asistencia', ... }
        if (parsed.type === 'bulk_asistencia') {
            return parsed as LogDetail;
        }
        // NUEVO FORMATO: { cambios: {...}, resumen: "..." }
        if ('cambios' in parsed && parsed.cambios) {
            return { type: 'compact', ...parsed } as LogDetail;
        }
        // NUEVO FORMATO: solo resumen (CREATE, DELETE)
        if ('resumen' in parsed && !('cambios' in parsed) && Object.keys(parsed).length <= 3) {
            return { type: 'summary', resumen: parsed.resumen, datos: parsed.datos } as LogDetail;
        }
        // LEGACY: { antes, nuevo }
        if ('antes' in parsed && 'nuevo' in parsed) {
            return { type: 'diff', antes: parsed.antes, nuevo: parsed.nuevo } as LogDetail;
        }
    }

    return parsed as LogDetail;
};

export const getLabel = (key: string): string => labelMap[key] || prettify(key);
