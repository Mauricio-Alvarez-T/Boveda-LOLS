import {
    FILTROS_VACIOS, rangoAtajo, atajoFechaActivo, etiquetaPeriodo, queryHistorial, contarFiltros,
    chipsFiltros, quitarFiltro, fechaLocal,
} from './historialFiltros';

// Miércoles 16 de diciembre de 2026, 22:30 hora local: en Chile `toISOString()` ya diría 17.
const AHORA = new Date(2026, 11, 16, 22, 30);

describe('atajos de fecha (día local)', () => {
    test('Hoy es el día local, no el de UTC', () => {
        expect(rangoAtajo('hoy', AHORA)).toEqual({ desde: '2026-12-16', hasta: '2026-12-16' });
        expect(fechaLocal(AHORA)).toBe('2026-12-16');
    });

    test('7 y 30 días cuentan hoy (cruzando el mes)', () => {
        expect(rangoAtajo('7d', AHORA)).toEqual({ desde: '2026-12-10', hasta: '2026-12-16' });
        expect(rangoAtajo('30d', AHORA)).toEqual({ desde: '2026-11-17', hasta: '2026-12-16' });
        expect(rangoAtajo('7d', new Date(2026, 0, 3))).toEqual({ desde: '2025-12-28', hasta: '2026-01-03' });
    });

    test('reconoce el atajo puesto solo si el rango coincide', () => {
        expect(atajoFechaActivo({ desde: '2026-12-10', hasta: '2026-12-16' }, AHORA)).toBe('7d');
        expect(atajoFechaActivo({ desde: '2026-12-10', hasta: '' }, AHORA)).toBeNull();
    });

    test('el período en palabras', () => {
        expect(etiquetaPeriodo({ desde: '', hasta: '' }, AHORA)).toBe('Todo el registro');
        expect(etiquetaPeriodo(rangoAtajo('hoy', AHORA), AHORA)).toBe('Hoy');
        expect(etiquetaPeriodo({ desde: '2026-12-01', hasta: '' }, AHORA)).toBe('Desde el 01/12/2026');
        expect(etiquetaPeriodo({ desde: '2026-12-01', hasta: '2026-12-05' }, AHORA)).toBe('Del 01/12/2026 al 05/12/2026');
        expect(etiquetaPeriodo({ desde: '2026-12-01', hasta: '2026-12-01' }, AHORA)).toBe('El 01/12/2026');
    });
});

describe('queryHistorial y contarFiltros', () => {
    test('solo manda lo puesto; acción como CSV', () => {
        expect(queryHistorial(FILTROS_VACIOS)).toBe('');
        const qs = new URLSearchParams(queryHistorial({ ...FILTROS_VACIOS, q: '  Juan ', accion: ['UPDATE', 'DESCARGA'], incluir_logins: true }, { page: '2' }));
        expect(Object.fromEntries(qs)).toEqual({ q: 'Juan', accion: 'UPDATE,DESCARGA', incluir_logins: 'true', page: '2' });
    });

    test('desde+hasta cuentan como un filtro', () => {
        expect(contarFiltros(FILTROS_VACIOS)).toBe(0);
        expect(contarFiltros({ ...FILTROS_VACIOS, desde: '2026-12-01', hasta: '2026-12-16', usuario_id: '7' })).toBe(2);
    });
});

describe('chips de lo que se está mirando', () => {
    test('nombres legibles, con respaldo si aún no cargan', () => {
        const f = { ...FILTROS_VACIOS, usuario_id: '7', modulo: 'actividades-sugeridas,sabados-extra', accion: ['DELETE', 'DESCARGA'], entidad_tipo: 'trabajador', ...rangoAtajo('hoy', AHORA) };
        const chips = chipsFiltros(f, { usuario: id => (id === '7' ? 'Juan Pérez' : undefined), modulo: () => 'Actividades sugeridas' }, AHORA);
        expect(chips.map(c => c.etiqueta)).toEqual([
            'Persona: Juan Pérez', 'Módulo: Actividades sugeridas', 'Sobre: Trabajador', 'Acción: Borrar, Descargar', 'Hoy',
        ]);
        expect(chipsFiltros({ ...FILTROS_VACIOS, usuario_id: '9' }).map(c => c.etiqueta)).toEqual(['Persona: #9']);
    });

    test('la × quita solo ese filtro', () => {
        const f = { ...FILTROS_VACIOS, usuario_id: '7', desde: '2026-12-01', hasta: '2026-12-16', accion: ['DELETE'] };
        expect(quitarFiltro(f, 'fecha')).toEqual({ ...f, desde: '', hasta: '' });
        expect(quitarFiltro(f, 'usuario_id').usuario_id).toBe('');
        expect(quitarFiltro(f, 'accion').accion).toEqual([]);
    });
});
