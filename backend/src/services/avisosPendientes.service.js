const db = require('../config/db');
const permisosService = require('./permisos.service');
const transferenciaService = require('./transferencia.service');
const inicioGerencia = require('./inicioGerencia.service');
const avisosCelular = require('./avisosCelular.service');
const asistenciaSinLista = require('./asistenciaSinLista.service');
const { ahoraChile, finDeSemana, esFeriado } = require('../utils/horarioHabil');
const { sumarDias, hoyChile } = require('../utils/fechaChile');
const vehiculosService = require('./vehiculos.service');
const { textoFaltantes } = require('./ventaCierre');

/**
 * Recordatorios de pendientes al celular (Marcos 2026-10-27, decisión de don Luis; docs/reglas/seguridad-rbac.md
 * § Avisos al celular). De lunes a viernes, sin feriados, **una vez al día, a la misma hora para todos** (Daphne vía
 * Marcos 2026-11-02: antes eran dos por persona; la hora parte en las 8:00 y el Super Administrador la cambia en
 * Soporte → Errores → Centro de avisos; mig 148). **Solo si tiene algo pendiente de su cargo**: si está al día, no
 * le llega nada. El mensaje va en «usted» y dice cuántos días lleva.
 *
 * Lo pendiente sale de lo MISMO que la persona ve en su Inicio (nada inventado aparte):
 *   · Inventario (`transferenciaService.inicioPerfil`, su alcance): quien aprueba → por aprobar + diferencias por
 *     resolver; «Ver diferencias» → diferencias por revisar; la obra (recibe) → aprobadas o en camino por recibir.
 *   · Fichas de ingreso por aprobar (`trabajadores.solicitud.aprobar`).
 *   · Papeles laborales atrasados y contratos vencidos o por vencer (bloques del Inicio de gerencia), para quien
 *     emite documentos laborales / edita trabajadores (RR.HH).
 *   · Asistencia de hoy sin registrar en su obra (solo si la hora es las 12:00 o más tarde: a las 8 nadie la ha
 *     tomado todavía), para quien guarda asistencia.
 *   · Don Luis (`inicio.gerencia`): un solo resumen con los temas que esperan su decisión.
 * Lo corre el cron (scripts/avisos_programados.js); cada envío queda en `avisos_celular_envios` (uno por persona,
 * día y hora: el cron puede pasar dos veces sin repetir el aviso).
 */

/**
 * Quién recibe los recordatorios. Por correo: si la persona no existe en ese entorno, se salta.
 * `computador`: trabaja casi siempre en el computador (Marcos 2026-10-27) → también se le piden los avisos ahí. El
 * recordatorio llega SIEMPRE al celular; al computador solo si no tiene Bóveda abierto al frente (ya está ahí).
 */
const HORARIO = [
    { email: 'paulamartinez@lols.cl', computador: true },
    { email: 'leonardolopez@lols.cl' },
    { email: 'hectorgomez@lols.cl' },
    { email: 'matiasmillanao@lols.cl', computador: true },
    { email: 'daphnelazcano@lols.cl', computador: true },
    { email: 'hectorherrera@lols.cl', computador: true },
    { email: 'luislazcano@lols.cl', computador: true },
    { email: 'francogutierrez@lols.cl' },
    { email: 'alfonsocastilla@lols.cl' },
    { email: 'jhoanvasquez@lols.cl' },
];
/** La hora del recordatorio diario (hora de Chile): la de `avisos_celular_ajustes` (mig 148); sin ella, las 8. */
const HORA_POR_DEFECTO = 8;
const HORA_MIN = 6;
const HORA_MAX = 20;
/** Minutos después de la hora en que todavía se manda (el cron pasa cada 5 min; si se cayó un rato, igual sale). */
const VENTANA_MIN = 30;

const horaValida = (h) => Number.isInteger(h) && h >= HORA_MIN && h <= HORA_MAX;

