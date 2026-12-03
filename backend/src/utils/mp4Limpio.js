/**
 * Videos del sitio (bloque 6): revisa y limpia un MP4 sin ffmpeg (el hosting no lo tiene), solo moviendo cajas.
 *
 *   analizar(buf) → { ancho, alto, duracionMs, codec }   o lanza ErrorVideo (código y mensaje para la pantalla)
 *   limpiar(buf)  → Buffer                                el mismo video, sin nada que no sea la imagen
 *
 * Qué hace `limpiar` (docs/reglas/sitio-web.md § Videos del sitio):
 *   - se queda con la ÚNICA pista de imagen (H.264); las demás (audio, metadatos, texto) salen del índice y sus bytes
 *     se ponen en cero dentro del mdat: el audio no queda escondido en el archivo;
 *   - saca udta/meta/uuid (ahí van el GPS del teléfono, el modelo, el título) del moov y de la pista, y las cajas
 *     sueltas de nivel superior (free, skip, wide, uuid, udta, meta);
 *   - pone en cero las fechas de creación y modificación (mvhd, tkhd, mdhd);
 *   - arma ftyp + moov + mdat («faststart»: el navegador empieza a mostrarlo antes de bajarlo entero) y corrige los
 *     desplazamientos de los trozos (stco/co64).
 * No recomprime: si el video pesa mucho o no es H.264, se rechaza con un mensaje que dice cómo exportarlo.
 */

class ErrorVideo extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
        this.status = 400;
    }
}

const CONTENEDORES = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf']);
const FUERA_DEL_MOOV = new Set(['udta', 'meta', 'uuid', 'iods']);
const FUERA_DE_LA_PISTA = new Set(['udta', 'meta', 'uuid', 'tref']);
const SUPERIORES_QUE_SE_VAN = new Set(['free', 'skip', 'wide', 'uuid', 'udta', 'meta', 'pdin']);
const CODECS_OK = new Set(['avc1', 'avc3']);
const CODECS_HEVC = new Set(['hvc1', 'hev1', 'dvh1', 'dvhe']);

/** Las cajas de `buf` entre `ini` y `fin`: { tipo, ini, cab, fin } (cab = largo de la cabecera). */
function cajas(buf, ini = 0, fin = buf.length) {
    const out = [];
    let p = ini;
    while (p < fin) {
        if (fin - p < 8) throw new ErrorVideo('SITIO_WEB_VIDEO_ROTO', 'El archivo de video está cortado o dañado.');
        let tam = buf.readUInt32BE(p);
        const tipo = buf.toString('latin1', p + 4, p + 8);
        let cab = 8;
        if (tam === 1) {
            if (fin - p < 16) throw new ErrorVideo('SITIO_WEB_VIDEO_ROTO', 'El archivo de video está cortado o dañado.');
            const grande = buf.readBigUInt64BE(p + 8);
            if (grande > BigInt(Number.MAX_SAFE_INTEGER)) throw new ErrorVideo('SITIO_WEB_VIDEO_ROTO', 'El archivo de video está dañado.');
            tam = Number(grande);
            cab = 16;
        } else if (tam === 0) {
            tam = fin - p;
        }
        if (tam < cab || p + tam > fin) throw new ErrorVideo('SITIO_WEB_VIDEO_ROTO', 'El archivo de video está cortado o dañado.');
        out.push({ tipo, ini: p, cab, fin: p + tam });
        p += tam;
    }
    return out;
}

const hijos = (buf, c) => cajas(buf, c.ini + c.cab, c.fin);
const hijo = (buf, c, tipo) => hijos(buf, c).find(h => h.tipo === tipo) || null;
const datos = (buf, c) => buf.subarray(c.ini + c.cab, c.fin);

/** Una caja nueva: tamaño de 32 bits + tipo + contenido. */
function caja(tipo, contenido) {
    const cab = Buffer.alloc(8);
    cab.writeUInt32BE(8 + contenido.length, 0);
    cab.write(tipo, 4, 'latin1');
    return Buffer.concat([cab, contenido]);
}

function handlerDe(buf, trak) {
    const mdia = hijo(buf, trak, 'mdia');
    const hdlr = mdia && hijo(buf, mdia, 'hdlr');
    return hdlr ? buf.toString('latin1', hdlr.ini + hdlr.cab + 8, hdlr.ini + hdlr.cab + 12) : '';
}

function stblDe(buf, trak) {
    const mdia = hijo(buf, trak, 'mdia');
    const minf = mdia && hijo(buf, mdia, 'minf');
    return minf && hijo(buf, minf, 'stbl');
}

