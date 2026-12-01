/**
 * Recordatorios de pendientes al celular (Marcos 2026-10-27, decisión de don Luis).
 *   - de lunes a viernes, sin feriados, una vez al día a la hora guardada (8 por defecto; ventana de 30 min);
 *   - el mensaje en «usted», con los días que lleva; si está al día, no se manda nada;
 *   - una vez por persona y día (el cron puede pasar dos veces; si se cambia la hora, no se repite);
 *   - la franja «Active los avisos» dice de qué le avisaremos (los temas de su cargo);
 *   - don Luis: un solo resumen de los temas de su Inicio de gerencia.
 */
jest.mock('../src/config/db', () => ({ query: jest.fn().mockResolvedValue([[]]) }));
jest.mock('../src/services/avisosCelular.service', () => ({ enviarA: jest.fn().mockResolvedValue({ enviados: 1, fallidos: 0 }), limpiarMensajes: jest.fn().mockResolvedValue() }));
jest.mock('../src/services/permisos.service', () => ({ getPermisosEfectivos: jest.fn() }));
jest.mock('../src/services/transferencia.service', () => ({ inicioPerfil: jest.fn() }));
jest.mock('../src/services/inicioGerencia.service', () => ({
    getGerencia: jest.fn(),
    _internal: { papeles: jest.fn().mockResolvedValue({ total: 0, lista: [] }), contratos: jest.fn().mockResolvedValue({ vencidos: 0, por_vencer: 0 }) },
}));
jest.mock('../src/services/vehiculos.service', () => ({ ventasSinCerrar: jest.fn().mockResolvedValue([]) }));
jest.mock('../src/services/asistenciaSinLista.service', () => ({
    getSinLista: jest.fn().mockResolvedValue({ hoy: '2026-11-18', dias: [], obras: [] }),
    getEnPreparacion: jest.fn().mockResolvedValue({ hoy: '2026-11-18', obras: [] }),
}));

const db = require('../src/config/db');
const sinListaSvc = require('../src/services/asistenciaSinLista.service');
const avisos = require('../src/services/avisosCelular.service');
const permisos = require('../src/services/permisos.service');
const transferencias = require('../src/services/transferencia.service');
const gerencia = require('../src/services/inicioGerencia.service');
const vehiculos = require('../src/services/vehiculos.service');
const svc = require('../src/services/avisosPendientes.service');

const etapa = (total, dias) => ({ total, dias });
const circuito = (o = {}) => ({
    circuito: { pedida: etapa(0, null), aprobada: etapa(0, null), despachada: etapa(0, null), diferencias: { ...etapa(0, null), items: 0 }, ...o.c },
    puede: { aprobar: false, ver_diferencias: false, recibir: false, ...o.puede },
});

beforeEach(() => {
    jest.clearAllMocks();
    db.query.mockResolvedValue([[]]);
    sinListaSvc.getSinLista.mockResolvedValue({ hoy: '2026-11-18', dias: [], obras: [] });
    sinListaSvc.getEnPreparacion.mockResolvedValue({ hoy: '2026-11-18', obras: [] });
    vehiculos.ventasSinCerrar.mockResolvedValue([]);
});

/** La hora guardada en avisos_celular_ajustes (mig 148) y, para lo demás, `resto`. */
const conHora = (hora, resto = async () => [[]]) => db.query.mockImplementation(async (sql, params) => (
    String(sql).includes('FROM avisos_celular_ajustes') ? [[{ hora }]] : resto(String(sql), params)
));

