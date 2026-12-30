const fs = require('fs');
const path = require('path');
process.on('uncaughtException', (err) => {
  fs.appendFileSync(path.join(__dirname, 'startup_debug.log'), `[UNCAUGHT] ${new Date().toISOString()}\n${err.stack}\n\n`);
});
process.on('unhandledRejection', (reason, promise) => {
  fs.appendFileSync(path.join(__dirname, 'startup_debug.log'), `[UNHANDLED] ${new Date().toISOString()}\n${reason}\n\n`);
});

require('dotenv').config();
require('./src/config/env-validator')();
const versionService = require('./src/services/version.service');

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { applyTrustProxy, generalLimiter, loginLimiter } = require('./src/middleware/rateLimiter');
const errorHandler = require('./src/middleware/errorHandler');

const app = express();
const PORT = process.env.PORT || 3000;

// Confiar en el reverse proxy (Apache/Passenger) para que req.ip sea la IP real
// del cliente. DEBE ir antes de cualquier middleware que use la IP. Tunable por
// env TRUST_PROXY (default 1 = un hop). Ver src/middleware/rateLimiter.js.
applyTrustProxy(app);

// 🔒 SECURITY MIDDLEWARE
// CSP por defecto de helmet + blob:/data: en imágenes y frames + el sitio público
// en frame-src (editor visual de Sitio web). Detalle en src/config/csp.js.
const { directivasCsp } = require('./src/config/csp');
app.use(helmet({
  contentSecurityPolicy: {
    directives: directivasCsp(),
  },
}));

// Restricted CORS — antes del rate limiter para que incluso un 429 lleve headers CORS
const corsOptions = {
  origin: process.env.FRONTEND_URL || '*', // In prod, better to set FRONTEND_URL
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
};
app.use(cors(corsOptions));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Serve inventory item images (under /api so cPanel proxy forwards them to Express).
// Va ANTES del rate limiter: las imágenes servidas no llegan al limiter (no consumen cupo).
app.use('/api/uploads/inventario', express.static(path.join(__dirname, 'uploads/inventario')));
// Fotos opcionales de recepción/discrepancia de transferencias (Fase 3). Mismo
// criterio: ANTES del rate limiter para no consumir cupo.
app.use('/api/uploads/transferencias', express.static(path.join(__dirname, 'uploads/transferencias')));

// Rate limiting general (por usuario autenticado; cae a IP). Montado DESPUÉS del
// static para que las miniaturas de inventario no cuenten contra el cupo.
app.use('/api/', generalLimiter);
const activityLogger = require('./src/middleware/logger').activityLogger;
const logger = require('./src/utils/logger-structured');
app.use(logger.requestContext);   // primero: establece el reqId (ALS) para toda la cadena
app.use(activityLogger);
app.use(logger.requestLogger);

// Database connection (auto-tests on import)
const db = require('./src/config/db');

// Helper: safely load a route module
function safeRoute(path, routeModule, routeName) {
  try {
    if (typeof routeModule === 'function') {
      app.use(path, routeModule);
    } else {
      app.use(path, require(routeModule));
    }
    logger.info(`✅ Ruta cargada: ${routeName || path}`);
  } catch (err) {
    logger.error(`❌ Error cargando ruta ${routeName || path}: ${err.message}`, { stack: err.stack });
    // Mount a fallback that returns 503 for this path
    app.use(path, (req, res) => {
      res.status(503).json({ error: `Módulo ${routeName || path} no disponible`, detail: err.message });
    });
  }
}


// ============================================
// ROUTES
// ============================================

// Auth (critical — always load directly)
// Limiter estricto SOLO para el login (anti fuerza bruta, por IP). Va antes del
// router de auth para no afectar /me ni /me/password.
app.use('/api/auth/login', loginLimiter);
app.use('/api/auth', require('./src/routes/auth.routes'));

// CRUD routes (safe loading)
const createCrudRoutes = require('./src/routes/crud.routes');