/** Desplazamiento de cada trozo (chunk) de una pista: [{ caja, ancho: 4|8, i, valor }]. */
function desplazamientos(buf, stbl) {
    const stco = hijo(buf, stbl, 'stco');
    const co64 = hijo(buf, stbl, 'co64');
    const c = stco || co64;
    if (!c) throw new ErrorVideo('SITIO_WEB_VIDEO_ROTO', 'El video no tiene índice de trozos: está dañado.');
    const d = datos(buf, c);
    const n = d.readUInt32BE(4);
    const ancho = stco ? 4 : 8;
    if (8 + n * ancho > d.length) throw new ErrorVideo('SITIO_WEB_VIDEO_ROTO', 'El índice del video está dañado.');
    return Array.from({ length: n }, (_, i) => ({ i, ancho, valor: ancho === 4 ? d.readUInt32BE(8 + i * 4) : Number(d.readBigUInt64BE(8 + i * 8)) }));
}

/** Rango de bytes [ini, fin) de cada trozo de una pista (para borrar el audio de verdad). */
function rangosDeTrozos(buf, stbl) {
    const offs = desplazamientos(buf, stbl).map(o => o.valor);
    const stsz = hijo(buf, stbl, 'stsz');
    const stsc = hijo(buf, stbl, 'stsc');
    if (!stsz || !stsc) return offs.map(o => [o, o]); // sin tamaños: no se puede borrar, pero sí sacar del índice
    const z = datos(buf, stsz);
    const fijo = z.readUInt32BE(4);
    const nMuestras = z.readUInt32BE(8);
    const tam = (k) => (fijo ? fijo : z.readUInt32BE(12 + k * 4));
    const s = datos(buf, stsc);
    const nE = s.readUInt32BE(4);
    const entradas = Array.from({ length: nE }, (_, i) => ({ primero: s.readUInt32BE(8 + i * 12), porTrozo: s.readUInt32BE(12 + i * 12) }));
    const rangos = [];
    let muestra = 0;
    for (let t = 0; t < offs.length; t++) {
        const e = [...entradas].reverse().find(x => x.primero <= t + 1);
        const n = e ? e.porTrozo : 0;
        let largo = 0;
        for (let k = 0; k < n && muestra < nMuestras; k++, muestra++) largo += tam(muestra);
        rangos.push([offs[t], offs[t] + largo]);
    }
    return rangos;
}

/** Fechas de creación y modificación en cero (mvhd, tkhd, mdhd: versión 0 = 4 bytes cada una, versión 1 = 8). */
function sinFechas(contenido) {
    const c = Buffer.from(contenido);
    const ancho = c[0] === 1 ? 8 : 4;
    c.fill(0, 4, 4 + 2 * ancho);
    return c;
}

/**
 * Giro de la pista según su matriz (tkhd): 0, 90, 180 o 270; null si no es un múltiplo de 90° (o está dañada).
 * tkhd versión 0: la matriz empieza en el byte 40 del contenido; versión 1, en el 52. a, b, c, d son 16.16.
 */
function giroDe(buf, trak) {
    const tkhd = hijo(buf, trak, 'tkhd');
    if (!tkhd) return 0;
    const t = datos(buf, tkhd);
    const ini = t[0] === 1 ? 52 : 40;
    if (t.length < ini + 36) return null;
    const f = (k) => Math.round(t.readInt32BE(ini + k * 4) / 65536);
    const [a, b, c, dd] = [f(0), f(1), f(3), f(4)];
    if (a === 1 && b === 0 && c === 0 && dd === 1) return 0;
    if (a === 0 && b === 1 && c === -1 && dd === 0) return 90;
    if (a === -1 && b === 0 && c === 0 && dd === -1) return 180;
    if (a === 0 && b === -1 && c === 1 && dd === 0) return 270;
    return null;
}

