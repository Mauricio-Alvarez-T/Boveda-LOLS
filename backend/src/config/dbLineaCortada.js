/**
 * Línea a MySQL cortada (2026-12-02). El 1-12 en producción Mauricio (Soporte) y Matías (Gestiones · trabajadores)
 * vieron «write ECONNRESET» como «falla del servidor»: Bóveda mandó la consulta por una conexión del pool que el
 * hosting ya había cortado. Repetir lo mismo funcionaba.
 *
 * Tres capas (`db.js`):
 *   1. El pool cierra él las conexiones quietas (`maxIdle` < `connectionLimit` + `idleTimeout`) antes de que el
 *      hosting las corte. Sin `maxIdle` menor que el límite, mysql2 NUNCA cierra una conexión quieta.
 *   2. `query`/`execute` reintentan solo si es seguro:
 *      - la consulta NO alcanzó a salir («write ECONNRESET», EPIPE, conexión ya cerrada) → cualquier SQL;
 *      - se cortó DESPUÉS de enviarla → solo lecturas (SELECT/SHOW): una escritura pudo quedar hecha.
 *      `getConnection` (transacciones) prueba la conexión con un ping antes de entregarla; dentro de una
 *      transacción no se reintenta nada.
 *   3. Si igual falla, el error sale marcado (`lineaCortada`) y `errorHandler` lo explica en castellano.
 *
 * Ojo: mysql2/promise copia a su propio Error solo message/code/errno/sql… (no `syscall` ni `fatal`), por eso
 * «no alcanzó a salir» se reconoce por el mensaje.
 */

/** La consulta nunca llegó a MySQL: la conexión ya estaba cortada al escribir. */
const NO_SALIO = /^(write (ECONNRESET|EPIPE)\b|Can't add new command when connection is in closed state|Can't write in closed state)/;
/** Códigos de conexión cortada (con o sin la consulta enviada). */
const CODIGOS_CORTE = new Set(['ECONNRESET', 'EPIPE', 'PROTOCOL_CONNECTION_LOST']);
/** Veces que se reintenta (cada intento fallido saca esa conexión del pool). */
const REINTENTOS = 2;

const sqlDe = (q) => (typeof q === 'string' ? q : (q && typeof q.sql === 'string' ? q.sql : ''));
const esLectura = (sql) => /^\s*(SELECT|SHOW)\b/i.test(sql);
const noSalio = (err) => !!err && NO_SALIO.test(String(err.message || ''));

/** ¿Es un corte de la conexión con MySQL (y no un error del SQL o de datos)? */
function esLineaCortada(err) {
    return !!err && (noSalio(err) || CODIGOS_CORTE.has(err.code));
}

/** ¿Se puede repetir esta consulta sin riesgo de hacerla dos veces? */
function sePuedeReintentar(err, query) {
    if (noSalio(err)) return true;
    return !!err && CODIGOS_CORTE.has(err.code) && esLectura(sqlDe(query));
}

const marcar = (err) => {
    if (esLineaCortada(err)) err.lineaCortada = true;
    return err;
};

/** Envuelve query/execute/getConnection del pool (mysql2/promise) con los reintentos seguros. */
function envolverPool(pool, logger) {
    const avisar = (que, err, intento) =>
        logger && logger.warn(`[db] conexión a MySQL cortada (${que}); se reintenta`, { err: err.message, intento });

    const conReintento = (original, que) => async function (query, ...resto) {
        for (let intento = 1; ; intento++) {
            try {
                return await original(query, ...resto);
            } catch (err) {
                if (!sePuedeReintentar(err, query) || intento > REINTENTOS) throw marcar(err);
                avisar(que, err, intento);
            }
        }
    };
    pool.query = conReintento(pool.query.bind(pool), 'query');
    pool.execute = conReintento(pool.execute.bind(pool), 'execute');

    const getConnection = pool.getConnection.bind(pool);
    pool.getConnection = async function () {
        for (let intento = 1; ; intento++) {
            const conn = await getConnection();
            try {
                await conn.ping();
                return conn;
            } catch (err) {
                try { conn.destroy(); } catch (_) { /* ya estaba cerrada */ }
                if (!esLineaCortada(err) || intento > REINTENTOS) throw marcar(err);
                avisar('getConnection', err, intento);
            }
        }
    };
    return pool;
}

module.exports = { envolverPool, esLineaCortada, sePuedeReintentar, REINTENTOS };
