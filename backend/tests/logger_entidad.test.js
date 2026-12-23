/**
 * Tests del helper resolveEntidad() del middleware de logger.
 *
 * Cubre los 3 caminos:
 *   - Resolución desde tabla maestra (UPDATE/DELETE — hay item_id).
 *   - Resolución desde body (CREATE — sin id aún).
 *   - Módulo desconocido → { tipo: null, label: null }.
 *
 * Mockea db.query para validar la SQL emitida y simular respuestas.
 */
jest.mock('../src/config/db', () => ({
    query: jest.fn(),
}));

const db = require('../src/config/db');
const {
    resolveEntidad, activityLogger, buildUpdateResumen, subaccionDeRuta, resumenBorrado,
} = require('../src/middleware/logger');
const { EventEmitter } = require('events');

describe('resolveEntidad()', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('resuelve label desde tabla maestra cuando hay item_id (trabajadores)', async () => {
        db.query.mockResolvedValueOnce([[{ label: 'Juan Pérez' }]]);

        const result = await resolveEntidad('trabajadores', 42, null);

        expect(result).toEqual({ tipo: 'trabajador', label: 'Juan Pérez' });
        expect(db.query).toHaveBeenCalledTimes(1);
        const [sql, params] = db.query.mock.calls[0];
        expect(sql).toContain('FROM trabajadores');
        expect(sql).toContain("CONCAT(nombres, ' ', apellido_paterno)");
        expect(params).toEqual([42]);
    });

    test('resuelve label de obra usando columna nombre', async () => {
        db.query.mockResolvedValueOnce([[{ label: 'Obra Centro' }]]);

        const result = await resolveEntidad('obras', 10, null);

        expect(result).toEqual({ tipo: 'obra', label: 'Obra Centro' });
        const [sql] = db.query.mock.calls[0];
        expect(sql).toContain('FROM obras');
        expect(sql).toContain('SELECT nombre');
    });

    test('CREATE — usa body cuando no hay item_id (trabajadores)', async () => {
        const body = { nombres: 'Carlos', apellido_paterno: 'Soto', rut: '11.111.111-1' };
        const result = await resolveEntidad('trabajadores', null, body);

        expect(result).toEqual({ tipo: 'trabajador', label: 'Carlos Soto' });
        expect(db.query).not.toHaveBeenCalled();
    });

    test('CREATE — usa razon_social como label de empresa', async () => {
        const result = await resolveEntidad('empresas', null, { razon_social: 'LOLS S.A.' });
        expect(result).toEqual({ tipo: 'empresa', label: 'LOLS S.A.' });
    });

    test('CREATE — fallback a rut cuando razon_social no viene', async () => {
        const result = await resolveEntidad('empresas', null, { rut: '76.000.000-0' });
        expect(result).toEqual({ tipo: 'empresa', label: '76.000.000-0' });
    });

    test('CREATE — devuelve label null cuando body no aporta info útil', async () => {
        const result = await resolveEntidad('obras', null, { activa: true });
        expect(result).toEqual({ tipo: 'obra', label: null });
        expect(db.query).not.toHaveBeenCalled();
    });

    test('módulo desconocido → tipo + label null sin tocar DB', async () => {
        const result = await resolveEntidad('modulo-inexistente', 99, { nombre: 'X' });
        expect(result).toEqual({ tipo: null, label: null });
        expect(db.query).not.toHaveBeenCalled();
    });

    test('item_id no encontrado en tabla → label null pero tipo conservado', async () => {
        db.query.mockResolvedValueOnce([[]]);

        const result = await resolveEntidad('cargos', 999, null);
        expect(result).toEqual({ tipo: 'cargo', label: null });
    });

    test('error de DB no rompe — devuelve tipo + label null silenciosamente', async () => {
        db.query.mockRejectedValueOnce(new Error('Table doesn\'t exist'));

        const result = await resolveEntidad('cargos', 5, null);
        expect(result).toEqual({ tipo: 'cargo', label: null });
    });

    test('label del DB se trunca a 160 chars', async () => {
        const huge = 'a'.repeat(500);
        db.query.mockResolvedValueOnce([[{ label: huge }]]);

        const result = await resolveEntidad('items-inventario', 1, null);
        expect(result.label.length).toBe(160);
        expect(result.tipo).toBe('item');
    });

    test('actividades-sugeridas arma label de semana lun-vie desde el body (mismo formato que la UI)', async () => {
        const result = await resolveEntidad('actividades-sugeridas', null, { semana: '2026-05-11' });
        expect(result).toEqual({ tipo: 'actividad_sugerida', label: 'Semana lun 11/05 – vie 15/05' });
        // ISO completo (algunos drivers devuelven la fecha con hora)
        const conHora = await resolveEntidad('actividades-sugeridas', null, { semana: '2026-05-11T03:00:00.000Z' });
        expect(conHora.label).toBe('Semana lun 11/05 – vie 15/05');
    });

    test('transferencias usa el código del body en CREATE', async () => {
        const result = await resolveEntidad('transferencias', null, { codigo: 'TRF-2026-001' });
        expect(result).toEqual({ tipo: 'transferencia', label: 'TRF-2026-001' });
    });

    test('item_id="" se trata como falsy y cae a body', async () => {
        const result = await resolveEntidad('cargos', '', { nombre: 'Jefe Bodega' });
        expect(result).toEqual({ tipo: 'cargo', label: 'Jefe Bodega' });
        expect(db.query).not.toHaveBeenCalled();
    });

    test('documentos: el label dice de quién y qué documento (trabajador · tipo)', async () => {
        db.query.mockResolvedValueOnce([[{ label: 'Ana Prueba · Finiquito (Bóveda)' }]]);

        const result = await resolveEntidad('documentos', '498', null);

        expect(result).toEqual({ tipo: 'documento', label: 'Ana Prueba · Finiquito (Bóveda)' });
        const [sql, params] = db.query.mock.calls[0];
        expect(sql).toContain('FROM documentos WHERE id = ?');
        expect(sql).toContain('tipos_documento');
        expect(sql).toContain('trabajadores');
        expect(params).toEqual(['498']);
    });
});