function analizarInterno(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 16 || buf.toString('latin1', 4, 8) !== 'ftyp') {
        throw new ErrorVideo('SITIO_WEB_VIDEO_NO_MP4', 'No es un video MP4 (exporta el video como .mp4).');
    }
    const sup = cajas(buf);
    if (sup[0].tipo !== 'ftyp') throw new ErrorVideo('SITIO_WEB_VIDEO_NO_MP4', 'No es un video MP4 (exporta el video como .mp4).');
    if (sup.some(c => c.tipo === 'moof')) {
        throw new ErrorVideo('SITIO_WEB_VIDEO_FRAGMENTADO', 'Este MP4 viene «fragmentado» (de una transmisión o grabación de pantalla): expórtalo de nuevo como MP4 normal.');
    }
    const moovs = sup.filter(c => c.tipo === 'moov');
    const mdats = sup.filter(c => c.tipo === 'mdat');
    if (moovs.length !== 1 || !mdats.length) throw new ErrorVideo('SITIO_WEB_VIDEO_NO_MP4', 'El MP4 está incompleto o dañado.');
    const moov = moovs[0];
    const hm = hijos(buf, moov);
    if (hm.some(c => c.tipo === 'mvex')) {
        throw new ErrorVideo('SITIO_WEB_VIDEO_FRAGMENTADO', 'Este MP4 viene «fragmentado» (de una transmisión o grabación de pantalla): expórtalo de nuevo como MP4 normal.');
    }
    const mvhd = hm.find(c => c.tipo === 'mvhd');
    if (!mvhd) throw new ErrorVideo('SITIO_WEB_VIDEO_ROTO', 'El MP4 está dañado (sin cabecera).');
    const traks = hm.filter(c => c.tipo === 'trak');
    const imagen = traks.filter(t => handlerDe(buf, t) === 'vide');
    if (!imagen.length) throw new ErrorVideo('SITIO_WEB_VIDEO_SIN_IMAGEN', 'El archivo no trae imagen de video.');
    if (imagen.length > 1) throw new ErrorVideo('SITIO_WEB_VIDEO_VARIAS_IMAGENES', 'El video trae más de una pista de imagen: expórtalo de nuevo como un solo video.');
    const trak = imagen[0];
    const stbl = stblDe(buf, trak);
    const stsd = stbl && hijo(buf, stbl, 'stsd');
    if (!stsd) throw new ErrorVideo('SITIO_WEB_VIDEO_ROTO', 'El MP4 está dañado (sin descripción de la imagen).');
    const d = datos(buf, stsd);
    if (d.length < 8 + 36) throw new ErrorVideo('SITIO_WEB_VIDEO_ROTO', 'El MP4 está dañado.');
    const codec = d.toString('latin1', 12, 16);
    if (CODECS_HEVC.has(codec)) {
        throw new ErrorVideo('SITIO_WEB_VIDEO_HEVC', 'El video está en HEVC («Alta eficiencia» del iPhone), que muchos navegadores no muestran. Expórtalo como H.264 («Más compatible»).');
    }
    if (!CODECS_OK.has(codec)) throw new ErrorVideo('SITIO_WEB_VIDEO_CODEC', `El video usa un formato (${codec.replace(/[^\x20-\x7e]/g, '?')}) que no todos los navegadores muestran. Expórtalo como MP4 H.264.`);
    // Medidas COMO SE VE: un video grabado con el teléfono vertical se guarda acostado (1920×1080) con un giro de 90° en
    // la matriz de la pista (tkhd); el navegador lo muestra de pie. Giros que no son de 90° se rechazan.
    let ancho = d.readUInt16BE(8 + 32);
    let alto = d.readUInt16BE(8 + 34);
    const giro = giroDe(buf, trak);
    if (giro === null) throw new ErrorVideo('SITIO_WEB_VIDEO_GIRO', 'El video viene girado en un ángulo raro: expórtalo de nuevo derecho.');
    if (giro === 90 || giro === 270) [ancho, alto] = [alto, ancho];
    const m = datos(buf, mvhd);
    const v1 = m[0] === 1;
    const escala = v1 ? m.readUInt32BE(20) : m.readUInt32BE(12);
    const dur = v1 ? Number(m.readBigUInt64BE(24)) : m.readUInt32BE(16);
    const duracionMs = escala ? Math.round((dur / escala) * 1000) : 0;
    return { sup, moov, mdats, traks, trak, stbl, ancho, alto, duracionMs, codec };
}

function analizar(buf) {
    const a = analizarInterno(buf);
    return { ancho: a.ancho, alto: a.alto, duracionMs: a.duracionMs, codec: a.codec };
}

/** Reescribe una caja contenedora quitando lo que `fuera(tipo)` diga, y parchando las hojas con `parche`. */
function reescribir(buf, c, fuera, parche) {
    if (!CONTENEDORES.has(c.tipo)) return parche(c) || buf.subarray(c.ini, c.fin);
    const partes = hijos(buf, c).filter(h => !fuera(h, c)).map(h => reescribir(buf, h, fuera, parche));
    return caja(c.tipo, Buffer.concat(partes));
}

