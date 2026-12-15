/**
 * Fecha de nacimiento creíble + Ficha de Solicitud actualizable (caso real 2026-12-14).
 *
 * Dos solicitudes llenadas desde un Android llegaron con el día y el mes bien y el AÑO EN CURSO
 * (12-03-2026 en vez de 1985): Bóveda lo aceptó y el contrato salió «nacido el 12 de marzo de 2026».
 * La oficina corrigió la ficha del trabajador, pero la Ficha de Solicitud seguía diciendo 2026.
 *
 *  - utils/fechaNacimiento: futura, menor de 18 (de 15 si el cargo es de practicante — RR.HH. 2026-12-15), más
 *    de 80 y fechas imposibles → mensaje; vacío y normal → null.
 *  - POST /solicitudes-ingreso, PUT /:id/aprobar y PUT /trabajadores/:id rechazan la fecha (400) sin escribir; una
 *    buena pasa; un practicante de 17 pasa (el cargo se busca por id o, si el PUT no lo trae, en la ficha).
 *  - Contrato: la ficha con la fecha mala NO se emite (409) y la pide de nuevo (campos_trabajador).
 *  - POST /documentos-laborales/:id/actualizar-solicitud: rehace la ficha con la fecha corregida, actualiza la
 *    fila de la solicitud, apaga la anterior y anota la corrección; sin cambios reales (mayúsculas) → 409.
 *  - GET /documentos-laborales/trabajador/:id marca la Ficha de Solicitud desactualizada (solicitud_cambios).
 */
const fs = require('fs');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const conn = { beginTransaction: jest.fn(), query: jest.fn().mockResolvedValue([{ affectedRows: 1 }]), commit: jest.fn(), rollback: jest.fn().mockResolvedValue(), release: jest.fn() };
jest.mock('../src/config/db', () => ({
    query: jest.fn().mockResolvedValue([[]]),
    getConnection: jest.fn(),
}));
jest.mock('../src/middleware/logger', () => ({
    logManualActivity: jest.fn().mockResolvedValue(undefined),
    activityLogger: (req, res, next) => next(),
    resolveEntidad: jest.fn(),
}));

const db = require('../src/config/db');
const app = require('../index');
const { logManualActivity } = require('../src/middleware/logger');
const { resetSchemaCache } = require('../src/utils/schema');
const {
    problemaFechaNacimiento, problemaFechaNacimientoSegunCargo, esCargoPracticante, edadEn,
    EDAD_MINIMA, EDAD_MINIMA_PRACTICANTE, EDAD_MAXIMA,
} = require('../src/utils/fechaNacimiento');

const SECRET = process.env.JWT_SECRET || 'secret';
const token = (p) => jwt.sign({ id: 9, email: 'rrhh@lols.cl', rol_id: 2, rv: 1, p }, SECRET);
const sqls = () => db.query.mock.calls.map(([s]) => String(s));
const ANIO = new Date().getFullYear();
// Mismo día y mes, año en curso: tal como llegó del celular (siempre ≤ hoy: 1 de enero).
const FECHA_MALA = `${ANIO}-01-01`;
// 17 años hoy (cumple 18 el 1 de enero del año que viene): un practicante de liceo.
const FECHA_17 = `${ANIO - 17}-01-01`;

let spies = [];
beforeEach(() => {
    resetSchemaCache();
    db.query.mockReset().mockResolvedValue([[]]);
    db.getConnection.mockReset().mockResolvedValue(conn);
    conn.query.mockClear(); conn.commit.mockClear(); conn.rollback.mockClear(); conn.release.mockClear();
    logManualActivity.mockClear();
    spies = [
        jest.spyOn(fs, 'writeFileSync').mockImplementation(() => {}),
        jest.spyOn(fs, 'mkdirSync').mockImplementation(() => {}),
    ];
});
afterEach(() => spies.forEach(s => s.mockRestore()));