try {
  // representante_* (mig 110): firma contratos y finiquitos generados por Bóveda (plan Gestiones B2).
  // Degradación D-I: el deploy reinicia el backend AUNQUE la migración falle, y EmpresaForm manda
  // siempre ambos campos → sin este guard, crear/editar una empresa daría 500 "Unknown column".
  // Los hooks corren después del filtro de whitelist y antes de armar el SQL.
  const { hasCols } = require('./src/utils/schema');
  const { sqlCerrados } = require('./src/utils/periodosLaborales');
  const { problemaFechaNacimientoSegunCargo } = require('./src/utils/fechaNacimiento');
  const quitarRepresentanteSiFalta = async (safeData) => {
    // Solo se paga la introspección cuando el body trae los campos nuevos.
    if (safeData.representante_nombre === undefined && safeData.representante_rut === undefined) return;
    if (!(await hasCols('empresas', 'representante_nombre', 'representante_rut'))) {
      delete safeData.representante_nombre;
      delete safeData.representante_rut;
    }
  };
  app.use('/api/empresas', createCrudRoutes('empresas', 'empresas', {
    searchFields: ['rut', 'razon_social'],
    useSoftDelete: true,
    orderBy: 'razon_social ASC',
    allowedFields: ['rut', 'razon_social', 'direccion', 'telefono', 'email', 'activo', 'representante_nombre', 'representante_rut'],
    beforeCreate: (safeData) => quitarRepresentanteSiFalta(safeData),
    beforeUpdate: (_id, safeData) => quitarRepresentanteSiFalta(safeData),
  }));
  // ── Obras: opciones extraídas para reusar el service en el PUT con cascada ──
  const createCrudService = require('./src/services/crud.service');
  const authMw = require('./src/middleware/auth');
  const { checkPermission } = require('./src/middleware/rbac');

  const validateBody = require('./src/middleware/validateBody');
  const { crearObra, editarObra, finalizarObra } = require('./src/schemas/obras.schema');

  const obrasOptions = {
    searchFields: ['nombre', 'direccion'],
    joins: 'LEFT JOIN empresas e ON obras.empresa_id = e.id',
    selectFields: 'obras.*, e.razon_social as empresa_nombre',
    activeColumn: 'activa',
    useSoftDelete: true,
    orderBy: 'obras.nombre ASC',
    allowedFilters: ['participa_inventario', 'participa_asistencia', 'participa_transferencias', 'participa_bombas', 'es_prueba', 'finalizada'],
    // 'finalizada' NO va en allowedFields: finalizar/reactivar es exclusivo de
    // los endpoints /finalizar y /reactivar (permiso obras.finalizar + validación).
    // Dejarlo aquí permitía finalizar vía el PUT genérico con solo obras.editar.
    allowedFields: ['nombre', 'direccion', 'empresa_id', 'activa', 'participa_inventario', 'participa_asistencia', 'asistencia_desde', 'participa_transferencias', 'participa_bombas', 'encargado_nombre', 'es_prueba', 'fecha_inicio', 'fecha_termino'],
    testFlagColumn: 'es_prueba',
    // Aislamiento de obras finalizadas: GET /obras las excluye por defecto;
    // ?incluir_finalizadas=true las incluye; ?finalizada=1 sólo finalizadas.
    hiddenFlagColumn: 'finalizada',
    hiddenFlagParam: 'incluir_finalizadas'
  };

  // Custom PUT /obras/:id: aplica cascada es_prueba a los trabajadores de la obra.
  // Se monta ANTES del router CRUD genérico para interceptar SOLO el update;
  // GET/POST/DELETE caen al router genérico de abajo.
  const obrasService = createCrudService('obras', obrasOptions);
  const obrasCascadeRouter = express.Router();
  obrasCascadeRouter.put('/:id', authMw, checkPermission('obras.editar'), validateBody(editarObra, { strip: true }), async (req, res, next) => {
    try {
      const { id } = req.params;
      const updated = await obrasService.update(id, req.body);
      // Cascada solo si el body trae es_prueba (no toca el resto de updates).
      if (req.body.es_prueba !== undefined) {
        const flag = (req.body.es_prueba === true || req.body.es_prueba === 1 || req.body.es_prueba === '1') ? 1 : 0;
        await db.query('UPDATE trabajadores SET es_prueba = ? WHERE obra_id = ?', [flag, id]);
      }
      res.json(updated);
    } catch (err) { next(err); }
  });

  // GET /api/obras/finalizadas — tarjetas con stats históricos para la sección
  // "Obras Finalizadas". Va en este router (montado ANTES del CRUD genérico)
  // para no colisionar con GET /:id. Conteo y fechas DERIVADOS de asistencias
  // (un trabajador solo guarda su obra actual; tras finalizar suele estar en otra).
  obrasCascadeRouter.get('/finalizadas', authMw, checkPermission('obras.ver'), async (req, res, next) => {
    try {
      const [obras] = await db.query(`
        SELECT o.id, o.nombre, e.razon_social AS empresa_nombre,
               COALESCE(o.fecha_inicio,  MIN(a.fecha)) AS fecha_inicio,
               COALESCE(o.fecha_termino, MAX(a.fecha)) AS fecha_termino,
               GREATEST(DATEDIFF(COALESCE(o.fecha_termino, MAX(a.fecha)),
                        COALESCE(o.fecha_inicio,  MIN(a.fecha))), 0) AS dias_duracion,
               COUNT(DISTINCT t.id) AS total_trabajadores
        FROM obras o
        LEFT JOIN empresas e ON e.id = o.empresa_id
        LEFT JOIN asistencias a ON a.obra_id = o.id
        LEFT JOIN trabajadores t ON t.id = a.trabajador_id AND t.es_prueba = 0
        WHERE o.finalizada = 1 AND o.es_prueba = 0
        GROUP BY o.id, o.nombre, e.razon_social, o.fecha_inicio, o.fecha_termino
        ORDER BY fecha_termino DESC, o.nombre ASC
      `);

      const byObra = {};
      if (obras.length > 0) {
        const ids = obras.map(o => o.id);
        const [rows] = await db.query(`
          SELECT a.obra_id, COALESCE(c.nombre, 'Sin cargo') AS cargo,
                 COUNT(DISTINCT a.trabajador_id) AS cantidad
          FROM asistencias a
          JOIN trabajadores t ON t.id = a.trabajador_id
          LEFT JOIN cargos c ON c.id = t.cargo_id
          WHERE a.obra_id IN (?) AND t.es_prueba = 0
          GROUP BY a.obra_id, c.id, c.nombre
          ORDER BY cantidad DESC
        `, [ids]);
        rows.forEach(r => {
          (byObra[r.obra_id] = byObra[r.obra_id] || []).push({ cargo: r.cargo, cantidad: Number(r.cantidad) || 0 });
        });
      }

      const data = obras.map(o => ({
        id: o.id,
        nombre: o.nombre,
        empresa_nombre: o.empresa_nombre,
        fecha_inicio: o.fecha_inicio,
        fecha_termino: o.fecha_termino,
        dias_duracion: o.dias_duracion != null ? Number(o.dias_duracion) : null,
        total_trabajadores: Number(o.total_trabajadores) || 0,
        por_cargo: byObra[o.id] || [],
      }));
      res.json({ data });
    } catch (err) { next(err); }
  });

  // PUT /api/obras/:id/finalizar — marca la obra como concluida. NO cascadea a
  // trabajadores (siguen reales / probablemente ya trasladados).
  obrasCascadeRouter.put('/:id/finalizar', authMw, checkPermission('obras.finalizar'), validateBody(finalizarObra, { strip: true }), async (req, res, next) => {
    try {
      const { id } = req.params;
      const { fecha_termino, fecha_inicio } = req.body || {};
      // Formato/required ya validados por finalizarObra; aquí solo el check cruzado.
      if (fecha_inicio && String(fecha_termino) < String(fecha_inicio)) {
        return res.status(400).json({ error: 'fecha_termino no puede ser anterior a fecha_inicio' });
      }
      const sets = ['finalizada = 1', 'fecha_termino = ?'];
      const params = [fecha_termino];
      if (fecha_inicio) { sets.push('fecha_inicio = ?'); params.push(fecha_inicio); }
      params.push(id);
      const [r] = await db.query(`UPDATE obras SET ${sets.join(', ')} WHERE id = ?`, params);
      if (r.affectedRows === 0) return res.status(404).json({ error: 'Obra no encontrada' });
      res.json({ id: Number(id), finalizada: true, fecha_termino, fecha_inicio: fecha_inicio || undefined });
    } catch (err) { next(err); }
  });

  // PUT /api/obras/:id/reactivar — revierte la finalización (conserva fecha_termino).
  obrasCascadeRouter.put('/:id/reactivar', authMw, checkPermission('obras.finalizar'), async (req, res, next) => {
    try {
      const { id } = req.params;
      const [r] = await db.query('UPDATE obras SET finalizada = 0 WHERE id = ?', [id]);
      if (r.affectedRows === 0) return res.status(404).json({ error: 'Obra no encontrada' });
      res.json({ id: Number(id), finalizada: false });
    } catch (err) { next(err); }
  });

  app.use('/api/obras', obrasCascadeRouter);
  // createSchema valida+strip el POST /; el PUT /:id lo intercepta el cascade router (arriba).
  app.use('/api/obras', createCrudRoutes('obras', 'obras', obrasOptions, { createSchema: crearObra }));

  app.use('/api/cargos', createCrudRoutes('cargos', 'cargos', {
    searchFields: ['nombre'],
    useSoftDelete: true,
    orderBy: 'nombre ASC',
    allowedFields: ['nombre', 'activo']
  }));
  // telefono (mig 132): celular del conductor para avisarle por WhatsApp de los papeles del
  // vehículo. Se guarda normalizado '+569XXXXXXXX' (inválido → 400); si la columna aún no existe
  // (migración pendiente) se descarta en vez de dar 500 "Unknown column". Es un dato personal:
  // solo sale en la respuesta a quien tiene vehiculos.ver (ver docs/reglas/vehiculos.md).
  const { celularOError } = require('./src/utils/telefono');
  const { ocultarCamposSinPermiso } = require('./src/middleware/ocultarCampos');
  const prepararTelefonoConductor = async (safeData) => {
    if (safeData.telefono === undefined) return;
    safeData.telefono = celularOError(safeData.telefono, 'El teléfono');
    if (!(await hasCols('conductores', 'telefono'))) delete safeData.telefono;
  };
  app.use('/api/conductores', ocultarCamposSinPermiso('vehiculos.ver', ['telefono']), createCrudRoutes('conductores', 'conductores', {
    searchFields: ['nombre'],
    useSoftDelete: true,
    orderBy: 'nombre ASC',
    allowedFields: ['nombre', 'telefono', 'activo'],
    beforeCreate: (safeData) => prepararTelefonoConductor(safeData),
    beforeUpdate: (_id, safeData) => prepararTelefonoConductor(safeData),
  }));

  // ── Empresas de flota (catálogo paramétrico del módulo Vehículos) ──
  // Reusa los permisos vehiculos.* (no crea permisos nuevos). El listado trae el
  // conteo de vehículos activos por empresa para las tarjetas del Nivel 1.
  const empresasVehiculosOptions = {
    searchFields: ['nombre'],
    useSoftDelete: true,
    orderBy: 'empresas_vehiculos.nombre ASC',
    allowedFields: ['nombre', 'color', 'activo'],
    selectFields: `empresas_vehiculos.*, (
        SELECT COUNT(*) FROM vehiculos v
        WHERE v.empresa_id = empresas_vehiculos.id AND v.activo = 1
    ) AS vehiculos_count`
  };
  // Guard de borrado: una empresa con vehículos NO se puede eliminar (evita
  // huérfanos). Se monta ANTES del CRUD genérico para interceptar solo el DELETE;
  // GET/POST/PUT caen al router genérico de abajo.
  const empresasVehiculosGuard = express.Router();
  empresasVehiculosGuard.delete('/:id', authMw, checkPermission('vehiculos.eliminar'), async (req, res, next) => {
    try {
      const [[{ n }]] = await db.query(
        'SELECT COUNT(*) AS n FROM vehiculos WHERE empresa_id = ? AND activo = 1', [req.params.id]
      );
      if (n > 0) {
        return res.status(400).json({ error: `Esta empresa tiene ${n} vehículo(s) asignado(s). Reasígnalos o elimínalos antes de borrarla.` });
      }
      const [r] = await db.query('UPDATE empresas_vehiculos SET activo = 0 WHERE id = ?', [req.params.id]);
      if (r.affectedRows === 0) return res.status(404).json({ error: 'Empresa no encontrada' });
      // Desvincular cualquier vehículo (incl. inactivos) que aún apunte a la empresa
      // borrada: así nunca queda un vehículo colgando de una empresa inactiva (pasa a
      // "Sin empresa"). El guard de arriba ya impidió borrar si había vehículos ACTIVOS.
      await db.query('UPDATE vehiculos SET empresa_id = NULL WHERE empresa_id = ?', [req.params.id]);
      res.json({ id: Number(req.params.id), activo: false });
    } catch (err) { next(err); }
  });
  app.use('/api/empresas-vehiculos', empresasVehiculosGuard);
  app.use('/api/empresas-vehiculos', createCrudRoutes('vehiculos', 'empresas_vehiculos', empresasVehiculosOptions));

  // Guard del CRUD genérico de trabajadores (plan Gestiones B4): la desvinculación/reactivación
  // viven en PUT /:id/desvincular y /:id/reactivar (causal + historial, gates reales). El PUT
  // genérico ya no acepta activo/fecha_desvinculacion (tampoco están en allowedFields); si el body
  // SOLO traía eso (pestaña vieja de Gestiones) se responde 400 explícito en vez del genérico.
  // DELETE /:id (soft-delete sin fecha ni causal) → 405. Montado ANTES del CRUD: Express recorre en orden.
  const trabajadoresGuardRouter = express.Router();
  trabajadoresGuardRouter.delete('/:id', authMw, (req, res) => {
    res.status(405).json({ error: 'Para desvincular usa PUT /api/trabajadores/:id/desvincular (con causal). El borrado directo no está permitido.' });
  });
  trabajadoresGuardRouter.put('/:id', (req, res, next) => {
    if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
      const traiaEstado = 'activo' in req.body || 'fecha_desvinculacion' in req.body;
      delete req.body.activo;
      delete req.body.fecha_desvinculacion;
      if (traiaEstado && Object.keys(req.body).length === 0) {
        return res.status(400).json({ error: 'La desvinculación cambió: recarga la página (Ctrl+F5) y usa el botón Desvincular / Reactivar.' });
      }
    }
    next();
  });
  app.use('/api/trabajadores', trabajadoresGuardRouter);

  // Fecha de término del contrato (mig 138): vacía = indefinido. '' → NULL; si no, solo 'AAAA-MM-DD' de un día real
  // y nunca antes del ingreso cuando el body trae las dos (WorkerForm manda ambas). Degradación D-I, como
  // representante_* de empresas: si la mig 138 aún no corrió, el campo se descarta y el resto del guardado sigue.
  // Solo se paga la introspección cuando el body trae el campo.
  const normalizarTerminoContrato = async (safeData) => {
    if (safeData.fecha_termino_contrato === undefined) return;
    if (!(await hasCols('trabajadores', 'fecha_termino_contrato'))) {
      delete safeData.fecha_termino_contrato;
      return;
    }
    const v = safeData.fecha_termino_contrato;
    if (v === null || (typeof v === 'string' && v.trim() === '')) {
      safeData.fecha_termino_contrato = null;
      return;
    }
    const s = typeof v === 'string' ? v.trim() : '';
    const [a, m, d] = s.split('-').map(Number);
    const real = /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(Date.UTC(a, m - 1, d)).toISOString().slice(0, 10) === s;
    if (!real) {
      throw Object.assign(new Error('La fecha de término del contrato no es válida (usa el calendario o AAAA-MM-DD).'), { statusCode: 400 });
    }
    const ingreso = typeof safeData.fecha_ingreso === 'string' ? safeData.fecha_ingreso.slice(0, 10) : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(ingreso) && s < ingreso) {
      throw Object.assign(new Error('La fecha de término del contrato no puede ser anterior a la fecha de ingreso.'), { statusCode: 400 });
    }
    safeData.fecha_termino_contrato = s;
  };

  // Fecha de nacimiento creíble (2026-12-14: llegaron fichas con el año en curso desde el calendario del
  // celular y el contrato las imprimió). Misma regla que la solicitud de ingreso y el contrato
  // (utils/fechaNacimiento). '' → NULL (el dato es opcional en la ficha). Solo si el body trae el campo.
  // Menor de 18 solo con cargo de practicante (RR.HH. 2026-12-15): el cargo sale del body o, si no viene,
  // de la ficha guardada — y solo se consulta cuando la fecha da 15 a 17 años.
  const validarFechaNacimiento = async (safeData, { id = null, dbConn = db } = {}) => {
    if (safeData.fecha_nacimiento === undefined) return;
    const v = safeData.fecha_nacimiento;
    if (v === null || (typeof v === 'string' && v.trim() === '')) {
      safeData.fecha_nacimiento = null;
      return;
    }
    const s = String(v).trim().slice(0, 10);
    const cargoNombre = async () => {
      if (safeData.cargo_id != null && safeData.cargo_id !== '') {
        const [rows] = await dbConn.query('SELECT nombre FROM cargos WHERE id = ?', [safeData.cargo_id]);
        return rows && rows[0] ? rows[0].nombre : null;
      }
      if (id == null) return null;
      const [rows] = await dbConn.query(
        'SELECT c.nombre FROM trabajadores t LEFT JOIN cargos c ON c.id = t.cargo_id WHERE t.id = ?', [id]
      );
      return rows && rows[0] ? rows[0].nombre : null;
    };
    const problema = await problemaFechaNacimientoSegunCargo(s, cargoNombre);
    if (problema) throw Object.assign(new Error(problema), { statusCode: 400 });
    safeData.fecha_nacimiento = s;
  };

  // Reingreso (mig 152): `fecha_ingreso` = inicio del período ACTUAL. Si cambia y el trabajador tiene
  // períodos anteriores, no puede caer en o antes del último egreso (se solaparían). Así RRHH corrige a
  // los reactivados con el flujo viejo (ingreso del primer período) desde Editar. Solo cuando CAMBIA:
  // WorkerForm manda siempre la fecha y la de un reactivado viejo sigue siendo la original.
  const guardIngresoPeriodos = async (id, safeData) => {
    const nueva = typeof safeData.fecha_ingreso === 'string' ? safeData.fecha_ingreso.slice(0, 10) : null;
    if (!nueva || !/^\d{4}-\d{2}-\d{2}$/.test(nueva)) return;
    let fila;
    try {
      const [rows] = await db.query(
        `SELECT DATE_FORMAT(t.fecha_ingreso, '%Y-%m-%d') AS actual,
                (SELECT DATE_FORMAT(MAX(d.fecha_desvinculacion), '%Y-%m-%d') FROM trabajador_desvinculaciones d
                  WHERE d.trabajador_id = t.id AND d.reactivado_en IS NOT NULL) AS ultimo_egreso
           FROM trabajadores t WHERE t.id = ?`,
        [id]
      );
      fila = rows && rows[0];
    } catch (err) {
      if ([1146, 1054].includes(err && err.errno)) return;
      throw err;
    }
    if (!fila || !fila.ultimo_egreso || fila.actual === nueva) return;
    if (nueva <= fila.ultimo_egreso) {
      throw Object.assign(
        new Error(`La fecha de ingreso debe ser posterior al último egreso (${fila.ultimo_egreso}): es el inicio del período actual.`),
        { statusCode: 400, code: 'REINGRESO_SOLAPADO' }
      );
    }
  };

  app.use('/api/trabajadores', createCrudRoutes('trabajadores', 'trabajadores', {
    searchFields: ['rut', 'nombres', 'apellido_paterno'],
    // Nombres y apellidos SIEMPRE en mayúscula, al crear y al editar (2026-12-15, utils/nombrePersona).
    uppercaseFields: ['nombres', 'apellido_paterno', 'apellido_materno'],
    joins: 'LEFT JOIN empresas e ON trabajadores.empresa_id = e.id LEFT JOIN obras o ON trabajadores.obra_id = o.id LEFT JOIN cargos c ON trabajadores.cargo_id = c.id',
    // periodos_cerrados (reingreso, mig 152): 'desde|hasta,…' de los períodos laborales anteriores; Asistencia y la
    // ficha bloquean el tiempo entre períodos. Requiere la tabla de la mig 112 (en prod desde 2026-09-22).
    selectFields: `trabajadores.*, e.razon_social as empresa_nombre, o.nombre as obra_nombre, c.nombre as cargo_nombre, ${sqlCerrados('trabajadores')}`,
    allowedFilters: ['obra_id', 'empresa_id', 'cargo_id', 'es_prueba'],
    useSoftDelete: true,
    orderBy: 'trabajadores.apellido_paterno ASC, trabajadores.apellido_materno ASC, trabajadores.nombres ASC',
    allowedFields: [
      'rut', 'nombres', 'apellido_paterno', 'apellido_materno',
      'fecha_ingreso', 'email', 'telefono', // fecha_desvinculacion y activo: solo vía /:id/desvincular y /:id/reactivar (B4)
      'fecha_termino_contrato', // mig 138: vacía = indefinido (normalizarTerminoContrato)
      'cargo_id', 'obra_id', 'empresa_id', 'categoria_reporte', 'es_prueba',
      'licencia_conducir', 'licencia_vencimiento',
      // Datos personales de la ficha de ingreso digital (mig 108) — editables en WorkerForm.
      'fecha_nacimiento', 'estado_civil', 'direccion', 'comuna',
      'afp', 'salud', 'nacionalidad', 'cargas_familiares',
      // Ficha completa (mig 109): tallas + cuenta bancaria.
      'talla_calzado', 'talla_pantalon', 'talla_polera',
      'cuenta_rut', 'banco', 'tipo_cuenta', 'numero_cuenta'
    ],
    testFlagColumn: 'es_prueba',
    // Herencia: un trabajador nuevo asignado a una obra de prueba hereda el flag
    // (salvo que el body ya traiga es_prueba explícito).
    beforeUpdate: async (id, safeData) => {
      await validarFechaNacimiento(safeData, { id });
      await normalizarTerminoContrato(safeData);
      await guardIngresoPeriodos(id, safeData);
    },
    beforeCreate: async (safeData, dbConn) => {
      await validarFechaNacimiento(safeData, { dbConn });
      await normalizarTerminoContrato(safeData);
      if (safeData.es_prueba === undefined && safeData.obra_id) {
        const [rows] = await dbConn.query('SELECT es_prueba FROM obras WHERE id = ?', [safeData.obra_id]);
        if (rows.length && (rows[0].es_prueba === 1 || rows[0].es_prueba === true)) {
          safeData.es_prueba = 1;
        }
      }
    }
  }));
  const asAusenciaPerms = { ver: 'sistema.tipos_ausencia.gestionar', crear: 'sistema.tipos_ausencia.gestionar', editar: 'sistema.tipos_ausencia.gestionar', eliminar: 'sistema.tipos_ausencia.gestionar' };
  app.use('/api/tipos-ausencia', createCrudRoutes(asAusenciaPerms, 'tipos_ausencia', {
    searchFields: ['nombre'],
    useSoftDelete: true,
    orderBy: 'nombre ASC',
    allowedFields: ['nombre', 'activo']
  }));

  const asEstadosPerms = { ver: 'sistema.estados.gestionar', crear: 'sistema.estados.gestionar', editar: 'sistema.estados.gestionar', eliminar: 'sistema.estados.gestionar' };
  app.use('/api/estados-asistencia', createCrudRoutes(asEstadosPerms, 'estados_asistencia', {
    searchFields: ['nombre', 'codigo'],
    useSoftDelete: true,
    orderBy: 'nombre ASC',
    allowedFields: ['nombre', 'codigo', 'color', 'activo', 'es_presente', 'cuenta_dia_trabajado']
  }));
  // ── Inventario CRUD ──
  const invPerms = { ver: 'inventario.ver', crear: 'inventario.crear', editar: 'inventario.editar', eliminar: 'inventario.eliminar' };
  app.use('/api/categorias-inventario', createCrudRoutes(invPerms, 'categorias_inventario', {
    searchFields: ['nombre'],
    useSoftDelete: true,
    orderBy: 'orden ASC',
    allowedFields: ['nombre', 'orden', 'activo']
  }));
  // Guard: la Bodega Virtual (mig 099) es el destino permanente del módulo
  // Facturas para ítems fuera del sistema — no se puede eliminar. Montado ANTES
  // del CRUD genérico para interceptar solo el DELETE (además evita el quirk
  // ER_DUP_ENTRY del crud.service que borra físicamente filas inactivas
  // homónimas al recrear). GET/POST/PUT caen al router genérico.
  const bodegaVirtualGuard = express.Router();
  bodegaVirtualGuard.delete('/:id', authMw, checkPermission(invPerms.eliminar), async (req, res, next) => {
    try {
      const [rows] = await db.query('SELECT es_virtual FROM bodegas WHERE id = ?', [req.params.id]);
      if (rows.length && (rows[0].es_virtual === 1 || rows[0].es_virtual === true)) {
        return res.status(400).json({ error: 'La Bodega Virtual no se puede eliminar (destino permanente del módulo Facturas).' });
      }
      next(); // no es virtual → sigue al DELETE genérico
    } catch (err) { next(err); }
  });
  app.use('/api/bodegas', bodegaVirtualGuard);
  app.use('/api/bodegas', createCrudRoutes(invPerms, 'bodegas', {
    // responsable_nombre ahora es columna real (mig 060), texto libre editable
    // desde el form. Sin JOIN para evitar colisión de alias con la columna real.
    searchFields: ['nombre', 'direccion', 'responsable_nombre'],
    activeColumn: 'activa',
    useSoftDelete: true,
    orderBy: 'bodegas.nombre ASC',
    allowedFilters: ['participa_inventario', 'participa_transferencias', 'es_virtual'],
    // es_virtual NO va en allowedFields: el flag solo se asigna por migración
    // (mismo racional que obras.finalizada — acción de alto impacto).
    allowedFields: ['nombre', 'direccion', 'responsable_nombre', 'responsable_id', 'activa', 'participa_inventario', 'participa_transferencias'],
    // Oculta la(s) bodega(s) virtuales de GET /bodegas por default; los
    // consumidores que la necesitan pasan ?incluir_virtual=true (Facturas,
    // wizard de movimientos, admin de Settings).
    hiddenFlagColumn: 'es_virtual',
    hiddenFlagParam: 'incluir_virtual'
  }));
  // Middleware sanitiza valor_compra/valor_arriendo si el usuario no tiene
  // `inventario.costos.ver`. Aplica antes de la ruta CRUD genérica porque
  // ésta llama res.json() directamente desde el controller (no podemos pasar
  // un sanitizer al CRUD genérico sin invasivo refactor).
  const { sanitizeItemsMaestroMiddleware } = require('./src/utils/sanitizeFinancialFields');
  app.use('/api/items-inventario', sanitizeItemsMaestroMiddleware, createCrudRoutes(invPerms, 'items_inventario', {
    searchFields: ['descripcion'],
    joins: 'LEFT JOIN categorias_inventario c ON items_inventario.categoria_id = c.id',
    selectFields: 'items_inventario.*, c.nombre as categoria_nombre',
    allowedFilters: ['categoria_id'],
    useSoftDelete: true,
    orderBy: 'items_inventario.nro_item ASC',
    allowedFields: ['categoria_id', 'descripcion', 'm2', 'valor_compra', 'valor_arriendo', 'unidad', 'imagen_url', 'es_consumible', 'propietario', 'activo'],
    // nro_item es solo referencia visual — autogenerado secuencial por categoria
    beforeCreate: async (safeData, db) => {
      const [rows] = await db.query(
        'SELECT COALESCE(MAX(nro_item), 0) + 1 AS next_nro FROM items_inventario WHERE categoria_id = ?',
        [safeData.categoria_id]
      );
      safeData.nro_item = rows[0].next_nro;
    },
    // Al MOVER un ítem de categoría, su nro_item (secuencial por categoría) chocaría
    // con el de la categoría destino → UNIQUE(categoria_id, nro_item) lanzaría
    // "dato duplicado". Recalculamos nro_item al siguiente disponible de la categoría
    // destino: el ítem sigue siendo el MISMO registro (mismo id), solo cambia de
    // categoría. Sin duplicar, sin bloquear.
    beforeUpdate: async (id, safeData, db) => {
      if (safeData.categoria_id === undefined) return;
      const [cur] = await db.query('SELECT categoria_id FROM items_inventario WHERE id = ?', [id]);
      if (!cur.length || Number(cur[0].categoria_id) === Number(safeData.categoria_id)) return;
      const [rows] = await db.query(
        'SELECT COALESCE(MAX(nro_item), 0) + 1 AS next_nro FROM items_inventario WHERE categoria_id = ?',
        [safeData.categoria_id]
      );
      safeData.nro_item = rows[0].next_nro;
    }
  }));

  logger.info('✅ Rutas CRUD genéricas cargadas');
} catch (err) {
  logger.error('❌ Error cargando rutas CRUD genéricas', { error: err.message, stack: err.stack });
}

