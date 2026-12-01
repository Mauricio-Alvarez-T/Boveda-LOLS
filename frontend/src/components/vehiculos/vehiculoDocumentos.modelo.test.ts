import {
    EMPTY_FORM, TIPOS, camposDocumentoNuevo, datosValidos, filasDe, masReciente, payloadDatos, payloadDocumento, puedeRenovar, tipoAlEditar,
} from './vehiculoDocumentos.modelo';

const tipo = (v: string) => TIPOS.find(t => t.value === v)!;
const datos = (v: string) => tipo(v) as Extract<(typeof TIPOS)[number], { kind: 'data' }>;

const DOCS = [
    { id: 3, vehiculo_id: 7, categoria: 'permiso_circulacion' as const, nombre_archivo: 'permiso.pdf', fecha: '2026-03-01T00:00:00.000Z', fecha_vencimiento: '2027-03-31', observaciones: 'pagado', avisar_30d: 0 },
    { id: 4, vehiculo_id: 7, categoria: 'primera_inscripcion' as const, nombre_archivo: 'padron.jpg' },
    { id: 5, vehiculo_id: 7, categoria: 'poliza' as const, nombre_archivo: 'poliza.pdf', fecha_vencimiento: '2026-12-10' },
];
const REVS = [
    { id: 8, vehiculo_id: 7, tipo: 'gases' as const, fecha: '2026-01-15', fecha_vencimiento: '2027-01-15', resultado: 'aprobado' as const, planta: 'PRT Sur', observaciones: null, nombre_archivo: 'cert.pdf', dias_alerta: 0, email_alerta: 'a@b.cl', hora_alerta: '09:30:00', avisar_30d: 1, activo: true },
    { id: 9, vehiculo_id: 7, tipo: 'mecanica' as const, fecha: '2026-02-01', fecha_vencimiento: '2026-08-01', resultado: 'aprobado' as const, activo: true },
];
const MANS = [
    { id: 2, vehiculo_id: 7, fecha: '2026-05-05', tipo: 'Mantención', km_al_realizar: 0, descripcion: 'cambio de aceite', taller: 'Taller Uno', fecha_proxima: null, dias_alerta: 7, email_alerta: 'x@y.cl', hora_alerta: null, activo: true },
];
const filas = filasDe(7, DOCS, REVS, MANS);
const fila = (clave: string) => filas.find(f => f.clave === clave)!;

describe('filas del panel Documentos', () => {
    it('lista documentos, luego revisiones, luego mantenciones', () => {
        expect(filas.map(f => f.clave)).toEqual(['doc_3', 'doc_4', 'doc_5', 'rev_8', 'rev_9', 'man_2']);
        expect(filas.map(f => f.titulo)).toEqual(['Permiso de circulación', 'Primera inscripción (padrón)', 'Póliza (seguro)', 'Revisión de gases', 'Revisión técnica', 'Mantención']);
    });

    it('documento: archivo, fechas (solo si hay alguna), nota, rutas y sin aviso por correo', () => {
        expect(fila('doc_3')).toMatchObject({
            clase: 'documento', tipo: 'permiso_circulacion', archivoLinea: 'permiso.pdf', detalle: '01/03/2026 → vence 31/03/2027', nota: 'pagado',
            vence: '2027-03-31', alerta: null, ruta: '/vehiculos/7/documentos/3',
            adjunto: { nombre: 'permiso.pdf', url: '/vehiculos/7/documentos/3/download', clave: 'doc_3' },
        });
        expect(fila('doc_4').detalle).toBeNull();
        expect(fila('doc_5').detalle).toBe('Sin fecha → vence 10/12/2026');
    });

    it('revisión: lugar · fecha → vence; adjunto solo si tiene archivo', () => {
        expect(fila('rev_8')).toMatchObject({
            clase: 'revision', tipo: 'revision_gases', archivoLinea: null, detalle: 'PRT Sur · 15/01/2026 → vence 15/01/2027', nota: null,
            alerta: { dias: 0, email: 'a@b.cl' }, ruta: '/vehiculos/7/revisiones/8',
            adjunto: { nombre: 'cert.pdf', url: '/vehiculos/7/revisiones/8/archivo', clave: 'rev_8' },
        });
        expect(fila('rev_9')).toMatchObject({ detalle: '01/02/2026 → vence 01/08/2026', adjunto: null });
    });

    it('una revisión «mecánica» se titula y se edita como técnica, pero no cuenta como la técnica del vehículo', () => {
        expect(fila('rev_9').tipo).toBe('revision_mecanica');
        expect(tipoAlEditar(fila('rev_9'))).toBe('revision_tecnica');
        expect(tipoAlEditar(fila('rev_8'))).toBe('revision_gases');
        expect(filas.find(f => f.tipo === 'revision_tecnica')).toBeUndefined();
    });

    it('mantención: «vence» solo si tiene próxima fecha; la descripción es la nota', () => {
        expect(fila('man_2')).toMatchObject({
            clase: 'mantencion', tipo: 'mantencion', detalle: 'Taller Uno · 05/05/2026', nota: 'cambio de aceite', vence: null,
            alerta: { dias: 7, email: 'x@y.cl' }, ruta: '/vehiculos/7/mantenciones/2', adjunto: null,
        });
        expect(tipoAlEditar(fila('man_2'))).toBe('mantencion');
    });
});