describe('el horario: una vez al día, a la misma hora para todos (Daphne, 02-11)', () => {
    test('las 10 personas; mayúsculas no importan', () => {
        expect(svc.HORARIO).toHaveLength(10);
        expect(svc.HORARIO.every(h => h.horas === undefined)).toBe(true);
        expect(svc.estaEnHorario('LeonardoLopez@lols.cl')).toBe(true);
        expect(svc.estaEnHorario('rodrigoriquelme@lols.cl')).toBe(false);
    });

    test('ahoraChile: 15:00 UTC de un martes = 12:00 en Chile (verano, UTC−3)', () => {
        expect(svc.ahoraChile(new Date('2026-10-27T15:00:00Z'))).toEqual({ fecha: '2026-10-27', minutos: 720, dia: 'Tue' });
    });

    test.each([
        ['martes 8:00', { fecha: '2026-10-27', minutos: 480, dia: 'Tue' }, 8],
        ['martes 8:30 (todavía en la ventana)', { fecha: '2026-10-27', minutos: 510, dia: 'Tue' }, 8],
        ['martes 8:31', { fecha: '2026-10-27', minutos: 511, dia: 'Tue' }, null],
        ['martes 12:00 (ya no hay segunda ronda)', { fecha: '2026-10-27', minutos: 720, dia: 'Tue' }, null],
        ['martes 14:05', { fecha: '2026-10-27', minutos: 845, dia: 'Tue' }, null],
        ['sábado 8:00', { fecha: '2026-10-31', minutos: 480, dia: 'Sat' }, null],
        ['domingo 8:00', { fecha: '2026-11-01', minutos: 480, dia: 'Sun' }, null],
    ])('a las 8 (la hora de partida): %s', async (_, ahora, esperado) => {
        conHora(8);
        expect(await svc.horaDeRonda(ahora)).toBe(esperado);
    });

    test('si el Super Administrador la cambia a las 9, la ronda es a las 9 y no a las 8', async () => {
        conHora(9);
        expect(await svc.horaDeRonda({ fecha: '2026-10-27', minutos: 480, dia: 'Tue' })).toBeNull();
        expect(await svc.horaDeRonda({ fecha: '2026-10-27', minutos: 545, dia: 'Tue' })).toBe(9);
    });

    test('sin la tabla (falta la mig 148) o con un valor raro: las 8', async () => {
        db.query.mockRejectedValueOnce(Object.assign(new Error("Table 'avisos_celular_ajustes' doesn't exist"), { errno: 1146 }));
        expect(await svc.horaRecordatorios()).toBe(8);
        conHora(99);
        expect(await svc.horaRecordatorios()).toBe(8);
        conHora(14);
        expect(await svc.horaRecordatorios()).toBe(14);
    });

    test('un feriado (no de obra) no tiene ronda', async () => {
        conHora(8, async () => [[{ n: 1 }]]);
        expect(await svc.horaDeRonda({ fecha: '2026-10-30', minutos: 480, dia: 'Fri' })).toBeNull();
        expect(db.query.mock.calls.map(([s]) => String(s)).join('\n')).toMatch(/FROM feriados WHERE fecha = \? AND activo = 1 AND tipo <> 'obra'/);
    });

    test('guardarHora: solo una hora entera de 6 a 20; queda quién la cambió', async () => {
        db.query.mockResolvedValue([{ affectedRows: 1 }]);
        await expect(svc.guardarHora(5, 1)).rejects.toMatchObject({ statusCode: 400 });
        await expect(svc.guardarHora(21, 1)).rejects.toMatchObject({ statusCode: 400 });
        await expect(svc.guardarHora(8.5, 1)).rejects.toMatchObject({ statusCode: 400 });
        expect(db.query).not.toHaveBeenCalled();
        expect(await svc.guardarHora(9, 7)).toBe(9);
        expect(db.query.mock.calls[0][0]).toMatch(/INSERT INTO avisos_celular_ajustes .* ON DUPLICATE KEY UPDATE/s);
        expect(db.query.mock.calls[0][1]).toEqual([9, 7]);
    });
});

