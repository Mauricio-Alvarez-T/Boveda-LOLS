/**
 * Sitio web, Etapa B — documentos del sitio (mig 166): textos de lols.cl en src/content/sitio/<clave>.json, con el
 * contrato src/esquemas/sitio.schema.json. BD y GitHub en memoria (tests/helpers/sitioWebFalsos.js), sin red.
 *
 *   · el estado de prod el 02-12-2026: base = importación de las 27 obras, sin documentos. Los textos que el sitio
 *     ya tiene NO son de la Bóveda hasta importarlos (publicar no los toca ni choca con ellos);
 *   · importar textos (también después de publicar), publicar sin cambios, editar con 409/403/400, publicar solo el
 *     texto (un commit «sitio: publicar textos»), borrador a medias → se mantiene lo publicado;
 *   · repo tocado a mano → REPO_MODIFICADO → Resincronizar los deja al día y en la base;
 *   · importar más obras después de importar textos no confunde la base; contrato de otra versión → 409.
 */
jest.mock('../src/config/db', () => require('./helpers/sitioWebFalsos').crearBd({ idInicial: 970000 }));
jest.mock('../src/middleware/logger', () => ({
    logManualActivity: jest.fn().mockResolvedValue(undefined),
    activityLogger: (req, res, next) => next(),
    requestLogger: (req, res, next) => next(),
    resolveEntidad: jest.fn(),
}));

const fs = require('fs');
const os = require('os');
const path = require('path');
const JSZip = require('jszip');
const db = require('../src/config/db');
const { crearGithub } = require('./helpers/sitioWebFalsos');
const sitio = require('../src/services/sitioWeb.service');
const pub = require('../src/services/sitioWebPublicar.service');
const docs = require('../src/services/sitioWebDocumentos.service');
const guarda = require('../src/services/sitioWebGuarda');

const TOKEN = 'github_pat_PRUEBA_documentos_1234567890';
const REPO = 'Mauricio-Alvarez-T/lols-cl-prueba';
const ENV = { SITIO_WEB_MODO: 'publicar', GITHUB_TOKEN_SITIO: TOKEN, GITHUB_REPO_SITIO: REPO, GITHUB_BRANCH_SITIO: 'main', SITIO_WEB_URL: 'https://nuevo.lols.cl' };
const UPLOADS = sitio._h.UPLOADS_DIR;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sitio-web-documentos-'));

const FIX = path.join(__dirname, 'fixtures/sitio-web');
const OBRAS = Object.fromEntries(fs.readdirSync(path.join(FIX, 'obras')).filter(f => f.endsWith('.json'))
    .map(f => [f.replace(/\.json$/, ''), fs.readFileSync(path.join(FIX, 'obras', f), 'utf8').replace(/\r\n/g, '\n')]));
const CONTRATO = fs.readFileSync(path.join(FIX, 'sitio.schema.json'), 'utf8').replace(/\r\n/g, '\n');
const DOC = (clave) => fs.readFileSync(path.join(FIX, 'sitio', `${clave}.json`), 'utf8').replace(/\r\n/g, '\n');
const jpg = (slug) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`foto de ${slug}`)]);

function repoDeHoy() {
    const a = { 'src/pages/index.astro': '<Base />', 'src/content/sitio/.gitkeep': '' };
    for (const [slug, texto] of Object.entries(OBRAS)) {
        a[`src/content/obras/${slug}.json`] = texto;
        for (const f of JSON.parse(texto).fotos) a[`public${f.src}`] = jpg(slug);
    }
    a['src/esquemas/sitio.schema.json'] = CONTRATO;
    a['src/content/sitio/empresa.json'] = DOC('empresa');
    a['src/content/sitio/inicio.json'] = DOC('inicio');
    return a;
}
const nuevoGithub = (archivos = repoDeHoy()) => crearGithub({ repo: REPO, token: TOKEN, archivos });
const op = (gh, extra = {}) => ({ env: ENV, fetchImpl: gh.fetch, esperar: jest.fn().mockResolvedValue(undefined), ...extra });
const doc = (clave) => db.tablas.sitio_documentos.find(d => d.clave === clave);
const enRepo = (gh, ruta) => { const b = gh.archivos().get(ruta); return b ? b.toString('utf8') : undefined; };
const ADMIN = { userId: 5, puedeAdministrar: true };
const EDITOR = { userId: 5, puedeAdministrar: false };

