/**
 * Validador propio de JSON Schema para los documentos del sitio (Etapa B del editor visual; contrato en
 * docs/editor-visual.md § 4bis de lols.cl). Cubre solo lo que emite `z.toJSONSchema` para
 * src/esquemas/sitio.ts y es **fail-closed**: una palabra clave que no conoce hace fallar `compilar`
 * (SITIO_WEB_ESQUEMA_NO_SOPORTADO), nunca se ignora. Sin ajv a propósito: ~200 líneas que se pueden leer.
 *
 * Modos de `validar`:
 *   - 'completo': lo que se publica. Todo lo obligatorio tiene que estar.
 *   - 'borrador': lo que se guarda. Un obligatorio que falta (o un texto vacío) no es error: queda en
 *     `faltantes` y el documento no sale al sitio hasta completarlo.
 */

// x-ancho-min (bloque 3a): el ancho mínimo en px que se exige al subir la foto de un medio.
const ANOTACIONES = new Set(['title', 'description', 'x-formato', 'x-permiso', 'x-ancho-min']);
const VALIDACION = new Set([
    'type', 'properties', 'required', 'additionalProperties', 'prefixItems', 'items', 'minItems', 'maxItems',
    'minLength', 'maxLength', 'pattern', 'minimum', 'maximum', 'enum',
]);
const TIPOS = new Set(['object', 'array', 'string', 'integer', 'number', 'boolean', 'null']);
// 'medio' (bloque 3a): un objeto {archivo, alt, ancho, alto} que la Bóveda escribe sola al publicar una foto aprobada.
const FORMATOS = new Set(['linea', 'medio', 'video']);
/** Un medio del sitio: una foto (bloque 3a) o un video con su póster (bloque 6). Los dos tienen la misma forma. */
const esMedio = (s) => s['x-formato'] === 'medio' || s['x-formato'] === 'video';
const PERMISOS = new Set(['administrar']);

class EsquemaNoSoportado extends Error {
    constructor(ruta, motivo) {
        super(`Esquema no soportado en ${ruta || '(raíz)'}: ${motivo}`);
        this.code = 'SITIO_WEB_ESQUEMA_NO_SOPORTADO';
        this.ruta = ruta;
    }
}

