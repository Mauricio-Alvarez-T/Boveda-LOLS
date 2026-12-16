/**
 * Configuración compartida para el subsistema de Historial de Actividad.
 *
 * Reúne constantes que antes vivían dentro de `middleware/logger.js` y se
 * necesitan también desde `routes/logs.routes.js` (filtros, export CSV) y
 * los tests.
 *
 * Aprendizaje del sprint: tener las constantes acá evita drift cuando
 * cambia un nombre legible o se agrega un módulo a `ENTIDAD_RESOLVERS`.
 */

// Campos sensibles o ruidosos que jamás deben ir al log.
const EXCLUDED_KEYS = new Set([
    'id', 'created_at', 'updated_at', 'password', 'password_hash',
    'user_agent', 'token', 'refresh_token',
    // Montos de remuneración (plan Gestiones B3/B5): nunca al detalle del log (lo ve sistema.logs.ver).
    'sueldo_base', 'bono_colacion', 'bono_movilizacion',
    // Snapshot de emisión de documentos (mig 110): puede traer remuneración.
    'metadata',
    // Celular del conductor (mig 132): solo lo ve quien tiene vehiculos.ver; el log lo ve sistema.logs.ver.
    'conductor_telefono'
]);

// Etiquetas humanas para keys técnicas (usadas en `buildResumen`).
const LABEL_MAP = {
    empresa_id: 'Empresa', obra_id: 'Obra', cargo_id: 'Cargo',
    nombres: 'Nombres', apellido_paterno: 'Apellido P.', apellido_materno: 'Apellido M.',
    rut: 'RUT', email: 'Correo', telefono: 'Teléfono', activo: 'Estado',
    razon_social: 'Razón Social', nombre: 'Nombre', direccion: 'Dirección',
    estado_id: 'Estado Asistencia', tipo_ausencia_id: 'Tipo Ausencia',
    observacion: 'Observación', hora_entrada: 'Hora Entrada', hora_salida: 'Hora Salida',
    horas_extra: 'Horas Extra', fecha_ingreso: 'F. Ingreso',
    categoria_reporte: 'Categoría Reporte', rol_id: 'Rol',
    tipo_documento_id: 'Tipo Documento', trabajador_id: 'Trabajador',
    fecha_vencimiento: 'F. Vencimiento',
    // Inventario / transferencias y otros campos frecuentes en el detalle.
    descripcion: 'Descripción', codigo: 'Código', motivo: 'Motivo',
    items: 'Ítems', item_ids: 'Ítems', trabajador_ids: 'Trabajadores',
    cantidad: 'Cantidad', cantidad_solicitada: 'Cant. solicitada',
    cantidad_enviada: 'Cant. enviada', cantidad_recibida: 'Cant. recibida',
    tipo_flujo: 'Tipo', tipo: 'Tipo', unidad: 'Unidad', fuente: 'Origen',
    fecha: 'Fecha', monto: 'Monto', patente: 'Patente', marca: 'Marca', modelo: 'Modelo',
    // Facturas de inventario.
    numero_factura: 'N° factura', proveedor: 'Proveedor', fecha_factura: 'Fecha factura',
    monto_neto: 'Monto neto', precio_unitario: 'Precio unitario', bodega_id: 'Bodega',
    // Ficha de ingreso digital (mig 108): datos personales del trabajador.
    fecha_nacimiento: 'F. Nacimiento', estado_civil: 'Estado civil', comuna: 'Comuna',
    afp: 'AFP', salud: 'Salud', nacionalidad: 'Nacionalidad', cargas_familiares: 'Cargas familiares',
    observaciones: 'Observaciones', motivo_rechazo: 'Motivo rechazo',
    // Sueldo por cargo (mig 111).
    evento: 'Evento', cargo: 'Cargo', cambio_montos: 'Cambió montos',
    // Desvinculación con causal (mig 112).
    fecha_desvinculacion: 'F. Desvinculación', causal_desvinculacion: 'Causal', causal_codigo: 'Causal', causal: 'Causal',
    no_recontratar: 'No recontratar', tenia_marca_no_recontratar: 'Tenía marca', quitar_marca_no_recontratar: 'Quitar marca',
    // Documentos laborales generados (mig 110).
    origen: 'Origen', estado: 'Estado doc.', plantilla_version: 'Versión plantilla', fecha_generacion: 'F. Generación',
    fecha_descarga: 'F. Descarga', solicitud_id: 'Solicitud', documentos: 'Documentos', dias_plazo: 'Plazo (días)',
    representante_nombre: 'Representante legal', representante_rut: 'RUT representante',
    // Custodia de documentos físicos (mig 114).
    portador_id: 'Portador', lote_id: 'Lote', recibidos: 'Recibidos', no_entregados: 'No entregados',
    firmados: 'Firmados', sin_firma: 'Sin firma', en_terreno: 'En terreno', liberados: 'Liberados',
    // Alertas de documentos sin firmar (mig 115).
    dias_aviso: 'Días aviso', dias_critico: 'Días crítico', etiqueta: 'Etiqueta', categoria: 'Categoría'
};

