/**
 * Página mínima de los enlaces que van en los WhatsApp (`/api/r/:codigo`, `/api/s/:id`): trae las etiquetas og: con que
 * WhatsApp arma la tarjeta y, para quien la abre, un título y un botón. Sin JavaScript (CSP).
 * Todo lo que entra aquí va directo al HTML: solo textos fijos o datos ya validados.
 */
// Lector de enlaces de WhatsApp: recibe la página sin la redirección automática.
const LECTOR_DE_TARJETAS = /WhatsApp|facebookexternalhit|Facebot/i;
const esLectorDeTarjetas = (req) => LECTOR_DE_TARJETAS.test(req.get('user-agent') || '');

/** `https://<host>` de la petición; el host se limpia porque viene del navegador. */
const origenDe = (req) => {
    const host = String(req.get('host') || '').replace(/[^\w.:-]/g, '');
    return `${/^(localhost|127\.)/.test(host) ? 'http' : 'https'}://${host}`;
};

/** Etiquetas og: de la tarjeta. La ve cualquiera del chat: no lleva nombres de obras ni de personas. */
const tarjeta = ({ titulo, texto, url, imagen }) => `<meta property="og:type" content="website">
<meta property="og:site_name" content="Bóveda LOLS">
<meta property="og:title" content="${titulo}">
<meta property="og:description" content="${texto}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${imagen}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="256">
<meta property="og:image:height" content="256">
`;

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

module.exports = { pagina, tarjeta, origenDe, esLectorDeTarjetas };