describe('de qué le avisaremos (la franja «Active los avisos»)', () => {
    test('quien aprueba: solicitudes por aprobar y diferencias por resolver', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['inventario.ver', 'inventario.transferencias.aprobar']);
        expect(await svc.temasDe({ id: 3, rol_id: 2 }, 8)).toEqual(['Solicitudes por aprobar', 'Diferencias por resolver']);
    });

    test('jefatura que solo ve diferencias: «por revisar»', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['inventario.ver', 'inventario.transferencias.diferencias_ver']);
        expect(await svc.temasDe({ id: 4, rol_id: 3 }, 8)).toEqual(['Diferencias por revisar']);
    });

    test('la obra: materiales por recibir; la asistencia solo si la hora es desde el mediodía', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['inventario.ver', 'inventario.transferencias.recibir', 'asistencia.guardar']);
        expect(await svc.temasDe({ id: 9, rol_id: 7, obra_id: 2 }, 8)).toEqual(['Materiales por recibir', 'Su obra todavía no pasa lista (en preparación)']);
        expect(await svc.temasDe({ id: 9, rol_id: 7, obra_id: 2 }, 12))
            .toEqual(['Materiales por recibir', 'Asistencia de hoy sin registrar', 'Su obra todavía no pasa lista (en preparación)']);
    });

    test('RR.HH: papeles laborales y contratos', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['documentos.laborales.emitir', 'documentos.ver', 'trabajadores.ver']);
        expect(await svc.temasDe({ id: 6, rol_id: 4 }, 8)).toEqual(['Papeles laborales atrasados', 'Contratos vencidos o por vencer']);
    });

    test('don Luis: un solo resumen', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['inicio.gerencia', 'inventario.ver', 'inventario.transferencias.aprobar']);
        expect(await svc.temasDe({ id: 5, rol_id: 6 }, 8)).toEqual(['Lo que espera su decisión, en un solo resumen']);
    });

    test('don Luis con el aviso de asistencia (mig 159, Marcos 2026-11-26): su resumen y, aparte, el «Importante»', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['inicio.gerencia', 'asistencia.ver', 'asistencia.dias_pasados']);
        expect(await svc.temasDe({ id: 5, rol_id: 6 }, 8)).toEqual([
            'Lo que espera su decisión, en un solo resumen',
            'Obras que no pasaron la lista (importante)',
            'Obras en preparación con trabajadores (importante)',
        ]);
    });

    test('nada que contar: no consulta nada más que sus permisos', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['asistencia.ver']);
        expect(await svc.temasDe({ id: 8, rol_id: 5 }, 8)).toEqual([]);
        expect(db.query).not.toHaveBeenCalled();
        expect(transferencias.inicioPerfil).not.toHaveBeenCalled();
    });
});

describe('lo pendiente de cada cargo', () => {
    test('quien aprueba: por aprobar y diferencias por resolver, lo más antiguo primero', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['inventario.ver', 'inventario.transferencias.aprobar']);
        transferencias.inicioPerfil.mockResolvedValue(circuito({ puede: { aprobar: true }, c: { pedida: etapa(3, 2), diferencias: { ...etapa(1, 5), items: 2 } } }));
        const items = await svc.pendientesDe({ id: 3, rol_id: 2 }, 8);
        expect(items.map(i => i.clave)).toEqual(['diferencias', 'aprobar']);
        expect(items[1].texto).toBe('3 solicitudes por aprobar');
    });

    test('la obra: aprobadas o en camino por recibir (no lo que pidió y espera)', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['inventario.ver', 'inventario.transferencias.recibir', 'inventario.transferencias.solicitar']);
        transferencias.inicioPerfil.mockResolvedValue(circuito({ puede: { recibir: true }, c: { pedida: etapa(4, 1), aprobada: etapa(1, 2), despachada: etapa(1, 1) } }));
        const items = await svc.pendientesDe({ id: 9, rol_id: 7, obra_id: 2 }, 8);
        expect(items).toEqual([expect.objectContaining({ clave: 'recibir', n: 2, texto: '2 solicitudes aprobadas por recibir', dias: 2 })]);
    });

    test('asistencia de hoy sin registrar: solo desde el mediodía y con «Guardar asistencia»', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['asistencia.guardar']);
        db.query.mockResolvedValue([[{ obra: 'Toesca 2770', activa: 1, finalizada: 0, n: 0 }]]);
        expect(await svc.pendientesDe({ id: 9, rol_id: 7, obra_id: 2 }, 8)).toEqual([]);
        const items = await svc.pendientesDe({ id: 9, rol_id: 7, obra_id: 2 }, 12);
        expect(items[0]).toMatchObject({ clave: 'asistencia', texto: 'la asistencia de hoy en Toesca 2770 sin registrar' });
    });

    test('al día: sin pendientes → no hay mensaje', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['inventario.ver', 'inventario.transferencias.aprobar']);
        transferencias.inicioPerfil.mockResolvedValue(circuito({ puede: { aprobar: true } }));
        const items = await svc.pendientesDe({ id: 3, rol_id: 2 }, 12);
        expect(items).toEqual([]);
        expect(svc.mensajeDe(items)).toBeNull();
    });

    test('don Luis: un solo resumen con los temas de su Inicio de gerencia', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['inicio.gerencia', 'inventario.ver']);
        gerencia.getGerencia.mockResolvedValue({ solicitudes: { total: 2 }, contratos: { vencidos: 1, por_vencer: 0 }, perdidas: { n: 0, total: 150000 } });
        const items = await svc.pendientesDe({ id: 5, rol_id: 6 }, 12);
        expect(items).toHaveLength(1);
        expect(svc.mensajeDe(items)).toEqual({
            titulo: '2 temas esperan su decisión',
            cuerpo: '2 solicitudes trabadas, 1 contrato vencido o por vencer. Revíselos en Bóveda.',
            url: '/',
        });
        expect(transferencias.inicioPerfil).not.toHaveBeenCalled();
    });
});