/** La hora del recordatorio diario. Si la tabla aún no existe (falta la mig 148) o no responde, las 8. */
async function horaRecordatorios() {
    try {
        const [[f]] = await db.query('SELECT hora_recordatorios AS hora FROM avisos_celular_ajustes WHERE id = 1');
        const h = Number(f?.hora);
        return horaValida(h) ? h : HORA_POR_DEFECTO;
    } catch {
        return HORA_POR_DEFECTO;
    }
}

/** (Super Administrador) Cambia la hora del recordatorio diario: una hora entera de 6 a 20. */
async function guardarHora(hora, usuarioId) {
    const h = Number(hora);
    if (!horaValida(h)) {
        const e = new Error(`La hora debe ser una hora entera entre las ${HORA_MIN}:00 y las ${HORA_MAX}:00.`);
        e.statusCode = 400;
        throw e;
    }
    await db.query(
        `INSERT INTO avisos_celular_ajustes (id, hora_recordatorios, actualizado_por) VALUES (1, ?, ?)
         ON DUPLICATE KEY UPDATE hora_recordatorios = VALUES(hora_recordatorios), actualizado_por = VALUES(actualizado_por)`,
        [h, usuarioId ?? null]
    );
    return h;
}

const plural = (n, uno, varios) => (n === 1 ? uno : varios);
const dias = (d) => Math.max(0, Math.trunc(Number(d)) || 0);

/** «lleva 3 días» / «lleva 1 día» / «desde hoy». */
function textoDias(d) {
    const n = dias(d);
    if (n === 0) return 'desde hoy';
    return `lleva ${n} ${plural(n, 'día', 'días')}`;
}

/** ¿Está en el horario de recordatorios? (para pedirle que active los avisos). */
function estaEnHorario(email) {
    const e = String(email || '').toLowerCase();
    return HORARIO.some(h => h.email === e);
}

/** ¿Se le piden también en el computador? (los que trabajan casi siempre ahí). */
function debeActivarComputador(email) {
    const e = String(email || '').toLowerCase();
    return HORARIO.some(h => h.email === e && h.computador);
}

/**
 * Ventas de vehículos sin cerrar (mig 165, dueño 01-dic-2026): desde el día siguiente a registrar la venta y hasta
 * tener comprobante + seguro, TAG y GPS marcados. Se avisa a TODOS los que ven Vehículos, estén o no en `HORARIO`.
 */
const PERMISO_VENTAS = 'vehiculos.ver';
const URL_VENTAS = '/vehiculos?vendidos=1';
const TEMA_VENTAS = 'Ventas de vehículos sin cerrar';

/** Las ventas sin cerrar a la fecha de Chile; ante un error, ninguna (el aviso no puede tumbar la ronda). */
async function ventasAbiertas(fecha = hoyChile()) {
    return vehiculosService.ventasSinCerrar(fecha).catch(() => []);
}

/** El ítem de pendientes para esas ventas (null si no hay). */
function itemVentas(ventas) {
    const n = ventas?.length || 0;
    if (!n) return null;
    // Una: qué le falta. Varias: solo las patentes (el aviso tiene tope de 180 caracteres).
    const patentes = ventas.slice(0, 3).map(v => v.patente);
    const detalle = n === 1
        ? `${ventas[0].patente}: falta ${textoFaltantes(ventas[0].faltantes)}`
        : n <= 3
            ? `${patentes.slice(0, -1).join(', ')} y ${patentes[patentes.length - 1]}`
            : `${patentes.join(', ')} y ${n - 3} más`;
    return {
        clave: 'ventas', n,
        texto: `${n} ${plural(n, 'venta de vehículo sin cerrar', 'ventas de vehículos sin cerrar')}`,
        detalle,
        dias: Math.max(0, ...ventas.map(v => dias(v.dias))),
        url: URL_VENTAS,
    };
}

/**
 * ¿Le pedimos activar los avisos y de qué temas? (franja «Active los avisos»). Al horario, sus temas de siempre.
 * Fuera del horario, solo a quien ve Vehículos y mientras haya ventas sin cerrar: el tema de las ventas.
 */
