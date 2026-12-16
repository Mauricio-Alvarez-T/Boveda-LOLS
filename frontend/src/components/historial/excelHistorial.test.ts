import { filasExcelHistorial, construirLibroHistorial } from './excelHistorial';
import type { LogHistorial } from './tipos';

const base: LogHistorial = {
    id: 1, usuario_id: 3, usuario_nombre: 'Ana Prueba', modulo: 'documentos', accion: 'UPDATE', item_id: '640',
    entidad_tipo: 'documento', entidad_label: 'Pedro Ejemplo · Finiquito (Bóveda)', detalle: null,
    created_at: new Date(2026, 11, 16, 9, 5).toISOString(),
};

describe('filasExcelHistorial — las palabras de la pantalla', () => {
    test('una descarga dice «Descargó», con fecha y hora locales', () => {
        const [fila] = filasExcelHistorial([{ ...base, detalle: JSON.stringify({ evento: 'documento_descargado', tipo: 'FIN' }) }]);
        expect(fila).toMatchObject({
            fecha: '16/12/2026', hora: '09:05', quien: 'Ana Prueba', accion: 'Descargó',
            sobre: 'Pedro Ejemplo · Finiquito (Bóveda)', tipo: 'Documento', modulo: 'Documentos', registro: 1,
        });
    });

    test('un borrado viejo se traduce y el módulo sale legible', () => {
        const [fila] = filasExcelHistorial([{
            ...base, id: 2, modulo: 'usuarios', accion: 'DELETE', item_id: '7', entidad_tipo: 'usuario', entidad_label: 'Juan Pérez',
            usuario_nombre: null, detalle: JSON.stringify({ resumen: 'Eliminado recurso ID: 7' }),
        }]);
        expect(fila).toMatchObject({ quien: 'Sistema', accion: 'Eliminó', resumen: 'Eliminado: Juan Pérez (#7)', modulo: 'Usuarios' });
    });
});

describe('construirLibroHistorial', () => {
    test('título, aviso de corte, encabezado y una fila por registro', () => {
        const filas = filasExcelHistorial([base, { ...base, id: 2 }]);
        const wb = construirLibroHistorial(filas, { subtitulo: 'Hoy', truncado: true, limite: 5000 });
        const ws = wb.getWorksheet('Historial')!;
        expect(String(ws.getCell(1, 1).value)).toContain('Historial de actividad');
        expect(String(ws.getCell(2, 1).value)).toMatch(/^Hoy · 2 registros · Generado el .+ · Solo los 5\.000 más recientes/);
        expect(ws.getRow(4).getCell(4).value).toBe('Acción');
        expect(ws.getRow(5).getCell(9).value).toBe(1);
        expect(ws.getRow(6).getCell(9).value).toBe(2);
    });
});
