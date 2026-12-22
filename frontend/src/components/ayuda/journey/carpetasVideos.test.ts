import { readFileSync } from 'fs';
import { join } from 'path';
import { carpetasDeVideos, nombreSeccion, resumenNombres, segundosDe } from './carpetasVideos';

const v = (id: string, modulo: string, duracion = '30 s') => ({ id, modulo, video: { duracion } });

describe('carpetas de videos por sección (Ayuda, 21-12-2026)', () => {
    test('van en el orden de la barra: Asistencia, Gestiones, Inventario', () => {
        const c = carpetasDeVideos([v('pedir', 'Solicitudes'), v('buscar', 'Gestiones'), v('lista', 'Asistencia')]);
        expect(c.map(x => x.clave)).toEqual(['Asistencia', 'Gestiones', 'Inventario']);
    });

    test('Solicitudes se muestra como Inventario (así dicen sus portadas)', () => {
        expect(nombreSeccion('Solicitudes')).toBe('Inventario');
        expect(nombreSeccion('Asistencia')).toBe('Asistencia');
    });

    test('cada carpeta guarda sus videos en el orden del catálogo', () => {
        const c = carpetasDeVideos([v('a1', 'Asistencia'), v('s1', 'Solicitudes'), v('a2', 'Asistencia')]);
        expect(c[0].videos.map(x => x.id)).toEqual(['a1', 'a2']);
        expect(c[1].videos.map(x => x.id)).toEqual(['s1']);
    });

    test('una sección que no está en la barra va al final, en el orden en que aparece', () => {
        const c = carpetasDeVideos([v('auto', 'Vehículos'), v('x', 'Otra'), v('lista', 'Asistencia')]);
        expect(c.map(x => x.clave)).toEqual(['Asistencia', 'Vehículos', 'Otra']);
    });

    test('los minutos se suman y se redondean (al menos 1)', () => {
        const asis = ['38 s', '29 s', '32 s', '35 s', '46 s', '51 s', '38 s', '25 s'].map((d, i) => v(`a${i}`, 'Asistencia', d));
        expect(carpetasDeVideos(asis)[0].minutos).toBe(5);              // 294 s
        expect(carpetasDeVideos([v('x', 'Gestiones', '20 s')])[0].minutos).toBe(1);
    });

    test('sin videos no hay carpetas', () => {
        expect(carpetasDeVideos([])).toEqual([]);
    });

    test('duraciones', () => {
        expect(segundosDe('38 s')).toBe(38);
        expect(segundosDe('1 min 10 s')).toBe(70);
        expect(segundosDe('2 min')).toBe(120);
        expect(segundosDe(undefined)).toBe(0);
    });

    test('la lista de nombres de la carpeta', () => {
        expect(resumenNombres(['A'])).toBe('A');
        expect(resumenNombres(['A', 'B', 'C'])).toBe('A, B y C');
        expect(resumenNombres(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C y 2 más');
    });
});

describe('catálogo: cada video trae el nombre corto de su portada', () => {
    const fuente = readFileSync(join(__dirname, 'journeys.tsx'), 'utf8');
    const videos = [...fuente.matchAll(/video: \{ archivo: '[a-z0-9-]+'[^}]*\}/g)].map(m => m[0]);
    test.each(videos)('%s', (linea) => {
        expect(linea).toMatch(/nombre: '[^']{3,30}'/);
    });
});
