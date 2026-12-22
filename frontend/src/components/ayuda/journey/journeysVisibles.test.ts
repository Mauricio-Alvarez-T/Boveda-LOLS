import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { journeysVisibles, conVideo, practicables } from './journeysVisibles';

const con = (...permisos: string[]) => (p: string) => permisos.includes(p);
type J = { id: string; permisos?: readonly string[] };
const LISTA: J[] = [
    { id: 'asistencia', permisos: ['asistencia.guardar'] },
    { id: 'feriado', permisos: ['asistencia.feriado.gestionar'] },
    { id: 'catalogo', permisos: ['inventario.transferencias.solicitar', 'inventario.transferencias.recibir'] },
    { id: 'vehiculo', permisos: ['vehiculos.crear'] },
    { id: 'para-todos' },
];
const ids = (permisos: string[], user?: { rol_id?: number | string | null } | null) =>
    journeysVisibles(LISTA, con(...permisos), user).map(j => j.id);

describe('journeysVisibles (Ayuda por cargo)', () => {
    test('el Super Administrador ve todos', () => {
        expect(ids([], { rol_id: 1 })).toEqual(LISTA.map(j => j.id));
        expect(ids([], { rol_id: '1' })).toEqual(LISTA.map(j => j.id));
    });

    test('sin permisos solo ve los que no piden ninguno', () => {
        expect(ids([], { rol_id: 7 })).toEqual(['para-todos']);
    });

    test('quien pasa la lista ve lo de la lista, no feriados, vehículos ni inventario', () => {
        expect(ids(['asistencia.ver', 'asistencia.guardar'], { rol_id: 7 })).toEqual(['asistencia', 'para-todos']);
    });

    test('con «Ver todos los tutoriales» (RR.HH.) ve todos, aunque no tenga sus permisos', () => {
        expect(ids(['ayuda.ver_todos', 'trabajadores.ver'], { rol_id: 9 })).toEqual(LISTA.map(j => j.id));
    });

    test('basta uno de los permisos del tutorial', () => {
        expect(ids(['inventario.transferencias.recibir'])).toContain('catalogo');
    });

    test('una lista de permisos vacía cuenta como «para todos»', () => {
        expect(journeysVisibles([{ id: 'x', permisos: [] }], con())).toHaveLength(1);
    });
});

/**
 * El catálogo (journeys.tsx) no se puede importar aquí (jest sin JSX ni íconos): se revisa su texto. Un permiso mal
 * escrito esconde el tutorial a todos menos al Super Administrador, que no lo notaría; un video que falta deja un
 * reproductor vacío.
 */
describe('Videos cortos arriba y recorridos abajo', () => {
    const V: { archivo: string; duracion: string; necesita?: 'barra' | 'isla' } = { archivo: 'x', duracion: '30 s' };
    const T = [
        { id: 'lista', estado: 'disponible', video: V },
        { id: 'ji', estado: 'disponible', video: V, soloVideo: true },
        { id: 'catalogo', estado: 'disponible' },
        { id: 'pronto', estado: 'proximamente', video: V },
    ];
    test('arriba: solo los que tienen video y están disponibles, en el orden del catálogo', () => {
        expect(conVideo(T, { barra: true, isla: true }).map(j => j.id)).toEqual(['lista', 'ji']);
    });
    test('un video que nombra un menú que la página no tiene, espera a que lo tenga', () => {
        const M: { id: string; estado: string; video: typeof V }[] = [
            { id: 'comun', estado: 'disponible', video: V },
            { id: 'idea', estado: 'disponible', video: { ...V, necesita: 'barra' } },
            { id: 'reporte', estado: 'disponible', video: { ...V, necesita: 'isla' } },
        ];
        expect(conVideo(M, { barra: false, isla: false }).map(j => j.id)).toEqual(['comun']);
        expect(conVideo(M, { barra: true, isla: false }).map(j => j.id)).toEqual(['comun', 'idea']);
        expect(conVideo(M, { barra: true, isla: true }).map(j => j.id)).toEqual(['comun', 'idea', 'reporte']);
    });
    test('abajo: los que se pueden practicar (sin los que son solo video)', () => {
        expect(practicables(T).map(j => j.id)).toEqual(['lista', 'catalogo', 'pronto']);
    });
});

describe('catálogo de tutoriales (journeys.tsx)', () => {
    const fuente = readFileSync(join(__dirname, 'journeys.tsx'), 'utf8');
    const permisosConfig = readFileSync(join(__dirname, '../../../../../backend/src/config/permisos.config.js'), 'utf8');
    const entradas = [...fuente.matchAll(/\bid: '([a-z0-9-]+)',( permisos: \[([^\]]*)\])?/g)];
    const permisos = entradas.flatMap(m => [...(m[3] ?? '').matchAll(/'([a-z_.]+)'/g)].map(p => [m[1], p[1]]));
    const archivos = [...fuente.matchAll(/archivo: '([a-z0-9-]+)'/g)].map(m => m[1]);

    test('cada tutorial dice quién lo ve (permisos en la línea del id)', () => {
        expect(entradas.length).toBeGreaterThan(20);
        expect(entradas.filter(m => !m[2]).map(m => m[1])).toEqual([]);
    });

    test.each(permisos)('%s: el permiso %s existe', (_id, p) => {
        expect(permisosConfig).toContain(`'${p}'`);
    });

    test.each(archivos)('%s: el video y su póster están en public/tutoriales', (a) => {
        const dir = join(__dirname, '../../../../public/tutoriales');
        expect(existsSync(join(dir, `${a}.mp4`))).toBe(true);
        expect(existsSync(join(dir, `${a}.jpg`))).toBe(true);
    });
});
