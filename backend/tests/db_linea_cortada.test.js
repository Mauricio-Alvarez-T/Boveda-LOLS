/**
 * Línea a MySQL cortada (2026-12-02): «write ECONNRESET» de Mauricio y Matías en prod el 1-12.
 * Se reintenta solo lo seguro; si igual falla, el error sale marcado para errorHandler.
 * Los errores imitan lo que entrega mysql2/promise (sin `syscall` ni `fatal`: solo message/code/errno).
 */
const { envolverPool, esLineaCortada, sePuedeReintentar, REINTENTOS } = require('../src/config/dbLineaCortada');

const err = (message, code) => Object.assign(new Error(message), code ? { code } : {});
const NO_SALIO = () => err('write ECONNRESET', 'ECONNRESET');
const TRAS_ENVIAR = () => err('read ECONNRESET', 'ECONNRESET');
const PERDIDA = () => err('Connection lost: The server closed the connection.', 'PROTOCOL_CONNECTION_LOST');
const CERRADA = () => err("Can't add new command when connection is in closed state");

function poolFalso(fallas) {
    const query = jest.fn(async () => {
        const f = fallas.shift();
        if (f) throw f();
        return [[{ ok: 1 }], []];
    });
    const conns = [];
    const pool = {
        query,
        execute: query,
        getConnection: jest.fn(async () => {
            const f = fallas.shift();
            const c = { ping: jest.fn(async () => { if (f) throw f(); }), destroy: jest.fn() };
            conns.push(c);
            return c;
        }),
    };
    return { pool, query, conns };
}

describe('qué se considera línea cortada y qué se reintenta', () => {
    test('no alcanzó a salir → se reintenta cualquier SQL, también una escritura', () => {
        expect(sePuedeReintentar(NO_SALIO(), 'UPDATE x SET a = 1')).toBe(true);
        expect(sePuedeReintentar(err('write EPIPE', 'EPIPE'), 'INSERT INTO x VALUES (1)')).toBe(true);
        expect(sePuedeReintentar(CERRADA(), { sql: 'DELETE FROM x' })).toBe(true);
    });

    test('se cortó después de enviarla → solo lecturas', () => {
        expect(sePuedeReintentar(TRAS_ENVIAR(), '  select * from x')).toBe(true);
        expect(sePuedeReintentar(PERDIDA(), { sql: 'SHOW TABLES' })).toBe(true);
        expect(sePuedeReintentar(TRAS_ENVIAR(), 'UPDATE x SET a = 1')).toBe(false);
        expect(sePuedeReintentar(PERDIDA(), 'INSERT INTO x VALUES (1)')).toBe(false);
    });

    test('errores del SQL o de datos no son línea cortada', () => {
        expect(esLineaCortada(err('Duplicate entry', 'ER_DUP_ENTRY'))).toBe(false);
        expect(esLineaCortada(err('boom'))).toBe(false);
        expect(sePuedeReintentar(err('Duplicate entry', 'ER_DUP_ENTRY'), 'SELECT 1')).toBe(false);
        expect(esLineaCortada(TRAS_ENVIAR())).toBe(true);
    });
});

describe('envolverPool', () => {
    test('query: un «write ECONNRESET» se reintenta y responde', async () => {
        const { pool, query } = poolFalso([NO_SALIO]);
        const logger = { warn: jest.fn() };
        envolverPool(pool, logger);
        await expect(pool.query('UPDATE x SET a = ?', [1])).resolves.toEqual([[{ ok: 1 }], []]);
        expect(query).toHaveBeenCalledTimes(2);
        expect(query.mock.calls[1]).toEqual(['UPDATE x SET a = ?', [1]]);
        expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    test('query: una escritura cortada después de enviarla NO se repite, y sale marcada', async () => {
        const { pool, query } = poolFalso([TRAS_ENVIAR]);
        envolverPool(pool);
        await expect(pool.query('INSERT INTO x VALUES (1)')).rejects.toMatchObject({ code: 'ECONNRESET', lineaCortada: 'quizas_hecha' });
        expect(query).toHaveBeenCalledTimes(1);
    });

    test(`query: tope de ${REINTENTOS} reintentos; después sale marcada`, async () => {
        const { pool, query } = poolFalso([NO_SALIO, NO_SALIO, NO_SALIO, NO_SALIO]);
        envolverPool(pool);
        await expect(pool.query('SELECT 1')).rejects.toMatchObject({ message: 'write ECONNRESET', lineaCortada: 'repetible' });
        expect(query).toHaveBeenCalledTimes(REINTENTOS + 1);
    });

    test('query: un error de SQL pasa tal cual, sin reintento ni marca', async () => {
        const { pool, query } = poolFalso([() => err('Duplicate entry', 'ER_DUP_ENTRY')]);
        envolverPool(pool);
        const e = await pool.query('INSERT INTO x VALUES (1)').catch(x => x);
        expect(e.code).toBe('ER_DUP_ENTRY');
        expect(e.lineaCortada).toBeUndefined();
        expect(query).toHaveBeenCalledTimes(1);
    });

    test('getConnection: si el ping falla por corte, descarta esa conexión y entrega otra sana', async () => {
        const { pool, conns } = poolFalso([CERRADA]);
        envolverPool(pool);
        const c = await pool.getConnection();
        expect(conns).toHaveLength(2);
        expect(conns[0].destroy).toHaveBeenCalled();
        expect(c).toBe(conns[1]);
        expect(c.destroy).not.toHaveBeenCalled();
    });

    test('getConnection: si todas están cortadas, sale marcada', async () => {
        const { pool, conns } = poolFalso([NO_SALIO, NO_SALIO, NO_SALIO]);
        envolverPool(pool);
        await expect(pool.getConnection()).rejects.toMatchObject({ lineaCortada: 'repetible' });
        expect(conns).toHaveLength(REINTENTOS + 1);
    });
});
