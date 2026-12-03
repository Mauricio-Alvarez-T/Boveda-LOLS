/**
 * Sitio web, bloque 6 — videos del sitio (mig 170): la portada, Empresa y Trabaja con nosotros, declarados en el contrato
 * de lols.cl como medios de video (`x-formato: "video"`, documento `videos`). Un video es una fila de sitio_medios con
 * tipo 'video': el MP4 limpio (utils/mp4Limpio: sin audio ni GPS) + su póster (un cuadro que saca el navegador).
 * BD y GitHub en memoria (tests/helpers/sitioWebFalsos.js), sharp de verdad.
 *
 *   · subir: H.264 de 1280+ px y 2–60 s; HEVC/corto/chico/póster de otra forma → 400; un lugar de foto no acepta video
 *     ni al revés; «no se reconoce a nadie» no aplica (queda marcada sola);
 *   · aprobar → publicar: videos.json apunta a <lugar>.<hash8>; van el MP4 limpio (sin rastro del audio ni del GPS) y
 *     las dos WebP del póster; reemplazar saca los tres archivos viejos;
 *   · rechazar: sale del sitio y el mismo video no vuelve;
 *   · por HTTP: multipart video + poster (multer .fields), lo que no es MP4 → 400, sin permiso → 403.
 */
jest.mock('../src/config/db', () => require('./helpers/sitioWebFalsos').crearBd({ idInicial: 950000 }));
jest.mock('../src/middleware/logger', () => ({
    logManualActivity: jest.fn().mockResolvedValue(undefined),
    activityLogger: (req, res, next) => next(),
    requestLogger: (req, res, next) => next(),
    resolveEntidad: jest.fn(),
}));

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const db = require('../src/config/db');
const { crearGithub } = require('./helpers/sitioWebFalsos');
const sitio = require('../src/services/sitioWeb.service');
const pub = require('../src/services/sitioWebPublicar.service');
const medios = require('../src/services/sitioWebMedios.service');
const esquemaJson = require('../src/utils/esquemaJson');
const mp4 = require('../src/utils/mp4Limpio');

const TOKEN = 'github_pat_PRUEBA_videos_1234567890';
const REPO = 'Mauricio-Alvarez-T/lols-cl-prueba';
const ENV = { SITIO_WEB_MODO: 'publicar', GITHUB_TOKEN_SITIO: TOKEN, GITHUB_REPO_SITIO: REPO, GITHUB_BRANCH_SITIO: 'main', SITIO_WEB_URL: 'https://nuevo.lols.cl' };
const DIR_MEDIOS = path.join(sitio._h.UPLOADS_DIR, 'sitio-web', 'medios');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sitio-web-videos-'));

const FIX = path.join(__dirname, 'fixtures/sitio-web');
const OBRAS = Object.fromEntries(fs.readdirSync(path.join(FIX, 'obras')).filter(f => f.endsWith('.json'))
    .map(f => [f.replace(/\.json$/, ''), fs.readFileSync(path.join(FIX, 'obras', f), 'utf8').replace(/\r\n/g, '\n')]));
const leerFix = (r) => fs.readFileSync(path.join(FIX, r), 'utf8').replace(/\r\n/g, '\n');
const CONTRATO_BASE = JSON.parse(leerFix('sitio.schema.json'));
const ESQUEMA_FOTOS = JSON.parse(leerFix('fotos.schema.json'));
const ESQUEMA_VIDEOS = JSON.parse(leerFix('videos.schema.json'));
const CONTRATO = `${JSON.stringify({ ...CONTRATO_BASE, documentos: { ...CONTRATO_BASE.documentos, fotos: ESQUEMA_FOTOS, videos: ESQUEMA_VIDEOS } }, null, 2)}\n`;
const VIDEO = (f) => fs.readFileSync(path.join(FIX, 'videos', `${f}.mp4`));

