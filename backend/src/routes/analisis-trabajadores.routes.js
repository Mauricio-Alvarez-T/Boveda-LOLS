/**
 * /api/analisis-trabajadores — Gestiones → «Análisis» (mig 163, reglas: rrhh-trabajadores.md § Análisis). Solo lectura;
 * todo exige `trabajadores.analisis.ver`. Montos (`/costos*`) además `cargos.sueldo.ver`; horas extra, arriendo y
 * presupuesto solo viajan con su permiso.
 */
const router = require('express').Router();
const auth = require('../middleware/auth');
const { checkPermission } = require('../middleware/rbac');
const service = require('../services/analisisTrabajadores.service');
const costoObras = require('../services/costoObras.service');

const tiene = (req, clave) => Array.isArray(req.user?.p) && req.user.p.includes(clave);
const SUELDOS = checkPermission('cargos.sueldo.ver');
/** Responde `{ data }`; si `no404` y no hay datos → 404 con ese mensaje. */
const responder = (fn, no404) => async (req, res, next) => {
    try {
        const data = await fn(req);
        if (no404 && !data) return res.status(404).json({ error: no404 });
        res.json({ data });
    } catch (err) { next(err); }
};
const horasExtra = (req) => ({ verHorasExtra: tiene(req, 'asistencia.horas_extra.ver') });
const permisosObra = (req) => ({ verArriendo: tiene(req, 'inventario.resumen.ver_valores'), verCostos: tiene(req, 'costos.gestionar') });

router.use(auth, checkPermission('trabajadores.analisis.ver'));
router.get('/dotacion', responder(req => service.dotacion(req.query)));
router.get('/rotacion', responder(req => service.rotacion(req.query)));
router.get('/asistencia', responder(req => service.asistencia(req.query, horasExtra(req))));
router.get('/perfil', responder(req => service.perfil(req.query)));
router.get('/personas', responder(() => service.personas()));
router.get('/trabajador/:id', responder(req => service.trabajador(req.params.id, req.query,
    { ...horasExtra(req), verCostos: tiene(req, 'cargos.sueldo.ver') }), 'Trabajador no encontrado'));
router.get('/costos', SUELDOS, responder(req => service.costos(req.query)));
router.get('/costos/obras', SUELDOS, responder(req => costoObras.listar(req.query, permisosObra(req))));
router.get('/costos/obras/:id', SUELDOS, responder(req => costoObras.detalle(req.params.id, permisosObra(req)), 'Obra no encontrada'));

module.exports = router;