describe('el mensaje, en «usted» y con los días', () => {
    test('uno solo, con varios: «La más antigua lleva N días esperando»', () => {
        expect(svc.mensajeDe([{ clave: 'aprobar', n: 3, texto: '3 solicitudes por aprobar', dias: 2, url: '/inventario?tab=transferencias' }])).toEqual({
            titulo: 'Tiene 3 solicitudes por aprobar',
            cuerpo: 'La más antigua lleva 2 días esperando. Revise en Bóveda.',
            url: '/inventario?tab=transferencias',
        });
    });

    test('uno solo, de una: «Lleva 1 día esperando»; de hoy: «Llegó hoy»', () => {
        expect(svc.mensajeDe([{ clave: 'fichas', n: 1, texto: '1 ficha de ingreso por aprobar', dias: 1, url: '/x' }]).cuerpo).toBe('Lleva 1 día esperando. Revise en Bóveda.');
        expect(svc.mensajeDe([{ clave: 'fichas', n: 1, texto: '1 ficha de ingreso por aprobar', dias: 0, url: '/x' }]).cuerpo).toBe('Llegó hoy. Revise en Bóveda.');
    });

    test('varios temas: los cuenta y dice los días de cada uno', () => {
        const m = svc.mensajeDe([
            { clave: 'diferencias', n: 1, texto: '1 diferencia por resolver', dias: 5, url: '/inventario' },
            { clave: 'aprobar', n: 3, texto: '3 solicitudes por aprobar', dias: 0, url: '/inventario' },
        ]);
        expect(m.titulo).toBe('Tiene 2 pendientes en Bóveda');
        expect(m.cuerpo).toBe('1 diferencia por resolver (lleva 5 días) · 3 solicitudes por aprobar (desde hoy). Revise en Bóveda.');
    });

    test('asistencia: «Regístrela en Bóveda»', () => {
        expect(svc.mensajeDe([{ clave: 'asistencia', n: 1, texto: 'la asistencia de hoy en Toesca 2770 sin registrar', dias: 0, url: '/asistencia' }])).toEqual({
            titulo: 'Asistencia de hoy pendiente',
            cuerpo: 'Tiene la asistencia de hoy en Toesca 2770 sin registrar. Regístrela en Bóveda.',
            url: '/asistencia',
        });
    });
});