describe('utils/fechaNacimiento', () => {
    const HOY = '2026-12-15';

    test('el caso real: 12-03-2026 → «tendría 0 años»; la fecha corregida pasa', () => {
        expect(problemaFechaNacimiento('2026-03-12', HOY)).toBe('Con la fecha de nacimiento 12-03-2026 tendría 0 años: revisa el año (la edad mínima es 18).');
        expect(problemaFechaNacimiento('2026-03-12', HOY, { practicante: true })).toBe('Con la fecha de nacimiento 12-03-2026 tendría 0 años: revisa el año (la edad mínima es 15).');
        expect(problemaFechaNacimiento('1985-03-12', HOY)).toBeNull();
        expect(problemaFechaNacimiento('1990-05-01T04:00:00.000Z', HOY)).toBeNull();   // ISO de mysql2
    });

    test('futura, menor de 18 y mayor de 80 → mensaje; 18 y 80 cumplidos pasan', () => {
        expect(problemaFechaNacimiento('2026-12-20', HOY)).toMatch(/es una fecha futura/);
        expect(problemaFechaNacimiento('2008-12-16', HOY)).toBe('Con la fecha de nacimiento 16-12-2008 tendría 17 años: es menor de edad. Solo con el cargo de practicante se puede ingresar a un menor de 18; si no lo es, revisa el año.');
        expect(problemaFechaNacimiento('2008-12-15', HOY)).toBeNull();                 // cumple 18 hoy
        expect(problemaFechaNacimiento('2011-12-16', HOY)).toMatch(/tendría 14 años: revisa el año \(la edad mínima es 18\)/);
        expect(problemaFechaNacimiento('1946-12-15', HOY)).toBeNull();                 // 80 justos
        expect(problemaFechaNacimiento('1926-01-01', HOY)).toMatch(/tendría 100 años/);
        expect([EDAD_MINIMA, EDAD_MINIMA_PRACTICANTE, EDAD_MAXIMA]).toEqual([18, 15, 80]);
    });

    test('practicante: de 15 a 17 pasa; menos de 15, futura o más de 80 sigue sin pasar', () => {
        const P = { practicante: true };
        expect(problemaFechaNacimiento('2009-06-01', HOY, P)).toBeNull();              // 17
        expect(problemaFechaNacimiento('2011-12-15', HOY, P)).toBeNull();              // cumple 15 hoy
        expect(problemaFechaNacimiento('2011-12-16', HOY, P)).toMatch(/tendría 14 años: revisa el año \(la edad mínima es 15\)/);
        expect(problemaFechaNacimiento('2026-12-20', HOY, P)).toMatch(/es una fecha futura/);
        expect(problemaFechaNacimiento('1926-01-01', HOY, P)).toMatch(/tendría 100 años/);
    });

    test('esCargoPracticante: por nombre, sin mayúsculas ni tildes', () => {
        expect(['PRACTICANTES', 'Practicante', 'practicante eléctrico', 'PRÁCTICANTE'].map(esCargoPracticante)).toEqual([true, true, true, true]);
        expect(['Jornal', 'Maestro', '', null, undefined].map(esCargoPracticante)).toEqual([false, false, false, false, false]);
    });

    test('problemaFechaNacimientoSegunCargo: busca el cargo solo si la respuesta depende de él', async () => {
        const buscar = jest.fn().mockResolvedValue('PRACTICANTES');
        expect(await problemaFechaNacimientoSegunCargo('1985-03-12', buscar, HOY)).toBeNull();
        expect(await problemaFechaNacimientoSegunCargo('1926-01-01', buscar, HOY)).toMatch(/tendría 100 años/);
        expect(await problemaFechaNacimientoSegunCargo('1980-02-30', buscar, HOY)).toMatch(/no es una fecha válida/);
        expect(buscar).not.toHaveBeenCalled();
        expect(await problemaFechaNacimientoSegunCargo('2009-06-01', buscar, HOY)).toBeNull();
        expect(await problemaFechaNacimientoSegunCargo('2026-03-12', buscar, HOY)).toMatch(/la edad mínima es 15/);
        expect(await problemaFechaNacimientoSegunCargo('2009-06-01', 'Jornal', HOY)).toMatch(/es menor de edad/);
        expect(await problemaFechaNacimientoSegunCargo('2026-03-12', async () => null, HOY)).toMatch(/la edad mínima es 18/);
    });

    test('vacío = sin problema (opcional en la ficha); fecha imposible → mensaje', () => {
        expect(problemaFechaNacimiento(null, HOY)).toBeNull();
        expect(problemaFechaNacimiento('', HOY)).toBeNull();
        expect(problemaFechaNacimiento('1980-02-30', HOY)).toMatch(/no es una fecha válida/);
        expect(problemaFechaNacimiento('12-03-1985', HOY)).toMatch(/no es una fecha válida/);
    });

    test('edadEn cuenta el cumpleaños', () => {
        expect(edadEn('1985-03-12', '2026-03-11')).toBe(40);
        expect(edadEn('1985-03-12', '2026-03-12')).toBe(41);
    });
});