// Specialized routes (each wrapped independently)
safeRoute('/api/inventario', './src/routes/inventario.routes', 'Inventario');
safeRoute('/api/transferencias', './src/routes/transferencias.routes', 'Transferencias');
safeRoute('/api/facturas-inventario', './src/routes/facturas-inventario.routes', 'Facturas Inventario');
safeRoute('/api/discrepancias', './src/routes/discrepancias.routes', 'Discrepancias');
safeRoute('/api/bombas-hormigon', './src/routes/bombas-hormigon.routes', 'Bombas Hormigón');
safeRoute('/api/trabajadores', './src/routes/trabajadores.routes', 'Trabajadores (especializadas)');
safeRoute('/api/solicitudes-ingreso', './src/routes/solicitudes-ingreso.routes', 'Solicitudes de Ingreso (ficha digital)');
safeRoute('/api/documentos', './src/routes/documentos.routes', 'Documentos');
safeRoute('/api/asistencias', './src/routes/asistencias.routes', 'Asistencias');
safeRoute('/api/r', './src/routes/enlace-reporte.routes', 'Enlace corto del Excel de asistencia (WhatsApp, mig 176)');
safeRoute('/api/s', './src/routes/enlace-solicitud.routes', 'Enlace corto de una solicitud de materiales (WhatsApp)');
safeRoute('/api/actividades-sugeridas', './src/routes/actividades-sugeridas.routes', 'Actividades Sugeridas');
safeRoute('/api/fiscalizacion', './src/routes/fiscalizacion.routes', 'Fiscalización');
safeRoute('/api/usuarios/me/email-config', './src/routes/email-config.routes', 'Email Config');
safeRoute('/api/usuarios/me/plantillas', './src/routes/plantillas.routes', 'Plantillas Email');
safeRoute('/api/usuarios', './src/routes/usuarios.routes', 'Usuarios');
safeRoute('/api/feriados', './src/routes/feriados.routes', 'Feriados');
safeRoute('/api/config-horarios', './src/routes/config-horarios.routes', 'Config Horarios');
safeRoute('/api/logs', './src/routes/logs.routes', 'Logs');
safeRoute('/api/reportes', './src/routes/reportes.routes', 'Reportes Suscriptores');
safeRoute('/api/avisos', './src/routes/avisos.routes', 'Avisos (Resumen de Novedades)');
safeRoute('/api/cargo-sueldos', './src/routes/cargo-sueldos.routes', 'Cargos — parámetros de sueldo ($, plan Gestiones B3)');
safeRoute('/api/documentos-laborales', './src/routes/documentos-laborales.routes', 'Documentos laborales generados (Word, plan Gestiones B2)');
safeRoute('/api/documentos-lotes', './src/routes/documentos-lotes.routes', 'Custodia de documentos físicos por lotes (plan Gestiones B6)');
safeRoute('/api/documentos-alertas', './src/routes/documentos-alertas.routes', 'Alertas de documentos sin firmar (plan Gestiones B7)');
safeRoute('/api/analisis-trabajadores', './src/routes/analisis-trabajadores.routes', 'Análisis de trabajadores (Gestiones → Análisis, mig 163)');
safeRoute('/api/vacaciones', './src/routes/vacaciones.routes', 'Saldo de vacaciones (mig 164)');
safeRoute('/api/vehiculos', './src/routes/vehiculos.routes', 'Vehículos');
safeRoute('/api/tutoriales-progreso', './src/routes/tutoriales.routes', 'Tutoriales (progreso Centro de ayuda)');
safeRoute('/api/ideas', './src/routes/ideas.routes', 'Ideas para Bóveda (buzón de mejoras, mig 120)');
safeRoute('/api/costos', './src/routes/costos.routes', 'Costos de obra (presupuesto, gastos e historial, mig 122)');
safeRoute('/api/sitio-web', './src/routes/sitio-web.routes', 'Sitio web (obras de lols.cl: borradores, portadas y publicación, mig 147)');
safeRoute('/api/avisos-celular', './src/routes/avisosCelular.routes', 'Avisos al celular (notificaciones del navegador, mig 143; piloto solo Super Administrador)');
// Antes de /api/soporte: los avisos de error los manda cualquier persona; la bandeja es solo del rol 1 (mig 141).
safeRoute('/api/soporte/errores', './src/routes/soporteErrores.routes', 'Soporte · errores (avisos de la app; bandeja solo Super Administrador)');
safeRoute('/api/soporte', './src/routes/soporte.routes', 'Soporte · usuarios (ficha y «ver como», solo Super Administrador)');