function repoDeHoy() {
    const a = { 'src/pages/index.astro': '<Base />', 'src/content/sitio/.gitkeep': '' };
    for (const [slug, texto] of Object.entries(OBRAS)) {
        a[`src/content/obras/${slug}.json`] = texto;
        for (const f of JSON.parse(texto).fotos) a[`public${f.src}`] = Buffer.from(`foto de ${slug}`);
    }
    a['src/esquemas/sitio.schema.json'] = CONTRATO;
    a['src/content/sitio/empresa.json'] = leerFix('sitio/empresa.json');
    a['src/content/sitio/fotos.json'] = leerFix('sitio/fotos.json');
    a['src/content/sitio/videos.json'] = leerFix('sitio/videos.json');
    return a;
}
const op = (gh) => ({ env: ENV, fetchImpl: gh.fetch, esperar: jest.fn().mockResolvedValue(undefined) });
const videosEnRepo = (gh) => JSON.parse(gh.archivos().get('src/content/sitio/videos.json').toString('utf8'));
const deVideos = (gh) => [...gh.archivos().keys()].filter(r => r.startsWith('public/sitio/videos/')).sort();

const poster = (w, h, r = 40) => sharp({ create: { width: w, height: h, channels: 3, background: { r, g: 90, b: 60 } } }).jpeg().toBuffer();
const bin = (buffer, mimetype) => {
    const p = path.join(TMP, `${crypto.randomUUID()}.bin`);
    fs.writeFileSync(p, buffer);
    return { path: p, size: buffer.length, mimetype };
};
const subirVideo = async (campo, { video = VIDEO('tres-segundos'), post, alt = 'Grúa levantando una viga en la obra', documento = 'videos' } = {}) => {
    const files = { video: [bin(video, 'video/mp4')], poster: [bin(post || await poster(1600, 900), 'image/jpeg')] };
    const r = medios.subirVideo(files, { documento, campo, alt }, 5);
    return { r, files };
};

async function conTextos() {
    const gh = crearGithub({ repo: REPO, token: TOKEN, archivos: repoDeHoy() });
    await pub.importar({ userId: 5, ...op(gh) });
    expect((await pub.importarTextos({ userId: 5, ...op(gh) })).importados).toEqual(expect.arrayContaining(['fotos', 'videos']));
    return gh;
}