async function pedidoActivar(usuario, hora) {
    if (estaEnHorario(usuario?.email)) return { debe: true, temas: await temasDe(usuario, hora).catch(() => []) };
    const p = await permisosService.getPermisosEfectivos(usuario.id, usuario.rol_id);
    if (!p.includes(PERMISO_VENTAS)) return { debe: false, temas: [] };
    const ventas = await ventasAbiertas();
    return ventas.length ? { debe: true, temas: [TEMA_VENTAS] } : { debe: false, temas: [] };
}

/** Lo pendiente de una persona. Cada ítem: { clave, n, texto, dias, url }. */
async function pendientesDe(usuario, hora) {
    const p = await permisosService.getPermisosEfectivos(usuario.id, usuario.rol_id);
    const tiene = (k) => p.includes(k);
    const user = { id: usuario.id, rol_id: usuario.rol_id, obra_id: usuario.obra_id, bodega_id: usuario.bodega_id, p };
    const items = [];

    // Don Luis: un solo resumen (los temas de su Inicio de gerencia).
    if (tiene('inicio.gerencia')) {
        const g = await inicioGerencia.getGerencia(p);
        const temas = [];
        const sumar = (n, uno, varios) => { if (n > 0) temas.push(`${n} ${plural(n, uno, varios)}`); };
        sumar(g.solicitudes?.total || 0, 'solicitud trabada', 'solicitudes trabadas');
        sumar((g.contratos?.vencidos || 0) + (g.contratos?.por_vencer || 0), 'contrato vencido o por vencer', 'contratos vencidos o por vencer');
        sumar((g.documentos?.vencidos || 0), 'documento de trabajador vencido', 'documentos de trabajadores vencidos');
        sumar(g.papeles?.total || 0, 'papel laboral atrasado', 'papeles laborales atrasados');
        sumar((g.vehiculos?.total_vehiculos || 0), 'vehículo con papeles vencidos o por vencer', 'vehículos con papeles vencidos o por vencer');
        sumar(g.perdidas?.n || 0, 'pérdida en Inventario', 'pérdidas en Inventario');
        sumar(g.faltas?.total || 0, 'trabajador con faltas reiteradas', 'trabajadores con faltas reiteradas');
        sumar(g.ventas?.total || 0, 'venta de vehículo sin cerrar', 'ventas de vehículos sin cerrar');
        if (temas.length) {
            return [{ clave: 'gerencia', n: temas.length, texto: temas.join(', '), dias: null, url: '/', gerencia: true }];
        }
        return [];
    }

    // Inventario: lo de su cargo según su Inicio.
    if (tiene('inventario.ver')) {
        const r = await transferenciaService.inicioPerfil(user);
        const c = r?.circuito || {};
        const puede = r?.puede || {};
        if (puede.aprobar && c.pedida?.total > 0) {
            items.push({ clave: 'aprobar', n: c.pedida.total, texto: `${c.pedida.total} ${plural(c.pedida.total, 'solicitud por aprobar', 'solicitudes por aprobar')}`, dias: c.pedida.dias, url: '/inventario?tab=transferencias' });
        }
        if ((puede.aprobar || puede.ver_diferencias) && c.diferencias?.total > 0) {
            const verbo = puede.aprobar ? 'por resolver' : 'por revisar';
            items.push({ clave: 'diferencias', n: c.diferencias.total, texto: `${c.diferencias.total} ${plural(c.diferencias.total, `diferencia ${verbo}`, `diferencias ${verbo}`)}`, dias: c.diferencias.dias, url: '/inventario?tab=transferencias' });
        }
        if (!puede.aprobar && !puede.ver_diferencias && puede.recibir) {
            const n = (c.aprobada?.total || 0) + (c.despachada?.total || 0);
            const d = Math.max(dias(c.aprobada?.dias), dias(c.despachada?.dias));
            if (n > 0) items.push({ clave: 'recibir', n, texto: `${n} ${plural(n, 'solicitud aprobada por recibir', 'solicitudes aprobadas por recibir')}`, dias: d, url: '/inventario?tab=transferencias' });
        }
    }

    // Fichas de ingreso por aprobar.
    if (tiene('trabajadores.solicitud.aprobar')) {
        const [[f]] = await db.query(
            `SELECT COUNT(*) AS n, MAX(DATEDIFF(CURDATE(), s.fecha_solicitud)) AS dias
               FROM solicitudes_ingreso s
              WHERE s.estado = 'pendiente'
                AND (s.obra_id IS NULL OR s.obra_id NOT IN (SELECT id FROM obras WHERE es_prueba = 1))`
        );
        const n = Number(f?.n) || 0;
        if (n > 0) items.push({ clave: 'fichas', n, texto: `${n} ${plural(n, 'ficha de ingreso por aprobar', 'fichas de ingreso por aprobar')}`, dias: f.dias, url: '/consultas?tab=solicitudes' });
    }

    // RR.HH: papeles laborales atrasados y contratos.
    if (tiene('documentos.laborales.emitir') || tiene('trabajadores.editar')) {
        const papeles = tiene('documentos.ver') ? await inicioGerencia._internal.papeles().catch(() => null) : null;
        if (papeles?.total > 0) {
            const d = Math.max(0, ...(papeles.lista || []).map(i => dias(i.dias)));
            items.push({ clave: 'papeles', n: papeles.total, texto: `${papeles.total} ${plural(papeles.total, 'papel laboral atrasado', 'papeles laborales atrasados')}`, dias: d, url: '/consultas' });
        }
        const contratos = tiene('trabajadores.ver') ? await inicioGerencia._internal.contratos().catch(() => null) : null;
        if (contratos && (contratos.vencidos > 0 || contratos.por_vencer > 0)) {
            const partes = [];
            if (contratos.vencidos > 0) partes.push(`${contratos.vencidos} ${plural(contratos.vencidos, 'contrato vencido', 'contratos vencidos')}`);
            if (contratos.por_vencer > 0) partes.push(`${contratos.por_vencer} por vencer`);
            items.push({ clave: 'contratos', n: contratos.vencidos + contratos.por_vencer, texto: partes.join(' y '), dias: null, url: '/' });
        }
    }

    // RR.HH.: vacaciones acumuladas de más de 2 períodos (mig 164). Lo de «sin saldo cargado» es de puesta en
    // marcha: queda en el Inicio, no se recuerda al celular.
    if (tiene('vacaciones.ajustar')) {
        const vac = await require('./vacaciones.service').pendientes().catch(() => null);
        const n = vac?.acumulan?.length || 0;
        if (n > 0) items.push({ clave: 'vacaciones', n, texto: `${n} ${plural(n, 'trabajador acumula', 'trabajadores acumulan')} más de 2 períodos de vacaciones`, dias: null, url: '/?vacaciones=acumulan' });
    }

    // Asistencia de hoy sin registrar en su obra (desde el mediodía).
    if (hora >= 12 && tiene('asistencia.guardar') && usuario.obra_id) {
        const [[a]] = await db.query(
            `SELECT o.nombre AS obra, o.activa, o.finalizada,
                    (SELECT COUNT(*) FROM asistencias x WHERE x.obra_id = o.id AND x.fecha = CURDATE()) AS n
               FROM obras o WHERE o.id = ?`,
            [usuario.obra_id]
        );
        if (a && Number(a.activa) === 1 && Number(a.finalizada) !== 1 && Number(a.n) === 0) {
            items.push({ clave: 'asistencia', n: 1, texto: `la asistencia de hoy en ${a.obra} sin registrar`, dias: 0, url: '/asistencia' });
        }
    }

    // Ventas de vehículos sin cerrar (mig 165).
    if (tiene(PERMISO_VENTAS)) {
        const iv = itemVentas(await ventasAbiertas());
        if (iv) items.push(iv);
    }

    // Lo más antiguo primero.
    return items.sort((x, y) => dias(y.dias) - dias(x.dias));
}

