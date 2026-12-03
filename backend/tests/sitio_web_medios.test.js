/**
 * Sitio web, bloque 3a — fotos del sitio (mig 169): banners, servicios, equipamiento y tipos de andamio, declarados en
 * el contrato de lols.cl como «medios» (documento `fotos`). Mismas reglas que la portada de una obra. BD y GitHub en
 * memoria (tests/helpers/sitioWebFalsos.js), sharp de verdad.
 *
 *   · el contrato: x-formato "medio" + x-ancho-min; un medio en una lista o sin nombre seguro no se acepta;
 *   · subir: confirmación + descripción, ancho mínimo del lugar (1600 banners, 800 equipamiento), lugar que no existe;
 *   · aprobar → publicar: fotos.json apunta a <lugar>.<hash8> y sus dos WebP van a public/sitio/fotos/;
 *   · reemplazar: la anterior sale del repo; rechazar: sale aunque el documento «mantenga» lo publicado, y la misma
 *     imagen no vuelve (ni como foto del sitio ni como portada de una obra);
 *   · lo publicado sin fila en esta Bóveda (ZIP de staging tomado después de publicar en prod) se conserva;
 *   · un PUT nunca escribe un medio; resincronizar rechaza la foto que sacaron a mano del repo.
 */
jest.mock('../src/config/db', () => require('./helpers/sitioWebFalsos').crearBd({ idInicial: 960000 }));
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
const docs = require('../src/services/sitioWebDocumentos.service');
const medios = require('../src/services/sitioWebMedios.service');
const fotosObra = require('../src/services/sitioWebFotos.service');
const guarda = require('../src/services/sitioWebGuarda');
const esquemaJson = require('../src/utils/esquemaJson');

const TOKEN = 'github_pat_PRUEBA_medios_1234567890';
const REPO = 'Mauricio-Alvarez-T/lols-cl-prueba';
const ENV = { SITIO_WEB_MODO: 'publicar', GITHUB_TOKEN_SITIO: TOKEN, GITHUB_REPO_SITIO: REPO, GITHUB_BRANCH_SITIO: 'main', SITIO_WEB_URL: 'https://nuevo.lols.cl' };
const UPLOADS = sitio._h.UPLOADS_DIR;
const DIR_MEDIOS = path.join(UPLOADS, 'sitio-web', 'medios');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sitio-web-medios-'));

const FIX = path.join(__dirname, 'fixtures/sitio-web');
const OBRAS = Object.fromEntries(fs.readdirSync(path.join(FIX, 'obras')).filter(f => f.endsWith('.json'))
    .map(f => [f.replace(/\.json$/, ''), fs.readFileSync(path.join(FIX, 'obras', f), 'utf8').replace(/\r\n/g, '\n')]));
const leerFix = (r) => fs.readFileSync(path.join(FIX, r), 'utf8').replace(/\r\n/g, '\n');
const CONTRATO_BASE = JSON.parse(leerFix('sitio.schema.json'));
const ESQUEMA_FOTOS = JSON.parse(leerFix('fotos.schema.json'));
const CONTRATO = `${JSON.stringify({ ...CONTRATO_BASE, documentos: { ...CONTRATO_BASE.documentos, fotos: ESQUEMA_FOTOS } }, null, 2)}\n`;
const FOTOS_VACIO = leerFix('sitio/fotos.json');
const jpg = (slug) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`foto de ${slug}`)]);

function repoDeHoy(extra = {}) {
    const a = { 'src/pages/index.astro': '<Base />', 'src/content/sitio/.gitkeep': '' };
    for (const [slug, texto] of Object.entries(OBRAS)) {
        a[`src/content/obras/${slug}.json`] = texto;
        for (const f of JSON.parse(texto).fotos) a[`public${f.src}`] = jpg(slug);
    }
    a['src/esquemas/sitio.schema.json'] = CONTRATO;
    a['src/content/sitio/empresa.json'] = leerFix('sitio/empresa.json');
    a['src/content/sitio/fotos.json'] = FOTOS_VACIO;
    return { ...a, ...extra };
}
const nuevoGithub = (archivos = repoDeHoy()) => crearGithub({ repo: REPO, token: TOKEN, archivos });
const op = (gh) => ({ env: ENV, fetchImpl: gh.fetch, esperar: jest.fn().mockResolvedValue(undefined) });
const enRepo = (gh, ruta) => gh.archivos().get(ruta);
const fotosEnRepo = (gh) => JSON.parse(enRepo(gh, 'src/content/sitio/fotos.json').toString('utf8'));
const webpEnRepo = (gh) => [...gh.archivos().keys()].filter(r => r.startsWith('public/sitio/')).sort();

