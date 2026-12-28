/**
 * Schemas de validación (mini-DSL de validateBody) para endpoints de escritura
 * de Asistencias. Plan v2 F1.3 — oleada 1.
 *
 * Los campos deben ser superset-exacto de lo que el service usa: con { strip: true }
 * cualquier clave no declarada se elimina del body antes de llegar al service.
 */

// Reglas de un registro de asistencia (POST /bulk/:obra_id).
const registroItemRules = {
    trabajador_id: { required: true, type: 'integer', min: 1 },
    obra_id: { type: 'integer', min: 1 },
    fecha: { type: 'string', format: 'date' },
    estado_id: { required: true, type: 'integer', min: 1 },
    tipo_ausencia_id: { type: 'integer', min: 1 },
    observacion: { type: 'string', maxLength: 1000 },
    horas_extra: { type: 'number', min: 0 },
    hora_entrada: { type: 'string', maxLength: 8 },
    hora_salida: { type: 'string', maxLength: 8 },
    hora_colacion_inicio: { type: 'string', maxLength: 8 },
    hora_colacion_fin: { type: 'string', maxLength: 8 },
};

// POST /bulk/:obra_id — obra_id viene por param.
const bulk = {
    registros: { required: true, type: 'array', minLength: 1, itemRules: registroItemRules },
};

// POST /periodos — crea asistencias sintéticas en un rango.
const crearPeriodo = {
    trabajador_id: { required: true, type: 'integer', min: 1 },
    obra_id: { required: true, type: 'integer', min: 1 },
    estado_id: { required: true, type: 'integer', min: 1 },
    fecha_inicio: { required: true, type: 'string', format: 'date' },
    fecha_fin: { required: true, type: 'string', format: 'date' },
    tipo_ausencia_id: { type: 'integer', min: 1 },
    observacion: { type: 'string', maxLength: 1000 },
};

// POST /periodos/vacaciones-masivas(/revisar) — el mismo período V a varios trabajadores (mig 175).
const revisarVacacionesMasivas = {
    trabajador_ids: { required: true, type: 'array', minLength: 1 },
    fecha_inicio: { required: true, type: 'string', format: 'date' },
    fecha_fin: { required: true, type: 'string', format: 'date' },
};
const crearVacacionesMasivas = {
    ...revisarVacacionesMasivas,
    observacion: { type: 'string', maxLength: 1000 },
};

// POST /traslado-obra
const trasladoObra = {
    trabajador_id: { required: true, type: 'integer', min: 1 },
    obra_actual_id: { required: true, type: 'integer', min: 1 },
    obra_destino_id: { required: true, type: 'integer', min: 1 },
    fecha: { required: true, type: 'string', format: 'date' },
    comentario: { type: 'string', maxLength: 1000 },
};

// POST /borrar-dia — borrado correctivo: elimina la asistencia guardada de uno o
// varios trabajadores en UNA fecha (caso real: marcaron a todos en el día
// equivocado y no había cómo deshacerlo). trabajador_ids se valida en detalle
// (enteros, tope) en el service.
const borrarDia = {
    fecha: { required: true, type: 'string', format: 'date' },
    trabajador_ids: { required: true, type: 'array', minLength: 1 },
    obra_id: { type: 'integer', min: 1 },
};

// POST /enlace-reporte — enlace corto del Excel para el WhatsApp diario (mig 176).
const enlaceReporte = {
    obra_id: { required: true, type: 'integer', min: 1 },
    fecha_inicio: { required: true, type: 'string', format: 'date' },
    fecha_fin: { required: true, type: 'string', format: 'date' },
};

module.exports = { bulk, crearPeriodo, revisarVacacionesMasivas, crearVacacionesMasivas, trasladoObra, borrarDia, enlaceReporte };