/**
 * De qué le vamos a avisar (para la franja «Active los avisos de sus pendientes»): los MISMOS temas que revisa
 * `pendientesDe` para su cargo, sin contar nada (solo con sus permisos). Lista vacía = nada de su cargo se avisa.
 */
async function temasDe(usuario, hora) {
    const p = await permisosService.getPermisosEfectivos(usuario.id, usuario.rol_id);
    const tiene = (k) => p.includes(k);
    // Don Luis: un resumen de su Inicio de gerencia y, aparte, el aviso «Importante» de asistencia (mig 159).
    if (tiene('inicio.gerencia')) {
        return ['Lo que espera su decisión, en un solo resumen',
            ...(tiene(PERMISO_DIAS_PASADOS) ? ['Obras que no pasaron la lista (importante)', 'Obras en preparación con trabajadores (importante)'] : [])];
    }
    const temas = [];
    if (tiene('inventario.ver')) {
        // Igual que `puede` en transferenciaService.inicioPerfil.
        const aprobar = tiene('inventario.transferencias.aprobar');
        const verDiferencias = aprobar || tiene('inventario.transferencias.diferencias_ver');
        if (aprobar) temas.push('Solicitudes por aprobar');
        if (verDiferencias) temas.push(aprobar ? 'Diferencias por resolver' : 'Diferencias por revisar');
        if (!verDiferencias && tiene('inventario.transferencias.recibir')) temas.push('Materiales por recibir');
    }
    if (tiene('trabajadores.solicitud.aprobar')) temas.push('Fichas de ingreso por aprobar');
    if (tiene('documentos.laborales.emitir') || tiene('trabajadores.editar')) {
        if (tiene('documentos.ver')) temas.push('Papeles laborales atrasados');
        if (tiene('trabajadores.ver')) temas.push('Contratos vencidos o por vencer');
    }
    if (tiene('vacaciones.ajustar')) temas.push('Vacaciones acumuladas (más de 2 períodos)');
    if (hora >= 12 && tiene('asistencia.guardar') && usuario.obra_id) temas.push('Asistencia de hoy sin registrar');
    if (tiene(PERMISO_VENTAS)) temas.push(TEMA_VENTAS);
    if (tiene(PERMISO_DIAS_PASADOS)) {
        temas.push('Obras que no pasaron la lista (importante)');
        temas.push('Obras en preparación con trabajadores (importante)');
    } else if (tiene('asistencia.guardar') && usuario.obra_id) {
        temas.push('Su obra todavía no pasa lista (en preparación)');
    }
    return temas;
}