function limpiar(buf) {
    const a = analizarInterno(buf);
    const { sup, moov, mdats, traks, trak } = a;

    // 1. El audio y las otras pistas: sus bytes en cero dentro de los mdat.
    const copia = Buffer.from(buf);
    for (const t of traks) {
        if (t === trak) continue;
        const stbl = stblDe(buf, t);
        if (!stbl) continue;
        for (const [ini, fin] of rangosDeTrozos(buf, stbl)) {
            const dentro = mdats.some(m => ini >= m.ini + m.cab && fin <= m.fin);
            if (dentro && fin > ini) copia.fill(0, ini, fin);
        }
    }

    // 2. El moov nuevo (sin las otras pistas, sin udta/meta, sin fechas). Los desplazamientos se corrigen después:
    //    su largo no cambia (mismo stco/co64), así que el tamaño del moov ya es el final.
    const parche = (c) => {
        if (c.tipo === 'mvhd' || c.tipo === 'tkhd' || c.tipo === 'mdhd') return caja(c.tipo, sinFechas(datos(buf, c)));
        return null;
    };
    const fuera = (h, padre) => (padre.tipo === 'moov' && (FUERA_DEL_MOOV.has(h.tipo) || (h.tipo === 'trak' && h.ini !== trak.ini)))
        || (padre.tipo === 'trak' && FUERA_DE_LA_PISTA.has(h.tipo))
        || ((padre.tipo === 'mdia' || padre.tipo === 'minf' || padre.tipo === 'stbl') && (h.tipo === 'udta' || h.tipo === 'meta' || h.tipo === 'uuid'));
    let moovNuevo = reescribir(buf, moov, fuera, parche);

    // 3. ftyp + moov + mdat(s), y cada desplazamiento del índice movido a la nueva posición de su mdat.
    const ftyp = sup[0];
    const conservadas = sup.filter(c => c.tipo !== 'ftyp' && c.tipo !== 'moov' && c.tipo !== 'mdat');
    const raras = conservadas.filter(c => !SUPERIORES_QUE_SE_VAN.has(c.tipo));
    if (raras.length) throw new ErrorVideo('SITIO_WEB_VIDEO_NO_MP4', `El MP4 trae una parte que la Bóveda no conoce («${raras[0].tipo.replace(/[^\x20-\x7e]/g, '?')}»): expórtalo de nuevo como MP4 H.264.`);
    let pos = (ftyp.fin - ftyp.ini) + moovNuevo.length;
    const mapa = mdats.map(m => {
        const nuevoIni = pos;
        pos += m.fin - m.ini;
        return { viejo: m.ini + m.cab, fin: m.fin, nuevo: nuevoIni + m.cab };
    });
    const mover = (o) => {
        const m = mapa.find(x => o >= x.viejo && o <= x.fin);
        if (!m) throw new ErrorVideo('SITIO_WEB_VIDEO_ROTO', 'El índice del video apunta fuera de los datos: está dañado.');
        return o - m.viejo + m.nuevo;
    };
    // Las cajas stco/co64 del moov nuevo: se buscan en el moov nuevo (ya filtrado) y se reescriben en su lugar.
    const mn = cajas(moovNuevo)[0];
    const trakN = hijos(moovNuevo, mn).find(c => c.tipo === 'trak');
    const stblN = stblDe(moovNuevo, trakN);
    for (const o of desplazamientos(moovNuevo, stblN)) {
        const c = hijo(moovNuevo, stblN, o.ancho === 4 ? 'stco' : 'co64');
        const p = c.ini + c.cab + 8 + o.i * o.ancho;
        const nuevo = mover(o.valor);
        if (o.ancho === 4) {
            if (nuevo > 0xffffffff) throw new ErrorVideo('SITIO_WEB_VIDEO_GRANDE', 'El video es demasiado grande.');
            moovNuevo.writeUInt32BE(nuevo, p);
        } else moovNuevo.writeBigUInt64BE(BigInt(nuevo), p);
    }
    moovNuevo = Buffer.from(moovNuevo);
    return Buffer.concat([buf.subarray(ftyp.ini, ftyp.fin), moovNuevo, ...mdats.map(m => copia.subarray(m.ini, m.fin))]);
}

/** Lo que queda en un MP4 (para los tests y la revisión después de limpiar): tipos de pista y cajas de metadatos. */
function inventario(buf) {
    const sup = cajas(buf);
    const moov = sup.find(c => c.tipo === 'moov');
    const metas = [];
    const recorrer = (b, c, ruta) => {
        for (const h of hijos(b, c)) {
            const r = `${ruta}/${h.tipo}`;
            if (h.tipo === 'udta' || h.tipo === 'meta' || h.tipo === 'uuid') metas.push(r);
            if (CONTENEDORES.has(h.tipo)) recorrer(b, h, r);
        }
    };
    recorrer(buf, moov, '/moov');
    const pistas = hijos(buf, moov).filter(c => c.tipo === 'trak').map(t => handlerDe(buf, t));
    return { superiores: sup.map(c => c.tipo), pistas, metas };
}

/** Para los tests: los rangos de bytes de cada pista, por su tipo (vide, soun…). */
function rangosPorPista(buf) {
    const sup = cajas(buf);
    const moov = sup.find(c => c.tipo === 'moov');
    const out = {};
    for (const t of hijos(buf, moov).filter(c => c.tipo === 'trak')) {
        const stbl = stblDe(buf, t);
        if (stbl) (out[handlerDe(buf, t)] ??= []).push(...rangosDeTrozos(buf, stbl));
    }
    return out;
}

module.exports = { analizar, limpiar, inventario, ErrorVideo, _h: { cajas, rangosPorPista } };
