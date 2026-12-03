const crypto = require('crypto');
const db = require('../config/db');
const cfg = require('../config/sitioWeb.config');
const sitio = require('./sitioWeb.service');
const esquemaJson = require('../utils/esquemaJson');
const { gitBlobSha } = require('./sitioWebGithub.service');
// Perezoso: sitioWebMedios usa esquemaVigente de este módulo.
const medios = () => require('./sitioWebMedios.service');

/**
 * Sitio web, Etapa B — los DOCUMENTOS del sitio (mig 166, docs/reglas/sitio-web.md § Documentos): textos de lols.cl
 * que no son obras, un JSON por clave en src/content/sitio/<clave>.json (empresa, inicio…). El contrato lo manda el
 * sitio (src/esquemas/sitio.ts → copia JSON Schema src/esquemas/sitio.schema.json); la Bóveda guarda la copia que
 * leyó al importar y valida contra ella (utils/esquemaJson.js, fail-closed).
 *
 *   · Un documento es de la Bóveda recién cuando se IMPORTA (su ruta entra al manifiesto base): antes, el archivo es
 *     del repo y nadie lo pisa. Importar se puede aunque ya haya publicaciones reales (a diferencia de las obras).
 *   · Se edita por campo con { ruta, antes, despues }: si el valor guardado ya no es `antes` (otra persona lo
 *     cambió), 409 sin tocar nada. Un campo con `x-permiso: "administrar"` pide sitio_web.administrar (403).
 *   · Publicar lleva SIEMPRE cada documento importado: el borrador si está completo, si no lo último publicado (una
 *     edición a medias nunca bloquea una publicación). Nunca se borra un documento del repo.
 */

const { err, registrar, conTablas, sinTablas } = sitio._h;
const RUTA = (clave) => `src/content/sitio/${clave}.json`;
const textoDoc = (obj) => `${JSON.stringify(obj, null, 2)}\n`;
const sha256 = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const leerJson = (t) => { try { return t ? JSON.parse(t) : null; } catch { return null; } };
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const fecha = (d) => (d instanceof Date ? d.toISOString() : d ? new Date(d).toISOString() : null);

const errSinEsquema = () => err(409, 'Todavía no se importaron los textos del sitio: primero «Importar textos del sitio».', { code: 'SITIO_WEB_SIN_ESQUEMA' });

/* ──────────────────────── contrato ──────────────────────── */

/** Compila un contrato { version, documentos } o lanza 409 SITIO_WEB_ESQUEMA_NO_SOPORTADO. */
function compilarContrato(contrato) {
    if (!contrato || typeof contrato !== 'object' || !contrato.documentos || typeof contrato.documentos !== 'object') {
        throw err(409, 'El sitio publicó un contrato de textos que la Bóveda no entiende (src/esquemas/sitio.schema.json). Avisa a Mauricio.',
            { code: 'SITIO_WEB_ESQUEMA_NO_SOPORTADO', seguro: true });
    }
    if (!cfg.VERSIONES_ESQUEMA.includes(contrato.version)) {
        throw err(409, `El sitio usa la versión ${contrato.version} del contrato de textos y esta Bóveda conoce ${cfg.VERSIONES_ESQUEMA.join(', ')}. Hay que actualizar la Bóveda: avisa a Mauricio.`,
            { code: 'SITIO_WEB_ESQUEMA_NO_SOPORTADO', seguro: true });
    }
    const documentos = {};
    for (const [clave, s] of Object.entries(contrato.documentos)) {
        if (!cfg.CLAVE_DOCUMENTO_RE.test(clave) || clave.length > cfg.MAX_CLAVE_DOCUMENTO) {
            throw err(409, `El contrato de textos trae una clave inválida («${String(clave).slice(0, 40)}»). Avisa a Mauricio.`, { code: 'SITIO_WEB_ESQUEMA_NO_SOPORTADO', seguro: true });
        }
        try {
            documentos[clave] = esquemaJson.compilar(structuredClone(s));
        } catch (e) {
            throw err(409, `El contrato de «${clave}» usa algo que la Bóveda no sabe validar (${e.message}). Avisa a Mauricio.`, { code: 'SITIO_WEB_ESQUEMA_NO_SOPORTADO', seguro: true });
        }
    }
    return documentos;
}