describe('la ronda', () => {
    const ids = { 'leonardolopez@lols.cl': 3, 'paulamartinez@lols.cl': 4 };
    const usuarios = (sql, params) => [[{ id: ids[params[0]] ?? 20, nombre: 'X', rol_id: 2 }]];

    test('a todas las personas del horario, una sola vez: si ya se le mandó hoy a esta hora, se salta', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['inventario.ver', 'inventario.transferencias.aprobar']);
        transferencias.inicioPerfil.mockResolvedValue(circuito({ puede: { aprobar: true }, c: { pedida: etapa(2, 1) } }));
        db.query.mockImplementation(async (sql, params) => {
            const s = String(sql);
            if (s.startsWith('SELECT id, nombre, rol_id, obra_id, bodega_id FROM usuarios WHERE email = ?')) return usuarios(s, params);
            if (s.startsWith('SELECT COUNT(*) AS n FROM avisos_celular_envios')) return [[{ n: 0 }]];
            if (s.startsWith('INSERT IGNORE INTO avisos_celular_envios')) return [{ affectedRows: params[0] === 3 ? 1 : 0 }];
            return [{ affectedRows: 1 }];
        });
        const r = await svc.enviarRonda(8, '2026-11-03');
        expect(avisos.enviarA).toHaveBeenCalledTimes(1);
        expect(avisos.enviarA.mock.calls[0][0]).toEqual([3]);
        expect(avisos.enviarA.mock.calls[0][1]).toMatchObject({ titulo: 'Tiene 2 solicitudes por aprobar', etiqueta: 'pendientes-8', computadorSoloSiNoEsta: true });
        expect(r).toMatch(/1 avisado\(s\)/);
        expect(r).toMatch(/9 ya enviado\(s\)/);
        // Las 10 personas, también Paula y don Luis (antes tenían otras horas).
        const correos = db.query.mock.calls.filter(([s]) => String(s).startsWith('SELECT id, nombre')).map(([, p]) => p[0]);
        expect(correos).toHaveLength(10);
        expect(correos).toEqual(expect.arrayContaining(['paulamartinez@lols.cl', 'luislazcano@lols.cl']));
    });

    test('una vez al día: si hoy ya se le mandó a otra hora (se cambió la hora), no se repite', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['inventario.ver', 'inventario.transferencias.aprobar']);
        transferencias.inicioPerfil.mockResolvedValue(circuito({ puede: { aprobar: true }, c: { pedida: etapa(2, 1) } }));
        db.query.mockImplementation(async (sql, params) => {
            const s = String(sql);
            if (s.startsWith('SELECT id, nombre, rol_id, obra_id, bodega_id FROM usuarios WHERE email = ?')) return usuarios(s, params);
            if (s.startsWith('SELECT COUNT(*) AS n FROM avisos_celular_envios')) return [[{ n: 1 }]];
            return [{ affectedRows: 1 }];
        });
        const r = await svc.enviarRonda(10, '2026-11-03');
        expect(avisos.enviarA).not.toHaveBeenCalled();
        expect(db.query.mock.calls.some(([s]) => String(s).startsWith('INSERT IGNORE INTO avisos_celular_envios'))).toBe(false);
        expect(r).toMatch(/10 ya enviado\(s\)/);
    });

    test('RR.HH. (asistencia.dias_pasados): el «Importante» de obras sin lista va primero y aparte (Marcos 2026-11-18)', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['asistencia.ver', 'asistencia.dias_pasados']);
        sinListaSvc.getSinLista.mockResolvedValue({
            hoy: '2026-11-18', dias: ['2026-11-17', '2026-11-16'],
            obras: [{ obra: 'DOMEYKO', encargado: 'Pedro Soto', dias: [{ fecha: '2026-11-17' }] }],
        });
        db.query.mockImplementation(async (sql, params) => {
            const s = String(sql);
            if (s.startsWith('SELECT id, nombre, rol_id, obra_id, bodega_id FROM usuarios WHERE email = ?')) return usuarios(s, params);
            if (s.startsWith('SELECT COUNT(*) AS n FROM avisos_celular_envios')) return [[{ n: 0 }]];
            if (s.startsWith('INSERT IGNORE INTO avisos_celular_envios')) return [{ affectedRows: params[0] === 4 ? 1 : 0 }];
            return [{ affectedRows: 1 }];
        });
        const r = await svc.enviarRonda(8, '2026-11-18');
        expect(avisos.enviarA).toHaveBeenCalledTimes(1);
        expect(avisos.enviarA.mock.calls[0][0]).toEqual([4]);
        expect(avisos.enviarA.mock.calls[0][1]).toMatchObject({
            titulo: 'Importante: una obra no pasó la lista',
            cuerpo: 'DOMEYKO no pasó la lista ayer, martes 17. Encargado: Pedro Soto. Toque para pasarla o pedirla.',
            etiqueta: 'importante-sin-lista', importante: true,
        });
        expect(r).toMatch(/1 avisado\(s\)/);
        // Se calcula una sola vez por ronda.
        expect(sinListaSvc.getSinLista).toHaveBeenCalledTimes(1);
    });

    test('obra en preparación con trabajadores: al jefe de esa obra y a RR.HH. (Marcos 2026-11-20, mig 156)', async () => {
        sinListaSvc.getEnPreparacion.mockResolvedValue({ hoy: '2026-11-20', obras: [{ obra_id: 2, obra: 'BASCUÑAN 991', encargado: null, dotacion: 7 }] });
        // 3 = jefe de BASCUÑAN (obra_id 2); 4 = RR.HH.; el resto, jefe de otra obra.
        permisos.getPermisosEfectivos.mockImplementation(async (id) => (id === 4
            ? ['asistencia.ver', 'asistencia.dias_pasados'] : ['asistencia.ver', 'asistencia.guardar']));
        db.query.mockImplementation(async (sql, params) => {
            const s = String(sql);
            if (s.startsWith('SELECT id, nombre, rol_id, obra_id, bodega_id FROM usuarios WHERE email = ?')) {
                const id = ids[params[0]] ?? 20;
                return [[{ id, nombre: 'X', rol_id: 2, obra_id: id === 3 ? 2 : 9 }]];
            }
            if (s.startsWith('SELECT COUNT(*) AS n FROM avisos_celular_envios')) return [[{ n: 0 }]];
            if (s.startsWith('INSERT IGNORE INTO avisos_celular_envios')) return [{ affectedRows: [3, 4, 20].includes(params[0]) ? 1 : 0 }];
            return [{ affectedRows: 1 }];
        });
        await svc.enviarRonda(8, '2026-11-20');
        const a = (id) => avisos.enviarA.mock.calls.filter(c => c[0][0] === id).map(c => c[1]);
        expect(a(3)).toEqual([expect.objectContaining({
            titulo: 'BASCUÑAN 991 todavía no pasa lista',
            cuerpo: 'Tiene 7 trabajadores. Si ya empezaron a trabajar, guarde la lista de hoy en Asistencia.',
            url: '/asistencia', etiqueta: 'aviso-preparacion',
        })]);
        expect(a(4)).toEqual([expect.objectContaining({
            titulo: 'Importante: obra en preparación con trabajadores',
            cuerpo: 'BASCUÑAN 991 tiene 7 trabajadores y nadie ha pasado la lista. ¿Ya empezó?',
            etiqueta: 'importante-preparacion', importante: true,
        })]);
        // El jefe de otra obra no recibe nada; se calcula una sola vez.
        expect(a(20)).toEqual([]);
        expect(sinListaSvc.getEnPreparacion).toHaveBeenCalledTimes(1);
    });

    test('varias obras en preparación: RR.HH. las recibe juntas', () => {
        const o = (obra) => ({ obra_id: obra.length, obra, dotacion: 3 });
        expect(svc.mensajePreparacionRrhh({ obras: [o('A'), o('BB')] })).toEqual({
            titulo: 'Importante: 2 obras en preparación con trabajadores',
            cuerpo: 'A y BB tienen trabajadores y nadie ha pasado la lista. ¿Ya empezaron?',
            url: '/',
        });
        expect(svc.mensajePreparacionRrhh({ obras: [] })).toBeNull();
        expect(svc.mensajePreparacionJefe({ obras: [o('A')] }, 99)).toBeNull();
    });
});

