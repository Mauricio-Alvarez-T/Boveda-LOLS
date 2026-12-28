const router = require('express').Router();
const enlaceReporteService = require('../services/enlaceReporte.service');
const asistenciaService = require('../services/asistencia.service');

/**
 * Enlace corto del WhatsApp de asistencia, SIN sesión (lo abre quien recibe el mensaje).
 *   GET /api/r/:codigo        página con las etiquetas og: de las que WhatsApp arma la tarjeta; descarga sola al abrirla
 *   GET /api/r/:codigo/excel  el Excel
 * La tarjeta la puede ver cualquiera del chat: no lleva nombres, ni de la obra ni de trabajadores.
 */
// Lector de enlaces de WhatsApp: recibe la página sin la descarga automática.
const LECTOR_DE_TARJETAS = /WhatsApp|facebookexternalhit|Facebot/i;

const pagina = ({ titulo, texto, cabecera = '', boton = '' }) => `<!doctype html>
<html lang="es" prefix="og: https://ogp.me/ns#">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${titulo}</title>
${cabecera}<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f5f5f7;color:#1d1d1f;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:360px;padding:32px 24px;text-align:center}
h1{margin:0 0 8px;font-size:22px;line-height:1.3}
p{margin:0;font-size:16px;line-height:1.5;color:#55555a}
a{display:block;margin-top:24px;padding:15px 20px;border-radius:12px;background:#00803f;color:#fff;font-size:17px;font-weight:600;text-decoration:none}
</style>
</head>
<body><main><h1>${titulo}</h1><p>${texto}</p>${boton}</main></body>
</html>`;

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

        // `codigo` ya pasó por CODIGO_RE (solo letras y números); el host se limpia porque viene del navegador.
        const host = String(req.get('host') || '').replace(/[^\w.:-]/g, '');
        const origen = `${/^(localhost|127\.)/.test(host) ? 'http' : 'https'}://${host}`;
        const excel = `/api/r/${codigo}/excel`;
        const descargaSola = LECTOR_DE_TARJETAS.test(req.get('user-agent') || '')
            ? '' : `<meta http-equiv="refresh" content="1;url=${excel}">\n`;

        res.type('html').send(pagina({
            titulo: 'Descargar Excel de asistencia',
            texto: 'La descarga empieza sola. Si no empieza, toca el botón.',
            cabecera: `<meta property="og:type" content="website">
<meta property="og:site_name" content="Bóveda LOLS">
<meta property="og:title" content="Descargar Excel de asistencia">
<meta property="og:description" content="Toca aquí. Vence en 24 horas.">
<meta property="og:url" content="${origen}/api/r/${codigo}">
<meta property="og:image" content="${origen}/enlace-excel.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="256">
<meta property="og:image:height" content="256">
${descargaSola}`,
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