describe('formulario con el que se edita cada fila', () => {
    it('documento: solo fechas, observaciones y el aviso de 30 días (resto por defecto)', () => {
        expect(fila('doc_3').form).toEqual({ ...EMPTY_FORM, fecha: '2026-03-01', vencimiento: '2027-03-31', observaciones: 'pagado', avisar30d: false });
        expect(fila('doc_4').form).toEqual(EMPTY_FORM); // sin dato de aviso = avisar
    });

    it('revisión y mantención: lugar, fechas, nota y alerta por correo', () => {
        expect(fila('rev_8').form).toEqual({
            lugar: 'PRT Sur', fecha: '2026-01-15', vencimiento: '2027-01-15', observaciones: '', diasAlerta: '0', emailAlerta: 'a@b.cl', horaAlerta: '09:30', avisar30d: true,
        });
        expect(fila('rev_9').form).toMatchObject({ lugar: '', diasAlerta: '30', emailAlerta: '', horaAlerta: '08:00', avisar30d: true });
        expect(fila('man_2').form).toEqual({
            lugar: 'Taller Uno', fecha: '2026-05-05', vencimiento: '', observaciones: 'cambio de aceite', diasAlerta: '7', emailAlerta: 'x@y.cl', horaAlerta: '08:00', avisar30d: true,
        });
    });
});

describe('lo que se guarda', () => {
    const form = { lugar: '  PRT Sur ', fecha: '2026-01-15', vencimiento: '2027-01-15', observaciones: '  ', diasAlerta: '15', emailAlerta: ' a@b.cl ', horaAlerta: '09:30', avisar30d: false };

    it('obligatorios de un registro de datos', () => {
        expect(datosValidos(form)).toBe(true);
        expect(datosValidos({ ...form, lugar: 'PRT' })).toBe(false);
        expect(datosValidos({ ...form, fecha: '' })).toBe(false);
        expect(datosValidos({ ...form, vencimiento: '' })).toBe(false);
        expect(datosValidos({ ...form, emailAlerta: 'a@b ' })).toBe(false);
    });

    it('revisión', () => {
        expect(payloadDatos(datos('revision_gases'), form)).toEqual({
            tipo: 'gases', fecha: '2026-01-15', fecha_vencimiento: '2027-01-15', planta: 'PRT Sur', observaciones: null, resultado: 'aprobado',
            dias_alerta: 15, email_alerta: 'a@b.cl', hora_alerta: '09:30', avisar_30d: 0,
        });
        expect(payloadDatos(datos('revision_tecnica'), form).tipo).toBe('tecnica');
    });

    it('mantención (sin anticipación ni hora → null)', () => {
        expect(payloadDatos(datos('mantencion'), { ...form, observaciones: ' filtro ', diasAlerta: '', horaAlerta: '', avisar30d: true })).toEqual({
            fecha: '2026-01-15', tipo: 'Mantención', km_al_realizar: 0, taller: 'PRT Sur', descripcion: 'filtro', fecha_proxima: '2027-01-15',
            dias_alerta: null, email_alerta: 'a@b.cl', hora_alerta: null, avisar_30d: 1,
        });
    });

    it('documento editado: los vacíos van null', () => {
        expect(payloadDocumento({ ...EMPTY_FORM, observaciones: ' ok ' })).toEqual({ fecha: null, fecha_vencimiento: null, observaciones: 'ok', avisar_30d: 1 });
        expect(payloadDocumento(form)).toEqual({ fecha: '2026-01-15', fecha_vencimiento: '2027-01-15', observaciones: null, avisar_30d: 0 });
    });

    it('documento nuevo: campos de texto en orden; el tipo «solo fecha» nunca manda vencimiento', () => {
        expect(Object.entries(camposDocumentoNuevo(tipo('poliza'), form))).toEqual([
            ['categoria', 'poliza'], ['fecha', '2026-01-15'], ['fecha_vencimiento', '2027-01-15'], ['observaciones', ''], ['avisar_30d', '0'],
        ]);
        expect(camposDocumentoNuevo(tipo('primera_inscripcion'), { ...form, avisar30d: true })).toMatchObject({ fecha_vencimiento: '', avisar_30d: '1' });
    });
});

describe('renovar', () => {
    it('masReciente: el de vencimiento más lejano; los sin fecha, al final', () => {
        const lista = [{ id: 1, v: '2026-01-01' }, { id: 2, v: null }, { id: 3, v: '2027-06-01' }, { id: 4, v: undefined }];
        expect(masReciente(lista, x => x.v)?.id).toBe(3);
        expect(masReciente([{ id: 2, v: null }], x => x.v)?.id).toBe(2);
        expect(masReciente([] as { v: string }[], x => x.v)).toBeUndefined();
    });

    it('puedeRenovar: vencido o a 30 días o menos', () => {
        const hoy = new Date(2026, 11, 1);
        expect(puedeRenovar('2026-11-30', hoy)).toBe(true);
        expect(puedeRenovar('2026-12-01', hoy)).toBe(true);
        expect(puedeRenovar('2026-12-31', hoy)).toBe(true);
        expect(puedeRenovar('2027-01-01', hoy)).toBe(false);
        expect(puedeRenovar(null, hoy)).toBe(false);
    });
});