describe('el aviso «Importante»: solo el último día hábil', () => {
    const obra = (nombre, fechas, encargado = null) => ({ obra: nombre, encargado, dias: fechas.map(fecha => ({ fecha })) });

    test('sin obras del último día hábil (solo días viejos) → nada', () => {
        expect(svc.mensajeImportante({ hoy: '2026-11-18', dias: ['2026-11-17', '2026-11-16'], obras: [obra('ULA', ['2026-11-16'])] })).toBeNull();
        expect(svc.mensajeImportante(null)).toBeNull();
    });

    test('un lunes: el último hábil es «el viernes 13»; varias obras', () => {
        const m = svc.mensajeImportante({
            hoy: '2026-11-16', dias: ['2026-11-13'],
            obras: [obra('DOMEYKO', ['2026-11-13']), obra('GORBEA', ['2026-11-13']), obra('ULA', ['2026-11-13'])],
        });
        expect(m).toEqual({
            titulo: 'Importante: 3 obras no pasaron la lista',
            cuerpo: 'DOMEYKO, GORBEA y ULA no pasaron la lista el viernes 13. Toque para pasarlas o pedirlas.',
            url: '/',
        });
    });

    test('la franja «Active los avisos» lo cuenta entre sus temas', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['asistencia.ver', 'asistencia.dias_pasados']);
        expect(await svc.temasDe({ id: 1, rol_id: 2 }, 8))
            .toEqual(['Obras que no pasaron la lista (importante)', 'Obras en preparación con trabajadores (importante)']);
    });
});

describe('quién trabaja en el computador (también se le piden los avisos ahí)', () => {
    test('Paula, Matías, Daphne, Héctor Herrera y don Luis sí; Leonardo no; mayúsculas no importan', () => {
        for (const e of ['paulamartinez@lols.cl', 'matiasmillanao@lols.cl', 'daphnelazcano@lols.cl', 'hectorherrera@lols.cl', 'LuisLazcano@lols.cl']) {
            expect(svc.debeActivarComputador(e)).toBe(true);
        }
        expect(svc.debeActivarComputador('leonardolopez@lols.cl')).toBe(false);
        expect(svc.debeActivarComputador('nadie@lols.cl')).toBe(false);
    });
});