/** El contrato vigente (la última copia leída del repo), compilado. null si nunca se importó. */
async function esquemaVigente(q = db) {
    const [[r]] = await q.query('SELECT id, version, sha, esquema_json FROM sitio_web_esquema ORDER BY id DESC LIMIT 1');
    if (!r) return null;
    const contrato = leerJson(r.esquema_json);
    return { id: r.id, version: r.version, sha: r.sha, contrato, documentos: compilarContrato(contrato) };
}

/* ──────────────────────── vista ──────────────────────── */

function vistaDe(fila, esq) {
    const borrador = leerJson(fila.borrador_json) || {};
    const publicado = leerJson(fila.publicado_json);
    const s = esq && esq.documentos[fila.clave];
    const v = s ? esquemaJson.validar(s, borrador, { modo: 'borrador' }) : { errores: [], faltantes: [] };
    return {
        clave: fila.clave,
        titulo: (s && s.title) || fila.clave,
        borrador,
        publicado,
        faltantes: v.faltantes,
        errores: v.errores,
        en_el_sitio: !!s,
        // Las fotos (medios, bloque 3a) no se editan en el borrador: se comparan solo los textos.
        cambiado: !publicado || textoDoc(s && publicado ? medios().conMediosDe(borrador, publicado, s) : borrador) !== textoDoc(publicado),
        updated_at: fecha(fila.updated_at),
        publicado_at: fecha(fila.publicado_at),
    };
}

/** GET /documentos: cada documento importado con su borrador, lo publicado y el contrato vigente (para el panel). */
async function listar() {
    const esq = await esquemaVigente();
    const [filas] = await db.query('SELECT * FROM sitio_documentos ORDER BY clave ASC');
    return {
        esquema: esq ? { version: esq.version, sha: esq.sha, documentos: esq.contrato.documentos } : null,
        documentos: filas.map(f => vistaDe(f, esq)),
        sin_importar: esq ? Object.keys(esq.documentos).filter(k => !filas.some(f => f.clave === k)) : [],
    };
}

/* ──────────────────────── guardar ──────────────────────── */

const mismo = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Aplica cambios por campo a un documento, en `conn` (la transacción del editor o el pool). `cambios` =
 * [{ ruta, antes, despues }]. Devuelve { clave, updated_at, sin_cambios? }.
 *   404 documento que no existe · 409 SITIO_WEB_EDITADA_POR_OTRO (`updated_at` distinto o un `antes` que ya no es)
 *   400 campo que el contrato no declara o valor inválido · 403 campo de administración sin el permiso
 */