/**
 * Aviso «Importante» (Marcos 2026-11-18: «que le llegue a su perfil importante si alguien se olvidó de pasar
 * lista»): a quien puede marcar días pasados (`asistencia.dias_pasados`, RR.HH.), en la ronda de la mañana, si alguna
 * obra no pasó la lista el ÚLTIMO día hábil. Solo ese día: lo más viejo queda en la campana y el Inicio, y el aviso no
 * se repite cada mañana. Va aparte del recordatorio de pendientes y antes que él.
 */
const PERMISO_DIAS_PASADOS = 'asistencia.dias_pasados';
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** «ayer, martes 17» o «el viernes 13» (el último día hábil visto desde `hoy`). */
function cuandoFue(fecha, hoy) {
    const [y, m, d] = fecha.split('-').map(Number);
    const dia = `${DIAS_SEMANA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d}`;
    return fecha === sumarDias(hoy, -1) ? `ayer, ${dia}` : `el ${dia}`;
}

/** El aviso «Importante» con los datos de `asistenciaSinLista.getSinLista()`; null si el último día hábil está al día. */
function mensajeImportante(s) {
    const ultimo = s?.dias?.[0];
    if (!ultimo) return null;
    const obras = (s.obras || []).filter(o => (o.dias || []).some(d => d.fecha === ultimo));
    if (!obras.length) return null;
    const cuando = cuandoFue(ultimo, s.hoy);
    if (obras.length === 1) {
        const o = obras[0];
        return {
            titulo: 'Importante: una obra no pasó la lista',
            cuerpo: `${o.obra} no pasó la lista ${cuando}.${o.encargado ? ` Encargado: ${o.encargado}.` : ''} Toque para pasarla o pedirla.`,
            url: '/',
        };
    }
    const nombres = obras.map(o => o.obra);
    const lista = nombres.length <= 3
        ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
        : `${nombres.slice(0, 2).join(', ')} y ${nombres.length - 2} más`;
    return {
        titulo: `Importante: ${obras.length} obras no pasaron la lista`,
        cuerpo: `${lista} no pasaron la lista ${cuando}. Toque para pasarlas o pedirlas.`,
        url: '/',
    };
}

