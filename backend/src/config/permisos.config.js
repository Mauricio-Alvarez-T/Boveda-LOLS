/**
 * Listado maestro de permisos del sistema.
 * Esto actúa como la única fuente de verdad real de la aplicación.
 * 
 * Formato: [clave, modulo, nombre, descripcion, orden]
 */
const MAESTRO_PERMISOS = [
    // ASISTENCIA
    ['asistencia.ver',              'Asistencia', 'Ver Asistencia',              'Ver el registro diario de asistencia', 1],
    ['asistencia.guardar',          'Asistencia', 'Guardar Asistencia',          'Guardar cambios en la asistencia diaria', 2],
    ['asistencia.exportar_excel',   'Asistencia', 'Exportar Excel',              'Descargar el reporte mensual en Excel', 3],
    ['asistencia.enviar_whatsapp',  'Asistencia', 'Enviar por WhatsApp',         'Compartir reporte por WhatsApp', 4],
    ['asistencia.periodo.ver',      'Asistencia', 'Ver Períodos',                'Ver los períodos de ausencia asignados', 5],
    ['asistencia.periodo.crear',    'Asistencia', 'Crear Período',               'Asignar períodos de ausencia (licencias, vacaciones, etc.)', 6],
    ['asistencia.periodo.eliminar', 'Asistencia', 'Eliminar Período',            'Borrar períodos de ausencia', 7],
    // Mig 175 (Daphne 2026-12-23): el botón «Vacaciones» de Asistencia. Rol RR.HH.
    ['asistencia.vacaciones_masivas', 'Asistencia', 'Vacaciones masivas',        'Asistencia: poner las mismas vacaciones a varios trabajadores de una vez', 7],
    ['asistencia.feriado.gestionar','Asistencia', 'Gestionar Feriados',          'Marcar/desmarcar días como feriado', 8],
    ['asistencia.horarios.ver',     'Asistencia', 'Ver Horarios',                'Ver la configuración de horarios laborales', 9],
    ['asistencia.horarios.editar',  'Asistencia', 'Editar Horarios',             'Modificar horarios laborales', 10],
    ['asistencia.tomar.global',     'Asistencia', 'Asistencia Global',           'Tomar asistencia de todas las obras simultáneamente', 11],
    // Mig 154 (Marcos 2026-11-18): la asistencia se marca el mismo día; un día que ya pasó solo con este permiso.
    ['asistencia.dias_pasados',     'Asistencia', 'Marcar días que ya pasaron',  'Marcar o corregir la asistencia de un día que ya pasó (sin este permiso, solo el mismo día). Recibe el aviso «Importante» cuando una obra no pasó la lista', 11],
    // Mig 155 (Marcos 2026-11-18, confirmado por Daphne): los jefes de obra pasan la lista olvidada de cualquier día
    // del mes en curso; un mes anterior queda para «Marcar días que ya pasaron».
    ['asistencia.dias_pasados_mes', 'Asistencia', 'Marcar días pasados del mes', 'Marcar o corregir la asistencia de un día que ya pasó, solo dentro del mes en curso (un mes anterior, solo con «Marcar días que ya pasaron»)', 11],
    // Lista de trabajadores en actividades sugeridas (antes "sábados extra"; renombrado por
    // jefatura 2026-09-21, mig 116). Claves nuevas: las viejas se repuntaron en la migración.
    ['asistencia.actividades_sugeridas.ver',             'Asistencia', 'Ver actividades sugeridas',                     'Ver las listas de trabajadores en actividades sugeridas', 12],
    ['asistencia.actividades_sugeridas.crear',           'Asistencia', 'Crear lista de actividades sugeridas',          'Crear listas de trabajadores en actividades sugeridas (por obra y semana)', 13],
    ['asistencia.actividades_sugeridas.editar',          'Asistencia', 'Editar lista de actividades sugeridas',         'Editar una lista mientras no se registre la asistencia', 14],
    ['asistencia.actividades_sugeridas.cancelar',        'Asistencia', 'Cancelar lista de actividades sugeridas',       'Cancelar listas de trabajadores en actividades sugeridas', 15],
    ['asistencia.actividades_sugeridas.registrar',       'Asistencia', 'Registrar asistencia a actividades sugeridas', 'Marcar quién asistió a las actividades sugeridas', 16],
    ['asistencia.actividades_sugeridas.enviar_whatsapp', 'Asistencia', 'Enviar lista por WhatsApp',                     'Compartir la lista o su asistencia por WhatsApp', 17],
    ['asistencia.actividades_sugeridas.informe',          'Asistencia', 'Descargar informe de actividades sugeridas',     'Ver el resumen por cargo y descargar el Excel (por cargo / por obra) de quiénes asistieron en una semana', 18],
    ['asistencia.actividades_sugeridas.eliminar',        'Asistencia', 'Eliminar lista de actividades sugeridas',       'Borrar por completo una lista (cualquier estado) con sus trabajadores; deja de contar en el informe. No se puede deshacer', 19],
    ['asistencia.horas_extra.ver',  'Asistencia', '$ Ver Horas Extra',           'Asistencia → Vista Diaria y Exportación Excel: si está denegado, oculta la columna "Horas Extra" (dato sensible porque es insumo del cálculo de pago).', 18],

    // TRABAJADORES
    ['trabajadores.ver',            'Trabajadores', 'Ver Trabajadores',          'Ver la lista y fichas de trabajadores', 1],
    ['trabajadores.crear',          'Trabajadores', 'Crear Trabajador',          'Registrar nuevos trabajadores', 2],
    ['trabajadores.editar',         'Trabajadores', 'Editar Trabajador',         'Modificar datos de trabajadores', 3],
    ['trabajadores.eliminar',       'Trabajadores', 'Finiquitar Trabajador',     'Finiquitar o eliminar trabajadores', 4],
    ['trabajadores.reactivar',      'Trabajadores', 'Reactivar Trabajador',      'Reactivar trabajadores finiquitados', 5],
    ['trabajadores.depurar',        'Trabajadores', 'Depurar Trabajador',        'Eliminar permanentemente trabajadores finiquitados', 6],
    ['trabajadores.financiero.ver', 'Trabajadores', '$ Ver Datos Financieros',   'Trabajadores → Ficha del Trabajador: si está denegado, oculta la sección de sueldo base, anticipos y descuentos. (Campos en desarrollo — aún no implementados en la UI.)', 7],
    ['trabajadores.financiero.editar','Trabajadores','$ Editar Datos Financieros','Trabajadores → Ficha del Trabajador: si está denegado, los campos de sueldo, anticipos y descuentos aparecen como solo lectura. Requiere también "Ver Datos Financieros". (Campos en desarrollo.)', 8],
    // Ficha de ingreso digital (mig 108): terreno solicita, oficina aprueba.
    ['trabajadores.solicitud.crear',  'Trabajadores', 'Solicitar Ingreso de Trabajador',          'Gestiones → botón "Nuevo ingreso": permite llenar la ficha de ingreso digital (solicitud) de un trabajador nuevo SIN necesidad de "Crear Trabajador". La solicitud queda pendiente hasta que oficina la apruebe. Pensado para supervisores / prevencionistas en terreno.', 9],
    ['trabajadores.solicitud.aprobar','Trabajadores', 'Aprobar / Rechazar Solicitudes de Ingreso', 'Gestiones → Solicitudes: permite revisar las fichas de ingreso pendientes, corregirlas, asignar la empresa y aprobarlas (crea el trabajador) o rechazarlas con motivo. Habilita el contador de pendientes en el menú.', 10],
    // Mig 163 (pedido Daphne 2026-11-27): tablero de análisis de trabajadores. Montos: + cargos.sueldo.ver.
    ['trabajadores.analisis.ver',     'Trabajadores', 'Ver Análisis de Trabajadores', 'Gestiones → Análisis: dotación, rotación, asistencia, perfil y papeles en gráficos y cifras, con filtros y Excel. Los montos requieren además «Ver sueldos por cargo»', 11],
    ['vacaciones.ajustar',            'Trabajadores', 'Cargar y ajustar saldos de vacaciones', 'Ficha del trabajador e Inicio: cargar el saldo de vacaciones a una fecha de corte (uno a uno o con Excel), ajustarlo con motivo y ver quién acumula más de 2 períodos', 12],

    // DOCUMENTOS
    ['documentos.ver',              'Documentos', 'Ver Documentos',              'Ver la documentación de los trabajadores', 1],
    ['documentos.subir',            'Documentos', 'Subir Documentos',            'Cargar archivos de documentación', 2],
    ['documentos.descargar',        'Documentos', 'Descargar Documentos',        'Descargar archivos individuales o en ZIP', 3],
    ['documentos.eliminar',         'Documentos', 'Eliminar Documentos',         'Eliminar archivos de documentación', 4],
    // Documentos laborales generados por Bóveda (plan Gestiones B2/B6, migs 110/113). Pre-registrados
    // en B1 para que el catálogo/hierarchy no se editen en paralelo; se asignan a roles en su bloque.
    ['documentos.laborales.emitir',    'Documentos', 'Emitir Documentos Laborales',                 'Gestiones → ficha del trabajador: emitir contrato, kit de ingreso, finiquito y carta de amonestación generados por Bóveda.', 5],
    ['documentos.laborales.descargar', 'Documentos', '⚠️ Descargar / Imprimir Documentos Laborales', 'Descargar o imprimir contratos, finiquitos y anexos laborales — solo oficina (RRHH, TI, administración). Incluye ver la remuneración impresa en el contrato.', 6],
    // Cartas de aviso de término (mig 160): permiso propio, aparte de los documentos laborales (Marcos 2026-11-26:
    // «que solo Matías pueda imprimir»). Se da a mano a la persona; el Super Administrador lo tiene por ser rol 1.
    ['documentos.cartas_aviso',       'Documentos', 'Cartas de aviso de término', 'Emitir, descargar e imprimir las cartas de aviso de término de contrato (necesidades de la empresa, vencimiento del plazo, no concurrencia). Sin este permiso no se abren, aunque se tenga el de documentos laborales', 8],
    ['documentos.laborales.eliminar',  'Documentos', 'Eliminar Documentos Laborales', 'Quitar de la ficha un contrato, finiquito, kit o carta generado por Bóveda (queda en el historial). No se puede si está en un lote de custodia en curso', 7],
    // Custodia de documentos físicos por lotes (plan Gestiones B6, mig 114): RRHH arma lotes y recibe firmados;
    // el portador (encargado de obra) confirma el retiro de SUS lotes. Mismo texto que la mig 114.
    ['documentos.entrega.registrar',   'Documentos', 'Registrar Entrega Física (RRHH)',             'Gestiones → Documentos físicos: armar lotes de documentos impresos para un portador, recibir los firmados que vuelven y anular lotes sin retirar. Habilita el grupo "Documentos físicos" del Inicio.', 7],
    ['documentos.entrega.portar',      'Documentos', 'Portar Documentos Físicos',                   'Confirmar en Bóveda el retiro de MIS lotes de documentos impresos (encargado de obra que los lleva a firmar). Solo ve sus propios lotes.', 8],

    // REPORTES (Gestiones — antes Consultas)
    ['reportes.ver',                'Reportes', 'Ver Gestiones',                 'Acceder a la sección de Gestiones (antes Consultas)', 1],
    ['reportes.exportar',           'Reportes', 'Exportar Reporte',              'Descargar reportes en Excel', 2],
    ['reportes.enviar_email',       'Reportes', 'Enviar por Email',              'Enviar reportes por correo electrónico', 3],

    // CONFIGURACIÓN: EMPRESAS
    ['empresas.ver',                'Empresas', 'Ver Empresas',                  'Ver el catálogo de empresas', 1],
    ['empresas.crear',              'Empresas', 'Crear Empresa',                 'Registrar nuevas empresas', 2],
    ['empresas.editar',             'Empresas', 'Editar Empresa',                'Modificar datos de empresas', 3],
    ['empresas.eliminar',           'Empresas', 'Eliminar Empresa',              'Eliminar empresas', 4],

    // CONFIGURACIÓN: OBRAS
    ['obras.ver',                   'Obras', 'Ver Obras',                        'Ver el catálogo de obras', 1],
    ['obras.crear',                 'Obras', 'Crear Obra',                       'Registrar nuevas obras', 2],
    ['obras.editar',                'Obras', 'Editar Obra',                      'Modificar datos de obras', 3],
    ['obras.eliminar',              'Obras', 'Eliminar Obra',                    'Eliminar obras', 4],
    ['obras.finalizar',             'Obras', 'Finalizar/Reactivar Obra',         'Marcar una obra como concluida (la saca de asistencia/gestiones/inventario/selectores) o reactivarla. Acción de alto impacto.', 5],

    // CONFIGURACIÓN: CARGOS
    ['cargos.ver',                  'Cargos', 'Ver Cargos',                      'Ver el catálogo de cargos', 1],
    ['cargos.crear',                'Cargos', 'Crear Cargo',                     'Registrar nuevos cargos', 2],
    ['cargos.editar',               'Cargos', 'Editar Cargo',                    'Modificar cargos', 3],
    ['cargos.eliminar',             'Cargos', 'Eliminar Cargo',                  'Eliminar cargos', 4],
    // Parámetros de sueldo por cargo (plan Gestiones B3, mig 111). $ pero NO en PERMISOS_FINANCIEROS
    // (esa lista es solo inventario); la marca visual vive en permisosHierarchy.ts.
    ['cargos.sueldo.ver',           'Cargos', '$ Ver Parámetros de Sueldo',      'Configuración → Cargos: ver sueldo base, colación y movilización por cargo.', 5],
    ['cargos.sueldo.editar',        'Cargos', '$ Editar Parámetros de Sueldo',   'Configuración → Cargos: modificar los parámetros de sueldo del cargo (queda historial). Requiere también "Ver Parámetros de Sueldo".', 6],

    // CONFIGURACIÓN: CONDUCTORES
    ['conductores.ver',             'Conductores', 'Ver Conductores',           'Ver el catálogo de conductores', 1],
    ['conductores.crear',           'Conductores', 'Crear Conductor',           'Registrar nuevos conductores', 2],
    ['conductores.editar',          'Conductores', 'Editar Conductor',          'Modificar conductores', 3],
    ['conductores.eliminar',        'Conductores', 'Eliminar Conductor',        'Eliminar conductores', 4],

    // CONFIGURACIÓN: USUARIOS Y ROLES
    ['usuarios.ver',                'Usuarios', 'Ver Usuarios',                  'Ver la lista de usuarios del sistema', 1],
    ['usuarios.crear',              'Usuarios', 'Crear Usuario',                 'Registrar nuevos usuarios', 2],
    ['usuarios.editar',             'Usuarios', 'Editar Usuario',                'Modificar datos de usuarios', 3],
    ['usuarios.eliminar',           'Usuarios', 'Eliminar Usuario',              'Eliminar usuarios', 4],
    ['usuarios.roles.ver',          'Usuarios', 'Ver Roles',                     'Ver los roles del sistema', 5],
    ['usuarios.roles.crear',        'Usuarios', 'Crear Rol',                      'Crear nuevos roles', 6],
    ['usuarios.roles.editar',       'Usuarios', 'Editar Rol',                     'Modificar roles y sus permisos', 7],
    ['usuarios.roles.eliminar',     'Usuarios', 'Eliminar Rol',                   'Eliminar roles', 8],
    ['usuarios.permisos.gestionar', 'Usuarios', 'Gestionar Permisos',             'Asignar permisos a roles y usuarios', 9],

    // INVENTARIO
    ['inventario.ver',              'Inventario', 'Ver Inventario',              'Acceso base al módulo de inventario (debe ir acompañado de al menos un permiso de tab abajo)', 1],
    ['inventario.crear',            'Inventario', 'Crear en Inventario',         'Crear ítems de catálogo, categorías, bodegas, registros de bombas y reportar discrepancias. (Las transferencias usan sus propios permisos en "Transferencias".)', 2],
    ['inventario.editar',           'Inventario', 'Editar Inventario',           'Editar stock, ítems, categorías, bodegas, bombas y resolver discrepancias. (El flujo de transferencias usa permisos propios.)', 3],
    ['inventario.eliminar',         'Inventario', 'Eliminar en Inventario',      'Eliminar/anular ítems, categorías, bodegas y registros de bombas. (Cancelar transferencias usa permisos propios.)', 5],
    // Tabs del módulo Inventario — visibilidad granular por tab. Cada permiso
    // gatea sólo la APARICIÓN de la pestaña en el menú superior; los datos $
    // dentro siguen gateados por permisos del módulo "Financiero".
    ['inventario.tab.resumen_ejecutivo','Inventario','Ver Tab Resumen Ejecutivo','Inventario → Pestaña "Resumen Ejecutivo": si está denegado, la pestaña no aparece en el menú superior del módulo.', 6],
    ['inventario.tab.resumen',          'Inventario','Ver Tab Resumen',          'Inventario → Pestaña "Resumen": si está denegado, la pestaña no aparece en el menú superior del módulo.', 7],
    ['inventario.tab.por_ubicacion',    'Inventario','Ver Tab Por Obra/Bodega',  'Inventario → Pestaña "Por Obra/Bodega": si está denegado, la pestaña no aparece en el menú superior del módulo.', 8],
    ['inventario.tab.transferencias',   'Inventario','Ver Tab Transferencias',   'Inventario → Pestaña "Transferencias": si está denegado, la pestaña no aparece en el menú superior del módulo.', 9],
    ['inventario.tab.maestro',          'Inventario','Ver Tab Maestro',          'Inventario → Pestaña "Maestro" (edición de items y stock): si está denegado, la pestaña no aparece. Requiere también "Editar Inventario" para usar las acciones internas.', 10],
    ['inventario.tab.bombas',           'Inventario','Ver Tab Bombas Hormigón',  'Inventario → Pestaña "Bombas Hormigón": si está denegado, la pestaña no aparece en el menú superior del módulo.', 11],
    // ── Bombas de hormigón: crear/editar SIN abrir todo Inventario ──
    // Los gates son OR con los genéricos (`inventario.crear`/`.editar`), así que
    // los roles que ya podían siguen igual. Existen para habilitar a terreno a
    // programar hormigón sin darles edición de stock/ítems (mig 097).
    ['inventario.bombas.crear',         'Inventario','Crear Programación Hormigón','Inventario → Pestaña "Bombas Hormigón": permite crear programaciones de hormigón (botón "Registrar uso") SIN necesidad de "Crear en Inventario". Requiere también "Ver Inventario" y "Ver Tab Bombas Hormigón".', 19],
    ['inventario.bombas.editar',        'Inventario','Editar Programación Hormigón','Inventario → Pestaña "Bombas Hormigón": permite editar programaciones existentes SIN necesidad de "Editar Inventario" (que habilita stock e ítems). Eliminar sigue requiriendo "Eliminar en Inventario".', 20],
    // Visibilidad transversal en pestaña Transferencias: si está denegado, el
    // listado SÓLO muestra las transferencias cuyo solicitante_id = usuario actual.
    // Sin este permiso, el usuario nunca ve solicitudes de terceros (ni por GET /:id).
    // Default deny — admin debe asignar manualmente a roles que requieran visión
    // global (jefatura, bodega central, aprobadores que necesitan auditar).
    ['inventario.transferencias.ver_todas','Inventario','Ver Todas las Transferencias','Inventario → Pestaña "Transferencias": si está denegado, el usuario sólo ve las solicitudes que él mismo creó. Si está concedido, ve el listado completo de todas las solicitudes del sistema.', 12],
    // ── Permisos granulares del flujo de transferencias (SoD) ──
    // Reemplazan los gates genéricos (`inventario.crear`/`.aprobar`/`.editar`)
    // para separar identidad por rol del flujo: solicitante ≠ aprobador ≠
    // receptor («Despachar» se retiró el 2026-12-02). SoD se enforcea en backend
    // (transferencia.service.js) — un user con `aprobar` no puede aprobar
    // transferencias que él mismo solicitó, salvo que tenga `sod_bypass`.
    ['inventario.transferencias.solicitar',    'Inventario', 'Solicitar Transferencia',     'Crear solicitudes de transferencia normal (bodega central → obra). La devolución, el traslado intra-obra y los flujos especiales (push directo, intra-bodega, orden gerencia) tienen cada uno su propio permiso.', 13],
    ['inventario.transferencias.solicitud_materiales', 'Inventario', 'Solicitud de Materiales', 'Crear solicitudes de materiales de construcción (cemento, fierro, áridos, etc.). Flujo con aprobación: pendiente → aprobada → en tránsito → recibida.', 14],
    ['inventario.transferencias.aprobar',      'Inventario', 'Aprobar Transferencia',       'Aprobar o rechazar solicitudes pendientes. SoD: no puede aprobar transferencias que él mismo solicitó (excepto con sod_bypass).', 15],
    // Ver las diferencias SIN resolverlas (mig 131, dueño 2026-10-22): los gates de VER diferencias son OR con
    // `aprobar` (lista, filtro «Diferencias», detalle en solo lectura y el Inicio); resolver, rehacer y la foto
    // siguen pidiendo `aprobar`.
    ['inventario.transferencias.diferencias_ver', 'Inventario', 'Ver diferencias',         'Inventario → Solicitudes → «Diferencias»: ver la lista y el detalle de las diferencias entre lo enviado y lo que llegó, y verlas contadas en el Inicio, sin poder resolverlas. Para aprobarlas o rechazarlas hace falta "Aprobar Transferencia".', 28],
    ['inventario.transferencias.recibir',      'Inventario', 'Recibir Transferencia',       'Confirmar recepción física de una transferencia aprobada o en tránsito. SoD: no puede recibir transferencias que él mismo aprobó.', 17],
    ['inventario.transferencias.cancelar',     'Inventario', 'Cancelar Transferencia',      'Cancelar una transferencia en estado pendiente o aprobada. NO permite cancelar despachadas (en tránsito) — eso requiere el permiso especial "Cancelar en Tránsito".', 18],
    ['inventario.transferencias.cancelar_en_transito', 'Inventario', '⚠️ Cancelar en Tránsito', 'Permite cancelar una transferencia YA DESPACHADA (en tránsito), cuyo stock está físicamente viajando. Acción excepcional reservada a jefatura. Sin este permiso, las despachadas solo se pueden rechazar al recibir.', 23],
    ['inventario.transferencias.eliminar',     'Inventario', '⚠️ Eliminar Transferencia',   'Borrado PERMANENTE (hard delete) de una transferencia y sus diferencias — la saca del historial. Irreversible y NO revierte stock. Pensado para purgar datos de prueba. Reservado a administración.', 27],
    ['inventario.transferencias.push_directo', 'Inventario', '⚠️ Push Directo Bodega→Obra',  'Flujo especial: el usuario despacha stock de bodega a obra sin pasar por aprobación. Consolida solicitante + aprobador + transportista en un solo usuario. Para bodegueros con autoridad operacional.', 19],
    ['inventario.transferencias.intra_bodega', 'Inventario', '⚠️ Movimiento Intra-Bodega',   'Flujo especial: mover stock entre bodegas instantáneamente. Consolida los 4 roles. Para gestión de stock interno.', 20],
    ['inventario.transferencias.orden_gerencia','Inventario','⚠️ Orden de Gerencia',          'Flujo especial: PM/dueño ejecuta movimiento bypaseando aprobación normal. Consolida solicitante + aprobador + transportista. Sólo PM o gerencia.', 21],
    ['inventario.transferencias.sod_bypass',   'Inventario', '⚠️ Bypass SoD',                'Permite ejecutar acciones consecutivas sobre la misma transferencia (solicitar + aprobar + recibir). Para obras con personal único o emergencias. Audit log obligatorio.', 22],
    // ── Flujos con permiso propio (auditoría 2026-06): devolución e intra-obra
    //    dejaron de heredar `solicitar` para control granular por rol. ──
    ['inventario.transferencias.devolucion',   'Inventario', 'Devolución (obra→bodega)',    'Crear devoluciones de stock de obra a bodega. Flujo con aprobación (pendiente → aprobada → en tránsito → recibida).', 24],
    ['inventario.transferencias.intra_obra',   'Inventario', 'Traslado entre obras',        'Crear traslados de stock de una obra a otra. Flujo con aprobación.', 25],
    // Pestaña "Movimientos" (kardex de stock). La fila DB la creó la migración 054;
    // se registra aquí para que aparezca agrupada bajo Inventario en el panel (no en "Otros").
    ['inventario.movimientos.ver',             'Inventario', 'Ver Tab Movimientos',         'Inventario → Pestaña "Movimientos": kardex histórico de movimientos de stock. Si está denegado, la pestaña no aparece en el menú superior del módulo.', 26],

    // SISTEMA
    ['sistema.logs.ver',            'Sistema', 'Ver Historial',                  'Ver el historial de actividad del sistema', 1],
    ['sistema.email.configurar',    'Sistema', 'Configurar Email',               'Configurar credenciales de correo', 2],
    ['sistema.plantillas.gestionar', 'Sistema', 'Gestionar Plantillas',           'Crear y editar plantillas de email', 3],
    ['sistema.tipos_doc.gestionar',  'Sistema', 'Gestionar Tipos Doc.',           'Crear y editar tipos de documento', 4],
    ['sistema.estados.gestionar',    'Sistema', 'Gestionar Estados Asist.',       'Crear y editar estados de asistencia', 5],
    ['sistema.tipos_ausencia.gestionar', 'Sistema', 'Gestionar Tipos Ausencia',   'Crear y editar tipos de ausencia', 6],
    ['sistema.reportes.gestionar',   'Sistema', 'Gestionar Reportes Automáticos', 'Gestionar destinatarios y enviar prueba del reporte semanal RRHH', 7],
    ['sistema.avisos.gestionar',     'Sistema', 'Gestionar Avisos',                'Configurar el resumen diario de novedades (categorías, umbrales, destinatarios) y enviar prueba', 8],
    ['sistema.alertas_documentos.gestionar', 'Sistema', 'Configurar Alertas de Documentos', 'Configuración → Alertas de Documentos: días de aviso y crítico por tipo de documento laboral sin firmar y por lote de custodia (plan Gestiones B7). Solo in-app: Bandeja del Día y Documentos físicos.', 9],
    // Ideas para Bóveda (mig 120): proponer no requiere permiso; esta clave abre la BANDEJA de revisión.
    ['ideas.revisar',                'Sistema', 'Revisar Ideas para Bóveda',       'Bandeja de ideas: ver todas las propuestas de mejora con su autor y aceptarlas, desecharlas o marcarlas como hechas', 10],
    // Costos de obra (mig 122): un solo permiso para ver, agregar, modificar y borrar. Se asigna por usuario.
    ['costos.gestionar',             'Sistema', '$ Costos de obra',                'Presupuestos y costos: ver, agregar, modificar y borrar el presupuesto por partidas, los gastos con foto de factura y el resumen de cada obra', 11],
    // Ayuda (mig 174, Marcos 2026-12-21): RR.HH. ve todos los tutoriales para responder las dudas de la gente.
    ['ayuda.ver_todos',              'Sistema', 'Ver todos los tutoriales de Ayuda', 'Ayuda: ver todos los videos y recorridos paso a paso, no solo los de su cargo, para orientar a quien tenga dudas. Los recorridos usan datos de ejemplo: no cambian nada', 12],

    // SITIO WEB (mig 147): las obras de lols.cl se editan y publican desde la Bóveda. Mismos textos que la migración.
    // `publicar` es delicada (lo publicado queda en el historial PÚBLICO del sitio): ningún nivel por pantalla de
    // Configuración › Roles la da sola.
    ['sitio_web.ver',      'Sitio web', 'Ver sitio web',              'Sitio web: ver las obras de lols.cl, sus fotos, la vista previa y el estado de cada publicación', 1],
    ['sitio_web.editar',   'Sitio web', 'Editar obras del sitio web', 'Sitio web: crear y editar las obras (borradores), ordenarlas, incluirlas o quitarlas del sitio y subir sus fotos confirmando que no se reconoce a nadie', 2],
    ['sitio_web.publicar', 'Sitio web', '⚠️ Publicar en lols.cl',     'Sitio web: aprobar y rechazar fotos y publicar en el sitio público lols.cl (lo publicado queda en el historial público del sitio)', 3],
    // mig 166 (Etapa B): los campos que el sitio marca `x-permiso: "administrar"` (datos legales y de contacto).
    ['sitio_web.administrar', 'Sitio web', 'Datos legales y de contacto del sitio', 'Sitio web: cambiar razón social, RUT, dirección, teléfono y correo de lols.cl (los campos que el sitio marca como de administración)', 4],

    // INICIO (mig 134): el tablero de gerencia arriba del Inicio. Cada tema pide además el permiso de su módulo.
    ['inicio.gerencia',  'Inicio', 'Inicio de gerencia', 'Inicio → tablero «N temas esperan una decisión» arriba de las tarjetas: faltas reiteradas, papeles de vehículos, pérdidas en Inventario, documentos de trabajadores, papeles laborales atrasados y solicitudes trabadas. Cada tema se ve solo con el permiso de su módulo. Los montos de Inventario, solo con "Ver Costos de Inventario" o "Ver Valores en Resumen Ejecutivo".', 1],

    // VEHÍCULOS
    ['vehiculos.ver',     'Vehículos', 'Ver Vehículos',       'Acceso al módulo de vehículos: listado, detalle, seguros, revisiones y mantenciones', 1],
    ['vehiculos.crear',    'Vehículos', 'Crear Vehículo',      'Registrar nuevos vehículos, seguros, revisiones técnicas y mantenciones', 2],
    ['vehiculos.editar',   'Vehículos', 'Editar Vehículo',     'Modificar datos de vehículos, actualizar kilómetros, editar seguros y revisiones', 3],
    ['vehiculos.eliminar', 'Vehículos', 'Eliminar Vehículo',   'Dar de baja vehículos y sus registros asociados', 4],

    // ─────────────────────────────────────────────────────────────────────────
    // FINANCIERO — sección transversal que gatea visibilidad de campos $ del
    // módulo INVENTARIO (costos, facturas, bombas, descuentos, resumen).
    // Política deny-by-default: sólo Super Admin los recibe automáticamente;
    // admins asignan al resto manualmente vía PermisosRolPanel o
    // PermisosUsuarioPanel (Overrides).
    //
    // El módulo "Financiero" se detecta por nombre en el frontend para mostrar
    // la sección con badge $ destacado al inicio del modal.
    //
    // Permisos $ de OTROS módulos (asistencia.horas_extra.ver,
    // trabajadores.financiero.*) viven en sus módulos naturales con prefijo
    // "$" en el nombre — separación clara entre $ inventario y $ otros.
    // ─────────────────────────────────────────────────────────────────────────
    ['inventario.costos.ver',           'Financiero', 'Ver Costos de Inventario',         'Inventario → Items y Stock: si está denegado, oculta las columnas y campos "Valor Compra" y "Valor Arriendo" en el formulario del item y en las listas de stock por obra/bodega.', 1],
    ['inventario.costos.editar',        'Financiero', 'Editar Costos de Inventario',      'Inventario → Formulario de Item: si está denegado, los campos "Valor Compra" y "Valor Arriendo" aparecen como solo lectura (no se pueden modificar). Requiere también "Ver Costos de Inventario".', 2],
    ['inventario.facturas.ver',         'Financiero', 'Ver Facturas',                     'Inventario → Pestaña "Facturas": si está denegado, la pestaña completa queda inaccesible (no se ven montos netos, precios unitarios ni detalle de facturas).', 3],
    ['inventario.facturas.gestionar',   'Financiero', 'Gestionar Facturas',               'Inventario → Pestaña "Facturas": si está denegado, el usuario puede ver el listado (si tiene "Ver Facturas") pero no puede crear, editar ni anular facturas con precios.', 4],
    ['inventario.bombas.ver_costos',    'Financiero', 'Ver Costos Bombas Hormigón',       'Inventario → Pestaña "Bombas de Hormigón": si está denegado, oculta la columna "Costo" de cada registro y la tarjeta "Costo Total" del panel resumen.', 5],
    ['inventario.descuentos.gestionar', 'Financiero', 'Gestionar Descuentos Obra',        'Inventario → Stock por Obra: si está denegado, el usuario no puede configurar ni modificar el porcentaje de descuento aplicado a la obra.', 6],
    ['inventario.resumen.ver_valores',  'Financiero', 'Ver Valores en Resumen Ejecutivo', 'Inventario → Pestaña "Resumen Ejecutivo": si está denegado, oculta la tarjeta "Valor obras" (valor bruto/neto) y el ranking "Top Obras por Valor".', 7]
];

// Constante exportada para consumo en frontend (detectar sección destacada)
// y en helpers de sanitización. Mantener sincronizada con las claves del
// bloque "FINANCIERO" arriba (sólo permisos $ de inventario).
const PERMISOS_FINANCIEROS = [
    'inventario.costos.ver',
    'inventario.costos.editar',
    'inventario.facturas.ver',
    'inventario.facturas.gestionar',
    'inventario.bombas.ver_costos',
    'inventario.descuentos.gestionar',
    'inventario.resumen.ver_valores'
];

// Export histórico: `require('./permisos.config')` devuelve el array MAESTRO
// (compatibilidad con `permisos.service.js`). Se adjuntan también propiedades
// nombradas para que nuevos consumidores puedan importarlas:
//   const PERMISOS = require('./permisos.config');                // array
//   const { PERMISOS_FINANCIEROS } = require('./permisos.config'); // subset
module.exports = MAESTRO_PERMISOS;
module.exports.PERMISOS_FINANCIEROS = PERMISOS_FINANCIEROS;