describe('POST /solicitudes-ingreso rechaza la fecha del celular', () => {
    const FICHA = { rut: '12345678-5', nombres: 'Juan', apellido_paterno: 'Pérez', cargo_id: 2, obra_id: 7, fecha_ingreso: '2026-12-14' };

    test('400 con el mensaje que dice la edad, sin INSERT', async () => {
        const res = await request(app).post('/api/solicitudes-ingreso').set('Authorization', `Bearer ${token(['trabajadores.solicitud.crear'])}`)
            .send({ ...FICHA, fecha_nacimiento: FECHA_MALA });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/tendría 0 años: revisa el año \(la edad mínima es 18\)/);
        expect(sqls().some(s => /INSERT INTO solicitudes_ingreso/i.test(s))).toBe(false);
    });

    // Responde el nombre del cargo pedido; el INSERT devuelve la solicitud 41.
    const conCargo = (nombre) => db.query.mockImplementation(async (sql) => {
        const s = String(sql);
        if (/SELECT nombre FROM cargos WHERE id = \?/.test(s)) return [[{ nombre }]];
        if (/INSERT INTO solicitudes_ingreso/i.test(s)) return [{ insertId: 41 }];
        return [[]];
    });

    test('17 años con cargo de practicante → se crea; con otro cargo → 400 «es menor de edad»', async () => {
        conCargo('PRACTICANTES');
        let res = await request(app).post('/api/solicitudes-ingreso').set('Authorization', `Bearer ${token(['trabajadores.solicitud.crear'])}`)
            .send({ ...FICHA, fecha_nacimiento: FECHA_17 });
        expect(res.status).toBe(201);
        expect(db.query.mock.calls.find(([s]) => /SELECT nombre FROM cargos/.test(String(s)))[1]).toEqual([2]);

        db.query.mockReset();
        conCargo('Jornal');
        res = await request(app).post('/api/solicitudes-ingreso').set('Authorization', `Bearer ${token(['trabajadores.solicitud.crear'])}`)
            .send({ ...FICHA, fecha_nacimiento: FECHA_17 });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/es menor de edad\. Solo con el cargo de practicante/);
        expect(sqls().some(s => /INSERT INTO solicitudes_ingreso/i.test(s))).toBe(false);
    });

    test('aprobar: 17 años sin cargo de practicante → 400 antes de abrir la transacción', async () => {
        conCargo('Jornal');
        const res = await request(app).put('/api/solicitudes-ingreso/41/aprobar').set('Authorization', `Bearer ${token(['trabajadores.solicitud.aprobar'])}`)
            .send({ ...FICHA, fecha_nacimiento: FECHA_17, empresa_id: 1, categoria_reporte: 'obra' });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/es menor de edad/);
        expect(db.getConnection).not.toHaveBeenCalled();
    });

    test('la fecha buena llega al INSERT', async () => {
        db.query.mockImplementation(async (sql) => (/INSERT INTO solicitudes_ingreso/i.test(String(sql)) ? [{ insertId: 41 }] : [[]]));
        const res = await request(app).post('/api/solicitudes-ingreso').set('Authorization', `Bearer ${token(['trabajadores.solicitud.crear'])}`)
            .send({ ...FICHA, fecha_nacimiento: '1985-03-12' });
        expect(res.status).toBe(201);
        const [, params] = db.query.mock.calls.find(([s]) => /INSERT INTO solicitudes_ingreso/i.test(String(s)));
        expect(params).toContain('1985-03-12');
    });
});

