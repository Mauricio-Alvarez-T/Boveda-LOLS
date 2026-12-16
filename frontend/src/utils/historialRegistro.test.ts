import {
    describirAccion, resumenRegistro, camposDetalle, agruparPorDia, tituloDia,
    opcionesModulo, etiquetaTipoEntidad, equipoLegible, fechaHoraCompleta,
} from './historialRegistro';
import { normalizeLogDetail } from './logNormalizer';

// Formas reales de `logs_actividad.detalle` (muestras de producción 2026-12-16, nombres inventados).
const descarga = {
    accion: 'UPDATE', modulo: 'documentos', item_id: '498', entidad_label: null,
    detalle: '{"evento":"documento_descargado","tipo":"DAS","trabajador_id":640,"resumen":"Descarga de Declaración Derecho a Saber (Bóveda)"}',
};
const borradoLegado = {
    accion: 'DELETE', modulo: 'usuarios', item_id: '7', entidad_label: 'Ana Prueba',
    detalle: '{"resumen":"Eliminado recurso ID: 7"}',
};
const desvinculacion = {
    accion: 'UPDATE', modulo: 'trabajadores', item_id: '280', entidad_label: 'Pedro Ejemplo',
    detalle: '{"evento":"trabajador_desvinculado","fecha_desvinculacion":"2026-12-16","causal_codigo":"NECESIDADES_EMPRESA","causal":"Necesidades de la empresa","no_recontratar":false}',
};
const subaccionVieja = {
    accion: 'UPDATE', modulo: 'vehiculos', item_id: 'ventas', entidad_label: null,
    detalle: '{"datos":{"seguro_baja":true},"resumen":"Nuevo registro"}',
};

const p = (l: { detalle: string }) => normalizeLogDetail(l.detalle);

describe('historialRegistro', () => {
    it('describirAccion: una descarga no es «Editó» (el ENUM la guarda como UPDATE)', () => {
        expect(describirAccion(descarga, p(descarga))).toMatchObject({ etiqueta: 'DESCARGAR', verbo: 'Descargó', tono: 'leer' });
        expect(describirAccion(desvinculacion, p(desvinculacion))).toMatchObject({ etiqueta: 'DESVINCULAR' });
        expect(describirAccion({ accion: 'UPDATE', modulo: 'obras' }, { cambios: {} })).toMatchObject({ etiqueta: 'EDITAR', verbo: 'Editó' });
        expect(describirAccion({ accion: 'LOGIN', modulo: 'soporte' }, null)).toMatchObject({ etiqueta: 'VER COMO' });
    });

    it('resumenRegistro: traduce los textos legados', () => {
        expect(resumenRegistro(borradoLegado, p(borradoLegado))).toBe('Eliminado: Ana Prueba (#7)');
        expect(resumenRegistro({ ...borradoLegado, entidad_label: null }, p(borradoLegado))).toBe('Eliminado el registro #7');
        expect(resumenRegistro(subaccionVieja, p(subaccionVieja))).toBe('Datos enviados: Seguro baja');
        expect(resumenRegistro(descarga, p(descarga))).toBe('Descarga de Declaración Derecho a Saber (Bóveda)');
    });

    it('resumenRegistro: sin resumen usa campos legibles, nunca el slug del evento', () => {
        const r = resumenRegistro(desvinculacion, p(desvinculacion));
        expect(r).toBe('F. desvinculación: 16/12/2026 · Causal: Necesidades de la empresa');
        expect(r).not.toContain('trabajador_desvinculado');
    });

    it('camposDetalle: ids y códigos van a referencias; el evento no aparece', () => {
        const { principales, referencias } = camposDetalle(p(descarga));
        expect(principales).toEqual([]);
        expect(referencias).toEqual([
            { clave: 'tipo', etiqueta: 'Código', valor: 'DAS' },
            { clave: 'trabajador_id', etiqueta: 'Trabajador', valor: '#640' },
        ]);
        const d = camposDetalle(p(desvinculacion));
        expect(d.principales.map(c => c.clave)).toEqual(['fecha_desvinculacion', 'causal', 'no_recontratar']);
        expect(d.principales.find(c => c.clave === 'no_recontratar')?.valor).toBe('No');
    });

    it('camposDetalle: no repite el resumen como campo (CREATE con arreglo)', () => {
        const log = { detalle: '{"datos":{"items":[1,2,3]},"resumen":"3 ítems"}' };
        expect(camposDetalle(p(log)).principales).toEqual([]);
    });

    it('agruparPorDia: un grupo por día, en el orden recibido, con Hoy/Ayer', () => {
        const ahora = new Date(2026, 11, 16, 12, 0);
        const logs = [
            { id: 1, created_at: new Date(2026, 11, 16, 9, 45).toISOString() },
            { id: 2, created_at: new Date(2026, 11, 16, 8, 0).toISOString() },
            { id: 3, created_at: new Date(2026, 11, 15, 17, 25).toISOString() },
            { id: 4, created_at: new Date(2026, 11, 12, 10, 0).toISOString() },
        ];
        const g = agruparPorDia(logs, ahora);
        expect(g.map(x => x.logs.map(l => l.id))).toEqual([[1, 2], [3], [4]]);
        expect(g[0].titulo).toBe('Hoy · miércoles 16 de diciembre');
        expect(g[1].titulo).toBe('Ayer · martes 15 de diciembre');
        expect(g[2].titulo).toBe('Sábado 12 de diciembre');
        expect(tituloDia(new Date(2025, 0, 3), ahora)).toBe('Viernes 3 de enero de 2025');
    });

    it('fechaHoraCompleta: día, fecha y hora', () => {
        expect(fechaHoraCompleta(new Date(2026, 11, 16, 9, 45).toISOString())).toBe('miércoles 16 de diciembre de 2026, 09:45');
    });

    it('opcionesModulo: junta slugs con el mismo nombre y ordena por nombre', () => {
        expect(opcionesModulo(['sabados-extra', 'documentos', 'actividades-sugeridas'])).toEqual([
            { etiqueta: 'Actividades sugeridas', valor: 'sabados-extra,actividades-sugeridas' },
            { etiqueta: 'Documentos', valor: 'documentos' },
        ]);
    });

    it('etiquetas legibles de tipo de entidad y equipo', () => {
        expect(etiquetaTipoEntidad('lote_documentos')).toBe('Lote de documentos');
        expect(etiquetaTipoEntidad('algo_nuevo')).toBe('Algo nuevo');
        expect(equipoLegible('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'))
            .toBe('Chrome · Windows');
        expect(equipoLegible('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'))
            .toBe('Chrome · Android');
    });
});