describe('ventas de vehículos sin cerrar (mig 165, dueño 01-dic-2026)', () => {
    const TKKH = { id: 5, vehiculo_id: 9, patente: 'TKKH-37', marca: 'RAM', modelo: 'Rampage', fecha_venta: '2026-11-30', faltantes: ['comprobante', 'gps'], dias: 2 };
    const BBCL = { id: 6, vehiculo_id: 10, patente: 'BBCL-11', marca: 'Toyota', modelo: 'Hilux', fecha_venta: '2026-11-29', faltantes: ['tag'], dias: 1 };

    test('quien ve Vehículos: un pendiente con la patente y lo que falta; lleva a Vendidos', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['vehiculos.ver']);
        vehiculos.ventasSinCerrar.mockResolvedValue([TKKH]);
        const items = await svc.pendientesDe({ id: 8, rol_id: 5 }, 8);
        expect(items).toEqual([expect.objectContaining({ clave: 'ventas', n: 1, dias: 2, url: '/vehiculos?vendidos=1' })]);
        expect(svc.mensajeDe(items)).toEqual({
            titulo: 'Tiene 1 venta de vehículo sin cerrar',
            cuerpo: 'TKKH-37: falta comprobante de venta y baja del GPS. Complételo en Vehículos → Vendidos.',
            url: '/vehiculos?vendidos=1',
        });
    });

    test('varias: el título las cuenta; sin ventas abiertas no hay pendiente', async () => {
        const m = svc.mensajeDe([svc.itemVentas([TKKH, BBCL])]);
        expect(m).toMatchObject({ titulo: 'Tiene 2 ventas de vehículos sin cerrar', cuerpo: 'TKKH-37 y BBCL-11. Complételo en Vehículos → Vendidos.' });
        const cinco = ['A', 'B', 'C', 'D', 'E'].map((x, i) => ({ ...TKKH, id: i, patente: `${x}${x}${x}${x}-1${i}`, faltantes: ['comprobante', 'seguro', 'tag', 'gps'] }));
        const m5 = svc.mensajeDe([svc.itemVentas(cinco)]);
        expect(m5.cuerpo).toBe('AAAA-10, BBBB-11, CCCC-12 y 2 más. Complételo en Vehículos → Vendidos.');
        // El peor caso de una sola venta cabe en el tope del aviso (180).
        expect(svc.mensajeDe([svc.itemVentas([{ ...TKKH, faltantes: ['comprobante', 'seguro', 'tag', 'gps'] }])]).cuerpo.length).toBeLessThanOrEqual(180);
        permisos.getPermisosEfectivos.mockResolvedValue(['vehiculos.ver']);
        expect(await svc.pendientesDe({ id: 8, rol_id: 5 }, 8)).toEqual([]);
    });

    test('sin permiso de Vehículos no se consulta', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['asistencia.ver']);
        vehiculos.ventasSinCerrar.mockResolvedValue([TKKH]);
        expect(await svc.pendientesDe({ id: 8, rol_id: 5 }, 8)).toEqual([]);
        expect(vehiculos.ventasSinCerrar).not.toHaveBeenCalled();
    });

    test('la franja: el tema para quien ve Vehículos; don Luis lo recibe en su resumen', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['vehiculos.ver']);
        expect(await svc.temasDe({ id: 8, rol_id: 5 }, 8)).toEqual(['Ventas de vehículos sin cerrar']);
        permisos.getPermisosEfectivos.mockResolvedValue(['inicio.gerencia', 'vehiculos.ver']);
        gerencia.getGerencia.mockResolvedValue({ ventas: { total: 1, lista: [TKKH] } });
        const items = await svc.pendientesDe({ id: 5, rol_id: 6 }, 8);
        expect(svc.mensajeDe(items).cuerpo).toBe('1 venta de vehículo sin cerrar. Revíselos en Bóveda.');
    });

    test('fuera del horario: se le pide activar solo si ve Vehículos y hay ventas abiertas', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['vehiculos.ver']);
        expect(await svc.pedidoActivar({ id: 50, rol_id: 3, email: 'otro@lols.cl' }, 8)).toEqual({ debe: false, temas: [] });
        vehiculos.ventasSinCerrar.mockResolvedValue([TKKH]);
        expect(await svc.pedidoActivar({ id: 50, rol_id: 3, email: 'otro@lols.cl' }, 8)).toEqual({ debe: true, temas: ['Ventas de vehículos sin cerrar'] });
        permisos.getPermisosEfectivos.mockResolvedValue(['asistencia.ver']);
        expect(await svc.pedidoActivar({ id: 51, rol_id: 3, email: 'otro2@lols.cl' }, 8)).toEqual({ debe: false, temas: [] });
    });

    test('en el horario: igual que antes (sus temas de siempre)', async () => {
        permisos.getPermisosEfectivos.mockResolvedValue(['trabajadores.solicitud.aprobar']);
        expect(await svc.pedidoActivar({ id: 3, rol_id: 2, email: 'leonardolopez@lols.cl' }, 8)).toEqual({ debe: true, temas: ['Fichas de ingreso por aprobar'] });
    });

    const ronda = (extra) => db.query.mockImplementation(async (sql, params) => {
        const q = String(sql);
        if (q.startsWith('SELECT id, nombre, rol_id, obra_id, bodega_id FROM usuarios WHERE email = ?')) return [[]]; // el horario no existe aquí
        if (q.startsWith('SELECT id, nombre, email, rol_id FROM usuarios WHERE activo = 1')) return [extra];
        if (q.startsWith('SELECT COUNT(*) AS n FROM avisos_celular_envios')) return [[{ n: 0 }]];
        if (q.startsWith('INSERT IGNORE INTO avisos_celular_envios')) return [{ affectedRows: 1 }];
        return [{ affectedRows: 1 }];
    });

    test('la ronda: fuera del horario, quien ve Vehículos recibe SOLO el aviso de ventas', async () => {
        vehiculos.ventasSinCerrar.mockResolvedValue([TKKH]);
        permisos.getPermisosEfectivos.mockImplementation(async (id) => (id === 50 ? ['vehiculos.ver', 'inventario.ver'] : ['asistencia.ver']));
        ronda([
            { id: 50, nombre: 'Rodrigo', email: 'rodrigo@lols.cl', rol_id: 3 },
            { id: 51, nombre: 'Sin permiso', email: 'nadie@lols.cl', rol_id: 4 },
            { id: 3, nombre: 'Leonardo', email: 'LeonardoLopez@lols.cl', rol_id: 2 }, // del horario: no se repite
        ]);
        const r = await svc.enviarRonda(8, '2026-12-02');
        expect(vehiculos.ventasSinCerrar).toHaveBeenCalledWith('2026-12-02');
        expect(avisos.enviarA).toHaveBeenCalledTimes(1);
        expect(avisos.enviarA.mock.calls[0][0]).toEqual([50]);
        expect(avisos.enviarA.mock.calls[0][1]).toMatchObject({ titulo: 'Tiene 1 venta de vehículo sin cerrar', url: '/vehiculos?vendidos=1', etiqueta: 'pendientes-8' });
        expect(transferencias.inicioPerfil).not.toHaveBeenCalled(); // no se le prenden los otros recordatorios
        expect(r).toMatch(/1 avisado\(s\) \(1 solo por ventas de vehículos\)/);
    });

    test('la ronda: sin ventas abiertas no recorre a nadie fuera del horario', async () => {
        ronda([{ id: 50, nombre: 'Rodrigo', email: 'rodrigo@lols.cl', rol_id: 3 }]);
        await svc.enviarRonda(8, '2026-12-02');
        expect(db.query.mock.calls.some(([q]) => String(q).startsWith('SELECT id, nombre, email, rol_id FROM usuarios'))).toBe(false);
        expect(avisos.enviarA).not.toHaveBeenCalled();
    });

    test('la ronda: sin celular activo se libera la reserva (lo reintenta en la ventana)', async () => {
        vehiculos.ventasSinCerrar.mockResolvedValue([TKKH]);
        permisos.getPermisosEfectivos.mockResolvedValue(['vehiculos.ver']);
        avisos.enviarA.mockResolvedValueOnce({ enviados: 0, fallidos: 0 });
        ronda([{ id: 50, nombre: 'Rodrigo', email: 'rodrigo@lols.cl', rol_id: 3 }]);
        const r = await svc.enviarRonda(8, '2026-12-02');
        expect(db.query.mock.calls.some(([q, p]) => String(q).startsWith('DELETE FROM avisos_celular_envios') && p[0] === 50)).toBe(true);
        expect(r).toMatch(/1 sin celular activo/);
    });
});