describe('PUT /trabajadores/:id (Editar) valida la fecha de nacimiento', () => {
    const EDITA = token(['trabajadores.ver', 'trabajadores.editar']);
    // `cargoFicha`: cargo guardado del trabajador 5; `cargoId2`: nombre del cargo 2 (cuando el PUT lo trae).
    const bd = ({ cargoFicha = 'Jornal', cargoId2 = 'Jornal' } = {}) => db.query.mockImplementation(async (sql) => {
        const s = String(sql);
        if (s.includes('INFORMATION_SCHEMA.COLUMNS')) return [['id', 'rut', 'fecha_nacimiento', 'fecha_termino_contrato'].map(c => ({ COLUMN_NAME: c }))];
        if (/^\s*UPDATE trabajadores/i.test(s)) return [{ affectedRows: 1 }];
        if (/FROM trabajadores t LEFT JOIN cargos c ON c\.id = t\.cargo_id WHERE t\.id = \?/.test(s)) return [[{ nombre: cargoFicha }]];
        if (/SELECT nombre FROM cargos WHERE id = \?/.test(s)) return [[{ nombre: cargoId2 }]];
        return [[]];
    });
    beforeEach(() => bd());

    test('año en curso → 400 sin UPDATE', async () => {
        const res = await request(app).put('/api/trabajadores/5').set('Authorization', `Bearer ${EDITA}`).send({ fecha_nacimiento: FECHA_MALA });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/revisa el año \(la edad mínima es 18\)/);
        expect(sqls().some(s => /^\s*UPDATE trabajadores/i.test(s))).toBe(false);
    });

    test('17 años, PUT solo con la fecha: vale el cargo guardado en la ficha', async () => {
        bd({ cargoFicha: 'PRACTICANTES' });
        let res = await request(app).put('/api/trabajadores/5').set('Authorization', `Bearer ${EDITA}`).send({ fecha_nacimiento: FECHA_17 });
        expect(res.status).toBe(200);

        db.query.mockReset();
        bd({ cargoFicha: 'Jornal' });
        res = await request(app).put('/api/trabajadores/5').set('Authorization', `Bearer ${EDITA}`).send({ fecha_nacimiento: FECHA_17 });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/es menor de edad/);
        expect(sqls().some(s => /^\s*UPDATE trabajadores/i.test(s))).toBe(false);
    });

    test('17 años, PUT con fecha y cargo: vale el cargo NUEVO (no el guardado)', async () => {
        bd({ cargoFicha: 'Jornal', cargoId2: 'PRACTICANTES' });
        let res = await request(app).put('/api/trabajadores/5').set('Authorization', `Bearer ${EDITA}`).send({ fecha_nacimiento: FECHA_17, cargo_id: 2 });
        expect(res.status).toBe(200);

        db.query.mockReset();
        bd({ cargoFicha: 'PRACTICANTES', cargoId2: 'Jornal' });
        res = await request(app).put('/api/trabajadores/5').set('Authorization', `Bearer ${EDITA}`).send({ fecha_nacimiento: FECHA_17, cargo_id: 2 });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/es menor de edad/);
    });

    test('la fecha corregida se guarda; vacía queda NULL', async () => {
        let res = await request(app).put('/api/trabajadores/5').set('Authorization', `Bearer ${EDITA}`).send({ fecha_nacimiento: '1985-03-12' });
        expect(res.status).toBe(200);
        let upd = db.query.mock.calls.find(([s]) => /^\s*UPDATE trabajadores/i.test(String(s)));
        expect(upd[1]).toContain('1985-03-12');

        db.query.mockClear();
        res = await request(app).put('/api/trabajadores/5').set('Authorization', `Bearer ${EDITA}`).send({ fecha_nacimiento: '' });
        expect(res.status).toBe(200);
        upd = db.query.mock.calls.find(([s]) => /^\s*UPDATE trabajadores/i.test(String(s)));
        expect(upd[1]).toContain(null);
    });
});

