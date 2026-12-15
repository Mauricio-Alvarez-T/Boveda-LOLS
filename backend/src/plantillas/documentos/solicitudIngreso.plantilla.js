/**
 * FICHA DE SOLICITUD DE INGRESO — impresión de la ficha digital (mig 108/109). Se emite sola al
 * aprobar (post-commit) y queda en la ficha del trabajador; para una solicitud pendiente se genera
 * al vuelo sin persistir (GET /solicitudes-ingreso/:id/doc). `ctx.solicitud` es la fila completa
 * (SELECT_SOLICITUD). Datos bancarios se imprimen porque la ficha en papel los lleva; el gate de
 * descarga es documentos.laborales.descargar.
 */
const g = require('../../services/docGenerador.service');

const ESTADO = { pendiente: 'Pendiente de revisión', aprobada: 'Aprobada', rechazada: 'Rechazada' };

function fila(label, valor) {
    return `<tr><td width="34%"><b>${g.escapeHtml(label)}</b></td><td>${g.escapeHtml(valor == null || valor === '' ? '—' : String(valor))}</td></tr>`;
}

/**
 * Datos corregidos DESPUÉS de aprobar, desde la ficha del trabajador (pedido Daphne/Paula 2026-12-14, tras
 * dos fechas de nacimiento con el año en curso). La ficha se rehace con el dato bueno y acá queda escrito
 * qué decía antes, cuándo se corrigió y quién: sigue siendo el registro honesto de lo que se pidió.
 */
function correccionesHtml(correcciones, seccion) {
    if (!Array.isArray(correcciones) || !correcciones.length) return '';
    const filas = correcciones.map(c => {
        const quien = [c.fecha ? g.fechaCorta(c.fecha) : null, c.por].filter(Boolean).join(' · ');
        const que = (c.cambios || []).map(x => `${x.etiqueta}: ${x.de} → ${x.a}`).join('; ');
        return `<tr><td width="34%"><b>${g.escapeHtml(quien || '—')}</b></td><td>${g.escapeHtml(que || '—')}</td></tr>`;
    }).join('');
    return seccion('CORREGIDA DESPUÉS DE APROBAR (desde la ficha del trabajador)') + filas;
}

function build(ctx) {
    const s = ctx.solicitud;
    const nombre = [s.nombres, s.apellido_paterno, s.apellido_materno].filter(Boolean).join(' ');
    // `fecha_solicitud`/`fecha_resolucion` son DATETIME y mysql2 los entrega como Date en hora LOCAL:
    // con toISOString() toda solicitud registrada después de las 21:00 en Chile se imprimiría al día
    // siguiente. `g.hoyYmd(d)` arma el YYYY-MM-DD con los getters locales.
    const ymd = (v) => (v == null ? null : (v instanceof Date ? g.hoyYmd(v) : String(v).slice(0, 10)));
    const fechaSol = ymd(s.fecha_solicitud);
    const fechaRes = ymd(s.fecha_resolucion);
    const seccion = (t) => `<tr><td colspan="2" style="background:#eee"><b>${t}</b></td></tr>`;
    return (
        g.encabezado('FICHA DE SOLICITUD DE INGRESO', { fecha: fechaSol, empresa: { rut: s.empresa_rut, razon_social: s.empresa_nombre } }) +
        `<p style="margin-top:10pt;text-align:left"><b>Solicitud N° ${s.id}</b> · Estado: ${g.escapeHtml(ESTADO[s.estado] || s.estado)}` +
        (s.solicitante_nombre ? ` · Solicitada por ${g.escapeHtml(s.solicitante_nombre)}` : '') +
        (fechaRes ? ` · Resuelta el ${g.escapeHtml(g.fechaCorta(fechaRes))}${s.resuelto_por_nombre ? ` por ${g.escapeHtml(s.resuelto_por_nombre)}` : ''}` : '') +
        '</p>' +
        '<table width="100%" class="grid">' +
        seccion('IDENTIFICACIÓN') +
        fila('Nombre completo', nombre) + fila('RUT', s.rut) +
        fila('Fecha de nacimiento', s.fecha_nacimiento ? g.fechaCorta(s.fecha_nacimiento) : null) +
        fila('Nacionalidad', s.nacionalidad) + fila('Estado civil', s.estado_civil) +
        fila('Dirección', [s.direccion, s.comuna].filter(Boolean).join(', ')) + fila('Teléfono', s.telefono) +
        seccion('CONTRATACIÓN') +
        fila('Empresa', s.empresa_nombre) + fila('Obra', s.obra_nombre) + fila('Cargo', s.cargo_nombre) +
        fila('Fecha de ingreso', s.fecha_ingreso ? g.fechaCorta(s.fecha_ingreso) : null) +
        seccion('PREVISIÓN Y CARGAS') +
        fila('AFP', s.afp) + fila('Salud', s.salud) + fila('Cargas familiares', s.cargas_familiares) +
        seccion('TALLAS') +
        fila('Calzado', s.talla_calzado) + fila('Pantalón', s.talla_pantalon) + fila('Polera', s.talla_polera) +
        seccion('PAGO DE REMUNERACIONES') +
        fila('Cuenta RUT', s.cuenta_rut == null ? null : (s.cuenta_rut ? 'Sí' : 'No')) +
        fila('Banco', s.banco) + fila('Tipo de cuenta', s.tipo_cuenta) + fila('N° de cuenta', s.numero_cuenta) +
        seccion('OBSERVACIONES') +
        `<tr><td colspan="2">${g.escapeHtml(s.observaciones || '—')}</td></tr>` +
        correccionesHtml(ctx.correcciones, seccion) +
        // Sin bloque de firmas (dueño, 2026-10-01): la ficha es un registro de lo que se pidió en
        // terreno, no un documento que alguien firme; quién la pidió y quién la resolvió ya va arriba.
        '</table>'
    );
}

module.exports = {
    codigo: 'SOLICITUD_INGRESO',
    version: '1.2',
    titulo: 'Ficha de Solicitud de Ingreso',
    requiere: (ctx) => (ctx.solicitud ? [] : ['solicitud']),
    nombreBase: (ctx) => `Solicitud_Ingreso_${g.slug(ctx.solicitud.apellido_paterno)}_${g.slug(ctx.solicitud.nombres)}`,
    build,
    metadata: (ctx) => ({
        solicitud: { id: ctx.solicitud.id, estado: ctx.solicitud.estado, rut: ctx.solicitud.rut, solicitante: ctx.solicitud.solicitante_nombre || null, resuelto_por: ctx.solicitud.resuelto_por_nombre || null },
        // Historial de correcciones posteriores: la siguiente actualización lo arrastra (no se pierde).
        ...(Array.isArray(ctx.correcciones) && ctx.correcciones.length ? { correcciones: ctx.correcciones } : {}),
    }),
};
