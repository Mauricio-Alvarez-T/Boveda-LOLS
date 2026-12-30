const router = require('express').Router();
const { pagina, tarjeta, origenDe, esLectorDeTarjetas } = require('../utils/paginaEnlace');

/**
 * Enlace corto del WhatsApp de solicitudes de materiales: GET /api/s/:id
 * Trae la tarjeta y lleva a la solicitud DENTRO de Bóveda, donde se pide la sesión y el permiso de siempre. Por eso no
 * vence, no consulta la base y no dice nada de la solicitud (ni siquiera si existe): el número no es un secreto.
 */
const ID_RE = /^[1-9]\d{0,9}$/;

router.get('/:id', (req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const { id } = req.params;
    if (!ID_RE.test(id)) {
        return res.status(404).type('html').send(pagina({
            titulo: 'Este enlace no sirve', texto: 'Pide que te envíen el mensaje de nuevo.',
        }));
    }
    const origen = origenDe(req);
    // `enlace=1`: si hay que iniciar sesión, la app vuelve a esta solicitud (frontend/src/utils/entradaPorEnlace.ts).
    const destino = `/inventario?tab=transferencias&amp;id=${id}&amp;enlace=1`;
    const abrirSola = esLectorDeTarjetas(req) ? '' : `<meta http-equiv="refresh" content="0;url=${destino}">\n`;
    res.type('html').send(pagina({
        titulo: 'Abrir en Bóveda',
        texto: 'Se abre sola. Si no se abre, toca el botón.',
        cabecera: tarjeta({
            titulo: 'Abrir en Bóveda', texto: 'Ver el detalle y el estado actual',
            url: `${origen}/api/s/${id}`, imagen: `${origen}/enlace-solicitud.png`,
        }) + abrirSola,
        boton: `<a href="${destino}">Abrir en Bóveda</a>`,
    }));
});

module.exports = router;