// ============================================
// Health Check & Dashboard
// ============================================

// Dashboard KPIs
const dashboardService = require('./src/services/dashboard.service');
app.get('/api/dashboard/summary', require('./src/middleware/auth'), async (req, res, next) => {
  try {
    const db = require('./src/config/db');
    // Permisos atómicos ya vienen en el JWT payload
    const permisos = req.user.p || [];
    const [users] = await db.query('SELECT nombre FROM usuarios WHERE id = ?', [req.user.id]);
    const nombre = users.length > 0 ? users[0].nombre.split(' ')[0] : '';

    const summary = await dashboardService.getSummary(req.query.obra_id, permisos, nombre);
    res.json({ data: summary });
  } catch (err) { next(err); }
});

// Detalle «Asistencia» del Inicio (fase 2, 2026-10-20): próximos 14 días, descuentos del mes y horas
// extra por obra. Se pide al abrir el detalle; cada bloque se recorta por su propio permiso en el servicio.
const inicioAsistenciaService = require('./src/services/inicioAsistencia.service');
app.get('/api/dashboard/asistencia', require('./src/middleware/auth'), require('./src/middleware/rbac').checkPermission('asistencia.ver'), async (req, res, next) => {
  try {
    const obraId = req.query.obra_id ? Number(req.query.obra_id) : null;
    if (obraId !== null && !Number.isInteger(obraId)) return res.status(400).json({ error: 'obra_id inválido' });
    const data = await inicioAsistenciaService.getDetalle(obraId, req.user.p || []);
    res.json({ data });
  } catch (err) { next(err); }
});

