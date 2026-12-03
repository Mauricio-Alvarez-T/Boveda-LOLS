const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../config/db');
const logger = require('../utils/logger-structured');
const cfg = require('../config/sitioWeb.config');
const sitio = require('./sitioWeb.service');
const fotosSvc = require('./sitioWebFotos.service');
const esquemaJson = require('../utils/esquemaJson');
const { gitBlobSha } = require('./sitioWebGithub.service');
const { limpiarTmp } = require('../middleware/upload-sitio-web');
const mp4 = require('../utils/mp4Limpio');

/**
 * Sitio web, bloque 3a — las FOTOS DEL SITIO (mig 169, docs/reglas/sitio-web.md § Fotos del sitio): banners de las
 * páginas, fotos de los servicios, del equipamiento y de los tipos de andamio. El sitio declara cada lugar en su
 * contrato como un «medio» (`x-formato: "medio"`, documento `fotos` de lols.cl) con su ancho mínimo (`x-ancho-min`).
 *
 * MISMAS REGLAS que la portada de una obra (pedido del dueño 03-12-2026; sitioWebFotos.service):
 *   · quien sube confirma «no se reconoce a ninguna persona» (sin eso, 400) y escribe qué se ve;
 *   · quien tiene sitio_web.publicar aprueba ESE hash (puede ser la misma persona, D4);
 *   · cambiar la confirmación anula la aprobación;
 *   · «Rechazar» es el bloqueo de emergencia: la fila queda para siempre y la misma imagen (su hash, aquí o como
 *     portada de una obra) no vuelve a subirse ni aprobarse; si estaba publicada, la próxima publicación la saca.
 * sharp limpia y recodifica igual (procesarImagen). Archivos: uploads/sitio-web/medios/<hash>-{maestra.jpg,800.webp,1600.webp}.
 *
 * Al publicar (aplicarAFoto), cada lugar del documento lleva la aprobada vigente (la más reciente) y sus dos WebP van a
 * public/sitio/<documento>/<lugar>.<hash8>-<800|1600>.webp. Sin aprobada: se conserva lo publicado si sus archivos
 * siguen en el repo y no fue rechazado; si no, el lugar queda vacío y el sitio muestra la imagen referencial.
 * Nadie escribe el medio a mano: PUT /documentos rechaza esos campos (sitioWebDocumentos.guardar).
 */

const { err, linea, registrar } = sitio._h;
const UPLOADS_DIR = sitio._h.UPLOADS_DIR;
const VACIO = Object.freeze({ archivo: '', alt: '', ancho: 0, alto: 0 });
const ARCHIVO_RE = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.([0-9a-f]{8})$/;
const rutaPublica = (clave, archivo, ancho) => `public/sitio/${clave}/${archivo}-${ancho}.webp`;
/** Bloque 6: el MP4 publicado de un video del sitio (su póster va con rutaPublica, como una foto). */
const rutaVideo = (clave, archivo) => `public/sitio/${clave}/${archivo}.mp4`;
const esVideo = (f) => f.tipo === 'video';
/** Todas las rutas publicadas de un lugar: las dos WebP (foto o póster) y, si es video, el MP4. */
const rutasDe = (clave, archivo, video) => [...cfg.ANCHOS.map(a => rutaPublica(clave, archivo, a)), ...(video ? [rutaVideo(clave, archivo)] : [])];
/** El archivo cuyo sha256 es el `hash` de la fila: el MP4 limpio de un video, la maestra de una foto. */
const archivoDelHash = (f) => fotosSvc.rutaAbsoluta(f.ruta, esVideo(f) ? cfg.VIDEO.ARCHIVO : cfg.ARCHIVOS_FOTO.maestra);

const errSinMigrar = () => err(409, 'Las fotos del sitio todavía no están instaladas en esta base (falta la migración 169). Avisa a Mauricio.',
    { code: 'SITIO_WEB_SIN_MIGRAR' });
const conTablas = (fn) => async (...args) => {
    try { return await fn(...args); } catch (e) {
        if (sitio._h.sinTablas(e)) throw errSinMigrar();
        throw e;
    }
};

/**
 * Estado de una fila, con los mismos nombres que una portada (sitioWeb.estadoFoto): rechazada | vigente (la aprobada
 * del lugar: aprobar otra borra la anterior, así que hay una sola) | sin_confirmar | por_aprobar.
 */
const estadoDe = (f) => (f.rechazada_at ? 'rechazada' : sitio.fotoPublicable(f) ? 'vigente' : !f.sin_personas_confirmado ? 'sin_confirmar' : 'por_aprobar');

/** ¿El documento publicado (lo que el sitio muestra hoy) nombra esta foto en su lugar? */
function nombradaEn(publicado, f) {
    const v = publicado ? esquemaJson.leer(publicado, f.campo) : undefined;
    const m = v && typeof v.archivo === 'string' ? v.archivo.match(ARCHIVO_RE) : null;
    return !!m && m[2] === String(f.hash).slice(0, 8);
}

