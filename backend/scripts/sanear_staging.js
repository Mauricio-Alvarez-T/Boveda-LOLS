/**
 * ============================================================
 *  SANEAR STAGING — quita datos de personas reales de test.boveda.lols.cl
 * ============================================================
 *
 *  ¿Por qué existe?
 *    Staging tenía trabajadores REALES (RUT, domicilio, salud, cuenta bancaria, cédula escaneada)
 *    porque el único procedimiento para poblarlo era importar tablas de producción. Producción es
 *    el lugar legítimo para esos datos; un entorno de pruebas público no.
 *
 *  ¿Cómo se usa?  (no hay SSH: se corre desde un Cron Job de cPanel)
 *    Ver qué haría, sin escribir nada:
 *      cd ~/test-boveda && <NODE> scripts/sanear_staging.js >> ~/saneo.log 2>&1
 *    Aplicar de verdad (purga + siembra):
 *      cd ~/test-boveda && SANEO_STAGING=1 <NODE> scripts/sanear_staging.js --aplicar --sembrar >> ~/saneo.log 2>&1
 *    <NODE> sale de cPanel → Setup Node.js App, p. ej. /home/lolscl/nodevenv/test-boveda/20/bin/node
 *
 *  Flags:
 *    (sin flags)  dry-run: informa y NO escribe. Es el default a propósito.
 *    --aplicar    purga los trabajadores foráneos y sus rastros, y lo del Sitio web (obras, fotos y
 *                 publicaciones) que no sea de un QA reciente. Exige SANEO_STAGING=1.
 *    --sembrar    además siembra el set ficticio (empresas, obras, cargos, trabajadores,
 *                 asistencia y documentos con su archivo marcador) y las 3 obras de ejemplo de
 *                 Presupuestos (Obra demo 1, 2 y 3, saneoCostos.service), una sola vez, y una lista de
 *                 actividades sugeridas cerrada con ausentes (saneoActividades.service), y dos practicantes
 *                 para probar «Fin de práctica» (saneoPracticantes.service).
 *    --auto       modo desatendido para el cron de deploy: sin foráneos (ni nada del Sitio web fuera de la
 *                 gracia) termina en silencio (rc 0).
 *    --gracia=N   horas de gracia sobre created_at (default 48).
 *
 *  GUARDAS (las tres, siempre):
 *    1. DB_NAME no puede ser la base de producción.
 *    2. DB_NAME debe contener test/staging/dev.
 *    3. Escribir exige --aplicar Y la variable SANEO_STAGING=1.
 *  Si alguna falla: sale con rc 1 SIN tocar la base.
 * ============================================================
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

const db = require('../src/config/db');
const saneo = require('../src/services/saneoStaging.service');
const siembra = require('../src/services/saneoSiembra.service');
const archivos = require('../src/services/saneoArchivos.service');
const costosDemo = require('../src/services/saneoCostos.service');
const practicantesDemo = require('../src/services/saneoPracticantes.service');
const actividadesDemo = require('../src/services/saneoActividades.service');

const args = process.argv.slice(2);
const tiene = f => args.includes(f);
const valorDe = (f, def) => {
    const a = args.find(x => x.startsWith(`${f}=`));
    return a ? Number(a.split('=')[1]) : def;
};

const APLICAR = tiene('--aplicar');
const SEMBRAR = tiene('--sembrar');
const AUTO = tiene('--auto');
const GRACIA = valorDe('--gracia', saneo.GRACIA_HORAS);

const log = {
    info: m => console.log(`ℹ️  ${m}`),
    ok: m => console.log(`✅ ${m}`),
    warn: m => console.log(`⚠️  ${m}`),
    err: m => console.error(`❌ ${m}`),
};

/** Conteos → "tabla: n · tabla: n" (omite las que no existen en el esquema). */
const resumir = obj => Object.entries(obj)
    .filter(([, v]) => v !== null && v !== 0)
    .map(([k, v]) => `${k}: ${v}`)
    .join(' · ') || 'nada';

