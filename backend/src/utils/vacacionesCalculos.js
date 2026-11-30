/**
 * Saldo de vacaciones (feriado legal) — módulo PURO, sin DB. Regla en docs/reglas/rrhh-trabajadores.md
 * § Vacaciones (mig 164).
 *
 *  · GANADO: 1,25 días hábiles por mes completo + 1,25/30 por cada día suelto (15 al año; mismo cálculo
 *    que la DT usa para el feriado proporcional, art. 67 y 73). Ambos extremos inclusive.
 *  · USADO: días V que caen lunes a viernes y no son feriado (art. 69: el sábado es inhábil para el
 *    feriado). El período V marca todos los días corridos; aquí solo cuentan los hábiles.
 *  · INICIO del conteo: el día siguiente al corte del saldo inicial (si es del período actual) o el
 *    ingreso del período actual. Lo anterior ya está dentro del saldo inicial o se pagó en un finiquito.
 *
 * Fechas siempre 'YYYY-MM-DD'; feriados = Set de 'YYYY-MM-DD'.
 */
const { sumarDias } = require('./fechaChile');
const { esHabil } = require('./tenenciaTerreno');

const DIAS_POR_MES = 1.25;
const DIAS_POR_ANIO = 15;
const TOPE_ACUMULACION = 30; // art. 70: hasta 2 períodos
const DIAS_SIN_SALDO = 30;   // ingresó >30 días antes de su primera asistencia en Bóveda

const redondear = (n) => Math.round(n * 100) / 100;

const partes = (iso) => iso.split('-').map(Number);
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Suma `k` meses a `iso`; si el día no existe en el mes destino, queda en el último día de ese mes. */
function sumarMeses(iso, k) {
    const [y, m, d] = partes(iso);
    const ultimo = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m - 1 + k, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

/** Meses completos y días sueltos de [desde, hasta] (ambos inclusive). */
function mesesYDias(desde, hasta) {
    if (!desde || !hasta || hasta < desde) return { meses: 0, dias: 0 };
    const fin = sumarDias(hasta, 1); // exclusivo
    const [y1, m1] = partes(desde);
    const [y2, m2] = partes(fin);
    let meses = (y2 - y1) * 12 + (m2 - m1);
    while (meses > 0 && sumarMeses(desde, meses) > fin) meses -= 1;
    return { meses, dias: diasEntre(sumarMeses(desde, meses), fin) };
}

/** Días hábiles de feriado ganados en [desde, hasta]. */
function ganado(desde, hasta) {
    const { meses, dias } = mesesYDias(desde, hasta);
    return redondear(meses * DIAS_POR_MES + dias * (DIAS_POR_MES / 30));
}

/** Días hábiles (lun-vie, no feriado) en [desde, hasta]. */
function diasHabilesEntre(desde, hasta, feriados = new Set()) {
    if (!desde || !hasta || hasta < desde) return 0;
    let n = 0;
    for (let d = desde; d <= hasta; d = sumarDias(d, 1)) if (esHabil(d, feriados)) n += 1;
    return n;
}

/**
 * Feriado proporcional en días CORRIDOS (método DT): desde el día siguiente a `baja` se recorren los
 * días hábiles enteros sumando los sábados, domingos y feriados que caen en medio; la fracción va al final.
 */
function habilesACorridos(habiles, baja, feriados = new Set()) {
    if (!(habiles > 0)) return 0;
    const enteros = Math.floor(habiles + 1e-9);
    const fraccion = redondear(habiles - enteros);
    let corridos = 0;
    let contados = 0;
    for (let d = sumarDias(baja, 1); contados < enteros; d = sumarDias(d, 1)) {
        corridos += 1;
        if (esHabil(d, feriados)) contados += 1;
    }
    return redondear(corridos + fraccion);
}

/**
 * Saldo de un trabajador.
 * @param {object} p
 * @param {string} p.ingreso           fecha de ingreso del período ACTUAL
 * @param {{id, fecha, dias}|null} p.inicial  saldo inicial vigente (disponible al cierre de `fecha`)
 * @param {Array<{id, fecha, dias}>} p.ajustes  ajustes vigentes (+/-)
 * @param {string[]} p.fechasV          días con V (fila vigente), cualquier fecha
 * @param {string} p.hoy                hasta dónde se gana y se toma
 * @param {Set<string>} p.feriados
 * @param {string|null} p.primeraAsistencia  primera fila de asistencia del trabajador en Bóveda
 */
function saldoDe({ ingreso, inicial = null, ajustes = [], fechasV = [], hoy, feriados = new Set(), primeraAsistencia = null }) {
    if (!ingreso || !hoy) return null;
    const inicialVale = inicial && inicial.fecha >= ingreso ? inicial : null;
    const inicio = inicialVale ? sumarDias(inicialVale.fecha, 1) : ingreso;
    const base = inicialVale ? Number(inicialVale.dias) : 0;

    const gan = ganado(inicio, hoy);
    let tomados = 0;
    let programados = 0;
    for (const f of new Set(fechasV)) {
        if (f < inicio || !esHabil(f, feriados)) continue;
        if (f <= hoy) tomados += 1; else programados += 1;
    }
    // Cuentan los ajustes del período actual cargados DESPUÉS del saldo inicial vigente (cargar un saldo
    // nuevo los absorbe: el saldo al corte ya los incluye).
    const aj = redondear(ajustes
        .filter(a => a.fecha >= ingreso && (!inicialVale || Number(a.id) > Number(inicialVale.id)))
        .reduce((s, a) => s + Number(a.dias), 0));
    const disponible = redondear(base + gan - tomados + aj);
    const aniversario = sumarMeses(ingreso, 12);
    const desdeBoveda = primeraAsistencia || hoy;

    return {
        ingreso,
        inicio_conteo: inicio,
        saldo_inicial: inicialVale ? { fecha: inicialVale.fecha, dias: base } : null,
        ganado: gan,
        tomados,
        programados,
        ajustes: aj,
        disponible,
        despues_programado: redondear(disponible - programados),
        derecho_desde: aniversario > hoy ? aniversario : null,
        acumula: disponible > TOPE_ACUMULACION,
        sin_saldo_inicial: !inicialVale && diasEntre(ingreso, desdeBoveda) > DIAS_SIN_SALDO,
    };
}

module.exports = {
    DIAS_POR_MES, DIAS_POR_ANIO, TOPE_ACUMULACION, DIAS_SIN_SALDO,
    redondear, sumarMeses, mesesYDias, ganado, diasHabilesEntre, habilesACorridos, saldoDe,
};