async function guardar(conn, { clave, updated_at: version, cambios }, { userId, puedeAdministrar }) {
    const q = conn || db;
    const esq = await esquemaVigente(q);
    if (!esq) throw errSinEsquema();
    const [[fila]] = await q.query('SELECT * FROM sitio_documentos WHERE clave = ?', [clave]);
    if (!fila) throw err(404, `El texto «${clave}» no está en la Bóveda.`, { code: 'SITIO_WEB_DOCUMENTO_NO_EXISTE' });
    const s = esq.documentos[clave];
    if (!s) throw err(409, `El sitio ya no tiene «${clave}»: no se puede editar.`, { code: 'SITIO_WEB_DOCUMENTO_NO_EXISTE' });
    const otro = () => err(409, `Otra persona cambió «${s.title || clave}» mientras editabas. Recarga para ver lo nuevo.`,
        { code: 'SITIO_WEB_EDITADA_POR_OTRO', details: { documento: clave } });
    if (version && fecha(fila.updated_at) !== fecha(version)) throw otro();

    let borrador = leerJson(fila.borrador_json) || {};
    const detalle = {};
    for (const c of cambios) {
        const nodo = esquemaJson.nodoDe(s, c.ruta);
        // Una foto del sitio (medio, bloque 3a) se sube y se aprueba: su valor lo escribe la publicación, nunca un PUT.
        const enMedio = esquemaJson.mediosDe(s).some(m => c.ruta === m.puntero || String(c.ruta).startsWith(`${m.puntero}/`));
        if (enMedio) throw err(400, 'Las fotos del sitio se cambian subiendo una foto y aprobándola, no escribiendo el campo.', { code: 'SITIO_WEB_CAMPO_DESCONOCIDO' });
        // Un campo es una hoja: texto, número, sí/no, (bloque 4) una LISTA de textos entera o (bloque 6) una LISTA DE
        // OBJETOS entera (las secciones de la privacidad). Nunca un objeto suelto ni una tupla.
        const esLista = !!nodo && nodo.esquema.type === 'array' && !nodo.esquema.prefixItems && nodo.esquema.items
            && (nodo.esquema.items.type === 'string' || nodo.esquema.items.type === 'object');
        if (!nodo || nodo.esquema.type === 'object' || (nodo.esquema.type === 'array' && !esLista)) {
            throw err(400, `«${clave}» no tiene un campo ${String(c.ruta).slice(0, 80)}.`, { code: 'SITIO_WEB_CAMPO_DESCONOCIDO' });
        }
        if (nodo.permiso === 'administrar' && !puedeAdministrar) {
            throw err(403, `«${nodo.esquema.title || c.ruta}» es un dato legal o de contacto: lo cambia quien tiene el permiso «Datos legales y de contacto del sitio».`,
                { code: 'SITIO_WEB_SOLO_ADMINISTRAR' });
        }
        const actual = esquemaJson.leer(borrador, c.ruta);
        if (!mismo(actual, c.antes)) throw otro();
        if (mismo(actual, c.despues)) continue;
        borrador = esquemaJson.escribir(borrador, c.ruta, c.despues);
        detalle[c.ruta] = [actual ?? null, c.despues];
    }
    if (!Object.keys(detalle).length) return { clave, updated_at: fecha(fila.updated_at), sin_cambios: true };

    const v = esquemaJson.validar(s, borrador, { modo: 'borrador' });
    if (v.errores.length) {
        const e = v.errores[0];
        const titulo = (esquemaJson.nodoDe(s, e.ruta) || { esquema: {} }).esquema.title || e.ruta;
        throw err(400, `«${titulo}»: ${e.mensaje}.`, { code: 'SITIO_WEB_VALOR_INVALIDO', details: { errores: v.errores.slice(0, 20) } });
    }
    const [r] = await q.query(
        'UPDATE sitio_documentos SET borrador_json = ?, faltantes_json = ?, esquema_sha = ?, actualizado_por = ? WHERE clave = ? AND updated_at = ?',
        [textoDoc(borrador), v.faltantes.length ? JSON.stringify(v.faltantes) : null, esq.sha, userId, clave, fila.updated_at]
    );
    if (!r.affectedRows) throw otro();
    await registrar(q, {
        entidad: 'documento', documento: clave, accion: 'editar',
        resumen: `Editó «${s.title || clave}»: ${Object.keys(detalle).map(p => (esquemaJson.nodoDe(s, p).esquema.title || p)).join(', ')}`.slice(0, 500),
        detalle, usuario_id: userId,
    });
    const [[nueva]] = await q.query('SELECT updated_at FROM sitio_documentos WHERE clave = ?', [clave]);
    return { clave, updated_at: fecha(nueva.updated_at) };
}

/** POST /documentos/:clave/descartar: el borrador vuelve a lo publicado. */
async function descartar(clave, { userId }) {
    const [[fila]] = await db.query('SELECT clave, publicado_json FROM sitio_documentos WHERE clave = ?', [clave]);
    if (!fila) throw err(404, `El texto «${clave}» no está en la Bóveda.`, { code: 'SITIO_WEB_DOCUMENTO_NO_EXISTE' });
    if (!fila.publicado_json) throw err(409, `«${clave}» nunca se publicó: no hay versión a la que volver.`, { code: 'SITIO_WEB_SIN_PUBLICADO' });
    await db.query('UPDATE sitio_documentos SET borrador_json = ?, faltantes_json = NULL, actualizado_por = ? WHERE clave = ?',
        [textoDoc(JSON.parse(fila.publicado_json)), userId, clave]);
    await registrar(null, { entidad: 'documento', documento: clave, accion: 'descartar', resumen: `Descartó los cambios sin publicar de «${clave}»`, usuario_id: userId });
    const [[nueva]] = await db.query('SELECT updated_at FROM sitio_documentos WHERE clave = ?', [clave]);
    return { clave, updated_at: fecha(nueva.updated_at) };
}

/* ──────────────────────── publicar ──────────────────────── */