/** Una foto de `w`×`h` de un color (cada color = otra imagen, otro hash). */
const foto = (w, h, r = 30) => sharp({ create: { width: w, height: h, channels: 3, background: { r, g: 120, b: 90 } } }).jpeg().toBuffer();
const binCon = (buffer) => {
    const p = path.join(TMP, `${crypto.randomUUID()}.bin`);
    fs.writeFileSync(p, buffer);
    return { path: p, size: buffer.length, mimetype: 'image/jpeg' };
};
const subir = async (campo, buffer, extra = {}) => medios.subir(binCon(buffer),
    { documento: 'fotos', campo, alt: 'Obra gruesa de un edificio vista desde la calle', sin_personas: 'true', ...extra }, 5);

/** Prod con las obras y los textos importados (empresa + fotos). */
async function conTextos(gh = nuevoGithub()) {
    await pub.importar({ userId: 5, ...op(gh) });
    const r = await pub.importarTextos({ userId: 5, ...op(gh) });
    expect(r.importados).toEqual(expect.arrayContaining(['empresa', 'fotos']));
    return gh;
}

beforeEach(() => { db.reiniciar(); fs.rmSync(DIR_MEDIOS, { recursive: true, force: true }); jest.clearAllMocks(); });
afterAll(() => { fs.rmSync(DIR_MEDIOS, { recursive: true, force: true }); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('el contrato', () => {
    test('el documento fotos de lols.cl compila; 18 lugares con su ancho mínimo; vacío cumple el contrato completo', () => {
        const s = esquemaJson.compilar(structuredClone(ESQUEMA_FOTOS));
        const lugares = esquemaJson.mediosDe(s);
        expect(lugares).toHaveLength(18);
        expect(lugares.find(l => l.puntero === '/banners/proyectos').anchoMin).toBe(1600);
        expect(lugares.find(l => l.puntero === '/equipamiento/moldajes').anchoMin).toBe(800);
        expect(esquemaJson.lugarDe('/servicios/montaje-industrial')).toBe('servicios-montaje-industrial');
        expect(esquemaJson.validar(s, JSON.parse(FOTOS_VACIO)).errores).toEqual([]);
    });

    test('fail-closed: medio en una lista, medio con otra forma, x-ancho-min fuera de un medio', () => {
        const medio = ESQUEMA_FOTOS.properties.banners.properties.proyectos;
        expect(() => esquemaJson.compilar({ type: 'object', properties: { l: { type: 'array', items: structuredClone(medio) } } })).toThrow(esquemaJson.EsquemaNoSoportado);
        expect(() => esquemaJson.compilar({ type: 'object', properties: { Banner: structuredClone(medio) } })).toThrow(/minúsculas/);
        const sinAlto = structuredClone(medio);
        delete sinAlto.properties.alto;
        expect(() => esquemaJson.compilar({ type: 'object', properties: { b: sinAlto } })).toThrow(/archivo, alt, ancho y alto/);
        expect(() => esquemaJson.compilar({ type: 'string', 'x-ancho-min': 800 })).toThrow(/x-ancho-min/);
    });

    test('guarda: public/sitio/ es de la Bóveda (escribir y borrar); nada fuera de la forma', () => {
        expect(guarda.rutaPermitida('public/sitio/fotos/banners-proyectos.0123abcd-800.webp')).toBe(true);
        expect(guarda.rutaPermitida('public/sitio/fotos/banners-proyectos.0123abcd-1600.webp', { accion: 'borrar' })).toBe(true);
        for (const r of ['public/sitio/fotos/x.jpg', 'public/sitio/fotos/banners-proyectos.0123abcd-640.webp', 'public/sitio/Fotos/a.0123abcd-800.webp',
            'public/sitio/fotos/../x.0123abcd-800.webp', 'public/sitio/a/b/c.0123abcd-800.webp', 'public/sitio.0123abcd-800.webp']) {
            expect(guarda.rutaPermitida(r)).toBe(false);
        }
    });
});

describe('subir', () => {
    test('sin confirmar o sin descripción → 400; un lugar que el contrato no tiene → 404; banner de 900 px → 400 que dice 1600', async () => {
        await conTextos();
        const b = await foto(1700, 900);
        await expect(subir('/banners/proyectos', b, { sin_personas: 'false' })).rejects.toMatchObject({ statusCode: 400, code: 'SITIO_WEB_FOTO_SIN_CONFIRMAR' });
        await expect(subir('/banners/proyectos', b, { alt: '' })).rejects.toMatchObject({ statusCode: 400, code: 'SITIO_WEB_FOTO_SIN_CONFIRMAR' });
        await expect(subir('/banners/inicio', b)).rejects.toMatchObject({ statusCode: 404, code: 'SITIO_WEB_LUGAR_NO_EXISTE' });
        await expect(subir('/banners/proyectos/alt', b)).rejects.toMatchObject({ statusCode: 404 });
        await expect(subir('/banners/proyectos', await foto(900, 600))).rejects.toMatchObject({ statusCode: 400, code: 'SITIO_WEB_FOTO_CHICA', message: expect.stringContaining('1600') });
        expect(db.tablas.sitio_medios).toHaveLength(0);
    });

    test('900 px sirve para el equipamiento; queda por aprobar, sin ruta en la respuesta', async () => {
        await conTextos();
        const r = await subir('/equipamiento/moldajes', await foto(900, 600));
        expect(r).toMatchObject({ documento: 'fotos', campo: '/equipamiento/moldajes', estado: 'por_aprobar', vigente: false, publicada: false, ancho: 900, alto: 600, subido_por_nombre: 'Ana Pérez' });
        expect(r.ruta).toBeUndefined();
        expect(db.tablas.sitio_medios[0].ruta).toMatch(/^sitio-web\/medios\/[0-9a-f]{64}$/);
        expect((await pub.pendientes()).fotosPorAprobar).toBe(1);
    });
});

describe('aprobar y publicar', () => {
    test('por aprobar no sale; aprobada → fotos.json apunta a ella y sus dos WebP van al repo en un commit «fotos del sitio»', async () => {
        const gh = await conTextos();
        const s = await subir('/banners/proyectos', await foto(2000, 1000));
        expect((await pub.publicar({ userId: 5, ...op(gh) })).estado).toBe('sin_cambios');

        await medios.aprobar(s.id, 5);
        const p = await pub.publicar({ userId: 5, ...op(gh) });
        expect(p.estado).toBe('ok');
        const m = fotosEnRepo(gh).banners.proyectos;
        expect(m).toEqual({ archivo: `banners-proyectos.${s.hash8}`, alt: 'Obra gruesa de un edificio vista desde la calle', ancho: 1600, alto: 800 });
        expect(webpEnRepo(gh)).toEqual([`public/sitio/fotos/banners-proyectos.${s.hash8}-1600.webp`, `public/sitio/fotos/banners-proyectos.${s.hash8}-800.webp`]);
        expect(gh.commit(p.commit_sha).message).toBe(`sitio: publicar textos y fotos del sitio (pub #${p.id})`);
        // Los demás lugares siguen vacíos (imagen referencial).
        expect(fotosEnRepo(gh).banners.contacto.archivo).toBe('');
        expect((await pub.publicar({ userId: 5, ...op(gh) })).estado).toBe('sin_cambios');
    });

    test('reemplazar: la nueva entra, la anterior sale del repo y de la Bóveda', async () => {
        const gh = await conTextos();
        const a = await subir('/servicios/construccion', await foto(1800, 1000, 10));
        await medios.aprobar(a.id, 5);
        await pub.publicar({ userId: 5, ...op(gh) });
        const b = await subir('/servicios/construccion', await foto(1800, 1000, 200));
        const r = await medios.aprobar(b.id, 5);
        expect(r.reemplazadas).toEqual([a.id]);
        expect(db.tablas.sitio_medios.map(f => f.id)).toEqual([b.id]);
        await pub.publicar({ userId: 5, ...op(gh) });
        expect(fotosEnRepo(gh).servicios.construccion.archivo).toBe(`servicios-construccion.${b.hash8}`);
        expect(webpEnRepo(gh).every(x => x.includes(b.hash8))).toBe(true);
    });

    test('borrar: solo una por aprobar (la aprobada se cambia o se rechaza)', async () => {
        await conTextos();
        const a = await subir('/andamios/movil', await foto(900, 700));
        await medios.aprobar(a.id, 5);
        await expect(medios.borrar(a.id, 5)).rejects.toMatchObject({ statusCode: 409, code: 'SITIO_WEB_FOTO_APROBADA' });
        const b = await subir('/andamios/movil', await foto(900, 700, 99));
        await medios.borrar(b.id, 5);
        expect(db.tablas.sitio_medios.map(f => f.id)).toEqual([a.id]);
    });

    test('un PUT nunca escribe un medio (ni el objeto ni una parte)', async () => {
        await conTextos();
        const ed = { userId: 5, puedeAdministrar: true };
        await expect(docs.guardar(null, { clave: 'fotos', cambios: [{ ruta: '/banners/proyectos/alt', antes: '', despues: 'x' }] }, ed))
            .rejects.toMatchObject({ statusCode: 400 });
        await expect(docs.guardar(null, { clave: 'fotos', cambios: [{ ruta: '/banners/proyectos/archivo', antes: '', despues: 'banners-proyectos.0123abcd' }] }, ed))
            .rejects.toMatchObject({ statusCode: 400 });
    });
});

describe('rechazar (bloqueo de emergencia)', () => {
    test('la publicada sale del sitio y del repo; la misma imagen no vuelve como foto del sitio ni como portada de una obra', async () => {
        const gh = await conTextos();
        const buf = await foto(1700, 900, 77);
        const s = await subir('/banners/privacidad', buf);
        await medios.aprobar(s.id, 5);
        await pub.publicar({ userId: 5, ...op(gh) });
        expect(webpEnRepo(gh)).toHaveLength(2);

        await medios.rechazar(s.id, 5);
        const p = await pub.publicar({ userId: 5, ...op(gh) });
        expect(p.estado).toBe('ok');
        expect(fotosEnRepo(gh).banners.privacidad).toEqual({ archivo: '', alt: '', ancho: 0, alto: 0 });
        expect(webpEnRepo(gh)).toEqual([]);

        await expect(subir('/banners/error', buf)).rejects.toMatchObject({ statusCode: 409, code: 'SITIO_WEB_FOTO_RECHAZADA' });
        const obraId = db.tablas.sitio_obras[0].id;
        await expect(fotosObra.subirPortada(obraId, binCon(buf), { sin_personas: 'true', alt: 'Nave central desde el acceso' }, 5))
            .rejects.toMatchObject({ statusCode: 409, code: 'SITIO_WEB_FOTO_RECHAZADA' });
        await expect(medios.borrar(s.id, 5)).rejects.toMatchObject({ code: 'SITIO_WEB_FOTO_RECHAZADA_QUEDA' });
    });

    test('también cuando el documento mantiene lo publicado (borrador que no cumple el contrato)', async () => {
        const gh = await conTextos();
        const s = await subir('/equipamiento/seguridad', await foto(900, 900, 5));
        await medios.aprobar(s.id, 5);
        await pub.publicar({ userId: 5, ...op(gh) });
        const fila = db.tablas.sitio_documentos.find(d => d.clave === 'fotos');
        const roto = JSON.parse(fila.borrador_json);
        delete roto.andamios;
        fila.borrador_json = `${JSON.stringify(roto, null, 2)}\n`;

        await medios.rechazar(s.id, 5);
        const p = await pub.publicar({ userId: 5, ...op(gh) });
        expect(p.cambios.documentos.mantienen.map(d => d.clave)).toEqual(['fotos']);
        expect(fotosEnRepo(gh).equipamiento.seguridad.archivo).toBe('');
        expect(fotosEnRepo(gh).andamios).toBeDefined();   // lo publicado, no el borrador roto
        expect(webpEnRepo(gh)).toEqual([]);
    });
});

describe('lo publicado sin fila en esta Bóveda', () => {
    test('se conserva (no se borra del repo ni vuelve a la referencial); una aprobada nueva lo reemplaza', async () => {
        const viejo = { ...JSON.parse(FOTOS_VACIO) };
        viejo.banners.cotizar = { archivo: 'banners-cotizar.0123abcd', alt: 'Planos sobre una mesa de obra', ancho: 1600, alto: 900 };
        const gh = nuevoGithub(repoDeHoy({
            'src/content/sitio/fotos.json': `${JSON.stringify(viejo, null, 2)}\n`,
            'public/sitio/fotos/banners-cotizar.0123abcd-800.webp': 'webp chica',
            'public/sitio/fotos/banners-cotizar.0123abcd-1600.webp': 'webp grande',
        }));
        await conTextos(gh);
        expect((await pub._interno.ultimaOk()).manifiesto['public/sitio/fotos/banners-cotizar.0123abcd-800.webp']).toBeDefined();
        expect((await pub.publicar({ userId: 5, ...op(gh) })).estado).toBe('sin_cambios');

        const s = await subir('/banners/cotizar', await foto(1700, 900, 140));
        await medios.aprobar(s.id, 5);
        await pub.publicar({ userId: 5, ...op(gh) });
        expect(fotosEnRepo(gh).banners.cotizar.archivo).toBe(`banners-cotizar.${s.hash8}`);
        expect(webpEnRepo(gh).some(r => r.includes('0123abcd'))).toBe(false);
    });

    test('resincronizar: la aprobada que sacaron a mano del repo queda rechazada y no vuelve a subirse', async () => {
        const gh = await conTextos();
        const s = await subir('/banners/contacto', await foto(1700, 900, 222));
        await medios.aprobar(s.id, 5);
        await pub.publicar({ userId: 5, ...op(gh) });
        const vacio = JSON.parse(FOTOS_VACIO);
        gh.empujar({
            'src/content/sitio/fotos.json': `${JSON.stringify(vacio, null, 2)}\n`,
            ...Object.fromEntries(webpEnRepo(gh).map(r => [r, null])),
        });
        const r = await pub.resincronizar({ userId: 5, ...op(gh) });
        expect(r.avisos.join(' ')).toMatch(/banners\/contacto.*quedó rechazada/);
        expect(db.tablas.sitio_medios[0].rechazada_at).toBeTruthy();
        expect((await pub.publicar({ userId: 5, ...op(gh) })).estado).toBe('sin_cambios');
        expect(webpEnRepo(gh)).toEqual([]);
    });
});

describe('listar (panel)', () => {
    test('misma forma que una portada: vigente, publicada y quién hizo qué', async () => {
        const gh = await conTextos();
        const a = await subir('/banners/error', await foto(1700, 900, 33));
        await medios.aprobar(a.id, 5);
        let [fila] = await medios.listar();
        expect(fila).toMatchObject({ id: a.id, campo: '/banners/error', estado: 'vigente', vigente: true, publicada: false, aprobada_por_nombre: 'Ana Pérez', confirmado_por_nombre: 'Ana Pérez' });
        expect(fila.ruta).toBeUndefined();
        await pub.publicar({ userId: 5, ...op(gh) });
        [fila] = await medios.listar();
        expect(fila.publicada).toBe(true);
        await medios.rechazar(a.id, 5);
        [fila] = await medios.listar();
        expect(fila).toMatchObject({ estado: 'rechazada', vigente: false, publicada: true, rechazada_por_nombre: 'Ana Pérez' });
    });
});
