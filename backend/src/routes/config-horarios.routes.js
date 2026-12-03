const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { checkPermission } = require('../middleware/rbac');
const configHorariosService = require('../services/config-horarios.service');

// Obtener horarios por obra
router.get('/obra/:obraId', auth, checkPermission('asistencia.horarios.ver'), async (req, res, next) => {
    try {
        const { obraId } = req.params;
        const rows = await configHorariosService.getByObraId(obraId);
        res.json({ data: rows });
    } catch (err) { next(err); }
});

// Guardar horarios por obra (bulk)
router.put('/obra/:obraId/bulk', auth, checkPermission('asistencia.horarios.editar'), async (req, res, next) => {
    try {
        const { obraId } = req.params;
        const { schedules } = req.body;

        if (!schedules || !Array.isArray(schedules)) {
            return res.status(400).json({ error: 'schedules[] es requerido' });
        }

        const result = await configHorariosService.updateWeeklyConfig(obraId, schedules);
        res.json(result);
    } catch (err) { next(err); }
});

module.exports = router;