describe('contrato con la fecha de nacimiento mala', () => {
    const TRAB = {
        id: 5, rut: '12.345.678-5', nombres: 'JUAN ANDRÉS', apellido_paterno: 'PÉREZ', apellido_materno: 'SOTO', fecha_ingreso: '2026-12-14', activo: 1,
        nacionalidad: 'Chilena', estado_civil: 'Casado/a', fecha_nacimiento: FECHA_MALA, direccion: 'Av. España 505', comuna: 'Santiago',
        empresa_id: 1, cargo_id: 2, obra_id: 7, cargo_nombre: 'Jornal', obra_nombre: 'Edificio Central',
        empresa_rut: '77.085.560-8', empresa_razon_social: 'LOLS', empresa_direccion: 'El Mirador 150', representante_nombre: 'Representante Legal', representante_rut: '11.111.111-1',
    };
    const SUELDO = [{ id: 1, cargo_id: 2, sueldo_base: 553553, cargo_nombre: 'Jornal' }];

    test('contrato: 17 años cuenta como dato que falta salvo con cargo de practicante', () => {
        const contrato = require('../src/plantillas/documentos/contrato.plantilla');
        const ctx = (cargo_nombre) => ({ trabajador: { ...TRAB, fecha_nacimiento: FECHA_17, cargo_nombre } });
        expect(contrato.camposTrabajadorFaltantes(ctx('Jornal'))).toEqual(['fecha_nacimiento']);
        expect(contrato.requiere(ctx('Jornal')).join(' ')).toMatch(/es menor de edad/);
        expect(contrato.camposTrabajadorFaltantes(ctx('PRACTICANTES'))).toEqual([]);
        expect(contrato.requiere(ctx('PRACTICANTES')).join(' ')).not.toMatch(/fecha de nacimiento/i);
    });

    test('409: no se emite y el modal vuelve a pedir la fecha (campos_trabajador)', async () => {
        db.query.mockResolvedValueOnce([[TRAB]]).mockResolvedValueOnce([SUELDO]);
        const res = await request(app).post('/api/documentos-laborales/kit-ingreso/5').set('Authorization', `Bearer ${token(['documentos.laborales.emitir'])}`)
            .send({ documentos: ['CONTRATO', 'DAS'] });
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('DATOS_FALTANTES');
        expect(res.body.campos_trabajador).toEqual(['fecha_nacimiento']);
        expect(res.body.faltan.join(' ')).toMatch(/tendría 0 años: revisa el año/);
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });
});

