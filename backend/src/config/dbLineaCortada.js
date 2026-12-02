/**
 * Línea a MySQL cortada (2026-12-02). El 1-12 en producción Mauricio (Soporte) y Matías (Gestiones · trabajadores)
 * vieron «write ECONNRESET» como «falla del servidor». Causa PROBABLE: la consulta salió por una conexión del pool
 * que el hosting había cortado de golpe (sin cierre ordenado). Un cierre ordenado (KILL) mysql2 ya lo aguantaba
 * (probado contra MySQL real), así que la capa que importa es la 2.
 *
 * Tres capas (`db.js`):
 *   1. Higiene: el pool cierra él las conexiones quietas (`maxIdle` < `connectionLimit` + `idleTimeout`). Sin
 *      `maxIdle` menor que el límite, mysql2 NUNCA cierra una conexión quieta (quedan horas expuestas a un corte).
 *   2. `query`/`execute` reintentan solo si es seguro:
 *      - la consulta NO alcanzó a salir («write ECONNRESET», EPIPE, conexión ya cerrada) → cualquier SQL;
 *      - se cortó DESPUÉS de enviarla → solo lecturas (SELECT/SHOW): una escritura pudo quedar hecha.
 *      `getConnection` (transacciones) prueba la conexión con un ping antes de entregarla; dentro de una
 *      transacción no se reintenta nada.
 *   3. Si igual falla, el error sale marcado (`lineaCortada`: 'repetible' | 'quizas_hecha') y `errorHandler` lo
 *      explica en castellano (a una escritura que pudo quedar hecha no le dice «intente de nuevo» a secas).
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

/**
 * Marca el error que igual falló para que errorHandler lo explique: 'repetible' (no salió, o era una lectura)
 * o 'quizas_hecha' (una escritura cortada después de enviarla: pudo quedar guardada).
 */
const marcar = (err, query) => {
    if (esLineaCortada(err)) err.lineaCortada = query === undefined || sePuedeReintentar(err, query) ? 'repetible' : 'quizas_hecha';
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
                if (!sePuedeReintentar(err, query) || intento > REINTENTOS) throw marcar(err, query);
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