/**
 * La fila tal como la ve el panel, con la misma forma que una portada (FotoSitio en el frontend) más su lugar. Sin
 * `ruta` ni hash completo (nunca salen de la Bóveda). `publicados` = Map documento → JSON publicado; `nombres` = Map id → nombre.
 */
const vista = (f, publicados = new Map(), nombres = new Map()) => ({
    id: f.id, documento: f.documento, campo: f.campo, rol: 'medio', tipo: esVideo(f) ? 'video' : 'foto',
    duracion_ms: esVideo(f) ? Number(f.duracion_ms) || 0 : null, alt: f.alt, ancho: f.ancho, alto: f.alto, tamano_bytes: f.tamano_bytes,
    hash8: String(f.hash).slice(0, 8), heredada: false, estado: estadoDe(f), vigente: estadoDe(f) === 'vigente',
    publicada: nombradaEn(publicados.get(f.documento), f), publicable: sitio.fotoPublicable(f),
    sin_personas_confirmado: !!f.sin_personas_confirmado,
    confirmado_por_nombre: nombres.get(f.confirmado_por) ?? null, confirmado_at: f.confirmado_at ?? null,
    subido_por: f.subido_por ?? null, subido_por_nombre: nombres.get(f.subido_por) ?? null,
    aprobada_por_nombre: sitio.fotoPublicable(f) ? (nombres.get(f.aprobada_por) ?? null) : null,
    aprobada_at: sitio.fotoPublicable(f) ? f.aprobada_at : null,
    rechazada_por_nombre: nombres.get(f.rechazada_por) ?? null, rechazada_at: f.rechazada_at ?? null,
    created_at: f.created_at,
});

async function nombresDe(ids) {
    const unicos = [...new Set(ids.filter(Boolean))];
    if (!unicos.length) return new Map();
    const [us] = await db.query('SELECT id, nombre FROM usuarios WHERE id IN (?)', [unicos]);
    return new Map(us.map(u => [u.id, u.nombre]));
}

/** El lugar (documento + puntero) tiene que ser un medio del contrato vigente: { titulo, anchoMin, nombre }. */
async function lugarOFalla(documento, campo) {
    const docs = require('./sitioWebDocumentos.service');   // perezoso: sitioWebDocumentos también usa este módulo
    const esq = await docs.esquemaVigente();
    const s = esq && esq.documentos[documento];
    const l = s && esquemaJson.mediosDe(s).find(x => x.puntero === campo);
    const nombre = l && esquemaJson.lugarDe(campo);
    if (!l || !nombre) throw err(404, 'Ese lugar del sitio no lleva foto (o el sitio ya no lo tiene).', { code: 'SITIO_WEB_LUGAR_NO_EXISTE' });
    return { titulo: l.titulo, anchoMin: l.anchoMin, nombre, video: !!l.video };
}

async function filaOFalla(medioId) {
    if (!Number.isInteger(medioId) || medioId < 1) throw err(404, 'Foto no encontrada');
    const [[f]] = await db.query('SELECT * FROM sitio_medios WHERE id = ?', [medioId]);
    if (!f) throw err(404, 'Foto no encontrada');
    return f;
}

/** Borra los archivos si ninguna OTRA fila usa la misma ruta (la misma foto subida a dos lugares). */
async function borrarArchivosSiHuerfanos(ruta, sinFilaId) {
    if (!fotosSvc._interno.RUTA_RE.test(String(ruta || '')) || !String(ruta).startsWith('sitio-web/medios/')) return;
    const [[otra]] = await db.query('SELECT id FROM sitio_medios WHERE ruta = ? AND id <> ? LIMIT 1', [ruta, sinFilaId || 0]);
    if (otra) return;
    for (const suf of [...Object.values(cfg.ARCHIVOS_FOTO), cfg.VIDEO.ARCHIVO]) {
        const full = fotosSvc.rutaAbsoluta(ruta, suf);
        if (full) await fs.promises.unlink(full).catch(() => { /* ya no estaba */ });
    }
}

const errFotoYaRechazada = () => err(409, 'Esta foto ya fue rechazada para el sitio: no puede volver a salir. Elige otra.', { code: 'SITIO_WEB_FOTO_RECHAZADA' });
const titulo = (f, l) => (l && l.titulo) || f.campo;