// Obras que no pasaron la lista en los últimos días hábiles (Marcos 2026-11-18): casilla de la tarjeta «Asistencia»,
// su apartado en el detalle y la ventana al entrar de RRHH. Aparte del resumen: si falla, lo demás del Inicio sigue.
const asistenciaSinListaService = require('./src/services/asistenciaSinLista.service');
app.get('/api/dashboard/asistencia/sin-lista', require('./src/middleware/auth'), require('./src/middleware/rbac').checkPermission('asistencia.ver'), async (req, res, next) => {
  try {
    const obraId = req.query.obra_id ? Number(req.query.obra_id) : null;
    if (obraId !== null && !Number.isInteger(obraId)) return res.status(400).json({ error: 'obra_id inválido' });
    const data = await asistenciaSinListaService.getSinLista(obraId);
    res.json({ data });
  } catch (err) { next(err); }
});
// Obras «En preparación» (mig 156) que ya tienen trabajadores: aviso al jefe en Asistencia y a RR.HH. en la campana.
app.get('/api/dashboard/asistencia/en-preparacion', require('./src/middleware/auth'), require('./src/middleware/rbac').checkPermission('asistencia.ver'), async (req, res, next) => {
  try {
    const obraId = req.query.obra_id ? Number(req.query.obra_id) : null;
    if (obraId !== null && !Number.isInteger(obraId)) return res.status(400).json({ error: 'obra_id inválido' });
    const data = await asistenciaSinListaService.getEnPreparacion(obraId);
    res.json({ data });
  } catch (err) { next(err); }
});

