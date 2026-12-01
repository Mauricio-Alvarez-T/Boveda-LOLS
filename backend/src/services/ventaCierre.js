/**
 * Cierre de la venta de un vehículo (mig 165, pedido del dueño 01-dic-2026). Lógica pura, sin base: la usan
 * `vehiculos.service` (listado de ventas y ventas sin cerrar), el aviso diario y el Inicio.
 *
 * Una venta está CERRADA cuando tiene las cuatro cosas: el comprobante de venta subido y las tres casillas
 * (seguro dado de baja, TAG devuelto, GPS dado de baja / retirado). El comprobante del TAG es opcional: no cuenta.
 */

/** Los puntos del cierre, en el orden en que se muestran y se nombran en los avisos. */
const PUNTOS = [
    { clave: 'comprobante', texto: 'comprobante de venta', hecho: (v) => Boolean(v.comprobante_nombre) },
    { clave: 'seguro', texto: 'baja del seguro', hecho: (v) => Number(v.seguro_baja) === 1 },
    { clave: 'tag', texto: 'devolución del TAG', hecho: (v) => Number(v.tag_devuelto) === 1 },
    { clave: 'gps', texto: 'baja del GPS', hecho: (v) => Number(v.gps_baja) === 1 },
];

/** Claves de lo que le falta a la venta (vacío = cerrada). */
function faltantesDeVenta(v) {
    if (!v) return PUNTOS.map(p => p.clave);
    return PUNTOS.filter(p => !p.hecho(v)).map(p => p.clave);
}

const ventaCompleta = (v) => faltantesDeVenta(v).length === 0;

/** «comprobante de venta, baja del GPS» — para el aviso y la bandeja del Inicio. */
function textoFaltantes(claves) {
    const textos = (claves || []).map(c => PUNTOS.find(p => p.clave === c)?.texto).filter(Boolean);
    if (textos.length <= 1) return textos.join('');
    return `${textos.slice(0, -1).join(', ')} y ${textos[textos.length - 1]}`;
}

module.exports = { PUNTOS, faltantesDeVenta, ventaCompleta, textoFaltantes };