/**
 * Suma a la foto completa cada documento importado (su ruta está en el manifiesto `base`): el borrador si cumple el
 * contrato entero, si no lo último publicado. `foto.documentos` = [{ clave, tipo: 'actual'|'mantiene', texto, hash,
 * publicado_hash, faltantes }].
 */
async function agregarAFoto(foto, base, q = db) {
    foto.documentos = [];
    let filas;
    try {
        [filas] = await q.query('SELECT * FROM sitio_documentos ORDER BY clave ASC');
    } catch (e) {
        if (sinTablas(e)) return foto;   // sin la mig 166: se publican solo las obras, como antes
        throw e;
    }
    if (!filas.length) return foto;
    const esq = await esquemaVigente(q);
    for (const f of filas) {
        const ruta = RUTA(f.clave);
        if (!hasOwn(base, ruta)) continue;   // todavía no es de la Bóveda (no se importó contra esta base)
        const s = esq && esq.documentos[f.clave];
        const borrador = leerJson(f.borrador_json);
        const v = s && borrador ? esquemaJson.validar(s, borrador) : null;
        const publicado = leerJson(f.publicado_json);
        let tipo; let texto; let faltantes = [];
        if (v && !v.errores.length) {
            tipo = 'actual';
            // Bloque 3a: cada foto del sitio (medio) con la aprobada vigente o lo publicado que sigue valiendo.
            texto = textoDoc(await medios().aplicarAFoto(foto, { clave: f.clave, esquema: s, obj: borrador, publicado, base }, q));
        } else if (f.publicado_json) {
            tipo = 'mantiene';
            // Lo publicado tal cual, salvo las fotos: una rechazada sale aunque el resto del documento espere.
            texto = s && publicado
                ? textoDoc(await medios().aplicarAFoto(foto, { clave: f.clave, esquema: s, obj: publicado, publicado, base }, q))
                : f.publicado_json;
            faltantes = v ? v.errores.map(e => e.ruta) : [];
            foto.avisos.push(s
                ? `«${s.title || f.clave}»: se mantiene el texto publicado (le falta completar ${faltantes.length} campo(s)).`
                : `«${f.clave}»: el sitio ya no lo declara; se mantiene el texto publicado.`);
        } else {
            foto.bloqueos.push(`«${f.clave}» no tiene una versión publicable.`);
            continue;
        }
        const bytes = Buffer.from(texto, 'utf8');
        foto.archivos.set(ruta, { sha: gitBlobSha(bytes), bytes, tipo: 'documento' });
        foto.documentos.push({ clave: f.clave, titulo: (s && s.title) || f.clave, tipo, texto, hash: sha256(texto), publicado_hash: f.publicado_hash || null, faltantes });
    }
    return foto;
}

/** Documentos que cambian contra el manifiesto `base` (y los que mantienen lo publicado). */
function clasificar(foto, base) {
    const cambiados = []; const mantienen = [];
    for (const d of foto.documentos || []) {
        if (d.tipo === 'mantiene') mantienen.push({ clave: d.clave, titulo: d.titulo, faltantes: d.faltantes });
        if (base[RUTA(d.clave)] !== foto.archivos.get(RUTA(d.clave)).sha) cambiados.push({ clave: d.clave, titulo: d.titulo });
    }
    return { cambiados, mantienen };
}

const hashesDe = (foto) => Object.fromEntries((foto.documentos || []).map(d => [d.clave, d.hash]));

/** Deja `publicado_*` de cada documento igual a lo que llevó el commit (`textos` = Map clave → texto ENVIADO). */
async function sincronizarPublicado(conn, { textos, pubId, userId, ahora }) {
    const publicados = [];
    for (const [clave, texto] of textos) {
        const hash = sha256(texto);
        const [[f]] = await conn.query('SELECT clave, publicado_hash FROM sitio_documentos WHERE clave = ?', [clave]);
        if (!f || f.publicado_hash === hash) continue;
        await conn.query('UPDATE sitio_documentos SET publicado_hash = ?, publicado_json = ?, publicado_at = ?, updated_at = updated_at WHERE clave = ?',
            [hash, texto, ahora, clave]);
        await registrar(conn, { entidad: 'documento', documento: clave, accion: 'publicar', resumen: `«${clave}» publicado en el sitio (pub #${pubId})`, usuario_id: userId });
        publicados.push(clave);
    }
    return publicados;
}