const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const escapar = (k) => String(k).replace(/~/g, '~0').replace(/\//g, '~1');
const largo = (s) => [...s].length; // JSON Schema cuenta puntos de código, no unidades UTF-16

/** Revisa que el esquema use solo lo conocido (y compila los `pattern`). Devuelve el mismo esquema. */
function compilar(esquema, ruta = '') {
    if (!esObjeto(esquema)) throw new EsquemaNoSoportado(ruta, 'cada esquema tiene que ser un objeto');
    for (const k of Object.keys(esquema)) {
        if (!ANOTACIONES.has(k) && !VALIDACION.has(k)) throw new EsquemaNoSoportado(ruta, `palabra clave desconocida «${k}»`);
    }
    const tipos = [].concat(esquema.type ?? []);
    if (!tipos.length && !('enum' in esquema)) throw new EsquemaNoSoportado(ruta, 'falta «type»');
    for (const t of tipos) if (!TIPOS.has(t)) throw new EsquemaNoSoportado(ruta, `tipo desconocido «${t}»`);
    if ('x-formato' in esquema && !FORMATOS.has(esquema['x-formato'])) throw new EsquemaNoSoportado(ruta, `x-formato desconocido «${esquema['x-formato']}»`);
    if (esMedio(esquema)) {
        const p = esquema.properties;
        const ok = [].concat(esquema.type ?? []).join() === 'object' && esObjeto(p)
            && ['archivo', 'alt', 'ancho', 'alto'].every((k) => esObjeto(p[k])) && Object.keys(p).length === 4;
        if (!ok) throw new EsquemaNoSoportado(ruta, 'un medio es un objeto con archivo, alt, ancho y alto');
        if (!lugarDe(ruta)) throw new EsquemaNoSoportado(ruta, 'un medio va en un campo con nombre en minúsculas (ni en una lista ni en la raíz)');
    }
    if ('x-ancho-min' in esquema) {
        const a = esquema['x-ancho-min'];
        if (!esMedio(esquema) || !(Number.isInteger(a) && a >= 1 && a <= 4000)) throw new EsquemaNoSoportado(ruta, '«x-ancho-min» inválido');
    }
    if ('x-permiso' in esquema && !PERMISOS.has(esquema['x-permiso'])) throw new EsquemaNoSoportado(ruta, `x-permiso desconocido «${esquema['x-permiso']}»`);
    if ('enum' in esquema && (!Array.isArray(esquema.enum) || !esquema.enum.length)) throw new EsquemaNoSoportado(ruta, '«enum» vacío');
    if ('pattern' in esquema) {
        try { new RegExp(esquema.pattern); } catch { throw new EsquemaNoSoportado(ruta, '«pattern» inválido'); }
    }
    for (const k of ['minLength', 'maxLength', 'minItems', 'maxItems']) {
        if (k in esquema && !(Number.isInteger(esquema[k]) && esquema[k] >= 0)) throw new EsquemaNoSoportado(ruta, `«${k}» inválido`);
    }
    if ('additionalProperties' in esquema && esquema.additionalProperties !== false) {
        throw new EsquemaNoSoportado(ruta, 'solo se admite additionalProperties: false');
    }
    if ('properties' in esquema) {
        if (!esObjeto(esquema.properties)) throw new EsquemaNoSoportado(ruta, '«properties» no es un objeto');
        for (const [k, sub] of Object.entries(esquema.properties)) compilar(sub, `${ruta}/${escapar(k)}`);
    }
    if ('required' in esquema && !(Array.isArray(esquema.required) && esquema.required.every((r) => typeof r === 'string'))) {
        throw new EsquemaNoSoportado(ruta, '«required» inválido');
    }
    if ('prefixItems' in esquema) {
        if (!Array.isArray(esquema.prefixItems)) throw new EsquemaNoSoportado(ruta, '«prefixItems» no es una lista');
        esquema.prefixItems.forEach((sub, i) => compilar(sub, `${ruta}/${i}`));
    }
    if ('items' in esquema && esquema.items !== false) compilar(esquema.items, `${ruta}/*`);
    return esquema;
}

/**
 * Valida `valor` contra `esquema` (ya compilado). Devuelve `{ errores, faltantes }`: `errores` =
 * [{ ruta, mensaje }] (puntero JSON), `faltantes` = [ruta] (solo en modo 'borrador'; en 'completo' un
 * faltante es error).
 */
function validar(esquema, valor, { modo = 'completo' } = {}) {
    const errores = [];
    const faltantes = [];
    const falta = (ruta, mensaje) => (modo === 'borrador' ? faltantes.push(ruta) : errores.push({ ruta, mensaje }));
    const error = (ruta, mensaje) => errores.push({ ruta, mensaje });

    const visitar = (s, v, ruta) => {
        const tipos = [].concat(s.type ?? []);
        if ('enum' in s && !s.enum.some((e) => e === v)) return error(ruta, `tiene que ser uno de: ${s.enum.map((e) => JSON.stringify(e)).join(', ')}`);
        if (tipos.length && !tipos.some((t) => esDeTipo(t, v))) return error(ruta, `tiene que ser ${tipos.join(' o ')}`);
        if (typeof v === 'string') {
            if (v === '' && (s.minLength ?? 0) > 0) return falta(ruta, 'no puede quedar vacío');
            if ('minLength' in s && largo(v) < s.minLength) error(ruta, `mínimo ${s.minLength} caracteres`);
            if ('maxLength' in s && largo(v) > s.maxLength) error(ruta, `máximo ${s.maxLength} caracteres`);
            if (s['x-formato'] === 'linea' && (/[\r\n]/.test(v) || v !== v.trim())) error(ruta, 'una sola línea, sin espacios al principio ni al final');
            else if ('pattern' in s && !new RegExp(s.pattern).test(v)) error(ruta, 'no tiene el formato pedido');
        }
        if (typeof v === 'number') {
            if ('minimum' in s && v < s.minimum) error(ruta, `mínimo ${s.minimum}`);
            if ('maximum' in s && v > s.maximum) error(ruta, `máximo ${s.maximum}`);
        }
        if (Array.isArray(v)) {
            if ('minItems' in s && v.length < s.minItems) error(ruta, `mínimo ${s.minItems} elementos`);
            if ('maxItems' in s && v.length > s.maxItems) error(ruta, `máximo ${s.maxItems} elementos`);
            const prefijo = s.prefixItems ?? [];
            v.forEach((x, i) => {
                if (i < prefijo.length) visitar(prefijo[i], x, `${ruta}/${i}`);
                else if (s.items === false) error(`${ruta}/${i}`, 'sobra este elemento');
                else if (s.items) visitar(s.items, x, `${ruta}/${i}`);
            });
        }
        if (esObjeto(v)) {
            const props = s.properties ?? {};
            for (const r of s.required ?? []) if (!(r in v)) falta(`${ruta}/${escapar(r)}`, 'falta este campo');
            for (const [k, x] of Object.entries(v)) {
                if (k in props) visitar(props[k], x, `${ruta}/${escapar(k)}`);
                else if (s.additionalProperties === false) error(`${ruta}/${escapar(k)}`, 'campo desconocido');
            }
        }
    };
    visitar(esquema, valor, '');
    return { errores, faltantes };
}

function esDeTipo(t, v) {
    switch (t) {
        case 'object': return esObjeto(v);
        case 'array': return Array.isArray(v);
        case 'string': return typeof v === 'string';
        case 'integer': return Number.isInteger(v);
        case 'number': return typeof v === 'number' && Number.isFinite(v);
        case 'boolean': return typeof v === 'boolean';
        case 'null': return v === null;
        default: return false;
    }
}

/** Parte un puntero JSON («/cifras/0/valor») en sus partes, o null si no es un puntero válido. */
function partesDe(puntero) {
    if (puntero === '') return [];
    if (typeof puntero !== 'string' || !puntero.startsWith('/') || puntero.length > 200) return null;
    return puntero.slice(1).split('/').map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
}

/**
 * El sub-esquema de un puntero, con el permiso que hereda de sus ancestros. null si el puntero no existe
 * en el esquema (un campo que el sitio no declara no se puede escribir).
 */
function nodoDe(esquema, puntero) {
    const partes = partesDe(puntero);
    if (!partes) return null;
    let s = esquema;
    let permiso = s['x-permiso'] ?? null;
    for (const p of partes) {
        if (s.properties && Object.hasOwn(s.properties, p)) s = s.properties[p];
        else if (s.prefixItems && /^(0|[1-9]\d*)$/.test(p) && Number(p) < s.prefixItems.length) s = s.prefixItems[Number(p)];
        else if (s.items && s.items !== false && /^(0|[1-9]\d*)$/.test(p)) s = s.items;
        else return null;
        permiso = s['x-permiso'] ?? permiso;
    }
    return { esquema: s, permiso };
}

/** Lee el valor de un puntero (undefined si no está). */
function leer(valor, puntero) {
    const partes = partesDe(puntero);
    if (!partes) return undefined;
    let v = valor;
    for (const p of partes) {
        if (v === null || typeof v !== 'object' || !Object.hasOwn(v, p)) return undefined;
        v = v[p];
    }
    return v;
}

/** Devuelve una copia de `valor` con `puntero` = `nuevo`, creando objetos intermedios si faltan. */
function escribir(valor, puntero, nuevo) {
    const partes = partesDe(puntero);
    if (!partes || !partes.length) throw new Error('puntero inválido');
    const raiz = structuredClone(valor ?? {});
    let v = raiz;
    partes.slice(0, -1).forEach((p, i) => {
        if (v[p] === null || typeof v[p] !== 'object') v[p] = /^\d+$/.test(partes[i + 1]) ? [] : {};
        v = v[p];
    });
    v[partes.at(-1)] = nuevo;
    return raiz;
}

/**
 * Bloque 3a: el nombre de archivo de un lugar con foto ('/servicios/montaje-industrial' → 'servicios-montaje-industrial'),
 * o null si el puntero no da un nombre seguro (mayúsculas, una lista, la raíz).
 */
function lugarDe(puntero) {
    const partes = partesDe(puntero);
    if (!partes || !partes.length) return null;
    const nombre = partes.join('-');
    return nombre.length <= 120 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(nombre) ? nombre : null;
}

/** Los medios que declara un esquema de documento: [{ puntero, esquema, anchoMin, titulo, video }] (no entra en listas). */
function mediosDe(esquema, ruta = '') {
    if (!esObjeto(esquema)) return [];
    if (esMedio(esquema)) {
        const video = esquema['x-formato'] === 'video';
        return [{ puntero: ruta, esquema, anchoMin: esquema['x-ancho-min'] ?? (video ? 1280 : 800), titulo: esquema.title || ruta, video }];
    }
    const hijos = [
        ...Object.entries(esquema.properties ?? {}).map(([k, s]) => [s, `${ruta}/${escapar(k)}`]),
        ...(esquema.prefixItems ?? []).map((s, i) => [s, `${ruta}/${i}`]),
    ];
    return hijos.flatMap(([s, r]) => mediosDe(s, r));
}

module.exports = { lugarDe, mediosDe, compilar, validar, nodoDe, leer, escribir, partesDe, EsquemaNoSoportado };
