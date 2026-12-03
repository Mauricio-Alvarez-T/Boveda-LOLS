/**
 * Foto que llega como data URL (Ideas, mig 121; avisos de Soporte, mig 141): una imagen WEBP, JPG o PNG cuyos bytes
 * son de verdad lo que dice el encabezado, y que no pasa del máximo de quien la recibe. Antes estaba copiada igual en
 * `ideas.service` y `soporteErrores.service`; cambian solo el máximo y el prefijo del código de error.
 *
 * Devuelve `{ buf, mime }`. Los errores son 400 con `code` `<prefijo>_FORMATO` o `<prefijo>_PESADA`.
 */
const FOTO_RE = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/;

function leerFotoDataUrl(dataUrl, { maxBytes, prefijoCodigo }) {
    const error = (message, sufijo) => Object.assign(new Error(message), { statusCode: 400, code: `${prefijoCodigo}_${sufijo}` });
    const m = FOTO_RE.exec(String(dataUrl || ''));
    if (!m) throw error('La foto tiene que ser una imagen (WEBP, JPG o PNG).', 'FORMATO');
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length) throw error('La foto llegó vacía.', 'FORMATO');
    if (buf.length > maxBytes) {
        throw error(`La foto pesa ${Math.ceil(buf.length / 1024)} KB y el máximo es ${maxBytes / 1024} KB.`, 'PESADA');
    }
    const esJpeg = buf[0] === 0xFF && buf[1] === 0xD8;
    const esPng = buf[0] === 0x89 && buf.slice(1, 4).toString('latin1') === 'PNG';
    const esWebp = buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP';
    const coincide = (m[1] === 'image/jpeg' && esJpeg) || (m[1] === 'image/png' && esPng) || (m[1] === 'image/webp' && esWebp);
    if (!coincide) throw error('El archivo no es la imagen que dice ser.', 'FORMATO');
    return { buf, mime: m[1] };
}

module.exports = { leerFotoDataUrl };