// Acciones consideradas "ruido" cuando el usuario sólo quiere ver cambios
// reales. El endpoint /api/logs los excluye por default.
const NOISY_ACCIONES = new Set(['LOGIN']);

// Acciones visibles por default en el panel del Historial.
const ACCIONES_VISIBLES = ['CREATE', 'UPDATE', 'DELETE', 'UPLOAD', 'EMAIL'];

/**
 * Filas que el logger guardó por error y que el Historial (lista y CSV) no muestra. No se borran de
 * `logs_actividad` (decisión del dueño, 2026-12-16: ocultar, no borrar): siguen en la base.
 *
 *  - `POST /api/inventario/stock-por-items` es una CONSULTA de stock (inventario.ver) que manda la lista
 *    de ítems en el body; el logger global la guardaba como CREATE «N ítems» cada vez que alguien abría
 *    Inventario (~1.500 filas falsas al 2026-12-16). Desde esta fecha `logger.js` ya no la registra.
 *    Las otras filas CREATE de `inventario` (subir imagen de un ítem) no traen `item_ids` en el body.
 */
// COALESCE: con `detalle` NULL el LIKE da NULL y el NOT(NULL) ocultaría la fila sin querer.
const FILAS_OCULTAS_SQL = `NOT (l.modulo = 'inventario' AND l.accion = 'CREATE' AND COALESCE(l.detalle, '') LIKE '{"datos":{"item_ids":%')`;

/**
 * Eventos que solo LEEN (descargar o imprimir un documento). El ENUM `accion` es cerrado, así que se
 * guardan como UPDATE; la pantalla los muestra como «Descargó»/«Imprimió» (historialRegistro.ts,
 * POR_EVENTO). El filtro «Descargas» los separa de «Editar» para que filtro, cifras y badge coincidan.
 * Si se agrega uno aquí, agregarlo también en POR_EVENTO con tono 'leer'.
 */
const EVENTOS_LECTURA = ['documento_descargado', 'documento_impreso', 'solicitud_descargada'];

/**
 * SQL + params: «la fila es uno de estos eventos». `detalle` es TEXT con el JSON compacto de
 * JSON.stringify (mismo supuesto que FILAS_OCULTAS_SQL); hay filas viejas que no son JSON, por eso
 * LIKE y no JSON_EXTRACT (que fallaría con ellas).
 */
function condEventos(eventos) {
    return {
        sql: `(${eventos.map(() => "COALESCE(l.detalle, '') LIKE ?").join(' OR ')})`,
        params: eventos.map(ev => `%"evento":"${ev}"%`),
    };
}

