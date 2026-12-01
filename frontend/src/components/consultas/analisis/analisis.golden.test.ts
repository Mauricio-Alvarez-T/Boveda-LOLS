/**
 * Excel del Análisis con datos reales de staging (recortados, `__fixtures__/staging.json`): las hojas (nombres,
 * orden, columnas, filas y formatos) no deben cambiar al refactorizar. Snapshot generado con el código de 2026-12-01.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { tablasCostoObras, tablasDe, type CostoObrasApi, type PestanaAnalisis } from './analisis';

const datos = JSON.parse(readFileSync(join(__dirname, '__fixtures__', 'staging.json'), 'utf8'));

describe('Excel del Análisis (referencia)', () => {
    it.each(['dotacion', 'rotacion', 'asistencia', 'perfil', 'costos', 'trabajador'] as PestanaAnalisis[])('%s', (p) => {
        expect(tablasDe(p, datos[p] as never)).toMatchSnapshot();
    });
    it('costo de cada obra (con todos los permisos)', () => {
        expect(tablasCostoObras(datos.costoObras as CostoObrasApi)).toMatchSnapshot();
    });
    it('costo de cada obra (sin inventario ni costos de obra)', () => {
        const d = { ...datos.costoObras, ver_arriendo: false, ver_costos: false, ociosas: null } as CostoObrasApi;
        expect(tablasCostoObras(d)).toMatchSnapshot();
    });
    it('trabajador sin costo ni horas extra', () => {
        const t = datos.trabajador;
        const d = { ...t, costo: null, asistencia: { ...t.asistencia, horas_extra: null, serie: t.asistencia.serie.map((m: Record<string, unknown>) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== 'horas_extra'))) } };
        expect(tablasDe('trabajador', d as never)).toMatchSnapshot();
    });
});
