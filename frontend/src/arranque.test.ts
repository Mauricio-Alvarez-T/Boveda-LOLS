import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

/**
 * Lo que corre antes de que arranque la app (2026-12-02).
 *
 * En producción las páginas que no son la portada (p. ej. /inventario) las entrega Express con una política de
 * seguridad (CSP, backend/src/config/csp.js) que solo deja correr scripts de archivo propio (`script-src 'self'`, sin
 * scripts ni `onload=` escritos dentro del HTML). Hasta hoy index.html traía dos cosas escritas adentro y la política
 * las bloqueaba en esas páginas:
 *   - el script del tema: quien usa modo oscuro veía la pantalla clara un instante al cargar;
 *   - el `onload` que aplica la tipografía: Inter no se aplicaba y quedaba la letra del sistema.
 * Las dos viven ahora en public/arranque.js. Este test cuida que index.html no vuelva a traer código adentro y prueba
 * lo que hace arranque.js con un documento de mentira.
 */
const FRONTEND = join(__dirname, '..');
const html = readFileSync(join(FRONTEND, 'index.html'), 'utf8');
const RUTA_ARRANQUE = join(FRONTEND, 'public', 'arranque.js');

describe('index.html no trae código escrito adentro (la CSP de producción lo bloquea)', () => {
    it('todo <script> carga un archivo (src=)', () => {
        const scripts = html.match(/<script\b[^>]*>/gi) ?? [];
        expect(scripts.length).toBeGreaterThan(0);
        for (const s of scripts) expect(s).toMatch(/\ssrc=/i);
    });

    it('ningún atributo onload=, onclick=, onerror=…', () => {
        expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    });

    it('carga /arranque.js en el <head>, sin type="module" (tiene que correr antes de pintar)', () => {
        const head = html.slice(0, html.indexOf('</head>'));
        expect(head).toMatch(/<script src="\/arranque\.js"><\/script>/);
    });

    it('/arranque.js va después del preload de la tipografía (lo busca para aplicarla)', () => {
        expect(html.indexOf('<script src="/arranque.js">')).toBeGreaterThan(html.indexOf('rel="preload" as="style"'));
    });
});

// ── Lo que hace arranque.js, con un documento de mentira ──
interface Escenario { tema?: string | null; sistemaOscuro?: boolean; storageFalla?: boolean; conPreload?: boolean }

function correr({ tema = null, sistemaOscuro = false, storageFalla = false, conPreload = true }: Escenario = {}) {
    const clases = new Set<string>();
    const agregados: { rel: string; href: string }[] = [];
    const HREF = 'https://fonts.googleapis.com/css2?family=Inter';
    const documento = {
        documentElement: { classList: { add: (c: string) => clases.add(c) } },
        querySelector: (sel: string) => (conPreload && sel === 'link[rel="preload"][as="style"]' ? { href: HREF } : null),
        createElement: () => ({ rel: '', href: '' }),
        head: { appendChild: (l: { rel: string; href: string }) => agregados.push(l) },
    };
    const almacen = {
        getItem: (k: string) => {
            if (storageFalla) throw new Error('bloqueado');
            return k === 'sgdl_theme' ? tema : null;
        },
    };
    const ventana = { matchMedia: (q: string) => ({ matches: q === '(prefers-color-scheme: dark)' && sistemaOscuro }) };
    const codigo = readFileSync(RUTA_ARRANQUE, 'utf8');
    new Function('document', 'localStorage', 'window', codigo)(documento, almacen, ventana);
    return { oscuro: clases.has('dark'), agregados, HREF };
}

describe('arranque.js', () => {
    it('existe en public/ (Vite lo copia tal cual a la raíz del sitio)', () => {
        expect(existsSync(RUTA_ARRANQUE)).toBe(true);
    });

    it('tema: oscuro si se eligió oscuro, o «sistema» con el sistema en oscuro; si no, claro', () => {
        expect(correr({ tema: 'dark' }).oscuro).toBe(true);
        expect(correr({ tema: 'system', sistemaOscuro: true }).oscuro).toBe(true);
        expect(correr({ tema: 'system', sistemaOscuro: false }).oscuro).toBe(false);
        expect(correr({ tema: 'light', sistemaOscuro: true }).oscuro).toBe(false);
        expect(correr({ tema: null, sistemaOscuro: true }).oscuro).toBe(false);   // sin preferencia: claro
    });

    it('si el navegador no deja leer lo guardado (modo privado), no rompe y queda claro', () => {
        expect(() => correr({ storageFalla: true })).not.toThrow();
        expect(correr({ storageFalla: true }).oscuro).toBe(false);
    });

    it('tipografía: agrega la hoja de estilos con la misma dirección del preload', () => {
        const r = correr();
        expect(r.agregados).toEqual([{ rel: 'stylesheet', href: r.HREF }]);
    });

    it('sin preload no agrega nada', () => {
        expect(correr({ conPreload: false }).agregados).toEqual([]);
    });
});