/**
 * Resolución de entidad desde el path de la API + body de la request.
 *
 * Cuando el middleware loguea una acción, intenta poblar `entidad_tipo` y
 * `entidad_label` a partir del módulo (segmento /api/<modulo>/...). El
 * label viene de:
 *   1. La fila del recurso en su tabla maestra (UPDATE/DELETE — hay item_id).
 *   2. El body de la request (CREATE — todavía no hay id).
 *
 * Para agregar un módulo nuevo: incluir su entrada acá. La query del label
 * se construye `SELECT ${labelExpr} AS label FROM ${tabla} WHERE id = ?`.
 * `bodyKeys` es la lista priorizada de campos a probar en CREATE.
 */

// Ficha de ingreso digital (mig 108). Se registra bajo DOS claves con el mismo
// resolver: el activityLogger deriva el módulo del path
// (`/api/solicitudes-ingreso/...`) y el log manual del service (aprobar) usa
// el nombre de la tabla (`solicitudes_ingreso`).
const SOLICITUD_INGRESO_RESOLVER = {
    tipo: 'solicitud_ingreso',
    tabla: 'solicitudes_ingreso',
    labelExpr: "CONCAT(nombres, ' ', apellido_paterno, ' (', rut, ')')",
    bodyKeys: [
        (b) => (b.nombres && b.apellido_paterno) ? `${b.nombres} ${b.apellido_paterno}` : null,
        'rut',
    ],
};

/**
 * Etiqueta de semana ("Semana lun 28/09 – vie 02/10"): la comparte el informe Excel y
 * el servicio, y es el espejo en JS del labelExpr SQL de `actividades-sugeridas` — el
 * historial debe mostrar el mismo texto haya venido del body (CREATE) o de la tabla
 * (UPDATE/DELETE).
 */
const { labelSemana } = require('../utils/semana');