describe('textos del historial', () => {
    test('resumenBorrado dice qué se borró (antes «Eliminado recurso ID: 7»)', () => {
        expect(resumenBorrado('Ana Prueba', '7')).toBe('Eliminado: Ana Prueba (#7)');
        expect(resumenBorrado(null, '7')).toBe('Eliminado el registro #7');
        expect(resumenBorrado(null, null)).toBe('Eliminado');
    });

    test('subaccionDeRuta: nombre legible solo cuando hay /<id>/<accion>', () => {
        expect(subaccionDeRuta('/api/transferencias/318/recibir')).toBe('Recepción');
        expect(subaccionDeRuta('/api/transferencias/318/aprobar?x=1')).toBe('Aprobación');
        expect(subaccionDeRuta('/api/vehiculos/12/dar-de-baja')).toBe('Dar de baja');
        expect(subaccionDeRuta('/api/vehiculos/ventas')).toBeNull();
        expect(subaccionDeRuta('/api/obras/5')).toBeNull();
        expect(subaccionDeRuta('/api/vehiculos/12/seguros/3')).toBe('Seguros');
    });

    test('buildUpdateResumen nunca dice «Nuevo registro»', () => {
        expect(buildUpdateResumen({ items: [], tipo: 'total' }, 'Recepción')).toBe('Recepción');
        expect(buildUpdateResumen({ items: [{ item_id: 1 }] }, 'Recepción')).toBe('Recepción · 1 ítems');
        expect(buildUpdateResumen({ seguro_baja: true }, null)).toBe('Datos enviados: Seguro baja');
        expect(buildUpdateResumen({ nombre: 'Bodega 2' }, null)).toBe('Nombre: Bodega 2');
        expect(buildUpdateResumen({}, null)).toBe('Actualización');
    });
});

describe('activityLogger()', () => {
    const flush = () => new Promise(r => setImmediate(r));
    const correr = async ({ method, url, body = {}, status = 200 }) => {
        const req = {
            method, originalUrl: url, params: {}, body, user: { id: 1 }, ip: '10.0.0.1',
            connection: {}, get: () => 'jest',
        };
        const res = new EventEmitter();
        res.statusCode = status;
        const next = jest.fn();
        await activityLogger(req, res, next);
        expect(next).toHaveBeenCalled();
        res.emit('finish');
        for (let i = 0; i < 5; i++) await flush();
    };
    const inserts = () => db.query.mock.calls.filter(([sql]) => /INSERT INTO logs_actividad/.test(sql));

    beforeEach(() => { jest.clearAllMocks(); });

    test('la consulta de stock por ítems (POST de solo lectura) no se registra', async () => {
        await correr({ method: 'POST', url: '/api/inventario/stock-por-items', body: { item_ids: [1, 2, 3] } });
        expect(inserts()).toHaveLength(0);
    });

    test('vacaciones masivas: sin línea genérica (el servicio deja una por trabajador)', async () => {
        for (const url of ['/api/asistencias/periodos/vacaciones-masivas', '/api/asistencias/periodos/vacaciones-masivas/revisar']) {
            await correr({ method: 'POST', url, body: { trabajador_ids: [1, 2] } });
        }
        expect(inserts()).toHaveLength(0);
    });

    test('el progreso de tutoriales no se registra', async () => {
        await correr({ method: 'PUT', url: '/api/tutoriales-progreso/envio-directo', body: { paso: 2 } });
        expect(inserts()).toHaveLength(0);
    });

    test('DELETE guarda el nombre capturado ANTES de borrar', async () => {
        db.query
            .mockResolvedValueOnce([[{ label: 'Ana Prueba' }]])   // antes de next(): SELECT nombre FROM usuarios
            .mockResolvedValueOnce([{}]);                          // INSERT
        await correr({ method: 'DELETE', url: '/api/usuarios/7' });

        const ins = inserts();
        expect(ins).toHaveLength(1);
        const params = ins[0][1];
        expect(params[2]).toBe('DELETE');
        expect(params[3]).toBe('7');
        expect(params[4]).toBe('usuario');
        expect(params[5]).toBe('Ana Prueba');
        expect(JSON.parse(params[6])).toEqual({ resumen: 'Eliminado: Ana Prueba (#7)' });
    });

    test('UPDATE de sub-acción guarda la acción de la ruta, no «Nuevo registro»', async () => {
        db.query.mockResolvedValue([[{ label: 'TRF-1' }]]);
        await correr({ method: 'PUT', url: '/api/transferencias/318/recibir', body: { items: [], tipo: 'total' } });

        const ins = inserts();
        expect(ins).toHaveLength(1);
        expect(JSON.parse(ins[0][1][6]).resumen).toBe('Recepción');
    });
});