/**
 * Obra «En preparación» que ya tiene trabajadores (mig 156; Marcos 2026-11-20: «que pase un aviso si sigue en
 * preparación… para el jefe que se haya olvidado o no sabe, y que a Daphne también le llegue»). Cada mañana hábil
 * mientras siga así: al jefe de esa obra (`asistencia.guardar` + `usuarios.obra_id`) y a RR.HH.
 * (`asistencia.dias_pasados`). Se va solo cuando se guarda la primera lista o RR.HH. pone la fecha.
 * Datos: `asistenciaSinLista.getEnPreparacion()`.
 */
const trabajadores = (n) => `${n} ${n === 1 ? 'trabajador' : 'trabajadores'}`;

function mensajePreparacionJefe(p, obraId) {
    const o = (p?.obras || []).find(x => Number(x.obra_id) === Number(obraId));
    if (!o) return null;
    return {
        titulo: `${o.obra} todavía no pasa lista`,
        cuerpo: `Tiene ${trabajadores(o.dotacion)}. Si ya empezaron a trabajar, guarde la lista de hoy en Asistencia.`,
        url: '/asistencia',
    };
}

function mensajePreparacionRrhh(p) {
    const obras = p?.obras || [];
    if (!obras.length) return null;
    if (obras.length === 1) {
        const o = obras[0];
        return {
            titulo: 'Importante: obra en preparación con trabajadores',
            cuerpo: `${o.obra} tiene ${trabajadores(o.dotacion)} y nadie ha pasado la lista. ¿Ya empezó?`,
            url: '/',
        };
    }
    const nombres = obras.map(o => o.obra);
    const lista = nombres.length <= 3
        ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
        : `${nombres.slice(0, 2).join(', ')} y ${nombres.length - 2} más`;
    return {
        titulo: `Importante: ${obras.length} obras en preparación con trabajadores`,
        cuerpo: `${lista} tienen trabajadores y nadie ha pasado la lista. ¿Ya empezaron?`,
        url: '/',
    };
}

/** El aviso (título y texto, en «usted») para esos pendientes; null si no hay nada. */
function mensajeDe(items) {
    if (!items || !items.length) return null;
    if (items[0].gerencia) {
        const n = items[0].n;
        return {
            titulo: `${n} ${plural(n, 'tema espera', 'temas esperan')} su decisión`,
            cuerpo: `${items[0].texto.charAt(0).toUpperCase()}${items[0].texto.slice(1)}. Revíselos en Bóveda.`,
            url: '/',
        };
    }
    if (items.length === 1) {
        const i = items[0];
        if (i.clave === 'asistencia') {
            return { titulo: 'Asistencia de hoy pendiente', cuerpo: `Tiene ${i.texto}. Regístrela en Bóveda.`, url: i.url };
        }
        if (i.clave === 'ventas') {
            return { titulo: `Tiene ${i.texto}`, cuerpo: `${i.detalle}. Complételo en Vehículos → Vendidos.`, url: i.url };
        }
        const cuando = i.dias == null ? '' : dias(i.dias) === 0 ? 'Llegó hoy. ' : `${i.n > 1 ? 'La más antigua lleva' : 'Lleva'} ${dias(i.dias)} ${plural(dias(i.dias), 'día', 'días')} esperando. `;
        return { titulo: `Tiene ${i.texto}`, cuerpo: `${cuando}Revise en Bóveda.`, url: i.url };
    }
    const partes = items.map(i => (i.dias == null || i.clave === 'asistencia' ? i.texto : `${i.texto} (${textoDias(i.dias)})`));
    return { titulo: `Tiene ${items.length} pendientes en Bóveda`, cuerpo: `${partes.join(' · ')}. Revise en Bóveda.`, url: items[0].url };
}

/**
 * La ronda del día: a cada persona del horario le manda su aviso (si tiene pendientes y no se le mandó ya hoy).
 * Devuelve un resumen para el log del cron.
 */