const ENTIDAD_RESOLVERS = {
    'solicitudes-ingreso': SOLICITUD_INGRESO_RESOLVER,
    solicitudes_ingreso: SOLICITUD_INGRESO_RESOLVER,
    trabajadores: {
        tipo: 'trabajador',
        tabla: 'trabajadores',
        labelExpr: "CONCAT(nombres, ' ', apellido_paterno)",
        bodyKeys: [
            (b) => (b.nombres && b.apellido_paterno) ? `${b.nombres} ${b.apellido_paterno}` : null,
            'nombre', 'rut',
        ],
    },
    obras: {
        tipo: 'obra',
        tabla: 'obras',
        labelExpr: 'nombre',
        bodyKeys: ['nombre'],
    },
    empresas: {
        tipo: 'empresa',
        tabla: 'empresas',
        labelExpr: 'razon_social',
        bodyKeys: ['razon_social', 'rut', 'nombre'],
    },
    cargos: {
        tipo: 'cargo',
        tabla: 'cargos',
        labelExpr: 'nombre',
        bodyKeys: ['nombre'],
    },
    // /api/cargo-sueldos/:cargoId — item_id es el cargo (el log manual del service lo etiqueta).
    'cargo-sueldos': {
        tipo: 'cargo',
        tabla: 'cargos',
        labelExpr: 'nombre',
        bodyKeys: ['cargo'],
    },
    // Documentos de la ficha (subidos y generados): el service de documentos laborales loguea emitir,
    // descargar, imprimir y eliminar con modulo 'documentos' e item_id = id del documento. Sin esta
    // entrada esas filas (la mayoría del historial reciente) quedaban sin nombre y el detalle mostraba
    // «Trabajador: 640». El label dice DE QUIÉN y QUÉ documento: «JUAN PÉREZ · Finiquito (Bóveda)» (la persona
    // primero: en la lista el texto largo se corta por la derecha). La mig 173 completa con la MISMA expresión las
    // filas anteriores; si cambia una, cambiar la otra.
    documentos: {
        tipo: 'documento',
        tabla: 'documentos',
        labelExpr: "CONCAT_WS(' · ', "
            + "(SELECT CONCAT(t.nombres, ' ', t.apellido_paterno) FROM trabajadores t WHERE t.id = documentos.trabajador_id), "
            + '(SELECT td.nombre FROM tipos_documento td WHERE td.id = documentos.tipo_documento_id))',
        bodyKeys: [],
    },
    // /api/documentos-laborales/:id — item_id es el documento (el log manual del service lo etiqueta).
    'documentos-laborales': {
        tipo: 'documento',
        tabla: 'documentos',
        labelExpr: 'nombre_archivo',
        bodyKeys: ['resumen', 'tipo'],
    },
    // /api/documentos-lotes/:id — item_id es el lote de custodia (mig 114); el log manual trae `resumen`.
    'documentos-lotes': {
        tipo: 'lote_documentos',
        tabla: 'documentos_lotes',
        labelExpr: "CONCAT('Lote #', id)",
        bodyKeys: ['resumen'],
    },
    // /api/documentos-alertas/config/:id — umbrales por categoría (mig 115); el logger global registra el PUT.
    'documentos-alertas': {
        tipo: 'alerta_documentos',
        tabla: 'documentos_alertas_config',
        labelExpr: 'etiqueta',
        bodyKeys: ['etiqueta', 'categoria'],
    },
    usuarios: {
        tipo: 'usuario',
        tabla: 'usuarios',
        labelExpr: 'nombre',
        bodyKeys: ['nombre', 'email'],
    },
    'tipos-ausencia': {
        tipo: 'tipo_ausencia',
        tabla: 'tipos_ausencia',
        labelExpr: 'nombre',
        bodyKeys: ['nombre'],
    },
    'estados-asistencia': {
        tipo: 'estado_asistencia',
        tabla: 'estados_asistencia',
        labelExpr: 'nombre',
        bodyKeys: ['nombre', 'codigo'],
    },
    transferencias: {
        tipo: 'transferencia',
        tabla: 'transferencias',
        labelExpr: 'codigo',
        bodyKeys: ['codigo'],
    },
    'items-inventario': {
        tipo: 'item',
        tabla: 'items_inventario',
        labelExpr: 'descripcion',
        bodyKeys: ['descripcion', 'nombre'],
    },
    bodegas: {
        tipo: 'bodega',
        tabla: 'bodegas',
        labelExpr: 'nombre',
        bodyKeys: ['nombre'],
    },
    // Lista de trabajadores en actividades sugeridas (mig 116): la lista se identifica
    // por obra + semana (lunes). El label usa el MISMO rango lun–vie que la UI, tanto en
    // el CREATE (desde el body, `labelSemana`) como en UPDATE/DELETE (desde la BD, SQL);
    // si no coincidieran, el historial mezclaría formatos para la misma lista.
    // Los logs anteriores al rename conservan el label que ya tenían guardado.
    'actividades-sugeridas': {
        tipo: 'actividad_sugerida',
        tabla: 'actividades_sugeridas',
        labelExpr: "CONCAT('Semana lun ', DATE_FORMAT(semana, '%d/%m'), ' – vie ', DATE_FORMAT(DATE_ADD(semana, INTERVAL 4 DAY), '%d/%m'))",
        bodyKeys: [
            (b) => labelSemana(b.semana),
        ],
    },
    'facturas-inventario': {
        tipo: 'factura',
        tabla: 'facturas_inventario',
        labelExpr: "CONCAT('#', numero_factura)",
        bodyKeys: [
            (b) => b.numero_factura ? `#${b.numero_factura}` : null,
        ],
    },
};

module.exports = {
    EXCLUDED_KEYS,
    LABEL_MAP,
    NOISY_ACCIONES,
    ACCIONES_VISIBLES,
    ENTIDAD_RESOLVERS,
    FILAS_OCULTAS_SQL,
    EVENTOS_LECTURA,
    condEventos,
};
