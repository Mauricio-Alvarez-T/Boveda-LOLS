const pool = require('../config/db');
const asistenciaService = require('./asistencia.service');
const logger = require('../utils/logger-structured');
const { hoyChile, ayerChile } = require('../utils/fechaChile');

/**
 * Helper: check if user can see a module
 */
const canSee = (permisos, modulo) =>
    Array.isArray(permisos) && permisos.includes(`${modulo}.ver`);

/**
 * Service to aggregate KPIs for the main dashboard.
 * Only executes queries for modules the user has permission to view.
 */
const getSummary = async (obraId = null, permisos = [], userName = '') => {
    const params = obraId ? [obraId] : [];
    const obraFilter = obraId ? 'AND t.obra_id = ?' : '';
    const obraFilterWhere = obraId ? 'WHERE t.obra_id = ?' : '';
    const docObraFilter = obraId ? 'AND tr.obra_id = ?' : '';
    const asistFilter = obraId ? 'AND a.obra_id = ?' : '';

    const result = {
        counters: {},
        deltas: {},
        recentActivity: [],
        obraDistribution: [],
        attendanceTrend: [],
        alerts: [],
        pendingTasks: [],
        docExpiryTimeline: [],
        obraRanking: [],
        attendanceStatus: {},
        saludo: { nombre: userName, resumen: '', totalAlertas: 0 }
    };

    const alertas = [];
    const pendingTasks = [];

    // ── 1. TRABAJADORES (si tiene permiso) ──
    if (canSee(permisos, 'trabajadores')) {
        const [workers] = await pool.query(
            `SELECT COUNT(*) as count FROM trabajadores t WHERE t.activo = 1 AND t.es_prueba = 0 ${obraFilter}`,
            params
        );
        result.counters.trabajadores = workers[0].count;

        // Delta: trabajadores nuevos esta semana
        const [workersLastWeek] = await pool.query(
            `SELECT COUNT(*) as count FROM trabajadores t
             WHERE t.activo = 1 AND t.es_prueba = 0 AND t.fecha_ingreso >= DATE_SUB(CURDATE(), INTERVAL 7 DAY) ${obraFilter}`,
            params
        );
        result.deltas.trabajadores_nuevos_semana = workersLastWeek[0].count;
    }

    // ── 2. DOCUMENTOS (si tiene permiso) ──
    if (canSee(permisos, 'documentos')) {
        const [docs] = await pool.query(
            `SELECT COUNT(d.id) as count 
             FROM documentos d 
             JOIN trabajadores tr ON d.trabajador_id = tr.id
             WHERE d.activo = 1 AND tr.es_prueba = 0 ${docObraFilter}`,
            params
        );

        const [expired] = await pool.query(
            `SELECT COUNT(d.id) as count 
             FROM documentos d 
             JOIN trabajadores tr ON d.trabajador_id = tr.id
             WHERE d.activo = 1 AND tr.es_prueba = 0 AND d.fecha_vencimiento < CURDATE() ${docObraFilter}`,
            params
        );

        // Docs por vencer en 7 días
        const [expiringSoon] = await pool.query(
            `SELECT COUNT(d.id) as count 
             FROM documentos d 
             JOIN trabajadores tr ON d.trabajador_id = tr.id
             WHERE d.activo = 1 AND tr.es_prueba = 0
             AND d.fecha_vencimiento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)
             ${docObraFilter}`,
            params
        );

        // Trabajadores sin documentos
        const [noDocWorkers] = await pool.query(
            `SELECT COUNT(t.id) as count 
             FROM trabajadores t 
             LEFT JOIN (documentos d JOIN tipos_documento td ON td.id = d.tipo_documento_id AND td.obligatorio = 1)
                    ON t.id = d.trabajador_id AND d.activo = 1
             WHERE t.activo = 1 AND t.es_prueba = 0 AND d.id IS NULL ${obraFilter}`,
            params
        );

        result.counters.documentos = docs[0].count;
        result.counters.vencidos = expired[0].count;
        result.counters.porVencer7d = expiringSoon[0].count;
        result.counters.trabajadoresSinDocs = noDocWorkers[0].count;

        // Docs vencidos hoy (delta)
        const [expiredToday] = await pool.query(
            `SELECT COUNT(d.id) as count 
             FROM documentos d 
             JOIN trabajadores tr ON d.trabajador_id = tr.id
             WHERE d.activo = 1 AND tr.es_prueba = 0 AND d.fecha_vencimiento = CURDATE() ${docObraFilter}`,
            params
        );
        result.deltas.docs_vencidos_hoy = expiredToday[0].count;

        // Alertas de documentos
        if (expired[0].count > 0) {
            alertas.push({
                tipo: 'critical',
                titulo: 'Documentos Vencidos',
                mensaje: `Hay ${expired[0].count} documentos caducados que requieren atención inmediata.`,
                count: expired[0].count,
                ruta: '/consultas?tab=trabajadores&doc_vigencia=vencido'
            });
        }
        if (expiringSoon[0].count > 0) {
            alertas.push({
                tipo: 'warning',
                titulo: 'Documentos por Vencer',
                mensaje: `${expiringSoon[0].count} documentos vencen en los próximos 7 días.`,
                count: expiringSoon[0].count,
                ruta: '/consultas?tab=trabajadores&doc_vigencia=30'
            });
        }
        if (noDocWorkers[0].count > 0) {
            alertas.push({
                tipo: 'info',
                titulo: 'Trabajadores sin Documentos',
                mensaje: `${noDocWorkers[0].count} trabajadores activos no tienen documentos registrados.`,
                count: noDocWorkers[0].count,
                ruta: '/consultas?completitud=faltantes'
            });
        }

        // ── DOC EXPIRY TIMELINE (próximos 14 días) ──
        const [expiryTimeline] = await pool.query(`
            SELECT 
                d.fecha_vencimiento as fecha,
                td.nombre as tipo_documento,
                tr.nombres, tr.apellido_paterno, tr.rut,
                tr.id as trabajador_id,
                o.nombre as obra_nombre
            FROM documentos d
            JOIN tipos_documento td ON d.tipo_documento_id = td.id
            JOIN trabajadores tr ON d.trabajador_id = tr.id
            LEFT JOIN obras o ON tr.obra_id = o.id
            WHERE d.activo = 1
              AND tr.activo = 1
              AND tr.es_prueba = 0
              AND d.fecha_vencimiento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 14 DAY)
              ${docObraFilter}
            ORDER BY d.fecha_vencimiento ASC
            LIMIT 30
        `, params);

        result.docExpiryTimeline = expiryTimeline.map(d => ({
            fecha: d.fecha.toISOString().split('T')[0],
            tipo_documento: d.tipo_documento,
            trabajador: `${d.nombres} ${d.apellido_paterno}`,
            trabajador_id: d.trabajador_id,
            rut: d.rut,
            obra: d.obra_nombre || 'Sin obra'
        }));

        // Pending tasks from docs
        expiryTimeline.forEach(d => {
            const fechaVenc = d.fecha.toISOString().split('T')[0];
            const today = new Date().toISOString().split('T')[0];
            const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
            
            let severity = 'info';
            let label = '';
            if (fechaVenc === today) { severity = 'critical'; label = 'vence HOY'; }
            else if (fechaVenc === tomorrow) { severity = 'critical'; label = 'vence MAÑANA'; }
            else {
                const daysLeft = Math.ceil((new Date(fechaVenc) - new Date(today)) / 86400000);
                if (daysLeft <= 3) { severity = 'warning'; label = `vence en ${daysLeft} días`; }
                else { severity = 'info'; label = `vence en ${daysLeft} días`; }
            }

            pendingTasks.push({
                severity,
                category: 'documentos',
                title: `${d.tipo_documento} de ${d.nombres} ${d.apellido_paterno}`,
                description: label,
                action: { label: 'Ver trabajador', ruta: `/consultas?q=${d.rut}` },
                meta: { fecha: fechaVenc, rut: d.rut }
            });
        });
    }

    // ── 3. ASISTENCIA (si tiene permiso) ──
    if (canSee(permisos, 'asistencia')) {
        const today = hoyChile();
        // Regla "fila vigente": con duplicados del mismo día en otras obras
        // (traslado TO+A o histórico) cuenta solo la fila más nueva — cada
        // trabajador aporta 1 al conteo del día (docs/reglas/asistencia.md).
        const vigente = `AND NOT EXISTS (
                SELECT 1 FROM asistencias a2
                WHERE a2.trabajador_id = a.trabajador_id AND a2.fecha = a.fecha
                  AND a2.obra_id <> a.obra_id AND a2.id > a.id)`;
        const [attendanceToday] = await pool.query(
            `SELECT ea.nombre as estado, ea.es_presente, COUNT(*) as count
             FROM asistencias a
             JOIN estados_asistencia ea ON a.estado_id = ea.id
             JOIN trabajadores t ON a.trabajador_id = t.id
             WHERE a.fecha = ? AND t.es_prueba = 0 ${vigente} ${asistFilter}
             GROUP BY ea.id, ea.nombre, ea.es_presente`,
            [today, ...params]
        );

        const stats = attendanceToday.reduce((acc, curr) => {
            acc[curr.estado] = curr.count;
            acc.total += curr.count;
            return acc;
        }, { total: 0 });

        const presentCount = attendanceToday
            .filter(r => r.es_presente)
            .reduce((sum, r) => sum + r.count, 0);

        const attendanceRate = stats.total > 0
            ? Math.round((presentCount / stats.total) * 100)
            : 0;

        result.counters.asistencia_hoy = attendanceRate;
        result.counters.ausentes_hoy = stats.total - presentCount;

        // Delta: comparar con ayer
        const yesterday = ayerChile();
        const [attendanceYesterday] = await pool.query(
            `SELECT ea.es_presente, COUNT(*) as count
             FROM asistencias a
             JOIN estados_asistencia ea ON a.estado_id = ea.id
             JOIN trabajadores t ON a.trabajador_id = t.id
             WHERE a.fecha = ? AND t.es_prueba = 0 ${vigente} ${asistFilter}
             GROUP BY ea.es_presente`,
            [yesterday, ...params]
        );
        const yesterdayTotal = attendanceYesterday.reduce((sum, r) => sum + r.count, 0);
        const yesterdayPresent = attendanceYesterday.filter(r => r.es_presente).reduce((sum, r) => sum + r.count, 0);
        const yesterdayRate = yesterdayTotal > 0 ? Math.round((yesterdayPresent / yesterdayTotal) * 100) : 0;
        const yesterdayAbsent = yesterdayTotal - yesterdayPresent;

        result.deltas.asistencia_delta = yesterdayRate > 0 ? attendanceRate - yesterdayRate : 0;
        result.deltas.ausentes_delta = stats.total > 0 ? (stats.total - presentCount) - yesterdayAbsent : 0;

        // Ausentes del día, todos (tope 500), con su código de estado: la tarjeta «Asistencia» los resume por
        // motivo («5 F · 4 LM · 3 otros») y el detalle los agrupa. `ausentesDetalle` conserva sus 20 de antes.
        const [ausentesRows] = await pool.query(`
            SELECT t.id AS trabajador_id, t.rut, t.nombres, t.apellido_paterno, t.apellido_materno,
                   ea.codigo, ea.nombre as estado, o.nombre as obra
            FROM asistencias a
            JOIN trabajadores t ON a.trabajador_id = t.id
            JOIN estados_asistencia ea ON a.estado_id = ea.id
            LEFT JOIN obras o ON a.obra_id = o.id
            WHERE a.fecha = ? AND t.es_prueba = 0 AND ea.es_presente = 0 ${vigente} ${asistFilter}
            ORDER BY t.apellido_paterno ASC, t.apellido_materno ASC, t.nombres ASC
            LIMIT 500
        `, [today, ...params]);
        result.ausentesDetalle = ausentesRows.slice(0, 20)
            .map(r => ({ nombres: r.nombres, apellido_paterno: r.apellido_paterno, estado: r.estado, obra: r.obra }));
        const porCodigo = new Map();
        for (const r of ausentesRows) {
            const g = porCodigo.get(r.codigo) || { codigo: r.codigo, nombre: r.estado, n: 0 };
            g.n += 1;
            porCodigo.set(r.codigo, g);
        }
        result.ausentesHoy = {
            fecha: today,
            total: result.counters.ausentes_hoy,
            porEstado: [...porCodigo.values()].sort((x, y) => y.n - x.n || String(x.codigo).localeCompare(String(y.codigo))),
            lista: ausentesRows,
        };

        // Tendencia 7 días
        const [trendData] = await pool.query(`
            SELECT a.fecha, 
                   SUM(CASE WHEN ea.es_presente = 1 THEN 1 ELSE 0 END) as presentes,
                   COUNT(a.id) as total
            FROM asistencias a
            JOIN estados_asistencia ea ON a.estado_id = ea.id
            JOIN trabajadores t ON a.trabajador_id = t.id
            WHERE a.fecha >= DATE_SUB(CURDATE(), INTERVAL 7 DAY) AND t.es_prueba = 0
            ${vigente}
            ${asistFilter ? 'AND a.obra_id = ?' : ''}
            GROUP BY a.fecha
            ORDER BY a.fecha ASC
        `, params);

        result.attendanceTrend = trendData.map(d => ({
            fecha: d.fecha.toISOString().split('T')[0],
            tasa: d.total > 0 ? Math.round((d.presentes / d.total) * 100) : 0
        }));

        // Alerta de asistencia baja
        if (attendanceRate > 0 && attendanceRate < 80) {
            alertas.push({
                tipo: 'warning',
                titulo: 'Asistencia Baja',
                mensaje: `La asistencia de hoy es del ${attendanceRate}%, por debajo del 80% esperado.`,
                count: stats.total - presentCount,
                ruta: '/consultas?ausentes=true'
            });
        }

        // Estado de la asistencia de hoy por obra. Solo cuentan las obras que DEBEN marcarla: activas, no
        // finalizadas ni de prueba, que participan en Asistencia (mig 075) y con al menos un trabajador
        // activo (2026-10-20: antes una obra vacía figuraba para siempre como «sin guardar»).
        //
        // «Guardada» = alguien pasó la lista de hoy (dueño 2026-11-18). Un período (licencia, vacaciones, permiso)
        // escribe su fila de cada día por adelantado: esas filas solas NO cuentan. `propios` = filas de hoy que
        // no cubre un período activo; si toda la dotación tiene fila (todos de licencia, por ejemplo), también
        // cuenta como guardada. El widget «Asistencia por obra» NO usa esto: su «0%» delata justo esos casos.
        const [attendanceStatusRows] = await pool.query(`
            SELECT o.id as obra_id, o.nombre as obra_nombre,
                   COUNT(a.id) as registros,
                   COUNT(CASE WHEN a.id IS NOT NULL AND NOT EXISTS (
                       SELECT 1 FROM periodos_ausencia p
                       WHERE p.trabajador_id = a.trabajador_id AND p.activo = 1
                         AND p.fecha_inicio <= a.fecha AND p.fecha_fin >= a.fecha
                   ) THEN 1 END) as propios,
                   (SELECT COUNT(*) FROM trabajadores t2
                    WHERE t2.obra_id = o.id AND t2.activo = 1 AND t2.es_prueba = 0) as dotacion
            FROM obras o
            LEFT JOIN asistencias a ON a.obra_id = o.id AND a.fecha = ?
            WHERE o.activa = 1 AND o.es_prueba = 0 AND o.finalizada = 0
              AND o.participa_asistencia = 1
              AND EXISTS (SELECT 1 FROM trabajadores t
                          WHERE t.obra_id = o.id AND t.activo = 1 AND t.es_prueba = 0)
            GROUP BY o.id, o.nombre
        `, [today]);

        const guardadaHoy = (r) => {
            const registros = Number(r.registros) || 0;
            const propios = r.propios == null ? registros : Number(r.propios);
            const dotacion = r.dotacion == null ? null : Number(r.dotacion);
            return propios > 0 || (dotacion != null && registros > 0 && registros >= dotacion);
        };
        const attendanceStatusMap = {};
        attendanceStatusRows.forEach(r => {
            attendanceStatusMap[r.obra_id] = {
                nombre: r.obra_nombre,
                guardada: guardadaHoy(r)
            };
        });
        result.attendanceStatus = attendanceStatusMap;

        // Pending task: attendance not saved
        const obrasSinAsistencia = attendanceStatusRows.filter(r => !guardadaHoy(r));
        if (obrasSinAsistencia.length > 0) {
            obrasSinAsistencia.forEach(o => {
                pendingTasks.push({
                    severity: 'warning',
                    category: 'asistencia',
                    title: `Asistencia de hoy sin guardar`,
                    description: `Obra: ${o.obra_nombre}`,
                    action: { label: 'Ir a Asistencia', ruta: '/asistencia' },
                    meta: { obra_id: o.obra_id }
                });
            });
        }
    }

    // ── 4. OBRA RANKING ──
    if (canSee(permisos, 'trabajadores')) {
        const today = hoyChile();
        const [obraRankingRows] = await pool.query(`
            SELECT 
                o.id, o.nombre,
                COUNT(DISTINCT t.id) as total_trabajadores,
                (
                    SELECT COUNT(DISTINCT d2.trabajador_id)
                    FROM documentos d2
                    JOIN trabajadores t2 ON d2.trabajador_id = t2.id
                    WHERE t2.obra_id = o.id AND t2.activo = 1 AND t2.es_prueba = 0 AND d2.activo = 1
                      AND (d2.fecha_vencimiento IS NULL OR d2.fecha_vencimiento >= CURDATE())
                ) as trabajadores_docs_ok
            FROM obras o
            LEFT JOIN trabajadores t ON o.id = t.obra_id AND t.activo = 1 AND t.es_prueba = 0
            WHERE o.activa = 1 AND o.es_prueba = 0 AND o.finalizada = 0
            GROUP BY o.id, o.nombre
            HAVING total_trabajadores > 0
            ORDER BY total_trabajadores DESC, o.nombre ASC, o.id ASC
        `);

        // Get attendance for each obra today
        const [obraAttendanceRows] = await pool.query(`
            SELECT a.obra_id,
                   SUM(CASE WHEN ea.es_presente = 1 THEN 1 ELSE 0 END) as presentes,
                   COUNT(a.id) as total
            FROM asistencias a
            JOIN estados_asistencia ea ON a.estado_id = ea.id
            JOIN trabajadores t ON a.trabajador_id = t.id
            WHERE a.fecha = ? AND t.es_prueba = 0
            GROUP BY a.obra_id
        `, [today]);

        const attendanceMap = {};
        obraAttendanceRows.forEach(r => {
            attendanceMap[r.obra_id] = {
                presentes: r.presentes,
                total: r.total,
                tasa: r.total > 0 ? Math.round((r.presentes / r.total) * 100) : 0
            };
        });

        result.obraRanking = obraRankingRows.map(o => {
            const att = attendanceMap[o.id] || { presentes: 0, total: 0, tasa: 0 };
            const docsRate = o.total_trabajadores > 0
                ? Math.round((o.trabajadores_docs_ok / o.total_trabajadores) * 100)
                : 100;
            return {
                id: o.id,
                nombre: o.nombre,
                trabajadores: o.total_trabajadores,
                asistencia_tasa: att.tasa,
                docs_completos_pct: docsRate,
                asistencia_guardada: att.total > 0
            };
        // Con el mismo % de asistencia: primero la obra con más gente, después por nombre y por id. Sin este
        // desempate las obras empatadas cambiaban de lugar entre una carga y otra.
        }).sort((a, b) => b.asistencia_tasa - a.asistencia_tasa
            || Number(b.trabajadores) - Number(a.trabajadores)
            || String(a.nombre).localeCompare(String(b.nombre), 'es')
            || a.id - b.id);
    }

    // ── 5. ALERTA 10 MESES DE CONTRATO ──
    // Solo se muestra la última semana del mes
    const now = new Date();
    const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysRemaining = lastDayOfMonth - now.getDate();

    if (daysRemaining <= 6) {
        // Calcular el mes siguiente
        const nextMonth = now.getMonth() + 2; // +2 porque getMonth() es 0-based y necesitamos el mes real +1
        const nextYear = now.getFullYear() + (nextMonth > 12 ? 1 : 0);
        const realNextMonth = nextMonth > 12 ? nextMonth - 12 : nextMonth;
        const nextMonthStr = String(realNextMonth).padStart(2, '0');

        // Ventana sargable: "cumple 10 meses en (nextYear, realNextMonth)" equivale
        // a "fecha_ingreso en el mes (realNextMonth - 10)". Usar un rango sobre la
        // columna (en vez de MONTH(DATE_ADD(...))) permite usar índice y es idéntico:
        // DATE_ADD conserva el mes destino para todo el mes de ingreso.
        let m0 = realNextMonth - 1 - 10, y0 = nextYear; // 0-based, puede ser negativo
        while (m0 < 0) { m0 += 12; y0 -= 1; }
        let m1 = m0 + 1, y1 = y0;
        if (m1 > 11) { m1 = 0; y1 += 1; }
        const ingresoDesde = `${y0}-${String(m0 + 1).padStart(2, '0')}-01`;
        const ingresoHasta = `${y1}-${String(m1 + 1).padStart(2, '0')}-01`;

        const [workers10m] = await pool.query(`
            SELECT t.id, t.rut, t.nombres, t.apellido_paterno, t.fecha_ingreso,
                   e.razon_social as empresa_nombre,
                   DATE_ADD(t.fecha_ingreso, INTERVAL 10 MONTH) as fecha_cumple_10m
            FROM trabajadores t
            LEFT JOIN empresas e ON t.empresa_id = e.id
            WHERE t.activo = 1
              AND t.es_prueba = 0
              AND t.fecha_ingreso IS NOT NULL
              AND t.fecha_ingreso >= ?
              AND t.fecha_ingreso < ?
            ORDER BY DATE_ADD(t.fecha_ingreso, INTERVAL 10 MONTH) ASC, t.apellido_paterno ASC, t.apellido_materno ASC, t.nombres ASC
        `, [ingresoDesde, ingresoHasta]);

        if (workers10m.length > 0) {
            alertas.push({
                tipo: 'info',
                titulo: '10 Meses de Contrato',
                mensaje: `${workers10m.length} trabajador(es) cumplen 10 meses de contratado en ${nextMonthStr}/${nextYear}.`,
                count: workers10m.length,
                // Abre Consultas filtrado a esos trabajadores (mismo cálculo en
                // fiscalizacion.service searchTrabajadores → filtro aniversario10m).
                ruta: `/consultas?aniversario10m=${nextYear}-${nextMonthStr}`,
                detalle10meses: workers10m.map(w => ({
                    id: w.id,
                    rut: w.rut,
                    nombre: `${w.nombres} ${w.apellido_paterno}`,
                    empresa: w.empresa_nombre || '-',
                    fecha_ingreso: w.fecha_ingreso,
                    fecha_10m: w.fecha_cumple_10m
                }))
            });

            // Add to pending tasks
            workers10m.forEach(w => {
                pendingTasks.push({
                    severity: 'info',
                    category: 'contratos',
                    title: `${w.nombres} ${w.apellido_paterno} cumple 10 meses`,
                    description: `En ${nextMonthStr}/${nextYear} — revisar renovación`,
                    action: { label: 'Ver trabajador', ruta: `/consultas?q=${w.rut}` },
                    meta: { rut: w.rut }
                });
            });
        }
    }

    // ── ALERTAS DE INASISTENCIA DEL MES ──
    if (canSee(permisos, 'asistencia')) {
        try {
            const [anio, mes] = hoyChile().split('-').map(Number);
            const obraIdParam = obraId ? obraId : 'ALL';
            const reiterados = await asistenciaService.getAlertasFaltas(obraIdParam, mes, anio);
            // Más faltas arriba; a igualdad, quien gatilla más reglas y luego por apellido.
            const ordenados = [...reiterados].sort((x, y) =>
                y.total_faltas - x.total_faltas
                || y.alertas.length - x.alertas.length
                || String(x.apellido_paterno || '').localeCompare(String(y.apellido_paterno || ''), 'es'));
            result.trabajadoresConAlertas = ordenados.slice(0, 20);
            // Tarjeta «Asistencia» del Inicio (2026-10-20): los reiterados del Art. 160 N°3 (2 lunes,
            // 3 días o 2 seguidos) con su total real (`trabajadoresConAlertas` se corta en 20) y la lista para el detalle.
            result.faltasMes = { reiterados: ordenados.length, lista: ordenados.slice(0, 200) };
        } catch (e) {
            logger.error('[Dashboard] Error fetching alertas de faltas', { err: e.message });
            result.trabajadoresConAlertas = [];
            result.faltasMes = null;
        }
    }

    // ── VACACIONES (mig 164): acumulan más de 2 períodos (art. 70) / sin saldo inicial ──
    // Solo para quien puede actuar (vacaciones.ajustar = RR.HH.). La ruta abre la lista EN el Inicio
    // (`/?vacaciones=...`), con la ficha a un clic: la acción va donde está el problema.
    if (Array.isArray(permisos) && permisos.includes('vacaciones.ajustar') && !obraId) {
        try {
            const vacacionesService = require('./vacaciones.service');
            const { acumulan, sin_saldo: sinSaldo, tope } = await vacacionesService.pendientes();
            if (acumulan.length) {
                const ruta = '/?vacaciones=acumulan';
                alertas.push({
                    tipo: 'warning',
                    titulo: 'Vacaciones acumuladas',
                    mensaje: `${acumulan.length} trabajador(es) tienen más de ${tope} días hábiles de vacaciones (más de 2 períodos).`,
                    count: acumulan.length,
                    ruta,
                });
                pendingTasks.push({
                    severity: 'warning',
                    category: 'vacaciones',
                    title: `${acumulan.length} ${acumulan.length === 1 ? 'acumula' : 'acumulan'} más de 2 períodos de vacaciones`,
                    description: 'Deben salir antes de que se junte un tercer período (art. 70)',
                    action: { label: 'Ver lista', ruta },
                });
            }
            if (sinSaldo.length) {
                pendingTasks.push({
                    severity: 'info',
                    category: 'vacaciones',
                    title: `${sinSaldo.length} sin saldo de vacaciones cargado`,
                    description: 'Ingresaron antes de que Bóveda registrara sus vacaciones: carga su saldo al corte',
                    action: { label: 'Cargar saldos', ruta: '/?vacaciones=sin_saldo' },
                });
            }
        } catch (e) {
            logger.error('[Dashboard] Error calculando saldos de vacaciones', { err: e.message });
        }
    }

    // ── VENTAS DE VEHÍCULOS SIN CERRAR (mig 165, dueño 01-dic-2026) ──
    // Desde el día siguiente a registrar la venta y hasta tener comprobante + seguro, TAG y GPS marcados. Para todo
    // el que ve Vehículos. La acción (casillas y subir el comprobante) está en la tarjeta de la venta: la ruta lleva ahí.
    if (canSee(permisos, 'vehiculos')) {
        try {
            const vehiculosService = require('./vehiculos.service');
            const { textoFaltantes } = require('./ventaCierre');
            const ventas = await vehiculosService.ventasSinCerrar(hoyChile());
            if (ventas.length) {
                const ruta = '/vehiculos?vendidos=1';
                alertas.push({
                    tipo: 'warning',
                    titulo: 'Ventas de vehículos sin cerrar',
                    mensaje: `${ventas.length} venta(s) sin comprobante o sin marcar la baja del seguro, el TAG o el GPS.`,
                    count: ventas.length,
                    ruta,
                });
                for (const v of ventas.slice(0, 5)) {
                    pendingTasks.push({
                        severity: 'warning',
                        category: 'ventas_vehiculos',
                        title: `${v.patente}: venta sin cerrar`,
                        description: `Falta ${textoFaltantes(v.faltantes)}`,
                        action: { label: 'Completar', ruta },
                    });
                }
            }
        } catch (e) {
            logger.error('[Dashboard] Error calculando ventas de vehículos sin cerrar', { err: e.message });
        }
    }

    // ── SORT PENDING TASKS BY SEVERITY ──
    const severityOrder = { critical: 0, warning: 1, info: 2 };
    pendingTasks.sort((a, b) => (severityOrder[a.severity] ?? 3) - (severityOrder[b.severity] ?? 3));
    result.pendingTasks = pendingTasks.slice(0, 15); // Max 15 tasks

    // ── SALUDO CONTEXTUAL ──
    result.alerts = alertas;
    result.saludo.totalAlertas = alertas.length;

    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';

    if (alertas.length === 0) {
        result.saludo.resumen = `${greeting}, ${userName}. Todo operativo hoy.`;
    } else {
        const parts = [];
        if (result.counters.vencidos > 0) parts.push(`${result.counters.vencidos} docs vencidos`);
        if (result.counters.ausentes_hoy > 0) parts.push(`${result.counters.ausentes_hoy} ausentes`);
        if (result.counters.porVencer7d > 0) parts.push(`${result.counters.porVencer7d} docs por vencer`);

        if (parts.length > 0) {
            result.saludo.resumen = `${greeting}, ${userName}. Tienes ${parts.join(' y ')}.`;
        } else {
            result.saludo.resumen = `${greeting}, ${userName}. Revisa las alertas pendientes.`;
        }
    }

    return result;
};

module.exports = {
    getSummary
};