async function enviarRonda(hora, fecha) {
    await avisosCelular.limpiarMensajes();
    let avisados = 0;
    let alDia = 0;
    let sinCelular = 0;
    let yaEnviados = 0;
    // Las obras sin lista se calculan una sola vez por ronda (y solo si alguien recibe el aviso «Importante»).
    let sinLista;
    const obrasSinLista = async () => {
        if (sinLista === undefined) sinLista = await asistenciaSinLista.getSinLista().catch(() => null);
        return sinLista;
    };
    // Igual con las obras en preparación que ya tienen gente (mig 156).
    let enPreparacion;
    const obrasEnPreparacion = async () => {
        if (enPreparacion === undefined) enPreparacion = await asistenciaSinLista.getEnPreparacion().catch(() => null);
        return enPreparacion;
    };
    for (const h of HORARIO) {
        const [[u]] = await db.query('SELECT id, nombre, rol_id, obra_id, bodega_id FROM usuarios WHERE email = ? AND activo = 1', [h.email]);
        if (!u) continue;
        // Una vez al día: si hoy ya se le mandó (o estaba al día) a otra hora, por ejemplo antes de que el Super
        // Administrador moviera la hora, no se repite.
        const [[otro]] = await db.query('SELECT COUNT(*) AS n FROM avisos_celular_envios WHERE usuario_id = ? AND fecha = ? AND hora <> ?', [u.id, fecha, hora]);
        if (Number(otro?.n) > 0) { yaEnviados++; continue; }
        // Reservar el envío de hoy a esta hora (si dos pasadas del cron se cruzan, solo una sigue).
        const [r] = await db.query('INSERT IGNORE INTO avisos_celular_envios (usuario_id, fecha, hora) VALUES (?, ?, ?)', [u.id, fecha, hora]);
        if (!r.affectedRows) { yaEnviados++; continue; }
        let items = [];
        try { items = await pendientesDe(u, hora); } catch (e) { items = []; }
        let importante = null;
        let preparacion = null;
        try {
            const p = await permisosService.getPermisosEfectivos(u.id, u.rol_id);
            if (p.includes(PERMISO_DIAS_PASADOS)) {
                importante = mensajeImportante(await obrasSinLista());
                const mp = mensajePreparacionRrhh(await obrasEnPreparacion());
                if (mp) preparacion = { ...mp, etiqueta: 'importante-preparacion', tipo: 'importante: obra en preparación', importante: true };
            } else if (p.includes('asistencia.guardar') && u.obra_id) {
                const mp = mensajePreparacionJefe(await obrasEnPreparacion(), u.obra_id);
                if (mp) preparacion = { ...mp, etiqueta: 'aviso-preparacion', tipo: 'aviso: obra en preparación' };
            }
        } catch (e) { importante = null; preparacion = null; }
        const m = mensajeDe(items);
        let enviados = 0;
        if (importante) {
            // Primero y con su propia etiqueta (no lo reemplaza el recordatorio); en el computador queda en pantalla.
            const res = await avisosCelular.enviarA([u.id], { ...importante, etiqueta: 'importante-sin-lista', tipo: 'importante: sin lista', computadorSoloSiNoEsta: true, importante: true });
            enviados += res.enviados;
        }
        if (preparacion) {
            const res = await avisosCelular.enviarA([u.id], { ...preparacion, computadorSoloSiNoEsta: true });
            enviados += res.enviados;
        }
        if (m) {
            const res = await avisosCelular.enviarA([u.id], { ...m, etiqueta: `pendientes-${hora}`, tipo: `recordatorio ${hora}:00`, computadorSoloSiNoEsta: true });
            enviados += res.enviados;
        }
        if (m || importante || preparacion) {
            if (enviados) {
                avisados++;
            } else {
                // Tiene pendientes pero ningún celular activo todavía: se libera la reserva para que las pasadas
                // siguientes de la ventana (30 min) lo vuelvan a intentar, por si los activa en ese rato.
                sinCelular++;
                await db.query('DELETE FROM avisos_celular_envios WHERE usuario_id = ? AND fecha = ? AND hora = ?', [u.id, fecha, hora]);
                continue;
            }
        } else {
            alDia++;
        }
        const resumen = [importante, preparacion, m].filter(Boolean).map(x => `${x.titulo} — ${x.cuerpo}`).join(' | ');
        await db.query(
            'UPDATE avisos_celular_envios SET pendientes = ?, enviados = ?, resumen = ? WHERE usuario_id = ? AND fecha = ? AND hora = ?',
            [items.length + (importante ? 1 : 0) + (preparacion ? 1 : 0), enviados, resumen ? resumen.slice(0, 255) : 'al día', u.id, fecha, hora]
        );
    }
    // Fuera del horario: quien ve Vehículos recibe SOLO el aviso de las ventas sin cerrar (mig 165). Si no hay
    // ventas abiertas no se recorre a nadie más. Misma regla de una vez al día y de liberar si no tiene celular.
    const iv = itemVentas(await ventasAbiertas(fecha));
    let extra = 0;
    if (iv) {
        const enHorario = new Set(HORARIO.map(h => h.email));
        const [todos] = await db.query('SELECT id, nombre, email, rol_id FROM usuarios WHERE activo = 1');
        for (const u of todos || []) {
            if (enHorario.has(String(u.email || '').toLowerCase())) continue;
            const p = await permisosService.getPermisosEfectivos(u.id, u.rol_id).catch(() => []);
            if (!p.includes(PERMISO_VENTAS)) continue;
            const [[otro]] = await db.query('SELECT COUNT(*) AS n FROM avisos_celular_envios WHERE usuario_id = ? AND fecha = ? AND hora <> ?', [u.id, fecha, hora]);
            if (Number(otro?.n) > 0) { yaEnviados++; continue; }
            const [r] = await db.query('INSERT IGNORE INTO avisos_celular_envios (usuario_id, fecha, hora) VALUES (?, ?, ?)', [u.id, fecha, hora]);
            if (!r.affectedRows) { yaEnviados++; continue; }
            const m = mensajeDe([iv]);
            const res = await avisosCelular.enviarA([u.id], { ...m, etiqueta: `pendientes-${hora}`, tipo: `recordatorio ${hora}:00`, computadorSoloSiNoEsta: true });
            if (!res.enviados) {
                sinCelular++;
                await db.query('DELETE FROM avisos_celular_envios WHERE usuario_id = ? AND fecha = ? AND hora = ?', [u.id, fecha, hora]);
                continue;
            }
            avisados++;
            extra++;
            await db.query(
                'UPDATE avisos_celular_envios SET pendientes = ?, enviados = ?, resumen = ? WHERE usuario_id = ? AND fecha = ? AND hora = ?',
                [1, res.enviados, `${m.titulo} — ${m.cuerpo}`.slice(0, 255), u.id, fecha, hora]
            );
        }
    }
    return `recordatorios de las ${hora}:00 → ${avisados} avisado(s)${extra ? ` (${extra} solo por ventas de vehículos)` : ''}, ${alDia} al día, ${sinCelular} sin celular activo, ${yaEnviados} ya enviado(s)`;
}

/** ¿Hay ronda ahora? → la hora, o null (fin de semana, feriado o fuera de la ventana de la hora del día). */
async function horaDeRonda(ahora = ahoraChile()) {
    if (finDeSemana(ahora)) return null;
    const hora = await horaRecordatorios();
    if (ahora.minutos < hora * 60 || ahora.minutos > hora * 60 + VENTANA_MIN) return null;
    if (await esFeriado(ahora.fecha)) return null;
    return hora;
}

module.exports = {
    HORARIO, HORA_POR_DEFECTO, HORA_MIN, HORA_MAX, VENTANA_MIN, estaEnHorario, debeActivarComputador, pedidoActivar, itemVentas, TEMA_VENTAS, horaRecordatorios, guardarHora,
    pendientesDe, temasDe, mensajeDe, mensajeImportante, mensajePreparacionJefe, mensajePreparacionRrhh, enviarRonda, ahoraChile, horaDeRonda, textoDias,
};
