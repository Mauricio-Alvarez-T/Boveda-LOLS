import api from '../services/api';

/**
 * Enlace corto a una solicitud para el WhatsApp: `/api/s/<id>`. WhatsApp arma con él la tarjeta «Abrir en Bóveda» y al
 * tocarla se abre la solicitud, con la sesión y los permisos de siempre (backend/src/routes/enlace-solicitud.routes.js).
 */
export function enlaceSolicitud(id: number): string {
    return `${new URL(api.defaults.baseURL || '/api', window.location.origin).href.replace(/\/$/, '')}/s/${id}`;
}