// «Inicio de gerencia» (don Luis, opción B «Tablero por tema», 2026-10-23): los seis temas que esperan una decisión
// en una respuesta. Gate `inicio.gerencia` (mig 134); cada bloque se recorta además por el permiso de su módulo y los
// $ de Inventario solo con permiso de valores (inicioGerencia.service).
const inicioGerenciaService = require('./src/services/inicioGerencia.service');
app.get('/api/dashboard/gerencia', require('./src/middleware/auth'), require('./src/middleware/rbac').checkPermission('inicio.gerencia'), async (req, res, next) => {
  try {
    const data = await inicioGerenciaService.getGerencia(req.user.p || []);
    res.json({ data });
  } catch (err) { next(err); }
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Debug Toolkit (protected by Super Admin)
try {
  const { mountDebugRoutes } = require('./src/utils/debug-toolkit');
  mountDebugRoutes(app, require('./src/middleware/auth'));
} catch (err) {
  logger.warn('Debug toolkit no disponible:', { error: err.message });
}

// ============================================
// PRODUCTION: Serve Frontend Static Files
// ============================================
if (process.env.NODE_ENV === 'production') {
  // The frontend files are uploaded by the user to the subdomain's document root
  const publicPath = path.resolve(__dirname, '../public_html/boveda.lols.cl');
  app.use(express.static(publicPath));

  // SPA catch-all: any non-API GET route serves index.html
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      const indexPath = path.join(publicPath, 'index.html');
      // Use sendFile with error callback fallback
      res.sendFile(indexPath, (err) => {
        if (err) {
          // Fallback: try reading the file manually
          try {
            const html = fs.readFileSync(indexPath, 'utf8');
            res.set('Content-Type', 'text/html; charset=utf-8');
            res.send(html);
          } catch (readErr) {
            // Debug: return the exact error so we can diagnose
            res.status(500).json({
              error: 'SPA frontend not found',
              path: indexPath,
              sendFileError: err.message,
              readError: readErr.message
            });
          }
        }
      });
    } else {
      next();
    }
  });
}

// Error Handler (must be last)
app.use(errorHandler);

// Start server
// Importante: init() de versionService debe completar antes de aceptar requests.
// Si llega un request antes, el Map de versiones está vacío, versionService.get()
// devuelve el fallback de 1 y cualquier token de rol con version>1 en DB es
// rechazado con 401 expired_by_version — causa raíz de los logouts espurios.
if (process.env.NODE_ENV !== 'test') {
  versionService.init()
    .then(() => {
      app.listen(PORT, () => {
        logger.info(`SGDL API corriendo en http://localhost:${PORT}`);
        logger.info(`Health check: http://localhost:${PORT}/api/health`);
      });
    })
    .catch(err => {
      logger.fatal('[startup] versionService.init falló — no se levantará el servidor', { err: err.message });
      process.exit(1);
    });
}

module.exports = app;
