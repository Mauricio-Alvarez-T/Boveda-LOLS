/**
 * Publicación del frontend en el servidor (`publicar_front` de scripts/cpanel-deploy-*.sh): corre el bloque REAL del
 * script con bash sobre carpetas temporales. Lo que cuida: que el sitio nunca quede sin index.html (2026-12-23) y que
 * no se borre lo que vive en el docroot sin venir del build (api/, .htaccess, .well-known, *-status.txt).
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const gitBash = 'C:/Program Files/Git/bin/bash.exe';
const bash = process.platform === 'win32' ? (fs.existsSync(gitBash) ? gitBash : null) : 'bash';
const caso = bash ? test : test.skip;

const leeGuion = entorno => fs.readFileSync(path.join(__dirname, `../../scripts/cpanel-deploy-${entorno}.sh`), 'utf8');
const bloqueDe = entorno => leeGuion(entorno).match(/# --- publicar-front:begin[\s\S]*?# --- publicar-front:end ---/)[0];
const bloque = bloqueDe('prod');

let raiz, dist, sitio;
const escribe = (base, archivos) => Object.entries(archivos).forEach(([rel, texto]) => {
    fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
    fs.writeFileSync(path.join(base, rel), texto);
});
const lee = rel => fs.readFileSync(path.join(sitio, rel), 'utf8');
const hay = rel => fs.existsSync(path.join(sitio, rel));
const u = p => p.replace(/\\/g, '/');
/** `extra`: bash que va después de las funciones y antes de publicar (para espiar o hacer fallar un paso). */
const publica = (extra = '') => {
    const r = spawnSync(bash, ['-s'], { input: `set -euo pipefail\n${bloque}\n${extra}\npublicar_front "${u(dist)}" "${u(sitio)}"\n`, encoding: 'utf8' });
    return { rc: r.status, salida: r.stdout + r.stderr };
};

beforeEach(() => {
    raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'publicar-'));
    dist = path.join(raiz, 'dist');
    sitio = path.join(raiz, 'sitio web');
    escribe(sitio, {
        'index.html': 'viejo', 'version.json': 'v1', 'assets/index-viejo.js': 'a', 'assets/igual.js': 'igual', 'assets/.htaccess': 'cache v1',
        'sobra/x/y.txt': 'x', '.htaccess': 'rutas', 'api/.htaccess': 'passenger', '.well-known/acme/z': 'ssl',
        'migrate-status.txt': 'm', 'datos-status.txt': 'd', 'deploy-status.txt': 'EN CURSO', 'avisos-status.txt': 'a',
    });
    escribe(dist, {
        'index.html': 'nuevo', 'version.json': 'v2', 'assets/index-nuevo.js': 'b', 'assets/igual.js': 'igual', 'assets/.htaccess': 'cache v2',
        'tutoriales/un video.mp4': 'mp4',
    });
});
afterEach(() => fs.rmSync(raiz, { recursive: true, force: true }));

describe('publicar_front (deploy pull-side)', () => {
    test('producción y test publican con la misma función, y ninguno vacía el sitio', () => {
        expect(bloqueDe('staging')).toBe(bloque);
        for (const guion of ['prod', 'staging'].map(leeGuion)) {
            expect(guion).toContain('\npublicar_front "$REPO_DIR/frontend/dist" "$FRONT_DEST"\n');
            expect(guion).not.toMatch(/find "\$FRONT_DEST".*rm -rf/);
        }
    });

    caso('deja el build nuevo, borra lo viejo y conserva lo que no es del build', () => {
        expect(publica()).toEqual({ rc: 0, salida: '' });
        expect([lee('index.html'), lee('version.json'), lee('assets/index-nuevo.js'), lee('assets/.htaccess'), lee('tutoriales/un video.mp4')])
            .toEqual(['nuevo', 'v2', 'b', 'cache v2', 'mp4']);
        expect([hay('assets/index-viejo.js'), hay('sobra')]).toEqual([false, false]);
        expect([lee('.htaccess'), lee('api/.htaccess'), lee('.well-known/acme/z')]).toEqual(['rutas', 'passenger', 'ssl']);
        expect(['migrate', 'datos', 'deploy', 'avisos'].every(n => hay(`${n}-status.txt`))).toBe(true);
        expect(fs.readdirSync(path.join(sitio, 'assets')).sort()).toEqual(['.htaccess', 'igual.js', 'index-nuevo.js']);
    });

    caso('en cada paso hay index.html, y el nuevo aparece cuando sus archivos ya están y lo viejo sigue', () => {
        const espia = `mv() { command mv "$@"; paso "mv \${3##*/}"; }; rm() { command rm "$@"; paso "rm \${2##*/}"; }
paso() { echo "$1|$(cat "${u(sitio)}/index.html")|$(ls "${u(sitio)}/assets" | tr '\\n' ' ')"; }`;
        const r = publica(espia);
        expect(r.rc).toBe(0);
        const pasos = r.salida.trim().split('\n').map(l => l.split('|'));
        expect(pasos.every(([, indice]) => ['viejo', 'nuevo'].includes(indice))).toBe(true);
        const cambio = pasos.find(([, indice]) => indice === 'nuevo');
        expect(cambio[0]).toBe('mv index.html');
        expect(cambio[2]).toContain('index-nuevo.js');
        expect(cambio[2]).toContain('index-viejo.js');
        expect(pasos.filter(([p]) => p.startsWith('rm')).every(([, indice]) => indice === 'nuevo')).toBe(true);
        expect(pasos.some(([p]) => p === 'mv igual.js')).toBe(false); // lo que no cambió ni se toca
    });

    caso('si falla copiar, avisa con error y el sitio anterior sigue entero', () => {
        expect(publica('cp() { return 1; }').rc).not.toBe(0);
        expect([lee('index.html'), lee('assets/index-viejo.js')]).toEqual(['viejo', 'a']);
    });

    caso('si falla listar los archivos, no toca nada', () => {
        expect(publica('find() { return 1; }').rc).not.toBe(0);
        expect([lee('index.html'), hay('assets/index-viejo.js'), hay('assets/index-nuevo.js')]).toEqual(['viejo', true, false]);
    });

    caso('un build sin index.html no toca el sitio', () => {
        fs.rmSync(path.join(dist, 'index.html'));
        expect(publica().rc).not.toBe(0);
        expect([lee('index.html'), hay('assets/index-viejo.js'), hay('assets/index-nuevo.js')]).toEqual(['viejo', true, false]);
    });

    caso('repetirla no cambia nada (el tick siguiente rehace una pasada incompleta)', () => {
        publica();
        expect(publica('mv() { echo movio; command mv "$@"; }; rm() { echo borro; command rm "$@"; }')).toEqual({ rc: 0, salida: '' });
    });
});