async function main() {
    const bd = process.env.DB_NAME;

    // ── Guardas 1 y 2: contra qué base estamos ──
    const guarda = saneo.esBaseDeTest(bd);
    if (!guarda.ok) {
        log.err(guarda.motivo);
        log.err('No se tocó ninguna tabla.');
        process.exit(1);
    }
    log.info(guarda.motivo);

    // ── Qué hay ──
    const det = await saneo.detectar(db, { graciaHoras: GRACIA });
    log.info(`Trabajadores: ${det.ficticios} ficticios · ${det.total} foráneos (fuera del bloque ${saneo.RUT_FICTICIO_DESDE}-${saneo.RUT_FICTICIO_HASTA}) · ${det.enGracia} dentro de la gracia de ${GRACIA} h`);
    if (det.total) {
        det.foraneos.slice(0, 10).forEach(f => log.info(`   · #${f.id} ${f.rut} ${f.apellido_paterno} ${f.nombres}`));
        if (det.total > 10) log.info(`   · … y ${det.total - 10} más`);
    }

    const haySiembraPendiente = SEMBRAR && det.ficticios < siembra.N_TRABAJADORES;
    const hayCostosPendientes = SEMBRAR && await costosDemo.pendiente(db);
    // Si en modo desatendido lo ÚNICO pendiente son las obras de ejemplo de Presupuestos, se
    // siembran solas: sin purga ni siembra general (esa vuelve a insertar las obras demo).
    const soloCostos = AUTO && !det.total && !haySiembraPendiente && hayCostosPendientes;
    // Lista de actividades sugeridas de ejemplo: igual, si es lo único pendiente no hay purga ni siembra general.
    const hayActividadPendiente = SEMBRAR && await actividadesDemo.pendiente(db);
    const soloActividad = AUTO && !det.total && !haySiembraPendiente && hayActividadPendiente;
    // Practicantes de ejemplo: igual.
    const hayPracticantesPendientes = SEMBRAR && await practicantesDemo.pendiente(db);
    const soloPracticantes = AUTO && !det.total && !haySiembraPendiente && hayPracticantesPendientes;
    // Sitio web (mig 147): lo copiado de producción que estaba dentro de la gracia en una pasada se limpia en otra,
    // aunque ya no haya foráneos. Si es lo ÚNICO pendiente, se limpia solo eso (sin purga ni siembra).
    const haySitioPendiente = (await saneo.pendienteSitioWeb(db, { graciaHoras: GRACIA })) > 0;
    const soloSitio = AUTO && !det.total && !haySiembraPendiente && !hayCostosPendientes && haySitioPendiente;

    if (AUTO && !det.total && !haySiembraPendiente && !hayCostosPendientes && !haySitioPendiente && !hayActividadPendiente && !hayPracticantesPendientes) {
        log.ok(`Sin datos foráneos (${det.ficticios} trabajadores ficticios). Nada que hacer.`);
        const actividad = SEMBRAR ? ` · ${await actividadesDemo.describir(db)}` : '';
        console.log(`RESUMEN · OK · 0 foráneos · ${det.ficticios} ficticios${actividad}`);
        return;
    }

    // ── Guarda 3: escribir exige confirmación explícita ──
    if (!APLICAR) {
        log.warn('DRY-RUN: no se escribió nada. Para aplicar: SANEO_STAGING=1 … --aplicar --sembrar');
        console.log(`RESUMEN · DRY · ${det.total} foráneos · ${det.ficticios} ficticios`);
        return;
    }
    if (process.env.SANEO_STAGING !== '1') {
        log.err('--aplicar exige la variable de entorno SANEO_STAGING=1 (confirmación explícita). No se tocó ninguna tabla.');
        process.exit(1);
    }

    // Sitio web (mig 147): borradores, fotos y publicaciones que no sean de un QA reciente, y sus carpetas.
    const limpiarSitio = async () => {
        const sitioWeb = await saneo.limpiarSitioWeb(db, { graciaHoras: GRACIA });
        let obrasSitio = [];
        try { [obrasSitio] = await db.query('SELECT id FROM sitio_obras'); } catch (e) { if (e.errno !== 1146) throw e; }
        const carpetasSitio = archivos.borrarSitioWebHuerfano(obrasSitio.map(o => o.id));
        let pubsSitio = [];
        try { [pubsSitio] = await db.query('SELECT id FROM sitio_publicaciones'); } catch (e) { if (e.errno !== 1146) throw e; }
        const paquetesSitio = archivos.borrarPaquetesSitioWebHuerfanos(pubsSitio.map(p => p.id));
        log.ok(`Sitio web: ${resumir(sitioWeb)} · ${carpetasSitio} carpeta(s) de fotos y ${paquetesSitio} ZIP de simulación borrados`);
    };

    // ── Purga ──
    let purgados = 0;
    let sembrados = 0;
    if (soloCostos || soloSitio || soloActividad || soloPracticantes) {
        if (soloCostos || haySitioPendiente) await limpiarSitio();
    } else {
        if (det.total) {
            const { borrados, rutas } = await saneo.purgar(db, { ids: det.ids });
            purgados = det.total;
            log.ok(`Purgados ${purgados} trabajadores → ${resumir(borrados)}`);

            // Los nombres de archivo llevan el RUT: se borra la carpeta entera del trabajador, no solo
            // las rutas que la BD conocía.
            const carpetas = archivos.borrarCarpetasDeTrabajadores(det.ids);
            log.ok(`Archivos: ${carpetas} carpeta(s) de uploads borradas (${rutas.length} documentos referenciados)`);
        }

        const rastros = await saneo.limpiarRastros(db);
        log.ok(`Rastros de PII: ${resumir(rastros)}`);

        const correo = await saneo.neutralizarCorreo(db);
        log.ok(`Correo saliente neutralizado: ${resumir(correo)}`);

        await limpiarSitio();

        // Carpetas de uploads sin trabajador (restos de purgas anteriores o de importaciones).
        const [vigentes] = await db.query('SELECT id FROM trabajadores');
        const huerfanas = archivos.carpetasHuerfanas(vigentes.map(v => v.id));
        if (huerfanas.length) {
            archivos.borrarCarpetasDeTrabajadores(huerfanas);
            log.ok(`Archivos huérfanos: ${huerfanas.length} carpeta(s) sin trabajador borradas`);
        }

        // ── Siembra ──
        if (SEMBRAR) {
            const { resumen, archivos: rutas } = await siembra.sembrar(db, {});
            sembrados = resumen.trabajadores;
            rutas.forEach(r => archivos.escribirMarcador(r));
            log.ok(`Sembrado: ${resumir(resumen)} · ${rutas.length} archivo(s) marcador escritos`);
        }
    }

    // ── Obras de ejemplo de Presupuestos (una vez por obra) ──
    let demo = '';
    if (hayCostosPendientes) {
        const c = await costosDemo.sembrar(db);
        demo = [c.obras ? `${c.obras} obras demo de Presupuestos` : '', c.cobros ? `${c.cobros} cobros demo` : '',
            c.gastos_mes ? `${c.gastos_mes} gastos mes a mes demo` : ''].filter(Boolean).join(' · ');
        log.ok(`Presupuestos de ejemplo: ${resumir(c)}`);
    }

    // ── Lista de actividades sugeridas de ejemplo (después de la siembra: necesita a los trabajadores) ──
    if (SEMBRAR) {
        const a = await actividadesDemo.sembrar(db);
        if (a) {
            const texto = actividadesDemo.describirLista(a);
            demo = [demo, texto].filter(Boolean).join(' · ');
            log.ok(`Sembrada ${texto}`);
        }
    }

    // ── Practicantes de ejemplo (después de la siembra: necesitan empresa y obra demo) ──
    if (SEMBRAR) {
        const n = await practicantesDemo.sembrar(db);
        if (n) {
            demo = [demo, `${n} practicantes demo`].filter(Boolean).join(' · ');
            log.ok(`Sembrados ${n} practicantes de ejemplo`);
        }
    }

    const final = await saneo.detectar(db, { graciaHoras: GRACIA });
    log.ok(`Estado final: ${final.ficticios} trabajadores ficticios · ${final.total} foráneos`);
    console.log(`RESUMEN · ${purgados ? 'LIMPIEZA' : 'OK'} · ${purgados} purgados · ${sembrados} sembrados · ${final.total} foráneos${demo ? ` · ${demo}` : ''}`);
}

main()
    .then(() => process.exit(0))
    .catch(err => {
        log.err(`Falló el saneo: ${err.message}`);
        if (err.stack) console.error(err.stack);
        console.log('RESUMEN · FALLO · revisar el log');
        process.exit(1);
    });