function limpiarUploads() {
    let nombres = [];
    try { nombres = fs.readdirSync(path.join(UPLOADS, 'sitio-web')); } catch { return; }
    for (const n of nombres) if (/^970\d{3}$/.test(n)) fs.rmSync(path.join(UPLOADS, 'sitio-web', n), { recursive: true, force: true });
}

/** Prod el 02-12-2026: las 27 obras importadas (base #1), sin documentos. */
async function prodDeHoy(gh = nuevoGithub()) {
    await pub.importar({ userId: 5, ...op(gh) });
    return gh;
}

beforeEach(() => { db.reiniciar(); limpiarUploads(); jest.clearAllMocks(); });
afterAll(() => { limpiarUploads(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('guarda de rutas', () => {
    test('los documentos se escriben pero nunca se borran; el contrato no es de la Bóveda', () => {
        expect(guarda.rutaPermitida('src/content/sitio/empresa.json')).toBe(true);
        expect(guarda.rutaPermitida('src/content/sitio/empresa.json', { accion: 'borrar' })).toBe(false);
        for (const r of ['src/esquemas/sitio.schema.json', 'src/content/sitio/.gitkeep', 'src/content/sitio/a/b.json', 'src/content/sitio/Empresa.json',
            'src/content/sitio/../../.github/x.json', `src/content/sitio/${'a'.repeat(41)}.json`]) {
            expect(guarda.rutaPermitida(r)).toBe(false);
        }
    });
});

describe('antes de importar los textos (prod de hoy + B0 en el sitio)', () => {
    test('publicar no toca los textos del sitio ni choca con ellos', async () => {
        const gh = await prodDeHoy();
        const r = await pub.publicar({ userId: 5, ...op(gh) });
        expect(r.estado).toBe('sin_cambios');
        expect(r.documentos_incluidos).toBe(0);
        expect(gh.cuenta('POST', /\/git\/commits$/)).toBe(0);
    });

    test('importar textos sin una base de obras → 409', async () => {
        const gh = nuevoGithub();
        await expect(pub.importarTextos({ userId: 5, ...op(gh) })).rejects.toMatchObject({ code: 'SITIO_WEB_SIN_BASE' });
    });
});

describe('importar textos', () => {
    test('los dos documentos y el contrato pasan a la Bóveda; la base suma sus rutas; publicar → sin cambios', async () => {
        const gh = await prodDeHoy();
        const r = await pub.importarTextos({ userId: 5, ...op(gh) });
        expect(r.importados).toEqual(['empresa', 'inicio']);
        expect(JSON.parse(doc('empresa').borrador_json)).toEqual(JSON.parse(DOC('empresa')));
        expect(doc('empresa').publicado_json).toBe(DOC('empresa'));
        expect(db.tablas.sitio_web_esquema).toHaveLength(1);
        const base = await pub._interno.ultimaOk();
        expect(base.manifiesto['src/content/sitio/empresa.json']).toBeDefined();
        expect(Object.keys(base.obras)).toHaveLength(Object.keys(OBRAS).length);

        const otra = await pub.importarTextos({ userId: 5, ...op(gh) });
        expect(otra).toMatchObject({ importados: [], ya_estaban: 2, publicacion_id: null });

        const p = await pub.publicar({ userId: 5, ...op(gh) });
        expect(p.estado).toBe('sin_cambios');
        expect(p.documentos_incluidos).toBe(2);
        expect(gh.cuenta('POST', /\/git\/commits$/)).toBe(0);
    });

    test('bloque 2: con servicios, comun y paginas en el sitio se importan los cinco; los pendientes (vacíos) no son faltantes', async () => {
        const gh = await prodDeHoy();
        gh.empujar(Object.fromEntries(['servicios', 'comun', 'paginas'].map(c => [`src/content/sitio/${c}.json`, DOC(c)])));
        const r = await pub.importarTextos({ userId: 5, ...op(gh) });
        expect([...r.importados].sort()).toEqual(['comun', 'empresa', 'inicio', 'paginas', 'servicios']);
        const vista = (await docs.listar()).documentos.find(d => d.clave === 'servicios');
        expect(vista).toMatchObject({ faltantes: [], cambiado: false });
        expect((await pub.publicar({ userId: 5, ...op(gh) })).estado).toBe('sin_cambios');
        // Completar un pendiente → un commit solo con ese texto.
        await docs.guardar(null, { clave: 'servicios', cambios: [{ ruta: '/electricidad/problema', antes: '', despues: 'Energía segura para su obra' }] }, EDITOR);
        const p = await pub.publicar({ userId: 5, ...op(gh) });
        expect(p.estado).toBe('ok');
        expect(p.archivos).toEqual({ escribir: 1, borrar: 0 });
        expect(JSON.parse(enRepo(gh, 'src/content/sitio/servicios.json')).electricidad.problema).toBe('Energía segura para su obra');
    });

    test('bloque 4: equipamiento — una lista entera o un ítem por su índice; nunca una tupla ni una lista vacía', async () => {
        const gh = await prodDeHoy();
        gh.empujar({ 'src/content/sitio/equipamiento.json': DOC('equipamiento') });
        expect((await pub.importarTextos({ userId: 5, ...op(gh) })).importados).toContain('equipamiento');
        const antes = JSON.parse(DOC('equipamiento')).categorias.vehiculos.items;
        await docs.guardar(null, { clave: 'equipamiento', cambios: [{ ruta: '/categorias/vehiculos/items', antes, despues: [...antes, 'Grúa móvil'] }] }, EDITOR);
        await docs.guardar(null, { clave: 'equipamiento', cambios: [{ ruta: '/categorias/vehiculos/items/0', antes: antes[0], despues: 'Camión pluma' }] }, EDITOR);
        await expect(docs.guardar(null, { clave: 'equipamiento', cambios: [{ ruta: '/categorias/vehiculos/items', antes: ['Camión pluma', ...antes.slice(1), 'Grúa móvil'], despues: [] }] }, EDITOR))
            .rejects.toMatchObject({ code: 'SITIO_WEB_VALOR_INVALIDO' });
        await expect(docs.guardar(null, { clave: 'equipamiento', cambios: [{ ruta: '/categorias/andamios/tipos', antes: null, despues: [] }] }, EDITOR))
            .rejects.toMatchObject({ code: 'SITIO_WEB_CAMPO_DESCONOCIDO' });
        const p = await pub.publicar({ userId: 5, ...op(gh) });
        expect(p.estado).toBe('ok');
        expect(JSON.parse(enRepo(gh, 'src/content/sitio/equipamiento.json')).categorias.vehiculos.items).toEqual(['Camión pluma', ...antes.slice(1), 'Grúa móvil']);
    });

    test('bloque 6: privacidad — solo administrar; las secciones (lista de objetos) se escriben enteras o un campo de una', async () => {
        const gh = await prodDeHoy();
        gh.empujar({ 'src/content/sitio/privacidad.json': DOC('privacidad') });
        expect((await pub.importarTextos({ userId: 5, ...op(gh) })).importados).toContain('privacidad');
        const antes = JSON.parse(DOC('privacidad')).secciones;
        const nueva = [...antes, { titulo: 'Seguridad', parrafos: ['{empresa} protege sus datos.'] }];
        await expect(docs.guardar(null, { clave: 'privacidad', cambios: [{ ruta: '/secciones', antes, despues: nueva }] }, EDITOR))
            .rejects.toMatchObject({ code: 'SITIO_WEB_SOLO_ADMINISTRAR' });
        await expect(docs.guardar(null, { clave: 'privacidad', cambios: [{ ruta: '/secciones/0/titulo', antes: antes[0].titulo, despues: 'Otro' }] }, EDITOR))
            .rejects.toMatchObject({ code: 'SITIO_WEB_SOLO_ADMINISTRAR' });
        await docs.guardar(null, { clave: 'privacidad', cambios: [{ ruta: '/secciones', antes, despues: nueva }] }, ADMIN);
        await docs.guardar(null, { clave: 'privacidad', cambios: [{ ruta: '/secciones/0/titulo', antes: antes[0].titulo, despues: 'Responsable' }] }, ADMIN);
        // Solo {empresa} entre llaves; un párrafo con salto de línea tampoco; una sección sin párrafos tampoco.
        const ahora = () => JSON.parse(doc('privacidad').borrador_json).secciones;
        for (const mala of [{ titulo: 'X', parrafos: ['{rut} es el RUT.'] }, { titulo: 'X', parrafos: ['a\nb'] }, { titulo: 'X', parrafos: [] }, { titulo: 'X', parrafos: ['a'], extra: 1 }]) {
            await expect(docs.guardar(null, { clave: 'privacidad', cambios: [{ ruta: '/secciones', antes: ahora(), despues: [...ahora(), mala] }] }, ADMIN))
                .rejects.toMatchObject({ code: 'SITIO_WEB_VALOR_INVALIDO' });
        }
        await docs.guardar(null, { clave: 'privacidad', cambios: [{ ruta: '/revisada', antes: false, despues: true }] }, ADMIN);
        expect((await pub.publicar({ userId: 5, ...op(gh) })).estado).toBe('ok');
        const publicado = JSON.parse(enRepo(gh, 'src/content/sitio/privacidad.json'));
        expect(publicado.revisada).toBe(true);
        expect(publicado.secciones.map(x => x.titulo)).toEqual(['Responsable', ...antes.slice(1).map(x => x.titulo), 'Seguridad']);
    });

    test('se puede importar después de una publicación real (a diferencia de las obras)', async () => {
        const gh = await prodDeHoy();
        db.tablas.sitio_obras.find(o => o.slug === 'maipu-40').titular = 'Locales y oficinas';
        expect((await pub.publicar({ userId: 5, ...op(gh) })).estado).toBe('ok');
        expect((await pub.importarTextos({ userId: 5, ...op(gh) })).importados).toEqual(['empresa', 'inicio']);
    });

    test('un documento que no cumple su contrato → no se importa ninguno', async () => {
        const gh = await prodDeHoy();
        gh.empujar({ 'src/content/sitio/inicio.json': DOC('inicio').replace('"valor": 70', '"valor": "70"') });
        await expect(pub.importarTextos({ userId: 5, ...op(gh) })).rejects.toMatchObject({ code: 'SITIO_WEB_IMPORTACION_INVALIDA' });
        expect(db.tablas.sitio_documentos).toHaveLength(0);
    });

    test('un contrato de otra versión → 409 SITIO_WEB_ESQUEMA_NO_SOPORTADO', async () => {
        const gh = await prodDeHoy();
        gh.empujar({ 'src/esquemas/sitio.schema.json': CONTRATO.replace('"version": 1', '"version": 2') });
        await expect(pub.importarTextos({ userId: 5, ...op(gh) })).rejects.toMatchObject({ code: 'SITIO_WEB_ESQUEMA_NO_SOPORTADO' });
    });

    test('simulación: desde un ZIP con solo los textos, sin una llamada a GitHub', async () => {
        const gh = nuevoGithub();
        const zipObras = path.join(TMP, 'obras.zip');
        const z1 = new JSZip();
        for (const [r, c] of Object.entries(repoDeHoy())) z1.file(`lols.cl-main/${r}`, c);
        fs.writeFileSync(zipObras, await z1.generateAsync({ type: 'nodebuffer' }));
        const prohibido = jest.fn(() => { throw new Error('sin red'); });
        await pub.importar({ userId: 5, archivo: { path: zipObras }, env: {}, fetchImpl: prohibido });
        const zipTextos = path.join(TMP, 'textos.zip');
        const z2 = new JSZip();
        for (const r of ['src/esquemas/sitio.schema.json', 'src/content/sitio/empresa.json', 'src/content/sitio/inicio.json']) z2.file(`lols.cl-main/${r}`, repoDeHoy()[r]);
        fs.writeFileSync(zipTextos, await z2.generateAsync({ type: 'nodebuffer' }));
        const r = await pub.importarTextos({ userId: 5, archivo: { path: zipTextos }, env: {}, fetchImpl: prohibido });
        expect(r.importados).toEqual(['empresa', 'inicio']);
        expect(prohibido).not.toHaveBeenCalled();
        expect(gh.llamadas).toHaveLength(0);
    });

    test('importar más obras después de los textos no confunde la base', async () => {
        const gh = nuevoGithub();
        const sinUna = repoDeHoy();
        const texto = sinUna['src/content/obras/maipu-40.json'];
        delete sinUna['src/content/obras/maipu-40.json'];
        const gh2 = crearGithub({ repo: REPO, token: TOKEN, archivos: sinUna });
        await pub.importar({ userId: 5, ...op(gh2) });
        await pub.importarTextos({ userId: 5, ...op(gh2) });
        gh2.empujar({ 'src/content/obras/maipu-40.json': texto });
        const r = await pub.importar({ userId: 5, ...op(gh2) });
        expect(r.importadas.map(x => x.slug)).toEqual(['maipu-40']);
        const base = await pub._interno.ultimaOk();
        expect(base.manifiesto['src/content/sitio/inicio.json']).toBeDefined();
        expect((await pub.publicar({ userId: 5, ...op(gh2) })).estado).toBe('sin_cambios');
        expect(gh.llamadas).toHaveLength(0);
    });
});

describe('editar y publicar', () => {
    async function listo() {
        const gh = await prodDeHoy();
        await pub.importarTextos({ userId: 5, ...op(gh) });
        return gh;
    }
    const version = (clave) => doc(clave).updated_at;

    test('cambiar el lema → un commit solo con empresa.json, «sitio: publicar textos»', async () => {
        const gh = await listo();
        const r = await docs.guardar(null, { clave: 'empresa', updated_at: version('empresa'),
            cambios: [{ ruta: '/lema', antes: 'Sus proyectos en las mejores manos', despues: 'Construimos con usted' }] }, EDITOR);
        expect(r.sin_cambios).toBeUndefined();
        const vista = (await docs.listar()).documentos.find(d => d.clave === 'empresa');
        expect(vista).toMatchObject({ cambiado: true, faltantes: [] });

        const p = await pub.publicar({ userId: 5, ...op(gh) });
        expect(p.estado).toBe('ok');
        expect(p.cambios.documentos.cambiados.map(d => d.clave)).toEqual(['empresa']);
        expect(p.archivos).toEqual({ escribir: 1, borrar: 0 });
        expect(gh.commit(p.commit_sha).message).toBe(`sitio: publicar textos (pub #${p.id})`);
        expect(JSON.parse(enRepo(gh, 'src/content/sitio/empresa.json')).lema).toBe('Construimos con usted');
        expect(enRepo(gh, 'src/content/sitio/empresa.json')).toBe(doc('empresa').publicado_json);
        expect(enRepo(gh, 'src/content/sitio/inicio.json')).toBe(DOC('inicio'));
        expect((await docs.listar()).documentos.find(d => d.clave === 'empresa').cambiado).toBe(false);
        expect(db.tablas.sitio_web_historial.some(h => h.entidad === 'documento' && h.documento === 'empresa' && h.accion === 'publicar')).toBe(true);
    });

    test('una cifra y una línea del manifiesto (punteros dentro de tuplas)', async () => {
        const gh = await listo();
        await docs.guardar(null, { clave: 'inicio', updated_at: version('inicio'), cambios: [
            { ruta: '/cifras/1/valor', antes: 70, despues: 80 },
            { ruta: '/manifiesto/2/texto', antes: 'Con 200 trabajadores y equipos propios.', despues: 'Con 220 trabajadores y equipos propios.' },
        ] }, EDITOR);
        expect((await pub.publicar({ userId: 5, ...op(gh) })).estado).toBe('ok');
        const enSitio = JSON.parse(enRepo(gh, 'src/content/sitio/inicio.json'));
        expect(enSitio.cifras[1].valor).toBe(80);
        expect(enSitio.manifiesto[2].texto).toBe('Con 220 trabajadores y equipos propios.');
    });

    test('409 si otra persona cambió el campo (antes distinto) o el documento (updated_at viejo)', async () => {
        await listo();
        const v = version('empresa');
        await expect(docs.guardar(null, { clave: 'empresa', cambios: [{ ruta: '/horario', antes: 'otro', despues: 'x' }] }, EDITOR))
            .rejects.toMatchObject({ code: 'SITIO_WEB_EDITADA_POR_OTRO' });
        await docs.guardar(null, { clave: 'empresa', updated_at: v, cambios: [{ ruta: '/horario', antes: 'Lunes a viernes, de 9:00 a 17:00', despues: 'Lunes a viernes, de 8:30 a 17:30' }] }, EDITOR);
        await new Promise(r => setTimeout(r, 2));
        await expect(docs.guardar(null, { clave: 'empresa', updated_at: v, cambios: [{ ruta: '/mutual', antes: 'Mutual de Seguridad CChC', despues: 'ACHS' }] }, EDITOR))
            .rejects.toMatchObject({ code: 'SITIO_WEB_EDITADA_POR_OTRO' });
    });

    test('datos legales y de contacto: 403 sin sitio_web.administrar, OK con él', async () => {
        await listo();
        const cambio = { clave: 'empresa', cambios: [{ ruta: '/telefono', antes: '+56 9 3951 6639', despues: '+56 9 1111 2222' }] };
        await expect(docs.guardar(null, cambio, EDITOR)).rejects.toMatchObject({ code: 'SITIO_WEB_SOLO_ADMINISTRAR', statusCode: 403 });
        await expect(docs.guardar(null, cambio, ADMIN)).resolves.toMatchObject({ clave: 'empresa' });
    });

    test('400: campo que el contrato no declara, valor inválido, objeto entero', async () => {
        await listo();
        await expect(docs.guardar(null, { clave: 'empresa', cambios: [{ ruta: '/inventado', antes: null, despues: 'x' }] }, ADMIN))
            .rejects.toMatchObject({ code: 'SITIO_WEB_CAMPO_DESCONOCIDO' });
        await expect(docs.guardar(null, { clave: 'inicio', cambios: [{ ruta: '/titulos', antes: null, despues: {} }] }, ADMIN))
            .rejects.toMatchObject({ code: 'SITIO_WEB_CAMPO_DESCONOCIDO' });
        await expect(docs.guardar(null, { clave: 'empresa', cambios: [{ ruta: '/rut', antes: '77.085.560-8', despues: '77085560-8' }] }, ADMIN))
            .rejects.toMatchObject({ code: 'SITIO_WEB_VALOR_INVALIDO' });
        await expect(docs.guardar(null, { clave: 'empresa', cambios: [{ ruta: '/lema', antes: 'Sus proyectos en las mejores manos', despues: 'dos\nlíneas' }] }, ADMIN))
            .rejects.toMatchObject({ code: 'SITIO_WEB_VALOR_INVALIDO' });
        await expect(docs.guardar(null, { clave: 'nada', cambios: [{ ruta: '/x', antes: null, despues: 'x' }] }, ADMIN))
            .rejects.toMatchObject({ code: 'SITIO_WEB_DOCUMENTO_NO_EXISTE' });
    });

    test('borrador a medias (lema vacío) → se publica lo de antes y queda el aviso; descartar vuelve a lo publicado', async () => {
        const gh = await listo();
        await docs.guardar(null, { clave: 'empresa', cambios: [{ ruta: '/lema', antes: 'Sus proyectos en las mejores manos', despues: '' }] }, EDITOR);
        expect((await docs.listar()).documentos.find(d => d.clave === 'empresa').faltantes).toEqual(['/lema']);
        const p = await pub.publicar({ userId: 5, ...op(gh) });
        expect(p.estado).toBe('sin_cambios');
        expect(p.cambios.documentos.mantienen.map(d => d.clave)).toEqual(['empresa']);
        expect(p.avisos.some(a => a.includes('se mantiene el texto publicado'))).toBe(true);
        await docs.descartar('empresa', { userId: 5 });
        expect(JSON.parse(doc('empresa').borrador_json).lema).toBe('Sus proyectos en las mejores manos');
    });

    test('simulación: el ZIP trae el texto cambiado', async () => {
        const gh = await listo();
        await docs.guardar(null, { clave: 'empresa', cambios: [{ ruta: '/horario', antes: 'Lunes a viernes, de 9:00 a 17:00', despues: 'Lunes a sábado, de 9:00 a 13:00' }] }, EDITOR);
        const p = await pub.publicar({ userId: 5, env: {}, fetchImpl: jest.fn() });
        expect(p.estado).toBe('simulada');
        const zip = await JSZip.loadAsync(fs.readFileSync(path.join(pub._interno.DIR_PAQUETES, `${p.id}.zip`)));
        expect(JSON.parse(await zip.file('src/content/sitio/empresa.json').async('string')).horario).toBe('Lunes a sábado, de 9:00 a 13:00');
        expect(gh.cuenta('POST', /\/git\/commits$/)).toBe(0);
    });
});

describe('cambios a mano en el repo', () => {
    test('texto cambiado a mano → REPO_MODIFICADO; Resincronizar lo deja como publicado y en la base', async () => {
        const gh = await prodDeHoy();
        await pub.importarTextos({ userId: 5, ...op(gh) });
        const aMano = DOC('empresa').replace('lols@lols.cl', 'contacto@lols.cl');
        gh.empujar({ 'src/content/sitio/empresa.json': aMano });
        await docs.guardar(null, { clave: 'inicio', cambios: [{ ruta: '/ubicacion', antes: 'Santiago, Chile', despues: 'Santiago' }] }, EDITOR);
        const p = await pub.publicar({ userId: 5, ...op(gh) });
        expect(p).toMatchObject({ estado: 'error', error_codigo: 'SITIO_WEB_REPO_MODIFICADO' });

        const r = await pub.resincronizar({ userId: 5, ...op(gh) });
        expect(r.textos_actualizados).toEqual(['empresa']);
        expect(doc('empresa').publicado_json).toBe(aMano);
        // Empresa no tenía cambios pendientes: el borrador toma lo del repo (el cambio a mano se respeta).
        expect(JSON.parse(doc('empresa').borrador_json).correo).toBe('contacto@lols.cl');
        const base = await pub._interno.ultimaOk();
        expect(base.manifiesto['src/content/sitio/empresa.json']).toBeDefined();
        const p2 = await pub.publicar({ userId: 5, ...op(gh) });
        expect(p2.estado).toBe('ok');
        expect(p2.cambios.documentos.cambiados.map(d => d.clave)).toEqual(['inicio']);
        expect(JSON.parse(enRepo(gh, 'src/content/sitio/inicio.json')).ubicacion).toBe('Santiago');
        expect(enRepo(gh, 'src/content/sitio/empresa.json')).toBe(aMano);
    });

    test('cambio a mano + cambios pendientes en la Bóveda → manda la Bóveda, con aviso', async () => {
        const gh = await prodDeHoy();
        await pub.importarTextos({ userId: 5, ...op(gh) });
        gh.empujar({ 'src/content/sitio/empresa.json': DOC('empresa').replace('lols@lols.cl', 'contacto@lols.cl') });
        await docs.guardar(null, { clave: 'empresa', cambios: [{ ruta: '/horario', antes: 'Lunes a viernes, de 9:00 a 17:00', despues: 'Lunes a viernes, de 8:00 a 17:00' }] }, EDITOR);
        const r = await pub.resincronizar({ userId: 5, ...op(gh) });
        expect(r.avisos.some(a => a.includes('lleva lo de la Bóveda'))).toBe(true);
        expect((await pub.publicar({ userId: 5, ...op(gh) })).estado).toBe('ok');
        const enSitio = JSON.parse(enRepo(gh, 'src/content/sitio/empresa.json'));
        expect(enSitio).toMatchObject({ correo: 'lols@lols.cl', horario: 'Lunes a viernes, de 8:00 a 17:00' });
    });
});

describe('rutas y permisos', () => {
    const request = require('supertest');
    const jwt = require('jsonwebtoken');
    const app = require('../index');
    const SECRET = process.env.JWT_SECRET || 'secret';
    const token = (p) => jwt.sign({ id: 5, email: 'ana@lols.cl', rol_id: 2, rv: 1, p }, SECRET);
    const con = (p) => ({ Authorization: `Bearer ${token(p)}` });
    const EDITA = ['sitio_web.editar'];

    async function listo() {
        const gh = await prodDeHoy();
        await pub.importarTextos({ userId: 5, ...op(gh) });
    }

    test('GET /documentos con «ver»; sin permiso del módulo → 403', async () => {
        await listo();
        const r = await request(app).get('/api/sitio-web/documentos').set(con(['sitio_web.ver']));
        expect(r.status).toBe(200);
        expect(r.body.data.documentos.map(d => d.clave)).toEqual(['empresa', 'inicio']);
        expect(r.body.data.esquema.documentos.empresa.properties.rut['x-permiso']).toBe('administrar');
        expect((await request(app).get('/api/sitio-web/documentos').set(con(['asistencia.ver']))).status).toBe(403);
    });

    test('PUT /documentos/:clave: editar guarda; un campo de administración pide su permiso', async () => {
        await listo();
        const lema = { cambios: [{ ruta: '/lema', antes: 'Sus proyectos en las mejores manos', despues: 'Sus obras en buenas manos' }] };
        expect((await request(app).put('/api/sitio-web/documentos/empresa').set(con(['sitio_web.ver'])).send(lema)).status).toBe(403);
        const ok = await request(app).put('/api/sitio-web/documentos/empresa').set(con(EDITA)).send(lema);
        expect(ok.status).toBe(200);
        expect(ok.body.data.updated_at).toEqual(expect.any(String));
        const rut = { cambios: [{ ruta: '/rut', antes: '77.085.560-8', despues: '76.000.000-1' }] };
        expect((await request(app).put('/api/sitio-web/documentos/empresa').set(con(EDITA)).send(rut)).status).toBe(403);
        expect((await request(app).put('/api/sitio-web/documentos/empresa').set(con([...EDITA, 'sitio_web.administrar'])).send(rut)).status).toBe(200);
    });

    test('cuerpos inválidos → 400; clave rara → 404', async () => {
        await listo();
        const put = (clave, body) => request(app).put(`/api/sitio-web/documentos/${clave}`).set(con(EDITA)).send(body);
        expect((await put('empresa', {})).status).toBe(400);
        expect((await put('empresa', { cambios: [] })).status).toBe(400);
        expect((await put('empresa', { cambios: [{ ruta: 'lema', antes: null, despues: 'x' }] })).status).toBe(400);
        expect((await put('empresa', { cambios: [{ ruta: '/lema', antes: null, despues: { a: 1 } }] })).status).toBe(400);
        expect((await put('Empresa', { cambios: [{ ruta: '/lema', antes: null, despues: 'x' }] })).status).toBe(404);
    });

    test('bloque 6 por HTTP: la lista de secciones (objetos) pasa la ruta; objetos raros o enormes → 400', async () => {
        const gh = await prodDeHoy();
        gh.empujar({ 'src/content/sitio/privacidad.json': DOC('privacidad') });
        await pub.importarTextos({ userId: 5, ...op(gh) });
        const ADM = [...EDITA, 'sitio_web.administrar'];
        const put = (body) => request(app).put('/api/sitio-web/documentos/privacidad').set(con(ADM)).send(body);
        const antes = JSON.parse(DOC('privacidad')).secciones;
        const nueva = [...antes, { titulo: 'Seguridad', parrafos: ['{empresa} protege sus datos.'] }];
        const ok = await put({ cambios: [{ ruta: '/secciones', antes, despues: nueva }] });
        expect(ok.status).toBe(200);
        const ahora = JSON.parse(doc('privacidad').borrador_json).secciones;
        for (const mala of [
            [...ahora, { titulo: { x: 1 }, parrafos: ['a'] }],                          // objeto dentro de objeto
            [...ahora, { 'Mal Nombre': 'a', parrafos: ['a'] }],                           // clave que no es clave
            Array.from({ length: 51 }, () => ({ titulo: 'a', parrafos: ['a'] })),        // demasiadas
            [...ahora, { titulo: 'a', parrafos: ['x'.repeat(2001)] }],                    // párrafo enorme
        ]) expect((await put({ cambios: [{ ruta: '/secciones', antes: ahora, despues: mala }] })).status).toBe(400);
        // forma válida para la ruta pero no para el esquema → 400 del servicio
        expect((await put({ cambios: [{ ruta: '/secciones', antes: ahora, despues: [...ahora, { titulo: 'X', parrafos: ['{rut}'] }] }] })).status).toBe(400);
    });

    test('importar textos pide «publicar»', async () => {
        await prodDeHoy();
        expect((await request(app).post('/api/sitio-web/documentos/importar').set(con(EDITA))).status).toBe(403);
    });
});