/**
 * Textos de los documentos que llevó un commit (conciliación): `hashes` = { clave: sha256 } guardado antes del PATCH.
 * Se reconocen por su sha256 en la fila (publicado o borrador) o, si no, leyendo el blob del repo.
 */
async function textosDelCommit(conn, gh, { manifiesto, hashes }) {
    const textos = new Map();
    for (const [clave, h] of Object.entries(hashes || {})) {
        const [[f]] = await conn.query('SELECT publicado_hash, publicado_json, borrador_json FROM sitio_documentos WHERE clave = ?', [clave]);
        if (f && f.publicado_hash === h && f.publicado_json) { textos.set(clave, f.publicado_json); continue; }
        if (f && f.borrador_json && sha256(f.borrador_json) === h) { textos.set(clave, f.borrador_json); continue; }
        const sha = manifiesto[RUTA(clave)];
        const texto = sha && gh ? (await gh.leerBlob(sha)).toString('utf8') : null;
        if (texto === null || sha256(texto) !== h) {
            throw err(502, 'No se pudo confirmar una publicación anterior que quedó a medias (falta un texto del sitio). Avisa a Mauricio.',
                { code: 'SITIO_WEB_CONCILIACION', seguro: true });
        }
        textos.set(clave, texto);
    }
    return textos;
}

/* ──────────────────────── importar ──────────────────────── */

/**
 * Lee de `fuente` (GitHub o ZIP, sitioWebPublicar) el contrato y los documentos que la Bóveda todavía no tiene.
 * No escribe nada: devuelve { contrato, textoContrato, nuevos: [{ clave, ruta, sha, texto, json }], ya, avisos }.
 * Un documento que no cumple su contrato → 409 SITIO_WEB_IMPORTACION_INVALIDA (no se importa ninguno).
 */
async function leerDelSitio(conn, fuente) {
    if (!fuente.rutas.has(cfg.RUTA_ESQUEMA_SITIO)) {
        throw err(409, 'El sitio todavía no tiene textos editables (falta src/esquemas/sitio.schema.json).', { code: 'SITIO_WEB_IMPORTACION_INVALIDA', seguro: true });
    }
    const textoContrato = (await fuente.leer(cfg.RUTA_ESQUEMA_SITIO)).toString('utf8').replace(/\r\n/g, '\n');
    const contrato = leerJson(textoContrato);
    const documentos = compilarContrato(contrato);
    const [ya] = await conn.query('SELECT clave FROM sitio_documentos');
    const tengo = new Set(ya.map(x => x.clave));
    const nuevos = []; const problemas = []; const avisos = [];
    for (const [clave, s] of Object.entries(documentos)) {
        if (tengo.has(clave)) continue;
        const ruta = RUTA(clave);
        if (!fuente.rutas.has(ruta)) { avisos.push(`El sitio declara «${clave}» pero no tiene ${ruta}: no se importó.`); continue; }
        const texto = (await fuente.leer(ruta)).toString('utf8').replace(/\r\n/g, '\n');
        const json = leerJson(texto);
        if (json === null) { problemas.push(`${ruta}: JSON roto`); continue; }
        const v = esquemaJson.validar(s, json);
        if (v.errores.length) { problemas.push(`${ruta}: ${v.errores.slice(0, 3).map(e => `${e.ruta || '(raíz)'} ${e.mensaje}`).join(', ')}`); continue; }
        nuevos.push({ clave, ruta, sha: fuente.rutas.get(ruta), texto, json, titulo: s.title || clave });
    }
    if (problemas.length) {
        throw err(409, `No se importó ningún texto: ${problemas.slice(0, 5).join('; ')}.`, { code: 'SITIO_WEB_IMPORTACION_INVALIDA', details: { problemas }, seguro: true });
    }
    return { contrato, textoContrato, nuevos, ya: ya.length, avisos };
}

