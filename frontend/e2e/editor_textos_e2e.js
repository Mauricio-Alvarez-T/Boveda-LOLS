/**
 * E2E del editor visual — TEXTOS del sitio (etapa B, docs/reglas/sitio-web.md § Textos del sitio).
 *
 * Mismo arnés que editor_visual_e2e.js: frontend compilado (`vite preview`), TODA la API simulada (`page.route`), el
 * sitio lols.cl con el puente en http://localhost:4321 (rama con la etapa B: `npm run build && npx astro preview --port 4321`).
 * Recorre: el puente recibe `iniciar` con `textos: true` y el lema de la portada queda editable; se escribe en él DENTRO
 * del iframe → «Guardar (1)»; se toca una línea del manifiesto (derivado) → el panel muestra sus campos y cambiar la
 * parte verde se ve en el sitio; el RUT del pie queda bloqueado sin «Datos legales y de contacto»; Guardar → un PUT
 * /sitio-web/documentos/<clave> por documento, solo con los campos cambiados ({ ruta, antes, despues }).
 *
 *   cd frontend && npm run build && node e2e/editor_textos_e2e.js      (SKIP si no hay sitio en SITIO_URL)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const FRONT = path.resolve(AQUI, '..');
const SITIO = (process.env.SITIO_URL || 'http://localhost:4321').replace(/\/+$/, '');
const PUERTO = Number(process.env.PREVIEW_PORT || 4174);
const BOVEDA = `http://localhost:${PUERTO}`;
const log = (...a) => console.log('[editor-textos-e2e]', ...a);

async function responde(url, ms = 3000) {
    try { return (await fetch(url, { signal: AbortSignal.timeout(ms) })).status < 500; } catch { return false; }
}
async function esperarA(url, ms) {
    const fin = Date.now() + ms;
    while (Date.now() < fin) { if (await responde(url, 1000)) return true; await new Promise(r => setTimeout(r, 300)); }
    return false;
}

const FIX = path.resolve(FRONT, '../backend/tests/fixtures/sitio-web');
const CONTRATO = JSON.parse(fs.readFileSync(path.join(FIX, 'sitio.schema.json'), 'utf8'));
const DOC = (c) => JSON.parse(fs.readFileSync(path.join(FIX, 'sitio', `${c}.json`), 'utf8'));
const DOCUMENTOS = ['empresa', 'inicio', 'equipamiento'].map((clave, i) => ({
    clave, titulo: CONTRATO.documentos[clave].title, borrador: DOC(clave), publicado: DOC(clave), faltantes: [], errores: [],
    en_el_sitio: true, cambiado: false, updated_at: `2026-12-02T12:00:0${i}.000Z`, publicado_at: '2026-12-02T11:00:00.000Z',
}));
const CONFIG = {
    modo: 'simulacion', motivo: 'modo_simulacion', repo: 'Mauricio-Alvarez-T/lols.cl', rama: 'main', urlSitio: SITIO, tokenVenceEnDias: null,
    catalogos: { estados: [], tipos: [], servicios: [], largos: {}, altMin: 5, anio: { min: 1995, max: 2100 },
        foto: { anchos: [800, 1600], minAncho: 800, maxBytes: 10485760, mimes: ['image/jpeg'] } },
};
// Sin sitio_web.administrar: el RUT y el teléfono quedan bloqueados.
const USUARIO = { id: 1, nombre: 'Prueba E2E', email: 'e2e@lols.invalid', rol: 'Prueba', rol_id: 1, obra_id: null, permisos: ['sitio_web.ver', 'sitio_web.editar', 'sitio_web.publicar'] };

function montarApi(context, puts) {
    const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (route, cuerpo, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(cuerpo) });
    return context.route(url => url.pathname.startsWith('/api/') && url.origin !== new URL(SITIO).origin, async (route) => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
        const ruta = new URL(req.url()).pathname.replace(/^.*?\/api/, '');
        if (ruta === '/sitio-web/config') return json(route, { data: CONFIG });
        if (ruta === '/sitio-web/editor/borrador') return json(route, { data: [] });
        if (ruta === '/sitio-web/documentos') return json(route, { data: { esquema: { version: 1, sha: 'x', documentos: CONTRATO.documentos }, documentos: DOCUMENTOS, sin_importar: [] } });
        const m = ruta.match(/^\/sitio-web\/documentos\/([a-z-]+)$/);
        if (m && req.method() === 'PUT') {
            puts.push({ clave: m[1], cuerpo: req.postDataJSON() });
            return json(route, { data: { clave: m[1], updated_at: '2026-12-02T13:00:00.000Z' } });
        }
        if (ruta === '/sitio-web/pendientes') return json(route, { data: { fotosPorAprobar: 0, obrasConCambios: 0, ultimaConError: null } });
        return json(route, { data: [] });
    });
}

async function main() {
    if (!(await responde(`${SITIO}/?editor`))) { log(`SKIP: no hay sitio en ${SITIO}.`); process.exit(0); }
    const vite = spawn(process.execPath, [path.join(FRONT, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PUERTO), '--strictPort'], { cwd: FRONT, stdio: 'ignore' });
    let browser; let page; let falla = null;
    try {
        if (!(await esperarA(BOVEDA, 30000))) throw new Error(`vite preview no respondió en ${BOVEDA}`);
        browser = await chromium.launch({ channel: 'chrome', headless: process.env.HEADLESS !== '0' });
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        await context.addInitScript(([u]) => { localStorage.setItem('sgdl_token', 'token-e2e'); localStorage.setItem('sgdl_user', JSON.stringify(u)); }, [USUARIO]);
        const puts = [];
        await montarApi(context, puts);
        page = await context.newPage();
        page.on('pageerror', e => log('error en la página:', e.message));
        await page.goto(`${BOVEDA}/sitio-web`);
        await page.locator('[data-estado-marco="listo"]').waitFor({ timeout: 20000 });
        const sitio = page.frameLocator('iframe[title="El sitio lols.cl para editar"]');

        // 1. El lema: editable con la Bóveda que sabe de textos; se escribe dentro del sitio.
        const lema = sitio.locator('[data-ed-doc="empresa"][data-ed-campo="/lema"]').first();
        await lema.waitFor({ timeout: 10000 });
        await sitio.locator('[data-ed-doc="empresa"][data-ed-campo="/lema"][contenteditable]').first().waitFor({ timeout: 5000 });
        log('El lema quedó editable (iniciar con textos: true).');
        await lema.click();
        await lema.press('Control+End');   // «End» va al final de la línea visual (el lema ocupa dos)
        await lema.pressSequentially(' siempre', { delay: 30 });
        await lema.press('Tab');
        await page.getByRole('button', { name: /^Guardar \(1\)$/ }).waitFor({ timeout: 5000 });
        log('La barra dice «Guardar (1)».');

        // 2. El RUT del pie: bloqueado sin el permiso de administración.
        const rut = sitio.locator('[data-ed-doc="empresa"][data-ed-campo="/rut"]').first();
        await rut.waitFor({ timeout: 5000 });
        if (await rut.getAttribute('contenteditable')) throw new Error('El RUT quedó editable sin sitio_web.administrar');
        log('El RUT no se puede escribir sin el permiso.');

        // 3. Una línea del manifiesto (derivado): el panel trae sus campos; la parte verde se ve en el sitio.
        await sitio.locator('[data-ed-doc="inicio"][data-ed-derivado="/manifiesto/2"]').first().click();
        const panel = page.locator('aside[aria-label="Obra seleccionada"]');
        await panel.getByText('Línea 3 del manifiesto').first().waitFor({ timeout: 5000 });
        // ui/Input no asocia la etiqueta al campo: el grupo trae dos (la línea y su parte verde), en ese orden.
        await panel.getByText('En verde (línea 3)').waitFor({ timeout: 5000 });
        const verde = panel.locator('input').nth(1);
        await verde.fill('200 trabajadores');
        await sitio.locator('[data-ed-derivado="/manifiesto/2"] .resalte', { hasText: '200 trabajadores' }).first().waitFor({ timeout: 5000 });
        log('Cambiar la parte verde en el panel se ve en el sitio.');
        await page.getByRole('button', { name: /^Guardar \(2\)$/ }).waitFor({ timeout: 5000 });

        // 4. Guardar: sin obras cambiadas guarda los textos directo (un PUT por documento, solo lo cambiado).
        await page.getByRole('button', { name: /^Guardar \(2\)$/ }).click();
        const fin = Date.now() + 5000;
        while (puts.length < 2 && Date.now() < fin) await new Promise(r => setTimeout(r, 100));
        const esperado = [
            { clave: 'empresa', cuerpo: { updated_at: DOCUMENTOS[0].updated_at, cambios: [{ ruta: '/lema', antes: 'Sus proyectos en las mejores manos', despues: 'Sus proyectos en las mejores manos siempre' }] } },
            { clave: 'inicio', cuerpo: { updated_at: DOCUMENTOS[1].updated_at, cambios: [{ ruta: '/manifiesto/2/resalte', antes: 'equipos propios', despues: '200 trabajadores' }] } },
        ];
        if (JSON.stringify(puts) !== JSON.stringify(esperado)) throw new Error(`PUT inesperados:\n  ${JSON.stringify(puts)}\n  esperado ${JSON.stringify(esperado)}`);
        log('PUT /sitio-web/documentos:', JSON.stringify(puts));

        // 5. Bloque 4: una lista del equipamiento (página Empresa). Un ítem se escribe en el sitio; otro se agrega en el panel.
        await page.getByRole('button', { name: 'Empresa', exact: true }).click();
        await page.locator('[data-estado-marco="listo"]').waitFor({ timeout: 20000 });
        await sitio.locator('a[data-abre="equipo-vehiculos"] .foto').click();
        const item = sitio.locator('[data-ed-doc="equipamiento"][data-ed-campo="/categorias/vehiculos/items/2"]').first();
        await item.waitFor({ state: 'visible', timeout: 5000 });
        await item.click();
        await item.press('Control+End');
        await item.pressSequentially(' 4x4', { delay: 30 });
        await item.press('Tab');
        await panel.getByRole('button', { name: 'Agregar ítem' }).waitFor({ timeout: 5000 });
        await panel.getByRole('button', { name: 'Agregar ítem' }).click();
        await panel.getByLabel(/ítem 4$/).fill('Grúa móvil');
        await sitio.locator('[data-ed-derivado="/categorias/vehiculos/items"] > li', { hasText: 'Grúa móvil' }).first().waitFor({ timeout: 5000 });
        log('La lista crece en el sitio al agregar un ítem en el panel.');
        await page.getByRole('button', { name: /^Guardar \(1\)$/ }).click();
        const fin2 = Date.now() + 5000;
        while (puts.length < 3 && Date.now() < fin2) await new Promise(r => setTimeout(r, 100));
        const lista = puts[2] && puts[2].cuerpo.cambios[0];
        if (!lista || puts[2].clave !== 'equipamiento' || lista.ruta !== '/categorias/vehiculos/items'
            || JSON.stringify(lista.despues) !== JSON.stringify(['Camión con pluma', 'Camiones', 'Camionetas 4x4', 'Grúa móvil'])) {
            throw new Error(`PUT de la lista inesperado: ${JSON.stringify(puts[2])}`);
        }
        log('PUT equipamiento:', JSON.stringify(puts[2]));
        log('OK');
    } catch (e) {
        falla = e;
        if (page && process.env.E2E_CAPTURA) await page.screenshot({ path: process.env.E2E_CAPTURA, fullPage: true }).catch(() => {});
    } finally {
        if (browser) await browser.close();
        vite.kill();
    }
    if (falla) { console.error('[editor-textos-e2e] FALLA:', falla.message); process.exit(1); }
}

main();