describe('POST /documentos-laborales/:id/actualizar-solicitud', () => {
    const EMITE = token(['documentos.laborales.emitir', 'documentos.ver']);
    const DOC = { id: 70, trabajador_id: 5, lote_id: null, lote_estado: null, tipo_codigo: 'SOLICITUD_INGRESO', metadata: JSON.stringify({ solicitud: { id: 41, estado: 'aprobada' } }) };
    const SOL = {
        id: 41, estado: 'aprobada', trabajador_id: 5, rut: '12.345.678-5', nombres: 'Juan Andrés', apellido_paterno: 'Pérez', apellido_materno: 'Soto',
        fecha_nacimiento: '2026-03-12', nacionalidad: 'Chilena', estado_civil: 'Casado/a', direccion: 'Av. España 505', comuna: 'Santiago',
        telefono: '+56911111111', afp: 'Modelo', salud: 'FONASA', cargas_familiares: null, talla_calzado: 40, talla_pantalon: 44, talla_polera: 'XL',
        cuenta_rut: 1, banco: 'BancoEstado', tipo_cuenta: 'vista', numero_cuenta: '12345678', fecha_ingreso: '2026-12-14', fecha_solicitud: '2026-12-14 10:04:25',
        empresa_nombre: 'LOLS', obra_nombre: 'Edificio Central', cargo_nombre: 'Jornal', solicitante_nombre: 'Jefe de Obra', resuelto_por_nombre: 'Oficina RRHH',
    };
    // La ficha del trabajador como quedó el 14-12: nombres en mayúsculas, fecha corregida y el N° de cuenta en null.
    const TRAB = { ...SOL, nombres: 'JUAN ANDRÉS', apellido_paterno: 'PÉREZ', apellido_materno: 'SOTO', fecha_nacimiento: '1985-03-12', numero_cuenta: null };

    function bd({ doc = DOC, sol = SOL, trab = TRAB } = {}) {
        db.query.mockImplementation(async (sql) => {
            const s = String(sql);
            if (/FROM documentos d\s+JOIN tipos_documento td ON td.id = d.tipo_documento_id\s+LEFT JOIN documentos_lotes/.test(s)) return [doc ? [doc] : []];
            if (/FROM solicitudes_ingreso s/.test(s)) return [sol ? [sol] : []];
            if (/FROM trabajadores WHERE id = \?/.test(s)) return [trab ? [trab] : []];
            if (/SELECT nombre FROM usuarios/.test(s)) return [[{ nombre: 'RRHH Prueba' }]];
            if (/FROM tipos_documento WHERE codigo/.test(s)) return [[{ id: 9, nombre: 'Solicitud de Ingreso (Bóveda)' }]];
            if (/FROM trabajadores t LEFT JOIN empresas/.test(s)) return [[{ rut_trabajador: '12.345.678-5', rut_empresa: '77.085.560-8' }]];
            if (/^\s*INSERT INTO documentos/i.test(s)) return [{ insertId: 71 }];
            return [[]];
        });
    }

    test('rehace la ficha con el año bueno, actualiza la solicitud, apaga la anterior y anota la corrección', async () => {
        bd();
        const res = await request(app).post('/api/documentos-laborales/70/actualizar-solicitud').set('Authorization', `Bearer ${EMITE}`);
        expect(res.status).toBe(200);
        // Solo la fecha: mayúsculas no es una corrección y un N° de cuenta en null no borra el de la solicitud.
        expect(res.body.data).toMatchObject({ documento_id: 71, reemplaza_documento_id: 70, cambios: [{ etiqueta: 'Fecha de nacimiento', de: '12/03/2026', a: '12/03/1985' }] });

        const html = fs.writeFileSync.mock.calls[0][1].toString('utf8');
        expect(html).toContain('12/03/1985');
        expect(html).toContain('CORREGIDA DESPUÉS DE APROBAR');
        expect(html).toMatch(/15\/12\/2026|\d{2}\/\d{2}\/\d{4} · RRHH Prueba/);
        expect(html).toContain('Fecha de nacimiento: 12/03/2026 → 12/03/1985');

        const [, insertParams] = db.query.mock.calls.find(([s]) => /^\s*INSERT INTO documentos/i.test(String(s)));
        const meta = JSON.parse(insertParams[insertParams.length - 1]);
        expect(meta.solicitud.id).toBe(41);
        expect(meta.correcciones).toEqual([expect.objectContaining({ por: 'RRHH Prueba', cambios: [{ etiqueta: 'Fecha de nacimiento', de: '12/03/2026', a: '12/03/1985' }] })]);

        const enTx = conn.query.mock.calls.map(([s, p]) => [String(s), p]);
        expect(enTx[0]).toEqual(['UPDATE solicitudes_ingreso SET fecha_nacimiento = ? WHERE id = ?', ['1985-03-12', 41]]);
        expect(enTx[1]).toEqual(['UPDATE documentos SET activo = FALSE WHERE id = ?', [70]]);
        expect(conn.commit).toHaveBeenCalled();
        expect(JSON.parse(logManualActivity.mock.calls[0][4])).toMatchObject({ evento: 'solicitud_actualizada', solicitud_id: 41, reemplaza_documento_id: 70 });
    });

    test('una segunda corrección arrastra la anterior en la nota', async () => {
        const previa = { fecha: '2026-12-15', por: 'RRHH Prueba', cambios: [{ etiqueta: 'Fecha de nacimiento', de: '12/03/2026', a: '12/03/1985' }] };
        bd({
            doc: { ...DOC, metadata: JSON.stringify({ solicitud: { id: 41 }, correcciones: [previa] }) },
            sol: { ...SOL, fecha_nacimiento: '1985-03-12' },
            trab: { ...TRAB, comuna: 'Independencia' },
        });
        const res = await request(app).post('/api/documentos-laborales/70/actualizar-solicitud').set('Authorization', `Bearer ${EMITE}`);
        expect(res.status).toBe(200);
        const html = fs.writeFileSync.mock.calls[0][1].toString('utf8');
        expect(html).toContain('Fecha de nacimiento: 12/03/2026 → 12/03/1985');
        expect(html).toContain('Comuna: Santiago → Independencia');
    });

    test('409 SIN_CAMBIOS si solo cambiaron mayúsculas/tildes; nada se escribe', async () => {
        bd({ sol: { ...SOL, fecha_nacimiento: '1985-03-12', apellido_materno: 'Sóto' } });
        const res = await request(app).post('/api/documentos-laborales/70/actualizar-solicitud').set('Authorization', `Bearer ${EMITE}`);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('SIN_CAMBIOS');
        expect(fs.writeFileSync).not.toHaveBeenCalled();
        expect(conn.query).not.toHaveBeenCalled();
    });

    test('400 si no es una Ficha de Solicitud; 404 si no existe; 409 si la solicitud no es de ese trabajador', async () => {
        bd({ doc: { ...DOC, tipo_codigo: 'CONTRATO' } });
        expect((await request(app).post('/api/documentos-laborales/70/actualizar-solicitud').set('Authorization', `Bearer ${EMITE}`)).status).toBe(400);
        bd({ doc: null });
        expect((await request(app).post('/api/documentos-laborales/70/actualizar-solicitud').set('Authorization', `Bearer ${EMITE}`)).status).toBe(404);
        bd({ sol: { ...SOL, trabajador_id: 999 } });
        expect((await request(app).post('/api/documentos-laborales/70/actualizar-solicitud').set('Authorization', `Bearer ${EMITE}`)).status).toBe(409);
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    test('403 sin documentos.laborales.emitir', async () => {
        const res = await request(app).post('/api/documentos-laborales/70/actualizar-solicitud').set('Authorization', `Bearer ${token(['documentos.ver'])}`);
        expect(res.status).toBe(403);
        expect(db.query).not.toHaveBeenCalled();
    });

    test('GET /trabajador/:id marca la ficha desactualizada con lo que cambió', async () => {
        db.query.mockImplementation(async (sql) => {
            const s = String(sql);
            if (/FROM documentos d\s+JOIN tipos_documento td ON d.tipo_documento_id = td.id/.test(s)) {
                return [[{ id: 70, tipo_codigo: 'SOLICITUD_INGRESO', nombre_archivo: 'S.doc' }, { id: 72, tipo_codigo: 'DAS', nombre_archivo: 'D.doc' }]];
            }
            if (/JSON_VALUE\(metadata, '\$\.solicitud\.id'\)/.test(s)) return [[{ id: 70, solicitud_id: '41' }]];
            if (/FROM solicitudes_ingreso WHERE id IN/.test(s)) return [[SOL]];
            if (/FROM trabajadores WHERE id = \?/.test(s)) return [[TRAB]];
            return [[]];
        });
        const res = await request(app).get('/api/documentos-laborales/trabajador/5').set('Authorization', `Bearer ${EMITE}`);
        expect(res.status).toBe(200);
        const [ficha, das] = res.body.data;
        expect(ficha.solicitud_cambios).toEqual([{ etiqueta: 'Fecha de nacimiento', de: '12/03/2026', a: '12/03/1985' }]);
        expect(das.solicitud_cambios).toBeUndefined();

        // Quien solo VE documentos no recibe los valores de antes y después (dirección, teléfono, cuenta…).
        db.query.mockClear();
        const soloVer = await request(app).get('/api/documentos-laborales/trabajador/5').set('Authorization', `Bearer ${token(['documentos.ver'])}`);
        expect(soloVer.status).toBe(200);
        expect(soloVer.body.data[0].solicitud_cambios).toBeUndefined();
        expect(sqls().some(s => /solicitudes_ingreso|JSON_VALUE/.test(s))).toBe(false);
    });
});