/** Guarda lo leído (dentro de la transacción del llamador): el contrato si es nuevo y una fila por documento nuevo. */
async function guardarImportados(conn, { lectura, origen, commit, userId, ahora }) {
    const shaContrato = sha256(lectura.textoContrato);
    const [[ultimo]] = await conn.query('SELECT sha FROM sitio_web_esquema ORDER BY id DESC LIMIT 1');
    if (!ultimo || ultimo.sha !== shaContrato) {
        await conn.query('INSERT INTO sitio_web_esquema (version, sha, esquema_json, commit_sha, origen, usuario_id) VALUES (?, ?, ?, ?, ?, ?)',
            [lectura.contrato.version, shaContrato, lectura.textoContrato, commit || null, origen, userId]);
    }
    for (const d of lectura.nuevos) {
        await conn.query(
            `INSERT INTO sitio_documentos (clave, borrador_json, faltantes_json, esquema_sha, publicado_hash, publicado_json, publicado_at, actualizado_por)
             VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`,
            [d.clave, textoDoc(d.json), shaContrato, sha256(d.texto), d.texto, ahora, userId]
        );
        await registrar(conn, { entidad: 'documento', documento: d.clave, accion: 'importar', resumen: `«${d.titulo}» importado desde el sitio`, usuario_id: userId });
    }
}

/**
 * Resincronizar (tras un cambio a mano en el repo): cada documento importado queda con lo que el repo tiene como
 * «publicado» (el borrador no se toca: si difiere, se ve como cambio por publicar) y su ruta sigue en la base. El
 * contrato se vuelve a leer. Devuelve { manifiesto: {ruta: sha}, actualizados, avisos }.
 */
async function resincronizar(conn, fuente, { userId, ahora }) {
    const avisos = []; const actualizados = []; const manifiesto = {};
    if (fuente.rutas.has(cfg.RUTA_ESQUEMA_SITIO)) {
        const textoContrato = (await fuente.leer(cfg.RUTA_ESQUEMA_SITIO)).toString('utf8').replace(/\r\n/g, '\n');
        const contrato = leerJson(textoContrato);
        compilarContrato(contrato);
        await guardarImportados(conn, { lectura: { contrato, textoContrato, nuevos: [] }, origen: 'resincronizacion', commit: fuente.commit, userId, ahora });
    }
    const [filas] = await conn.query('SELECT clave, borrador_json, publicado_hash, publicado_json FROM sitio_documentos ORDER BY clave ASC');
    for (const f of filas) {
        const ruta = RUTA(f.clave);
        if (!fuente.rutas.has(ruta)) { avisos.push(`El sitio ya no tiene ${ruta}: «${f.clave}» no se publicará hasta que vuelva.`); continue; }
        manifiesto[ruta] = fuente.rutas.get(ruta);
        const texto = (await fuente.leer(ruta)).toString('utf8').replace(/\r\n/g, '\n');
        const h = sha256(texto);
        if (f.publicado_hash === h) continue;
        // Sin cambios pendientes en la Bóveda (borrador = lo publicado), el borrador también toma lo del repo: así la
        // próxima publicación no pisa el cambio a mano. Con cambios pendientes, el borrador manda (se avisa).
        const previo = leerJson(f.publicado_json);
        const repo = leerJson(texto);
        const adoptar = repo && previo && textoDoc(leerJson(f.borrador_json)) === textoDoc(previo);
        if (adoptar) {
            await conn.query('UPDATE sitio_documentos SET publicado_hash = ?, publicado_json = ?, publicado_at = ?, borrador_json = ?, faltantes_json = NULL WHERE clave = ?',
                [h, texto, ahora, textoDoc(repo), f.clave]);
        } else {
            await conn.query('UPDATE sitio_documentos SET publicado_hash = ?, publicado_json = ?, publicado_at = ?, updated_at = updated_at WHERE clave = ?',
                [h, texto, ahora, f.clave]);
            avisos.push(`«${f.clave}» se cambió a mano en el sitio y además tiene cambios sin publicar en la Bóveda: la próxima publicación lleva lo de la Bóveda.`);
        }
        await registrar(conn, { entidad: 'documento', documento: f.clave, accion: 'resincronizar',
            resumen: `Resincronizar: el sitio tiene otra versión de «${f.clave}»; queda como la publicada${adoptar ? ' y como borrador' : ''}`, usuario_id: userId });
        actualizados.push(f.clave);
    }
    return { manifiesto, actualizados, avisos };
}

module.exports = {
    listar: conTablas(listar), guardar: conTablas(guardar), descartar: conTablas(descartar), esquemaVigente, compilarContrato,
    agregarAFoto, clasificar, hashesDe, sincronizarPublicado, textosDelCommit,
    leerDelSitio, guardarImportados, resincronizar,
    _h: { RUTA, textoDoc, sha256 },
};
