const helmet = require('helmet');
const { urlSitio } = require('../services/sitioWebGuarda');
const { URL_SITIO } = require('./sitioWeb.config');

/**
 * Directivas CSP de la Bóveda: las de helmet por defecto, más blob:/data: en imágenes y frames (vista previa con
 * URL.createObjectURL y PDF embebido en <iframe> del visor de documentos) y el ORIGEN del sitio público en frame-src:
 * el editor visual de Sitio web muestra lols.cl real dentro de un <iframe> (MarcoSitio.tsx). Sin él, en producción
 * — donde Express sirve el index.html con este header — el navegador bloquea el iframe y el editor queda en blanco.
 * Solo el origen (sin ruta): la URL sale de SITIO_WEB_URL, que urlSitio ya exige https sin usuario ni query.
 */
function directivasCsp(env = process.env) {
    const origenSitio = new URL(urlSitio(env, URL_SITIO)).origin;
    return {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'img-src': ["'self'", 'data:', 'blob:'],
        'frame-src': ["'self'", 'blob:', 'data:', origenSitio],
        'object-src': ["'self'", 'blob:', 'data:'],
        // Bloque 6: vista previa de un video del sitio y captura de su póster (URL.createObjectURL de un MP4).
        'media-src': ["'self'", 'blob:'],
    };
}

module.exports = { directivasCsp };