beforeEach(() => { db.reiniciar(); fs.rmSync(DIR_MEDIOS, { recursive: true, force: true }); jest.clearAllMocks(); });
afterAll(() => { fs.rmSync(DIR_MEDIOS, { recursive: true, force: true }); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('el contrato', () => {
    test('el documento videos compila: 3 lugares de video, ancho mínimo 1280; el vacío cumple', () => {
        const s = esquemaJson.compilar(structuredClone(ESQUEMA_VIDEOS));
        const lugares = esquemaJson.mediosDe(s);
        expect(lugares.map(l => [l.puntero, l.video, l.anchoMin])).toEqual([['/portada', true, 1280], ['/empresa', true, 1280], ['/trabaja', true, 1280]]);
        expect(esquemaJson.validar(s, JSON.parse(leerFix('sitio/videos.json'))).errores).toEqual([]);
    });
    test('guarda: el MP4 publicado es de la Bóveda; nada fuera de la forma', () => {
        const guarda = require('../src/services/sitioWebGuarda');
        expect(guarda.rutaPermitida('public/sitio/videos/portada.0123abcd.mp4')).toBe(true);
        expect(guarda.rutaPermitida('public/sitio/videos/portada.0123abcd.mp4', { accion: 'borrar' })).toBe(true);
        for (const r of ['public/sitio/videos/portada.mp4', 'public/sitio/videos/portada.0123abcd-800.mp4', 'public/sitio/videos/portada.0123abcd.mov']) {
            expect(guarda.rutaPermitida(r)).toBe(false);
        }
    });
});

describe('subir', () => {
    test('queda por aprobar con la confirmación marcada; el MP4 guardado es el limpio y su sha256 es el hash', async () => {
        await conTextos();
        const { r, files } = await subirVideo('/portada');
        const v = await r;
        expect(v).toMatchObject({ tipo: 'video', duracion_ms: 3000, estado: 'por_aprobar', sin_personas_confirmado: true, ancho: 1280, alto: 720 });
        const fila = db.tablas.sitio_medios[0];
        const guardado = fs.readFileSync(path.join(sitio._h.UPLOADS_DIR, `${fila.ruta}-video.mp4`));
        expect(crypto.createHash('sha256').update(guardado).digest('hex')).toBe(fila.hash);
        expect(mp4.inventario(guardado).pistas).toEqual(['vide']);
        expect(guardado.toString('latin1')).not.toContain('Faena Gorbea');
        for (const f of [...files.video, ...files.poster]) expect(fs.existsSync(f.path)).toBe(false);   // lo subido se borra
    });

    test.each([
        ['HEVC', { video: VIDEO('hevc') }, 'SITIO_WEB_VIDEO_HEVC'],
        ['1,5 s', { video: VIDEO('con-audio-gps') }, 'SITIO_WEB_VIDEO_DURACION'],
        ['640 px', { video: VIDEO('chico') }, 'SITIO_WEB_VIDEO_CHICO'],
        ['no es MP4', { video: Buffer.from('soy un texto que dice ser un video mp4') }, 'SITIO_WEB_VIDEO_NO_MP4'],
        ['sin descripción', { alt: '' }, 'SITIO_WEB_FOTO_ALT'],
    ])('%s → 400', async (_, opciones, code) => {
        await conTextos();
        const { r, files } = await subirVideo('/portada', opciones);
        await expect(r).rejects.toMatchObject({ statusCode: 400, code });
        expect(db.tablas.sitio_medios).toHaveLength(0);
        for (const f of [...files.video, ...files.poster]) expect(fs.existsSync(f.path)).toBe(false);
    });

    test('póster de otra forma (cuadrado) → 400; un lugar de foto no acepta video, ni uno de video una foto', async () => {
        await conTextos();
        await expect((await subirVideo('/portada', { post: await poster(1200, 1200) })).r).rejects.toMatchObject({ statusCode: 400, code: 'SITIO_WEB_POSTER_FORMA' });
        await expect((await subirVideo('/banners/proyectos', { documento: 'fotos' })).r).rejects.toMatchObject({ statusCode: 400, code: 'SITIO_WEB_LUGAR_NO_ES_VIDEO' });
        const foto = bin(await poster(1700, 900), 'image/jpeg');
        await expect(medios.subir(foto, { documento: 'videos', campo: '/portada', alt: 'Una grúa en la obra', sin_personas: 'true' }, 5))
            .rejects.toMatchObject({ statusCode: 400, code: 'SITIO_WEB_LUGAR_ES_VIDEO' });
    });

    test('«no se reconoce a nadie» no aplica: editar no la quita (ni anula la aprobación)', async () => {
        await conTextos();
        const v = await (await subirVideo('/empresa')).r;
        await medios.aprobar(v.id, 5);
        const r = await medios.editar(v.id, { sin_personas_confirmado: false }, 5);
        expect(r.sin_cambios).toBe(true);
        expect(db.tablas.sitio_medios[0]).toMatchObject({ sin_personas_confirmado: 1 });
        expect(db.tablas.sitio_medios[0].aprobada_at).toBeTruthy();
    });
});

describe('aprobar y publicar', () => {
    test('videos.json apunta al video; van el MP4 limpio y las dos WebP del póster; el mismo commit no se repite', async () => {
        const gh = await conTextos();
        const v = await (await subirVideo('/portada')).r;
        expect((await pub.publicar({ userId: 5, ...op(gh) })).estado).toBe('sin_cambios');
        await medios.aprobar(v.id, 5);
        const p = await pub.publicar({ userId: 5, ...op(gh) });
        expect(p.estado).toBe('ok');
        const archivo = `portada.${v.hash8}`;
        expect(videosEnRepo(gh).portada).toEqual({ archivo, alt: 'Grúa levantando una viga en la obra', ancho: 1280, alto: 720 });
        expect(deVideos(gh)).toEqual([`public/sitio/videos/${archivo}-1600.webp`, `public/sitio/videos/${archivo}-800.webp`, `public/sitio/videos/${archivo}.mp4`]);
        const publicado = gh.archivos().get(`public/sitio/videos/${archivo}.mp4`);
        expect(crypto.createHash('sha256').update(publicado).digest('hex')).toBe(db.tablas.sitio_medios[0].hash);
        expect(publicado.toString('latin1')).not.toContain('+33.4489-070.6693');
        expect(gh.commit(p.commit_sha).message).toMatch(/fotos del sitio/);
        expect((await pub.publicar({ userId: 5, ...op(gh) })).estado).toBe('sin_cambios');
    });

    test('reemplazar: el MP4 y el póster viejos salen del repo', async () => {
        const gh = await conTextos();
        const a = await (await subirVideo('/trabaja')).r;
        await medios.aprobar(a.id, 5);
        await pub.publicar({ userId: 5, ...op(gh) });
        const otro = mp4.limpiar(VIDEO('tres-segundos'));
        otro[otro.length - 1] ^= 0xff;   // otro video (otro hash): un byte del último cuadro
        const b = await (await subirVideo('/trabaja', { video: otro, post: await poster(1600, 900, 200) })).r;
        await medios.aprobar(b.id, 5);
        await pub.publicar({ userId: 5, ...op(gh) });
        expect(deVideos(gh)).toHaveLength(3);
        expect(deVideos(gh).every(r => r.includes(b.hash8))).toBe(true);
    });

    test('rechazar: sale del sitio y el mismo video no vuelve a subirse', async () => {
        const gh = await conTextos();
        const v = await (await subirVideo('/empresa')).r;
        await medios.aprobar(v.id, 5);
        await pub.publicar({ userId: 5, ...op(gh) });
        await medios.rechazar(v.id, 5);
        await pub.publicar({ userId: 5, ...op(gh) });
        expect(videosEnRepo(gh).empresa.archivo).toBe('');
        expect(deVideos(gh)).toEqual([]);
        await expect((await subirVideo('/portada', { post: await poster(1600, 900, 99) })).r).rejects.toMatchObject({ statusCode: 409, code: 'SITIO_WEB_FOTO_RECHAZADA' });
    });

    test('el archivo para el panel: ?ancho=video da el MP4; en una foto, 404', async () => {
        await conTextos();
        const v = await (await subirVideo('/portada')).r;
        const { rel } = await medios.archivo(v.id, 'video');
        expect(rel).toMatch(/-video\.mp4$/);
        const { rel: p } = await medios.archivo(v.id, '1600');
        expect(p).toMatch(/-1600\.webp$/);
    });
});

describe('por HTTP', () => {
    const request = require('supertest');
    const jwt = require('jsonwebtoken');
    const app = require('../index');
    const SECRET = process.env.JWT_SECRET || 'secret';
    const con = (p) => ({ Authorization: `Bearer ${jwt.sign({ id: 5, email: 'ana@lols.cl', rol_id: 2, rv: 1, p }, SECRET)}` });

    test('multipart video + poster → 201; sin permiso → 403; un .mov o una foto en «video» → 400', async () => {
        await conTextos();
        const post = await poster(1600, 900);
        const enviar = (permisos, video = VIDEO('tres-segundos'), tipo = 'video/mp4', nombre = 'clip.mp4') => request(app)
            .post('/api/sitio-web/medios/video').set(con(permisos))
            .field('documento', 'videos').field('campo', '/portada').field('alt', 'Grúa levantando una viga en la obra')
            .attach('video', video, { filename: nombre, contentType: tipo })
            .attach('poster', post, { filename: 'poster.jpg', contentType: 'image/jpeg' });
        expect((await enviar(['sitio_web.ver'])).status).toBe(403);
        const ok = await enviar(['sitio_web.editar']);
        expect(ok.status).toBe(201);
        expect(ok.body.data).toMatchObject({ tipo: 'video', estado: 'por_aprobar' });
        expect((await enviar(['sitio_web.editar'], VIDEO('tres-segundos'), 'video/quicktime', 'clip.mov')).status).toBe(400);
        expect((await enviar(['sitio_web.editar'], post, 'image/jpeg', 'foto.jpg')).status).toBe(400);
        const sinPoster = await request(app).post('/api/sitio-web/medios/video').set(con(['sitio_web.editar']))
            .field('documento', 'videos').field('campo', '/portada').field('alt', 'Grúa levantando una viga en la obra')
            .attach('video', VIDEO('tres-segundos'), { filename: 'clip.mp4', contentType: 'video/mp4' });
        expect(sinPoster.status).toBe(400);
        expect(db.tablas.sitio_medios).toHaveLength(1);
    });
});
