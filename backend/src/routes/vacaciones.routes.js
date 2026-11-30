/**
 * /api/vacaciones — saldo de vacaciones (mig 164, reglas rrhh-trabajadores.md § Vacaciones).
 *
 *   GET    /trabajador/:id               saldo + movimientos      [trabajadores.ver | asistencia.periodo.crear]
 *   GET    /trabajador/:id/simular       ?desde&hasta: días hábiles que usaría un período V y saldo que queda
 *                                                                  [asistencia.periodo.crear]
 *   GET    /trabajador/:id/proporcional  ?fecha: feriado proporcional al término; monto solo con
 *                                        cargos.sueldo.ver           [documentos.laborales.emitir]
 *   GET    /pendientes                   acumulan más de 2 períodos / sin saldo inicial  [vacaciones.ajustar]
 *   GET    /plantilla                    activos para el Excel de carga masiva           [vacaciones.ajustar]
 *   POST   /saldos-iniciales             { fecha_corte, filas:[{rut, dias}] } todo o nada [vacaciones.ajustar]
 *   POST   /trabajador/:id/movimientos   { tipo, fecha?, dias, motivo? }                  [vacaciones.ajustar]
 *   DELETE /movimientos/:mid             anula (no borra)                                 [vacaciones.ajustar]
 */
const router = require('express').Router();
const auth = require('../middleware/auth');
const { checkPermission } = require('../middleware/rbac');
const validateBody = require('../middleware/validateBody');
const service = require('../services/vacaciones.service');

const AJUSTAR = 'vacaciones.ajustar';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const tiene = (req, clave) => Array.isArray(req.user?.p) && req.user.p.includes(clave);
const fechaValida = (s) => typeof s === 'string' && DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))
    && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

const enviarError = (res, err, next) => {
    if (err && err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code, ...(err.problemas ? { problemas: err.problemas } : {}) });
    }
    return next(err);
};

router.use(auth);

router.get('/trabajador/:id', checkPermission('trabajadores.ver', 'asistencia.periodo.crear'), async (req, res, next) => {
    try {
        const data = await service.saldoTrabajador(req.params.id);
        if (!data) return res.status(404).json({ error: 'Trabajador no encontrado' });
        res.json({ data });
    } catch (err) { enviarError(res, err, next); }
});

router.get('/trabajador/:id/simular', checkPermission('asistencia.periodo.crear'), async (req, res, next) => {
    try {
        const { desde, hasta } = req.query;
        if (!fechaValida(desde) || !fechaValida(hasta) || hasta < desde) {
            return res.status(400).json({ error: 'desde y hasta deben ser fechas YYYY-MM-DD con desde <= hasta' });
        }
        const data = await service.simular(req.params.id, desde, hasta);
        if (!data) return res.status(404).json({ error: 'Trabajador no encontrado' });
        res.json({ data });
    } catch (err) { enviarError(res, err, next); }
});

router.get('/trabajador/:id/proporcional', checkPermission('documentos.laborales.emitir'), async (req, res, next) => {
    try {
        const { fecha } = req.query;
        if (fecha !== undefined && !fechaValida(fecha)) return res.status(400).json({ error: 'fecha debe tener formato YYYY-MM-DD' });
        const data = await service.proporcional(req.params.id, fecha, { verSueldo: tiene(req, 'cargos.sueldo.ver') });
        if (!data) return res.status(404).json({ error: 'Trabajador no encontrado' });
        res.json({ data });
    } catch (err) { enviarError(res, err, next); }
});

router.get('/pendientes', checkPermission(AJUSTAR), async (req, res, next) => {
    try {
        res.json({ data: await service.pendientes() });
    } catch (err) { enviarError(res, err, next); }
});

router.get('/plantilla', checkPermission(AJUSTAR), async (req, res, next) => {
    try {
        res.json({ data: await service.plantilla() });
    } catch (err) { enviarError(res, err, next); }
});

router.post('/saldos-iniciales', checkPermission(AJUSTAR), validateBody({
    fecha_corte: { required: true, type: 'string', format: 'date' },
    filas: { required: true, type: 'array', minLength: 1, itemRules: {
        rut: { required: true, type: 'string', maxLength: 20 },
        dias: { required: true, type: 'number', min: -60, max: 200 },
    } },
}, { strip: true }), async (req, res, next) => {
    try {
        if (!fechaValida(req.body.fecha_corte)) return res.status(400).json({ error: 'fecha_corte no es una fecha válida' });
        res.status(201).json({ data: await service.cargarIniciales(req.body, req.user.id, req) });
    } catch (err) { enviarError(res, err, next); }
});

router.post('/trabajador/:id/movimientos', checkPermission(AJUSTAR), validateBody({
    tipo: { required: true, type: 'string', in: ['saldo_inicial', 'ajuste'] },
    fecha: { type: 'string', format: 'date' },
    dias: { required: true, type: 'number', min: -60, max: 200 },
    motivo: { type: 'string', maxLength: 300 },
}, { strip: true }), async (req, res, next) => {
    try {
        if (req.body.fecha !== undefined && req.body.fecha !== null && !fechaValida(req.body.fecha)) {
            return res.status(400).json({ error: 'fecha no es una fecha válida' });
        }
        res.status(201).json({ data: await service.registrar(req.params.id, req.body, req.user.id, req) });
    } catch (err) { enviarError(res, err, next); }
});

router.delete('/movimientos/:mid', checkPermission(AJUSTAR), async (req, res, next) => {
    try {
        res.json({ data: await service.anular(req.params.mid, req.user.id, req) });
    } catch (err) { enviarError(res, err, next); }
});

module.exports = router;
