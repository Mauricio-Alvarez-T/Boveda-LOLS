/**
 * /api/analisis-trabajadores — Gestiones → «Análisis» (mig 163, reglas rrhh-trabajadores.md § Análisis).
 *
 * Todas exigen `trabajadores.analisis.ver`. Solo lectura. Query común: empresa_id, obra_id, cargo_id,
 * categoria, desde/hasta ('YYYY-MM').
 *   GET /dotacion     activos hoy + serie mensual + reparto
 *   GET /rotacion     ingresos, salidas, tasa, causales, permanencia
 *   GET /asistencia   ausentismo, estados, rankings; horas extra solo con asistencia.horas_extra.ver
 *   GET /perfil       conteos agregados (nunca nombres ni RUT), fichas incompletas, documentos, solicitudes
 *   GET /costos       además cargos.sueldo.ver: costo mensual ESTIMADO por sueldo del cargo
 *   GET /costos/obras[/:id]  además cargos.sueldo.ver: costo de cada obra desde su inicio (costoObras.service)
 *   GET /personas     lista liviana para el buscador «Por trabajador» (sin prueba, sin datos personales)
 *   GET /trabajador/:id  métricas de una persona; 404 si no existe o es de prueba
 */
const router = require('express').Router();
const auth = require('../middleware/auth');
const { checkPermission } = require('../middleware/rbac');
const service = require('../services/analisisTrabajadores.service');
const costoObras = require('../services/costoObras.service');

const VER = 'trabajadores.analisis.ver';
const tiene = (req, clave) => Array.isArray(req.user?.p) && req.user.p.includes(clave);

router.use(auth, checkPermission(VER));

const responder = (fn) => async (req, res, next) => {
    try {
        res.json({ data: await fn(req) });
    } catch (err) { next(err); }
};

router.get('/dotacion', responder(req => service.dotacion(req.query)));
router.get('/rotacion', responder(req => service.rotacion(req.query)));
router.get('/asistencia', responder(req => service.asistencia(req.query, {
    verHorasExtra: tiene(req, 'asistencia.horas_extra.ver'),
})));
router.get('/perfil', responder(req => service.perfil(req.query)));
// Por trabajador: lista para el buscador y todas las métricas de una persona (horas extra y costo con su permiso).
router.get('/personas', responder(() => service.personas()));
router.get('/trabajador/:id', async (req, res, next) => {
    try {
        const data = await service.trabajador(req.params.id, req.query, {
            verHorasExtra: tiene(req, 'asistencia.horas_extra.ver'),
            verCostos: tiene(req, 'cargos.sueldo.ver'),
        });
        if (!data) return res.status(404).json({ error: 'Trabajador no encontrado' });
        res.json({ data });
    } catch (err) { next(err); }
});
// Montos: además el permiso de sueldos (gate exclusivo, igual que /api/cargo-sueldos).
router.get('/costos', checkPermission('cargos.sueldo.ver'), responder(req => service.costos(req.query)));

// Costo de cada obra desde su inicio (pedido Daphne 2026-12-01). Arriendo solo con
// inventario.resumen.ver_valores; presupuesto y otros gastos solo con costos.gestionar (si no, null).
const permisosCostoObra = (req) => ({
    verArriendo: tiene(req, 'inventario.resumen.ver_valores'),
    verCostos: tiene(req, 'costos.gestionar'),
});
router.get('/costos/obras', checkPermission('cargos.sueldo.ver'), responder(req => costoObras.listar(req.query, permisosCostoObra(req))));
router.get('/costos/obras/:id', checkPermission('cargos.sueldo.ver'), async (req, res, next) => {
    try {
        const data = await costoObras.detalle(req.params.id, permisosCostoObra(req));
        if (!data) return res.status(404).json({ error: 'Obra no encontrada' });
        res.json({ data });
    } catch (err) { next(err); }
});

module.exports = router;
