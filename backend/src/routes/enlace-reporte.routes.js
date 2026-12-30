const router = require('express').Router();
const enlaceReporteService = require('../services/enlaceReporte.service');
const { pagina, origenDe, esLectorDeTarjetas, tarjeta } = require('../utils/paginaEnlace');
const asistenciaService = require('../services/asistencia.service');

/**
 * Enlace corto del WhatsApp de asistencia, SIN sesión (lo abre quien recibe el mensaje).
 *   GET /api/r/:codigo        página con las etiquetas og: de las que WhatsApp arma la tarjeta; descarga sola al abrirla
 *   GET /api/r/:codigo/excel  el Excel
 * La tarjeta la puede ver cualquiera del chat: no lleva nombres, ni de la obra ni de trabajadores.
 */
const paginaVencida = (res) => res.status(410).type('html').send(pagina({
    titulo: 'Este enlace ya no sirve',
    texto: 'Los enlaces de asistencia duran 24 horas. Pide que te envíen el mensaje de nuevo.',
}));

router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
});

router.get('/:codigo', async (req, res, next) => {
    try {
        const { codigo } = req.params;
        if (!(await enlaceReporteService.resolver(codigo))) return paginaVencida(res);

        // `codigo` ya pasó por CODIGO_RE (solo letras y números).
        const excel = `/api/r/${codigo}/excel`;
        const descargaSola = esLectorDeTarjetas(req)
            ? '' : `<meta http-equiv="refresh" content="1;url=${excel}">\n`;

        res.type('html').send(pagina({
            titulo: 'Descargar Excel de asistencia',
            texto: 'La descarga empieza sola. Si no empieza, toca el botón.',
            cabecera: tarjeta({
                titulo: 'Descargar Excel de asistencia', texto: 'Vence en 24 horas',
                url: `${origenDe(req)}/api/r/${codigo}`, imagen: `${origenDe(req)}/enlace-excel.png`,
            }) + descargaSola,
            boton: `<a href="${excel}">Descargar Excel</a>`,
        }));
    } catch (err) { next(err); }
});

router.get('/:codigo/excel', async (req, res, next) => {
    try {
        const params = await enlaceReporteService.resolver(req.params.codigo);
        if (!params) return paginaVencida(res);
        // Enlace anónimo: NUNCA lleva Horas Extra, sin importar los permisos de quien lo envió (igual que /asistencias/d).
        const buffer = await asistenciaService.generarExcel(params, { incluirHorasExtra: false });
        const mes = String(params.fecha_inicio || '').slice(0, 7);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="asistencia_${mes || 'reporte'}.xlsx"`);
        res.send(buffer);
    } catch (err) { next(err); }
});

module.exports = router;
