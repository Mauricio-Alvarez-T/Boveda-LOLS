/**
 * Foto del SQL del módulo Vehículos (registros y vencimientos).
 *
 * Fija, consulta por consulta, QUÉ se le manda a la base (texto sin espacios de más + parámetros) y qué devuelve
 * cada método: seguros, revisiones, mantenciones y permisos (listar / crear / editar / dar de baja), el contador de
 * vencimientos, las fichas de papeles y las alertas. Sirve para ordenar el código sin cambiar una coma de lo que
 * llega a la base: si la foto cambia, cambió el comportamiento.
 *
 * Mocks de BD, sin conexión real.
 */

jest.mock('../src/config/db', () => ({ query: jest.fn() }));
jest.mock('../src/utils/schema', () => ({ existingCols: jest.fn() }));

const db = require('../src/config/db');
const { existingCols } = require('../src/utils/schema');
const svc = require('../src/services/vehiculos.service');

const plano = (sql) => String(sql).replace(/\s+/g, ' ').trim();
const errBadField = () => Object.assign(new Error('Unknown column'), { code: 'ER_BAD_FIELD_ERROR' });

/** Deja la BD respondiendo por tipo de consulta. `faltan`: columnas que aún no existen (migración pendiente). */
const preparar = (faltan = []) => {
    jest.clearAllMocks();
    existingCols.mockResolvedValue({ has: (c) => !faltan.includes(c) });
    db.query.mockImplementation(async (sql) => {
        if (faltan.some(c => String(sql).includes(c))) throw errBadField();
        const s = plano(sql);
        if (s.startsWith('INSERT')) return [{ insertId: 50 }];
        if (s.startsWith('UPDATE')) return [{ affectedRows: 1 }];
        return [[{ id: 50, vehiculo_id: 7, nombre_archivo: 'cert.pdf', ruta_archivo: 'vehiculos/7/cert.pdf' }]];
    });
};
/** Corre `fn` y devuelve lo que devolvió (o su error) junto a las consultas que hizo. */
const foto = async (fn) => {
    db.query.mockClear();
    let resultado;
    try { resultado = await fn(); } catch (e) { resultado = { error: e.message, statusCode: e.statusCode }; }
    return { resultado, consultas: db.query.mock.calls.map(([sql, params]) => [plano(sql), params]) };
};

const ALERTA = { dias_alerta: 15, email_alerta: 'a@b.cl', tel_alerta: '', hora_alerta: '09:30' };
const DATOS = {
    Seguro: { tipo: 'Terceros', compania: 'Cía', numero_poliza: 'P-1', fecha_inicio: '2026-01-01', fecha_vencimiento: '2027-01-01', monto: 1000, observaciones: 'obs', ...ALERTA },
    Revision: { tipo: 'gases', fecha: '2026-01-15', fecha_vencimiento: '2027-01-15', planta: 'PRT Sur', observaciones: null, resultado: 'aprobado', avisar_30d: 0, ...ALERTA },
    Mantencion: { fecha: '2026-05-05', tipo: 'Mantención', km_al_realizar: 0, taller: 'Taller Uno', descripcion: 'aceite', fecha_proxima: '2026-11-05', avisar_30d: '1', ...ALERTA },
    Permiso: { numero_permiso: 'N-9', fecha_emision: '2026-03-01', fecha_vencimiento: '2027-03-31', monto: 0, municipalidad: 'Temuco', observaciones: '', ...ALERTA },
};
const MINIMO = {
    Seguro: { fecha_inicio: '2026-01-01', fecha_vencimiento: '2027-01-01' },
    Revision: { tipo: 'tecnica', fecha: '2026-01-15', fecha_vencimiento: '2027-01-15' },
    Mantencion: { fecha: '2026-05-05', tipo: 'Mantención', km_al_realizar: 1200 },
    Permiso: { fecha_vencimiento: '2027-03-31' },
};
const PLURAL = { Seguro: 'Seguros', Revision: 'Revisiones', Mantencion: 'Mantenciones', Permiso: 'Permisos' };

describe.each(Object.keys(DATOS))('registros del vehículo: %s', (nombre) => {
    beforeEach(() => preparar());

    test('listar, crear (completo y mínimo), editar y dar de baja', async () => {
        expect({
            listar: await foto(() => svc[`get${PLURAL[nombre]}`](7)),
            crear: await foto(() => svc[`create${nombre}`](7, DATOS[nombre])),
            crearMinimo: await foto(() => svc[`create${nombre}`](7, MINIMO[nombre])),
            crearSinDatos: await foto(() => svc[`create${nombre}`](7, {})),
            editar: await foto(() => svc[`update${nombre}`](50, { ...DATOS[nombre], vehiculo_id: 99, activo: 0, observaciones: null })),
            editarUnCampo: await foto(() => svc[`update${nombre}`](50, { fecha_vencimiento: '2028-01-01', descripcion: undefined })),
            editarSinCampos: await foto(() => svc[`update${nombre}`](50, { otra: 1 })),
            baja: await foto(() => svc[`remove${nombre}`](7, 50)),
        }).toMatchSnapshot();
    });

    test('con columnas que aún no existen (migración pendiente) no las escribe', async () => {
        preparar(['avisar_30d', 'hora_alerta']);
        expect({
            crear: await foto(() => svc[`create${nombre}`](7, DATOS[nombre])),
            editar: await foto(() => svc[`update${nombre}`](50, DATOS[nombre])),
        }).toMatchSnapshot();
    });
});

describe('vencimientos, papeles y alertas', () => {
    test('con todas las columnas', async () => {
        preparar();
        expect({
            vencimientos: await foto(() => svc.getVencimientos()),
            vencimientos15: await foto(() => svc.getVencimientos('15')),
            papeles: await foto(() => svc.getPapeles(30, { todos: true })),
            alertas: await foto(() => svc.getAlertas(15)),
            vencidas: await foto(() => svc.getVencidas()),
        }).toMatchSnapshot();
    });

    test.each([
        ['avisar_30d'], ['avisar_alerta_seguro'], ['avisar_leasing_30d'], ['leasing_fecha_termino'], ['c.telefono'],
    ])('sin %s (migración pendiente) repite la consulta sin ese dato', async (columna) => {
        preparar([columna]);
        expect({
            vencimientos: await foto(() => svc.getVencimientos()),
            papeles: await foto(() => svc.getPapeles(30)),
        }).toMatchSnapshot();
    });
});