const api = {
    /** GET /medios: todas las filas (las rechazadas también: el panel las muestra como bloqueadas). */
    async listar() {
        const [filas] = await db.query('SELECT * FROM sitio_medios ORDER BY documento ASC, campo ASC, created_at DESC, id DESC');
        if (!filas.length) return [];
        const [docs] = await db.query('SELECT clave, publicado_json FROM sitio_documentos WHERE publicado_json IS NOT NULL');
        const publicados = new Map(docs.map(d => { try { return [d.clave, JSON.parse(d.publicado_json)]; } catch { return [d.clave, null]; } }));
        const nombres = await nombresDe(filas.flatMap(f => [f.subido_por, f.confirmado_por, f.aprobada_por, f.rechazada_por]));
        return filas.map(f => vista(f, publicados, nombres));
    },

    /**
     * POST /medios (multipart: foto, documento, campo, alt, sin_personas='true'). Siempre una fila NUEVA sin aprobar;
     * la anterior del lugar se borra cuando se aprueba esta. El archivo subido se borra siempre.
     */
    async subir(file, campos = {}, userId) {
        try {
            if (!file || !file.path) throw err(400, 'No llegó la foto.', { code: 'SITIO_WEB_SIN_FOTO' });
            const documento = String(campos.documento || '');
            const campo = String(campos.campo || '');
            if (!cfg.CLAVE_DOCUMENTO_RE.test(documento) || documento.length > cfg.MAX_CLAVE_DOCUMENTO || !esquemaJson.partesDe(campo)) {
                throw err(400, 'Falta el lugar del sitio de la foto.', { code: 'SITIO_WEB_LUGAR_NO_EXISTE' });
            }
            const confirma = campos.sin_personas === 'true' || campos.sin_personas === true;
            const alt = linea(campos.alt);
            if (!confirma || !alt) {
                throw err(400, 'Para subir la foto marca «Confirmo que en la foto no se reconoce a ninguna persona» y escribe qué se ve en ella.',
                    { code: 'SITIO_WEB_FOTO_SIN_CONFIRMAR' });
            }
            if (alt.length < cfg.ALT_MIN || alt.length > cfg.LARGOS.alt) {
                throw err(400, `La descripción de la foto tiene que tener entre ${cfg.ALT_MIN} y ${cfg.LARGOS.alt} letras.`, { code: 'SITIO_WEB_FOTO_ALT' });
            }
            const l = await lugarOFalla(documento, campo);
            if (l.video) throw err(400, 'Ese lugar del sitio lleva un video, no una foto.', { code: 'SITIO_WEB_LUGAR_ES_VIDEO' });
            const img = await fotosSvc.procesarImagen(await fs.promises.readFile(file.path), { minAncho: l.anchoMin });
            if (await fotosSvc.hashRechazado(img.hash)) throw errFotoYaRechazada();   // antes de escribir nada

            const ruta = `sitio-web/medios/${img.hash}`;
            await fs.promises.mkdir(path.join(UPLOADS_DIR, 'sitio-web', 'medios'), { recursive: true });
            const salidas = [[cfg.ARCHIVOS_FOTO.maestra, img.maestra], [cfg.ARCHIVOS_FOTO[800], img.v800], [cfg.ARCHIVOS_FOTO[1600], img.v1600]];
            for (const [suf, salida] of salidas) await fs.promises.writeFile(fotosSvc.rutaAbsoluta(ruta, suf), salida.data);

            let r;
            try {
                [r] = await db.query(
                    `INSERT INTO sitio_medios (documento, campo, alt, ruta, hash, ancho, alto, tamano_bytes, subido_por,
                                               sin_personas_confirmado, confirmado_por, confirmado_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
                    [documento, campo, alt, ruta, img.hash, img.v1600.info.width, img.v1600.info.height, img.v1600.info.size, userId, userId, new Date()]
                );
            } catch (e) {
                await borrarArchivosSiHuerfanos(ruta, 0).catch(() => {});
                throw e;
            }
            await registrar(null, { documento, entidad: 'medio', entidad_id: r.insertId, accion: 'subir',
                resumen: `Subió una foto para «${l.titulo}» y confirmó que no se reconoce a nadie (espera aprobación)`,
                detalle: { campo, hash: img.hash.slice(0, 8), ancho: img.v1600.info.width, alto: img.v1600.info.height }, usuario_id: userId });
            const [[nueva]] = await db.query('SELECT * FROM sitio_medios WHERE id = ?', [r.insertId]);
            return vista(nueva, new Map(), await nombresDe([userId]));
        } finally {
            if (file && file.path) await fs.promises.unlink(file.path).catch(() => { /* ya no estaba */ });
            limpiarTmp();
        }
    },

    /**
     * POST /medios/video (bloque 6; multipart: video, poster, documento, campo, alt). El MP4 tiene que ser H.264 (no se
     * recomprime: no hay ffmpeg en el hosting); se limpia (utils/mp4Limpio: sin audio, sin GPS ni datos del teléfono) y el
     * hash es el del MP4 limpio. El póster es un cuadro del video que saca el navegador: pasa por sharp como cualquier
     * foto y tiene que tener la forma del video. «No se reconoce a nadie» no aplica (dueño 03-12-2026): queda marcada.
     * Los archivos subidos se borran siempre.
     */
    async subirVideo(files = {}, campos = {}, userId) {
        const video = files.video && files.video[0];
        const poster = files.poster && files.poster[0];
        try {
            if (!video || !video.path) throw err(400, 'No llegó el video.', { code: 'SITIO_WEB_SIN_VIDEO' });
            if (!poster || !poster.path) throw err(400, 'No llegó la imagen de portada del video.', { code: 'SITIO_WEB_SIN_POSTER' });
            const documento = String(campos.documento || '');
            const campo = String(campos.campo || '');
            if (!cfg.CLAVE_DOCUMENTO_RE.test(documento) || documento.length > cfg.MAX_CLAVE_DOCUMENTO || !esquemaJson.partesDe(campo)) {
                throw err(400, 'Falta el lugar del sitio del video.', { code: 'SITIO_WEB_LUGAR_NO_EXISTE' });
            }
            const alt = linea(campos.alt);
            if (!alt || alt.length < cfg.ALT_MIN || alt.length > cfg.LARGOS.alt) {
                throw err(400, `Escribe qué se ve en el video (entre ${cfg.ALT_MIN} y ${cfg.LARGOS.alt} letras).`, { code: 'SITIO_WEB_FOTO_ALT' });
            }
            const l = await lugarOFalla(documento, campo);
            if (!l.video) throw err(400, 'Ese lugar del sitio lleva una foto, no un video.', { code: 'SITIO_WEB_LUGAR_NO_ES_VIDEO' });

            let a;
            let limpio;
            try {
                const crudo = await fs.promises.readFile(video.path);
                a = mp4.analizar(crudo);
                limpio = mp4.limpiar(crudo);
            } catch (e) {
                if (e instanceof mp4.ErrorVideo) throw err(400, e.message, { code: e.code });
                throw e;
            }
            const V = cfg.VIDEO;
            if (a.ancho < l.anchoMin) {
                throw err(400, `El video mide ${a.ancho}×${a.alto}: este lugar necesita al menos ${l.anchoMin} de ancho.`, { code: 'SITIO_WEB_VIDEO_CHICO' });
            }
            if (a.duracionMs < V.MIN_DURACION_MS || a.duracionMs > V.MAX_DURACION_MS) {
                throw err(400, `El video dura ${Math.round(a.duracionMs / 100) / 10} s: tiene que durar entre ${V.MIN_DURACION_MS / 1000} y ${V.MAX_DURACION_MS / 1000} segundos.`,
                    { code: 'SITIO_WEB_VIDEO_DURACION' });
            }
            if (limpio.length > V.MAX_BYTES) {
                const mb = (limpio.length / 1024 / 1024).toFixed(1).replace('.', ',');
                throw err(400, `El video pesa ${mb} MB sin el audio: el tope es ${V.MAX_BYTES / 1024 / 1024} MB. Acórtalo o expórtalo en 720p (en el teléfono: «Editar» → recortar, o compartir en tamaño «Mediano»).`,
                    { code: 'SITIO_WEB_VIDEO_PESADO' });
            }
            const hash = crypto.createHash('sha256').update(limpio).digest('hex');
            if (await fotosSvc.hashRechazado(hash)) throw err(409, 'Este video ya fue rechazado para el sitio: no puede volver a salir. Elige otro.', { code: 'SITIO_WEB_FOTO_RECHAZADA' });

            const img = await fotosSvc.procesarImagen(await fs.promises.readFile(poster.path), { minAncho: Math.min(800, l.anchoMin) });
            if (await fotosSvc.hashRechazado(img.hash)) throw err(409, 'La imagen de portada ya fue rechazada para el sitio. Elige otro cuadro del video.', { code: 'SITIO_WEB_FOTO_RECHAZADA' });
            const formaVideo = a.ancho / a.alto;
            const formaPoster = img.v1600.info.width / img.v1600.info.height;
            if (Math.abs(formaPoster / formaVideo - 1) > V.TOLERANCIA_FORMA) {
                throw err(400, 'La imagen de portada no tiene la forma del video. Vuelve a elegir el cuadro.', { code: 'SITIO_WEB_POSTER_FORMA' });
            }

            const ruta = `sitio-web/medios/${hash}`;
            await fs.promises.mkdir(path.join(UPLOADS_DIR, 'sitio-web', 'medios'), { recursive: true });
            const salidas = [[V.ARCHIVO, limpio], [cfg.ARCHIVOS_FOTO.maestra, img.maestra.data], [cfg.ARCHIVOS_FOTO[800], img.v800.data], [cfg.ARCHIVOS_FOTO[1600], img.v1600.data]];
            for (const [suf, datos] of salidas) await fs.promises.writeFile(fotosSvc.rutaAbsoluta(ruta, suf), datos);

            let r;
            try {
                [r] = await db.query(
                    `INSERT INTO sitio_medios (documento, campo, tipo, alt, ruta, hash, ancho, alto, duracion_ms, tamano_bytes, subido_por,
                                               sin_personas_confirmado, confirmado_por, confirmado_at)
                     VALUES (?, ?, 'video', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
                    [documento, campo, alt, ruta, hash, a.ancho, a.alto, a.duracionMs, limpio.length, userId, userId, new Date()]
                );
            } catch (e) {
                await borrarArchivosSiHuerfanos(ruta, 0).catch(() => {});
                throw e;
            }
            await registrar(null, { documento, entidad: 'medio', entidad_id: r.insertId, accion: 'subir',
                resumen: `Subió un video para «${l.titulo}» (sin audio ni datos del teléfono; espera aprobación)`,
                detalle: { campo, hash: hash.slice(0, 8), ancho: a.ancho, alto: a.alto, duracion_ms: a.duracionMs, bytes: limpio.length }, usuario_id: userId });
            const [[nueva]] = await db.query('SELECT * FROM sitio_medios WHERE id = ?', [r.insertId]);
            return vista(nueva, new Map(), await nombresDe([userId]));
        } finally {
            for (const f of [video, poster]) if (f && f.path) await fs.promises.unlink(f.path).catch(() => { /* ya no estaba */ });
            limpiarTmp();
        }
    },

    /** PUT /medios/:id: descripción y confirmación. Cualquier cambio en la confirmación ANULA la aprobación. */
    async editar(medioId, data, userId) {
        const f = await filaOFalla(medioId);
        if (f.rechazada_at) throw err(409, 'Esta foto fue rechazada: ya no se puede usar. Sube otra.', { code: 'SITIO_WEB_FOTO_RECHAZADA' });
        const sets = {};
        if (data.alt !== undefined && data.alt !== null) {
            const alt = linea(data.alt);
            if (!alt || alt.length < cfg.ALT_MIN || alt.length > cfg.LARGOS.alt) {
                throw err(400, `La descripción de la foto tiene que tener entre ${cfg.ALT_MIN} y ${cfg.LARGOS.alt} letras.`, { code: 'SITIO_WEB_FOTO_ALT' });
            }
            if (alt !== f.alt) sets.alt = alt;
        }
        let anulada = false;
        // Un video no lleva «no se reconoce a nadie» (dueño 03-12-2026): queda marcada desde que se sube.
        if (!esVideo(f) && typeof data.sin_personas_confirmado === 'boolean' && data.sin_personas_confirmado !== !!f.sin_personas_confirmado) {
            Object.assign(sets, data.sin_personas_confirmado
                ? { sin_personas_confirmado: true, confirmado_por: userId, confirmado_at: new Date() }
                : { sin_personas_confirmado: false, confirmado_por: null, confirmado_at: null });
            anulada = !!f.aprobada_at;
            Object.assign(sets, { aprobada_por: null, aprobada_at: null, aprobada_hash: null });
        }
        if (!Object.keys(sets).length) return { id: medioId, sin_cambios: true };
        await db.query(`UPDATE sitio_medios SET ${Object.keys(sets).map(c => `${c} = ?`).join(', ')} WHERE id = ?`, [...Object.values(sets), medioId]);
        const partes = [];
        if (sets.alt) partes.push('cambió la descripción');
        if (sets.sin_personas_confirmado === true) partes.push('confirmó que no se reconoce a nadie');
        if (sets.sin_personas_confirmado === false) partes.push('quitó la confirmación «no se reconoce a nadie»');
        if (anulada) partes.push('la aprobación quedó anulada');
        await registrar(null, { documento: f.documento, entidad: 'medio', entidad_id: medioId,
            accion: sets.sin_personas_confirmado !== undefined ? 'confirmar' : 'editar',
            resumen: `Foto de ${f.campo}: ${partes.join('; ')}`, usuario_id: userId });
        return { id: medioId, aprobacion_anulada: anulada };
    },

    /**
     * POST /medios/:id/aprobar (`sitio_web.publicar`). Exige la confirmación, la descripción y que los bytes guardados
     * sigan siendo los del hash. La aprobada anterior del mismo lugar se borra (fila y archivos; lo publicado sigue en
     * el repo hasta la próxima publicación, que lo reemplaza).
     */
    async aprobar(medioId, userId) {
        const f = await filaOFalla(medioId);
        if (f.rechazada_at) throw err(409, 'Esta foto fue rechazada: no puede volver a salir. Sube otra.', { code: 'SITIO_WEB_FOTO_RECHAZADA' });
        if (!f.sin_personas_confirmado || !f.confirmado_at) {
            throw err(409, 'Antes de aprobarla, alguien tiene que confirmar que en la foto no se reconoce a ninguna persona.', { code: 'SITIO_WEB_FOTO_SIN_CONFIRMAR' });
        }
        if (!linea(f.alt) || linea(f.alt).length < cfg.ALT_MIN) {
            throw err(409, 'La foto necesita una descripción antes de aprobarla.', { code: 'SITIO_WEB_FOTO_ALT' });
        }
        if (sitio.fotoPublicable(f)) return { id: medioId, sin_cambios: true };
        if (await fotosSvc.hashRechazado(f.hash)) throw errFotoYaRechazada();
        const l = await lugarOFalla(f.documento, f.campo);
        if (l.video !== esVideo(f)) {
            throw err(409, l.video ? 'Ese lugar del sitio ahora lleva un video: esta foto ya no sirve ahí.' : 'Ese lugar del sitio ahora lleva una foto: este video ya no sirve ahí.',
                { code: 'SITIO_WEB_LUGAR_CAMBIO' });
        }
        const delHash = archivoDelHash(f);
        const intacta = delHash && await fotosSvc.sha256Archivo(delHash).then(h => h === f.hash, () => false);
        if (!intacta) throw err(409, 'El archivo de la foto no coincide con lo que se subió: súbela de nuevo.', { code: 'SITIO_WEB_FOTO_ALTERADA' });
        const [r] = await db.query(
            `UPDATE sitio_medios SET aprobada_por = ?, aprobada_at = ?, aprobada_hash = hash
              WHERE id = ? AND hash = ? AND rechazada_at IS NULL AND sin_personas_confirmado = 1`,
            [userId, new Date(), medioId, f.hash]
        );
        if (!r || !r.affectedRows) throw err(409, 'La foto cambió mientras la aprobabas. Recarga e inténtalo de nuevo.', { code: 'SITIO_WEB_FOTO_CAMBIO' });
        const [anteriores] = await db.query(
            `SELECT id, ruta FROM sitio_medios
              WHERE documento = ? AND campo = ? AND id <> ? AND aprobada_at IS NOT NULL AND rechazada_at IS NULL`,
            [f.documento, f.campo, medioId]
        );
        if (anteriores.length) {
            await db.query('DELETE FROM sitio_medios WHERE id IN (?)', [anteriores.map(a => a.id)]);
            for (const a of anteriores) await borrarArchivosSiHuerfanos(a.ruta, a.id).catch(e => logger.error('No se pudo borrar una foto del sitio reemplazada', { err: e.message, id: a.id }));
        }
        await registrar(null, { documento: f.documento, entidad: 'medio', entidad_id: medioId, accion: 'aprobar',
            resumen: `Aprobó la foto de «${titulo(f, l)}»${anteriores.length ? ' (reemplaza la anterior)' : ''}`,
            detalle: { campo: f.campo, hash: String(f.hash).slice(0, 8), reemplazadas: anteriores.map(a => a.id) }, usuario_id: userId });
        return { id: medioId, estado: 'vigente', reemplazadas: anteriores.map(a => a.id) };
    },

    /** POST /medios/:id/rechazar (`sitio_web.publicar`): bloqueo de emergencia (si estaba publicada, la próxima publicación la saca). */
    async rechazar(medioId, userId) {
        const f = await filaOFalla(medioId);
        if (f.rechazada_at) return { id: medioId, sin_cambios: true };
        const estaba = sitio.fotoPublicable(f);
        await db.query(
            `UPDATE sitio_medios SET rechazada_por = ?, rechazada_at = ?, aprobada_por = NULL, aprobada_at = NULL, aprobada_hash = NULL
              WHERE id = ?`, [userId, new Date(), medioId]
        );
        await registrar(null, { documento: f.documento, entidad: 'medio', entidad_id: medioId, accion: 'rechazar',
            resumen: `Rechazó una foto de ${f.campo} (no vuelve a salir al sitio)`,
            detalle: { campo: f.campo, hash: String(f.hash).slice(0, 8), estaba_aprobada: estaba }, usuario_id: userId });
        return { id: medioId, estado: 'rechazada', estaba_aprobada: estaba };
    },

    /**
     * DELETE /medios/:id: la fila y sus archivos, solo si está por aprobar. Una RECHAZADA queda para siempre (es lo que
     * impide que vuelva); una APROBADA es la del lugar: se cambia aprobando otra, o se saca rechazándola.
     */
    async borrar(medioId, userId) {
        const f = await filaOFalla(medioId);
        if (f.rechazada_at) {
            throw err(409, 'Una foto rechazada queda registrada para que nunca vuelva a salir al sitio: no se borra.', { code: 'SITIO_WEB_FOTO_RECHAZADA_QUEDA' });
        }
        if (f.aprobada_at) {
            throw err(409, 'Es la foto aprobada de ese lugar: para cambiarla sube otra y apruébala; para sacarla del sitio, quien publica la rechaza.',
                { code: 'SITIO_WEB_FOTO_APROBADA' });
        }
        await db.query('DELETE FROM sitio_medios WHERE id = ?', [medioId]);
        await borrarArchivosSiHuerfanos(f.ruta, medioId);
        await registrar(null, { documento: f.documento, entidad: 'medio', entidad_id: medioId, accion: 'borrar',
            resumen: `Borró una foto sin aprobar de ${f.campo}`, detalle: { hash: String(f.hash).slice(0, 8) }, usuario_id: userId });
        return { id: medioId };
    },

    /** GET /medios/:id/archivo?ancho=800|1600|maestra → { rel, root } para res.sendFile (la ruta sale SOLO de la BD). */
    async archivo(medioId, ancho) {
        const clave = typeof ancho === 'string' ? ancho : '';
        const esClaveVideo = clave === 'video';
        if (!esClaveVideo && !Object.prototype.hasOwnProperty.call(cfg.ARCHIVOS_FOTO, clave)) {
            throw err(400, 'ancho tiene que ser 800, 1600, maestra o video.', { code: 'SITIO_WEB_ANCHO' });
        }
        const f = await filaOFalla(medioId);
        if (esClaveVideo && !esVideo(f)) throw err(404, 'Esa fila es una foto, no un video.');
        const full = fotosSvc.rutaAbsoluta(f.ruta, esClaveVideo ? cfg.VIDEO.ARCHIVO : cfg.ARCHIVOS_FOTO[clave]);
        if (!full || !fs.existsSync(full)) throw err(404, 'El archivo de la foto ya no está.');
        return { rel: path.relative(UPLOADS_DIR, full), root: UPLOADS_DIR };
    },
};

/* ──────────────────────── publicar ──────────────────────── */

/** hash8 de las imágenes rechazadas (fotos del sitio y portadas): lo publicado con uno de ellos sale del sitio. */
async function rechazados8(q) {
    const out = new Set();
    for (const tabla of ['sitio_medios', 'sitio_obra_fotos']) {
        try {
            const [filas] = await q.query(`SELECT hash FROM ${tabla} WHERE rechazada_at IS NOT NULL`);
            for (const f of filas) out.add(String(f.hash).slice(0, 8));
        } catch (e) {
            if (!sitio._h.sinTablas(e)) throw e;
        }
    }
    return out;
}

/** null si la aprobada se puede publicar tal cual (maestra intacta y las dos WebP); si no, el aviso. */
async function problemaDe(f, l) {
    const que = esVideo(f) ? 'El video aprobado' : 'La foto aprobada';
    if (l.video !== esVideo(f)) return `${que} de «${l.titulo}» ya no corresponde a ese lugar del sitio: sube ${l.video ? 'un video' : 'una foto'}.`;
    const delHash = archivoDelHash(f);
    const intacta = !!delHash && await fotosSvc.sha256Archivo(delHash).then(h => h === f.hash, () => false);
    const derivadas = cfg.ANCHOS.every(a => { const p = fotosSvc.rutaAbsoluta(f.ruta, cfg.ARCHIVOS_FOTO[a]); return !!p && fs.existsSync(p); });
    return intacta && derivadas ? null : `${que} de «${l.titulo}» no está completo en la Bóveda o cambió desde que se aprobó: súbelo de nuevo.`;
}

/**
 * Pone en `obj` (el documento que se va a publicar) la foto de cada lugar y suma sus WebP a `foto.archivos`:
 *   1. la aprobada vigente (la más reciente) → sus bytes;
 *   2. si no hay: lo publicado (`publicado`, o el mismo `obj`) si sus dos archivos siguen en la base y no fue rechazado
 *      → se conservan (sha de la base, sin bytes);
 *   3. si no: el lugar vacío (el sitio vuelve a la imagen referencial).
 * Los WebP que el documento ya no nombra salen solos del repo (calcularCambios: public/sitio/ es de la Bóveda).
 * Devuelve el documento nuevo (una copia).
 */
async function aplicarAFoto(foto, { clave, esquema, obj, publicado, base }, q = db) {
    const lugares = esquemaJson.mediosDe(esquema);
    if (!lugares.length) return obj;
    let filas = [];
    try {
        [filas] = await q.query('SELECT * FROM sitio_medios WHERE documento = ? ORDER BY aprobada_at DESC, id DESC', [clave]);
    } catch (e) {
        if (!sitio._h.sinTablas(e)) throw e;   // sin la mig 169: solo se conserva lo publicado
    }
    const rechazados = await rechazados8(q);
    const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    let out = structuredClone(obj);
    for (const l of lugares) {
        const nombre = esquemaJson.lugarDe(l.puntero);
        let valor = null;
        for (const f of filas.filter(x => x.campo === l.puntero && sitio.fotoPublicable(x))) {
            const problema = await problemaDe(f, l);
            if (problema) { foto.avisos.push(problema); continue; }
            const archivo = `${nombre}.${String(f.hash).slice(0, 8)}`;
            const entradas = [];
            for (const a of cfg.ANCHOS) {
                const bytes = await fs.promises.readFile(fotosSvc.rutaAbsoluta(f.ruta, cfg.ARCHIVOS_FOTO[a]));
                entradas.push([rutaPublica(clave, archivo, a), { sha: gitBlobSha(bytes), bytes, tipo: 'medio' }]);
            }
            if (l.video) {   // bloque 6: el MP4 limpio, tal cual se aprobó (su sha256 es el hash de la fila)
                const bytes = await fs.promises.readFile(archivoDelHash(f));
                entradas.push([rutaVideo(clave, archivo), { sha: gitBlobSha(bytes), bytes, tipo: 'medio' }]);
            }
            for (const [r, a] of entradas) foto.archivos.set(r, a);
            valor = { archivo, alt: linea(f.alt), ancho: Number(f.ancho), alto: Number(f.alto) };
            break;
        }
        if (!valor) {
            const previo = esquemaJson.leer(publicado ?? obj, l.puntero);
            const archivo = previo && typeof previo.archivo === 'string' ? previo.archivo : '';
            const m = archivo.match(ARCHIVO_RE);
            const rutas = m ? rutasDe(clave, archivo, l.video) : [];
            if (m && m[1] === nombre && !rechazados.has(m[2]) && rutas.every(r => hasOwn(base, r))) {
                for (const r of rutas) foto.archivos.set(r, { sha: base[r], bytes: null, tipo: 'conservada' });
                valor = { archivo, alt: String(previo.alt ?? ''), ancho: Number(previo.ancho) || 0, alto: Number(previo.alto) || 0 };
            } else {
                if (m && rechazados.has(m[2])) foto.avisos.push(`«${l.titulo}»: la foto publicada fue rechazada; el sitio vuelve a la imagen referencial.`);
                else if (m) foto.avisos.push(`«${l.titulo}»: la foto publicada ya no está en el sitio; queda la imagen referencial hasta aprobar otra.`);
                valor = { ...VACIO };
            }
        }
        out = esquemaJson.escribir(out, l.puntero, valor);
    }
    return out;
}

/** Copia a `obj` los medios de `fuente` (para comparar borrador y publicado sin mirar las fotos, que no se editan a mano). */
function conMediosDe(obj, fuente, esquema) {
    let out = obj;
    for (const l of esquemaJson.mediosDe(esquema)) {
        const v = esquemaJson.leer(fuente, l.puntero);
        if (v !== undefined) out = esquemaJson.escribir(out, l.puntero, v);
    }
    return out;
}

/**
 * Resincronizar (antes de que los documentos tomen lo del repo): una foto aprobada que estaba publicada y ya no está en
 * el repo (alguien la sacó a mano, p. ej. un `git revert` de emergencia) queda RECHAZADA, como las portadas.
 * `publicados` = Map clave → JSON publicado ANTES de resincronizar.
 */
async function rechazarAusentes(conn, fuente, { publicados, userId, ahora }) {
    const rechazadas = [];
    let filas = [];
    try {
        [filas] = await conn.query('SELECT * FROM sitio_medios WHERE rechazada_at IS NULL AND aprobada_at IS NOT NULL');
    } catch (e) {
        if (sitio._h.sinTablas(e)) return rechazadas;
        throw e;
    }
    for (const f of filas) {
        const previo = publicados.get(f.documento);
        const v = previo ? esquemaJson.leer(previo, f.campo) : undefined;
        const archivo = v && typeof v.archivo === 'string' ? v.archivo : '';
        const m = archivo.match(ARCHIVO_RE);
        if (!m || m[2] !== String(f.hash).slice(0, 8)) continue;   // no era la publicada
        if (rutasDe(f.documento, archivo, esVideo(f)).every(r => fuente.rutas.has(r))) continue;
        await conn.query('UPDATE sitio_medios SET rechazada_por = ?, rechazada_at = ?, aprobada_por = NULL, aprobada_at = NULL, aprobada_hash = NULL WHERE id = ?',
            [userId, ahora, f.id]);
        await registrar(conn, { documento: f.documento, entidad: 'medio', entidad_id: f.id, accion: 'rechazar',
            resumen: `Resincronizar: la foto de ${f.campo} ya no está en el sitio (cambio a mano en el repo); queda rechazada`, usuario_id: userId });
        rechazadas.push({ id: f.id, documento: f.documento, campo: f.campo });
    }
    return rechazadas;
}

const envuelto = Object.fromEntries(Object.entries(api).map(([k, fn]) => [k, conTablas(fn)]));

module.exports = { ...envuelto, aplicarAFoto, conMediosDe, rechazarAusentes, estadoDe, VACIO, _h: { rutaPublica, rutaVideo, rechazados8, ARCHIVO_RE } };
