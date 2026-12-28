# Reglas — RRHH y Trabajadores

## Documentos

- `tipos_documento` define el catálogo (nombre, **obligatorio**, activo).
- Completitud por trabajador = docs subidos activos / tipos obligatorios activos
  (`fiscalizacion.service.js`).
- `documentos.fecha_vencimiento`: dashboard alerta vencidos hoy, por vencer 7 días y timeline 14
  días (`dashboard.service.js`); alerta crítica si hay vencidos.
- Los PDF se normalizan y se pueden exportar en ZIP por trabajador (caso de uso fundacional:
  fiscalizaciones — `docs/project-brief.md`).

## Empresas

- `empresas.razon_social`; badges UI por empresa: LOLS / MAUA / PROV / DED
  (`utils/empresaTag.ts`, badge en asistencia diaria y consultas).

## Fiscalización / Gestiones (UI; antes "Consultas" — URL y archivos conservan el nombre viejo)

- Búsqueda avanzada (`fiscalizacion.service.js`): por obra, empresa, cargo, categoría de reporte,
  completitud (100% / con faltantes), ausentes, **aniversarios de 10 meses**
  (`fecha_ingreso + 10m` cae en el mes objetivo; query sargable) y **rango de fecha de
  ingreso** (`fecha_ingreso_desde`/`fecha_ingreso_hasta`, inclusivos, extremos opcionales —
  "ingresos del período", 2026-08-24). El rango tiene control propio en el FilterPanel
  (2 inputs date) y la card del trabajador muestra la fecha de ingreso (oculta en xs).
- **Filtros de la ficha (2026-09-15)** — se agregaron tras investigar cómo lo resuelven los HRIS
  (BambooHR, Workday, Personio, Factorial, Buk, Rankmi) y el software de construcción y prevención:
  - `falta_dato` — **qué dato bloquea una gestión**, no un campo cualquiera: `contrato` (los 5 datos
    personales que imprime el contrato), `pago` (sin cuenta RUT y sin banco/número no hay
    transferencia) y `tallas` (sin talla no se compra el EPP). Lista blanca en un `Map`.
    La etiqueta dice "faltan datos personales", **nunca "listo para emitir"**: el contrato exige
    además representante de la empresa y sueldo del cargo, que no se pueden mirar desde este
    endpoint sin romper el gate de `cargos.sueldo.ver`.
  - `doc_tipo_falta` — a quién le falta **un** documento obligatorio concreto (`NOT EXISTS` por
    `tipo_documento_id`). **Nunca por `td.codigo`**: los seis tipos obligatorios de producción son
    de legado y tienen `codigo` NULL, así que filtrar por código sería ciego al histórico.
  - `doc_vigencia` — `vencido` | `30` | `60` | `90`. **Vigencia ≠ completitud**: "¿está el papel?"
    y "¿sirve el papel?" son dos preguntas. Cubre cualquier tipo con `dias_vigencia` configurado,
    igual que las alertas del Inicio, que hasta ahora contaban vencidos sin tener a dónde llevar.
  - `fecha_desvinc_desde`/`_hasta` — bajas del período; acota `finiquito`.
  - `no_recontratar`, `finiquito=pendiente`, `solo_prueba` — atajos de un clic. Los dos primeros
    cierran un hueco visible: la grilla ya pintaba esos badges y no dejaba preguntarlos.
  - **Gate de permisos**: los filtros sobre columnas personales (`falta_dato` contrato/pago,
    `no_recontratar`) se **ignoran en silencio** sin `trabajadores.ver`. Sin eso, filtrar sería un
    oráculo para deducir el dato que `sanitizeTrabajadorPersonal` oculta en la respuesta.
  - **Dónde va el código**: todo bloque `if` nuevo va entre el rango de fecha de ingreso y el
    `ORDER BY`. Después del `ORDER BY` es SQL inválido; antes de los de fecha rompe los cuatro
    tests de `fiscalizacion_filtros.test.js`, que comparan `params` con `toEqual` exacto.
- **Dónde se muestran los filtros (2026-09-16): rail vertical, no banda horizontal.** La pantalla se lee
  en vertical (una fila = un trabajador) y la página vive en un alto fijo, así que el panel horizontal
  que había encima de la grilla le quitaba filas a la lista cada vez que se abría — con 12 controles,
  unos 300px. Ahora el panel es una **columna hermana** de la grilla: abrirlo le quita **ancho**, nunca
  alto. Tres presentaciones del **mismo** `FilterPanel`, elegidas con `useMediaQuery` y **nunca** con
  `hidden md:block` (dos ramas CSS montan los controles dos veces, con `aria-label` duplicados — era el
  bug que tenía la hoja móvil):
  - **≥1280px** — `FiltrosRail` en modo `inline`: columna de 320px en flujo que empuja la tabla.
  - **768–1279px** — el mismo rail en modo `overlay`, flotando sobre el área del módulo con backdrop.
    A ese ancho quitarle 320px a la tabla la dejaría ilegible.
  - **<768px** — la hoja de abajo de siempre, arrastrable.
  Los 12 controles van en **cinco grupos plegables con contador** (`components/consultas/filtrosPanel.ts`,
  puro y con test): Dónde trabaja · Situación · Papeles · Datos de la ficha · Fechas. Al montar se
  despliegan los dos primeros **más el que traiga un deep-link** (la alerta "Documentos Vencidos" del
  Inicio entra con `doc_vigencia` y su control tiene que verse). El estado abierto/cerrado del rail se
  recuerda por usuario en `localStorage` (`boveda.gestiones.filtrosAbiertos.<userId>`), como la última
  sección de `gestionesNav.ts`.
  - **El contador del rail y los contadores por grupo NO son el mismo número, a propósito**:
    `activeFilterCount` cuenta 17 cosas, cinco de las cuales no viven en el panel (la búsqueda y los
    cuatro atajos). No hay que "cuadrarlos".
  - El popover de `FilterSelect` se dibuja en un **portal con `position: fixed`**: dentro de un rail con
    scroll propio, un `absolute` quedaba recortado a media lista. Cierra con click fuera, `Escape` y
    cualquier scroll.
- **El botón «Filtros» vive en la barra de la grilla, no en el header** (2026-09-16). Está en el extremo
  izquierdo, que es el borde por el que sale el panel; con el rail `inline` abierto la grilla se corre a la
  derecha y el botón viaja con ella, así que el movimiento cuenta de dónde salió. El icono es la señal:
  `PanelLeftOpen` → `PanelLeftClose` cuando hay panel lateral, y `PanelBottomOpen`/`PanelBottomClose` en
  teléfono, donde la hoja sube desde abajo y prometer un lateral sería mentir. Sin relleno verde (regla de
  `diseno.md`): el estado se lee por el icono, el badge y el panel abierto. La limpieza de filtros vive en
  el panel (y en el estado vacío de la grilla), no en el header.
  **Orden de la barra**: botón de filtros · atajos · **conteo de resultados**. El conteo dio dos saltos el
  2026-09-16: salió del extremo izquierdo para hacerle sitio al botón de filtros, pasó un rato en la cabecera
  del panel, y terminó en el extremo derecho, en el hueco que dejó «Seleccionar todos» — eliminado porque el
  dueño confirmó que no se usaba. El número es honesto: el endpoint no pagina (ignora `page`/`limit`), así que
  coincide siempre con las filas en pantalla.
  La selección múltiple sigue existiendo casilla por casilla, y con al menos una marcada la barra se convierte
  en la de acciones masivas. Para actuar sobre **todo** el resultado del filtro —que es para lo que servía
  «Seleccionar todos»— el header tiene **Enviar** y **Exportar**, que trabajan sin selección: el modal manda
  `trabajador_ids` undefined y el backend arma el Excel con el filtro completo. Diferencia a tener presente:
  sin ids seleccionados el correo va **sin el ZIP de documentos** (`fiscalizacion.routes.js`).
  ⚠️ La etiqueta del botón no puede contener «trabajador» ni «crear»: el spotlight de los tutoriales busca
  botones por substring (`useTutorialSpotlight.ts:44-49`) y le robaría el pulso al botón que resalta.
- **Atajos** (`components/consultas/FiltrosRapidos.tsx`, rangos puros en `rangosFecha.ts` con test):
  chips que viven **dentro de la barra de la cabecera de la grilla** (2026-09-16), en el hueco que esa barra
  ya tenía vacío: así no gastan una fila propia del alto de la lista.
  Una sola línea siempre, que se desliza en horizontal cuando no caben — Ingresos de este mes, Cumplen 10 meses, Finiquito pendiente,
  No recontratar y Fichas de prueba. Los tres primeros **no tocan el backend**: reusan params que ya
  existían. Los que fijan más de un filtro lo declaran en su tooltip (p. ej. "finiquito pendiente"
  fuerza desvinculados de los últimos 60 días, porque con "Solo activos" saldría vacío).
  Los rangos se calculan en hora **local**: con `toISOString()` un 30 de septiembre a las 23:30 en
  Chile ya es 1 de octubre en UTC y "este mes" saltaría al siguiente.
  El banner propio de "10 meses de contrato" se eliminó (2026-09-16): decía lo mismo que su chip, que
  además se apaga con su ✕, y costaba una fila entera de la lista. El mes objetivo que fija la alerta
  del Inicio vive ahora en el tooltip del chip.
- **Saneamiento del endpoint (2026-09-15)**: `GET /fiscalizacion/trabajadores-avanzado` exige solo
  `documentos.ver` y hace `SELECT t.*`; ahora pasa por `sanitizeTrabajadorPersonal` como el
  quick-view (B1). Los agregados de documentación se re-adjuntan tras sanear: no son datos
  personales y sin ellos la barra de completitud se vería en 0 %.
- **Arreglos que entraron con la tanda**: `ausentes` usaba `toISOString()` (UTC) y entre las 21:00 y
  medianoche consultaba el día siguiente → `CURDATE()`; `ausentes` no aplicaba la regla de **fila
  vigente** y marcaba como ausente a un trasladado → desempate por `MAX(id)` del día; el conteo de
  completitud de la grilla ahora descarta documentos vencidos, igual que la ficha; y las alertas
  "Documentos Vencidos" y "Documentos por Vencer" del Inicio, que apuntaban a `?completitud=faltantes`
  (otra pregunta) y a `/consultas` pelado, ahora aterrizan en `?doc_vigencia=`.
- Excluye `es_prueba=1` por defecto (`?incluir_prueba=true` lo anula) y obras finalizadas.
- Exportación Excel con fichas y documentos por trabajador. Con el filtro de ingreso
  activo, el export manda los ids visibles (el Excel de asistencia no entiende ese filtro).
- La página Gestiones es visible con `trabajadores.ver`, con cualquiera de los permisos de la ficha de
  ingreso digital (`trabajadores.solicitud.crear` / `.aprobar`) o de documentos físicos
  (`documentos.entrega.registrar` / `.portar`). La grilla solo consulta el endpoint avanzado cuando se
  muestra (`useConsultasData(filters, enabled)` — evita el 403 y el costo desde las otras secciones).
- **Portada y secciones (plan Gestiones B8, 2026-09-15)**: Gestiones tiene cuatro vistas —
  `?tab=inicio` (portada "bento": saludo + fecha, tile hero verde Trabajadores con atajos a filtros,
  tiles de contador Solicitudes (pendientes) y Documentos físicos (sin confirmar / en terreno / críticos),
  y mosaico Crear con un cuadrado por acción; catálogo único en `crearItems.ts`), `trabajadores` (grilla),
  `solicitudes`, `fisicos`. La URL es la fuente de verdad; la sección se resuelve en
  `components/consultas/gestionesNav.ts` (`resolverSeccion`, con test): **tab explícito** válido y
  permitido → **deep-link con filtros de la grilla** (`q`, `obra_id`, `completitud`, `aniversario10m`…) →
  **lo último que usó esa persona** (`localStorage` `boveda.gestiones.ultimaSeccion.<userId>`, nunca
  `inicio`; solo aplica a enlaces sin `tab`, p. ej. QuickActions o un favorito a `/consultas`) →
  **portada** si tiene ≥ 2 secciones → la única sección. **El menú lateral «Gestiones» lleva SIEMPRE a la
  portada** (`/consultas?tab=inicio`; ajuste 2026-09-15 tras probar con tres usuarios: con «lo último
  usado» nadie encontraba cómo volver). Sin `tab` en la URL se hace un
  `replace` con la sección resuelta (recarga y botón atrás deterministas). Con una sola sección
  (portador puro, terreno puro) no hay portada, switcher ni título clickeable: se entra directo, como
  antes. Dentro de una sección el header muestra un botón explícito **«← Gestiones»** (outline) que
  vuelve a la portada y el nombre de la sección como título (el título clickeable anterior no se
  reconocía como botón). **En el celular** (bajo 768 px el header no muestra el título) esa misma fila
  va arriba de la sección (Marcos 2026-10-21: sin ella solo se volvía por el menú); el header NO muestra las otras secciones (se cambia desde la portada; decisión del dueño 2026-09-15) y
  CREAR aparece solo en la grilla (Solicitudes y Documentos físicos traen su propio botón). "Limpiar
  filtros" conserva `tab`. **Grilla** (`components/consultas/TrabajadoresGrilla.tsx`, rediseño 2026-09-15):
  tabla con encabezados en desktop (Trabajador · Empresa/Obra · Cargo · Ingreso · Documentación · Acciones)
  y tarjetas en móvil; clic en la fila abre la ficha, la casilla selecciona; con selección la cabecera se
  vuelve barra de acciones masivas (Enviar por correo / Exportar); acciones por fila = Constancia, Editar,
  Desvincular (activos) o Reactivar/Depurar (desvinculados); sin numeración ni barra de estado. Los tutoriales de Ayuda montan `<ConsultasPage seccionFija="trabajadores" />` (ignora URL y
  memoria: el sandbox tiene permisos all-true y no controla la URL de /ayuda). Deep-links vigentes:
  Bandeja `?completitud=faltantes`, Dashboard `?tab=solicitudes` / `?tab=fisicos`, QuickActions
  `?tab=trabajadores`, badge del menú `?tab=solicitudes`.

## Constancias → Documentos laborales generados

- La **Carta de Amonestación** ya no se arma en el navegador: desde el plan Gestiones B2 (mig 110) la
  emite el servidor, queda en la ficha y exige permiso. Ver § Documentos laborales generados por Bóveda.
  El Acta de Consentimiento fue eliminada.

## Reporte semanal RRHH por email

- Script standalone `backend/scripts/reporte_semanal.js` (abre/cierra su propia conexión).
- Contenido: línea de resumen ejecutivo + 4 KPIs semanales (contrataciones, desvinculaciones,
  faltas F, aniversarios 10m) + **desglose por obra** (altas/bajas/faltas-días por obra, ordenado
  por faltas) + 3 tendencias mensuales; **HTML puro compatible Gmail/Outlook** (tablas, sin JS).
- Aniversarios solo el **primer lunes del mes**.
- Diagnóstico de envío (no manda correo): `npm run reporte-doctor` — chequea `MAIL_*` + SMTP
  (`verify`) + destinatarios. Ver `docs/RUNBOOK.md §4.1`.
- Destinatarios (precedencia): flag `--to` > tabla `reportes_suscriptores` (Slice B, UI en
  Settings) > env `REPORTE_TO` (CSV). Degrada con gracia si la tabla no existe.
- Cron: `0 8 * * 1` en **cPanel Cron Jobs** (NUNCA node-cron — Passenger duerme el proceso).
- Flags: `--dry` (preview HTML en tmp/), `--fecha YYYY-MM-DD`.
- Excluye trabajadores `es_prueba=1`.
- Permiso de gestión de suscriptores: `sistema.reportes.gestionar` (mig 067).

## Trabajadores

- `es_prueba` heredado de la obra (ver obras-bodegas.md).
- `categoria_reporte` ∈ {obra, operaciones, rotativo} (mig 008).
- Datos financieros del trabajador gateados por `trabajadores.financiero.ver/editar`.
- WorkerQuickView (ficha rápida): panel lateral desktop / bottom-sheet móvil. **Rediseño 2026-09-15**:
  cabecera fija con identidad (avatar, nombre, RUT, chip de desvinculado) + línea cargo · obra · empresa,
  acciones arriba (**Editar** / **Asistencia**) y tres pestañas — **Resumen** (contrato, antigüedad con aviso
  al llegar a 10 meses, asistencia registrada, contacto), **Documentos** (completitud, subidos, generados por
  Bóveda y «Abrir bóveda») y **Datos** (ficha personal + lo que le falta al contrato, con contador ámbar).
  Antigüedad y % de documentos salen de  (puro, con test). El tutorial
  «ver documento» de Ayuda indica entrar a la pestaña Documentos.
- **Creación de trabajador — dos caminos** (desde 2026-09-07):
  1. **Directa**: Consultas → CREAR → "Trabajador" (`trabajadores.crear`) → `WorkerForm` →
     `POST /api/trabajadores` (CRUD genérico de `index.js`; `beforeCreate` hereda `es_prueba` de la
     obra). Empresa obligatoria en el form.
  2. **Ficha de ingreso digital**: terreno crea una *solicitud* (`trabajadores.solicitud.crear`) y
     la oficina la aprueba (`trabajadores.solicitud.aprobar`); el trabajador se crea en la
     aprobación, con la ficha tal como la dejó la oficina. Ver sección siguiente.
- **Datos personales de la ficha (mig 108, 2026-09-07)** — 8 columnas nuevas en `trabajadores`,
  todas `NULL` (opcionales): `fecha_nacimiento DATE`, `estado_civil VARCHAR(30)`,
  `direccion VARCHAR(255)`, `comuna VARCHAR(100)`, `afp VARCHAR(60)`, `salud VARCHAR(60)`,
  `nacionalidad VARCHAR(60)`, `cargas_familiares TINYINT UNSIGNED` (`telefono` ya existía).
  ⚠️ **Opcionales para EXISTIR como trabajador, obligatorios para EMITIR UN CONTRATO** (plan Gestiones
  B2b, 2026-09-11): la primera cláusula imprime `nacionalidad`, `estado_civil`, `fecha_nacimiento`,
  `direccion` y `comuna`, así que el contrato los exige. No es contradicción con la decisión del
  2026-09-07 de dejarlos opcionales en la ficha de ingreso: terreno sigue sin estar obligado a llenarlos.
  Están en `allowedFields` del CRUD (`index.js`) → se **editan en `WorkerForm`** (sección "Datos
  personales", controles compartidos `workers/DatosPersonalesFields.tsx`) y se **ven en
  `WorkerQuickView`** (bloque "Datos personales", solo los que tienen valor; el teléfono sigue en
  Contacto). Estado civil = select fijo (Soltero/a, Casado/a, Conviviente civil, Divorciado/a,
  Viudo/a); AFP y salud = texto libre (sin catálogo); cargas = entero 0-255. En los forms los
  vacíos son `''` y viajan a la API como `null` (`normalizarDatosPersonales` en
  `consultas/solicitudIngresoSchema.ts`); el backend también convierte `''` → `NULL`. La misma
  migración formaliza el drift `fecha_desvinculacion DATE NULL` (hasta entonces solo la creaba el
  bootstrap de `scripts/migrate.js`).
- **Fecha de término del contrato (mig 138, Marcos 2026-10-26)** — `trabajadores.fecha_termino_contrato DATE NULL`.
  Hasta entonces la ficha solo tenía `fecha_ingreso` y la baja real (`fecha_desvinculacion`); no había tipo de
  contrato ni fecha de término. **Regla: con fecha = contrato a plazo fijo que vence ese día; vacía = indefinido**
  (o aún sin el dato: todas las fichas anteriores quedaron en NULL, nada se rellenó). No hay columna `tipo_contrato`:
  la fecha basta para distinguir. Se edita en `WorkerForm` («Fecha de término del contrato», bajo la fecha de
  ingreso, ayuda «Déjala vacía si el contrato es indefinido»; no puede ser anterior al ingreso) con
  `trabajadores.editar`, como el resto de la ficha. Backend (`index.js`, `normalizarTerminoContrato` en el
  `beforeCreate`/`beforeUpdate` del CRUD): `''` → `NULL`; solo `AAAA-MM-DD` de un día real (si no, 400); anterior al
  ingreso cuando el body trae las dos → 400; si la mig 138 aún no corrió, el campo se descarta y el resto se guarda
  (degradación D-I, `utils/schema.hasCols`). Al editar, el form la manda **solo si se tocó** (el CRUD escribe los
  null: una ficha abierta desde una lista sin la columna no debe borrarla). Es una fecha de contrato **operativa**:
  pasa la allow-list `CAMPOS_TRABAJADOR_OPERATIVOS` sin `trabajadores.ver`, como `fecha_ingreso`. Se ve en
  `WorkerQuickView` → Resumen → Contrato → **Término**: la fecha y debajo «venció hace N días» (rojo), «vence hoy» /
  «vence en N días» (ámbar, 30 días o menos) o «plazo fijo» (gris); sin fecha, «Vigente · sin fecha de término»;
  desvinculado, la fecha de la baja como antes (`terminoContrato` en `workers/fichaTrabajador.ts`, con test). La usa
  el tema «Contratos por vencer» del Inicio de gerencia (diseno.md § 15). **No reemplaza** el aviso de Gestiones
  «cumple 10 meses — revisar renovación» (`dashboard.service.js`, por antigüedad desde el ingreso): son señales
  distintas y conviven. Emitir un contrato en Documentos laborales **no** la guarda (ver § Documentos laborales).
- **RUT duplicado = 409 limpio, nunca un borrado** (blindaje 2026-09-07, `crud.service.js create`).
  `trabajadores` tiene `UNIQUE(rut)`. Antes, ante `ER_DUP_ENTRY` el CRUD genérico intentaba
  "reciclar" la fila inactiva homónima y, como `trabajadores` no tiene `nombre`/`razon_social`,
  degeneraba en `DELETE FROM trabajadores WHERE activo = 0` (hard-delete de finiquitados). Ahora
  el reciclaje solo corre cuando hay campo de búsqueda (`nombre`/`razon_social` — catálogos como
  cargos o empresas); sin él el error sigue al `errorHandler` → **409 "El registro ya existe
  (dato duplicado)"**. Para recontratar a un finiquitado se **reactiva** el existente (desde 2026-09-11 con `PUT /:id/reactivar`, ver § Desvinculación con causal), no se crea
  otro. Detalle y diagnóstico en `docs/RUNBOOK.md § 6`.
- **Nombres y apellidos SIEMPRE en MAYÚSCULA (2026-12-15, pedido de Marcos).** `nombres`,
  `apellido_paterno` y `apellido_materno` se guardan en mayúscula, sin espacios de sobra, por los dos
  caminos que los escriben: la solicitud de ingreso (`_normalizarFicha`: crear y aprobar) y el CRUD de
  `/api/trabajadores` (opción `uppercaseFields` de `crud.service`: crear **y editar**). Regla única en
  `backend/src/utils/nombrePersona.js` (`toUpperCase()` sin configuración regional: ñ→Ñ, é→É). En pantalla
  (`frontend/src/utils/nombrePersona.ts`) los tres campos se ven en mayúscula al escribir (CSS `uppercase` +
  `autoCapitalize="characters"`) y el valor se convierte **al enviar**, nunca en cada tecla (en teclados de
  Android cambiar el texto mientras se escribe duplica letras). Las fichas viejas en minúscula (12 de 392 al
  02-12) no se tocaron: quedan en mayúscula la próxima vez que alguien las edite y guarde.

## Solicitudes de ingreso (ficha digital) — 2026-09-07

La "ficha de ingreso" de papel (la llenaba a mano el supervisor/prevencionista en obra y la
transcribía un administrativo) se reemplaza por una **solicitud** en Bóveda con aprobación:
terreno la crea desde Consultas → oficina la revisa, corrige, asigna la empresa y la aprueba
(crea el trabajador) o la rechaza con motivo. Decisiones del dueño: campos = solo los marcados a
mano en la ficha; empresa la define la oficina; aviso de RUT duplicado solo texto (sin link);
rechazo con motivo obligatorio y visible al solicitante; **sin firma** de ningún tipo.

### Flujo

1. **Terreno** (`trabajadores.solicitud.crear`): Consultas → CREAR → **"Nuevo ingreso"**
   (`consultas/CreatePanel.tsx`) → modal "Nuevo ingreso · Ficha de solicitud"
   (`SolicitudIngresoForm.tsx`). RUT es el **primer campo** (formato en vivo + check anti-duplicado,
   ver abajo); luego los ○ obligatorios; después, **todo visible y plano** (sin barra colapsable,
   pedido de oficina 2026-09-08): datos personales, tallas, pago de remuneraciones y observaciones —
   todos opcionales; la oficina completa lo que falte. Catálogos: `/cargos?activo=true` y
   `/obras?activo=true&incluir_prueba=true`. **Sin empresa.** `POST /api/solicitudes-ingreso` →
   estado `pendiente` → toast "Solicitud enviada a administración".
2. **Aviso a oficina** = contador ámbar (no hay notificaciones in-app, precedente del repo):
   badge en el ítem **Consultas** del menú (`Sidebar.tsx`, `VencimientosBadge`, clic →
   `/consultas?tab=solicitudes`), botón **"Solicitudes"** con contador junto a CREAR en la página, y
   grupo **"Solicitudes de ingreso"** en la Bandeja del Día (severity `warning`). Los tres leen el
   mismo store `hooks/useSolicitudesIngreso.ts` (`useSyncExternalStore`, un fetch compartido,
   refresco cada 5 min, `GET /pendientes/count` **solo con `solicitud.aprobar`**; sin permiso
   `pendientes = 0`).
3. **Oficina** (`trabajadores.solicitud.aprobar`): Consultas → pestaña Solicitudes
   (`?tab=solicitudes`, `SolicitudesIngresoPanel.tsx`; bandeja rediseñada 2026-09-15: carga TODO una vez
   y filtra en cliente — pestañas Pendientes/Aprobadas/Rechazadas/Todas con contador, default Pendientes;
   pendientes agrupadas por obra con antigüedad en días (≥2 ámbar, ≥5 rojo; `solicitudesLista.ts` + test);
   fila = nombre, RUT, cargo, fecha ingreso, solicitante; «Revisar» con permiso de aprobar; resueltas
   muestran quién y cuándo, y el motivo si fue rechazada; botón «Nuevo ingreso» propio del panel)
   → clic → `RevisarSolicitudModal.tsx`: la ficha llega **precargada y
   editable** (todos los campos, incluido el RUT) + **Empresa obligatoria** + `categoria_reporte`
   (default `obra`) → **"Aprobar y crear trabajador"** (`PUT /:id/aprobar` con la ficha editada;
   toast "Trabajador creado: NOMBRE") o **"Rechazar"** (reutiliza `RechazarForm` de inventario;
   motivo obligatorio; `PUT /:id/rechazar {motivo}`). Al resolver: refetch del store + recarga de
   la lista + `performSearch` de la grilla si se creó el trabajador.
4. **Solicitante**: ve **solo sus** solicitudes (scoping en el service por `solicitante_id`) con el
   estado; la ficha se abre en solo lectura con quién la resolvió, cuándo y, si fue rechazada,
   el bloque "Motivo del rechazo". No hay re-apertura: para corregir se crea otra solicitud (el
   RUT de una rechazada puede volver a solicitarse; `rut` NO es UNIQUE en la tabla).

### Campos de la ficha

| Marca | Campos | Quién |
|---|---|---|
| ○ obligatorios | `rut`, `nombres`, `apellido_paterno`, `cargo_id`, `obra_id`, `fecha_ingreso` | Terreno |
| — opcionales | `apellido_materno`, `fecha_nacimiento`, `estado_civil`, `direccion`, `comuna`, `afp`, `salud`, `nacionalidad`, `telefono`, `cargas_familiares` (0-255), `observaciones` | Terreno (la oficina puede completarlos/corregirlos) |
| Tallas (mig 109) | `talla_calzado` (35-47), `talla_pantalon` (38-50), `talla_polera` (S/M/L/XL/XXL) | Terreno, opcionales |
| Pago (mig 109) | `cuenta_rut` (Sí/No → boolean), `banco`, `tipo_cuenta` (vista \| corriente), `numero_cuenta` (dígitos/letras/guiones, máx. 30) | Terreno, opcionales. **Cuenta RUT = Sí ⇒ el backend fija `banco=BancoEstado`, `tipo_cuenta=vista`, `numero_cuenta` = RUT sin DV**, ignorando lo que mande el cliente |
| Solo oficina | **`empresa_id` (obligatoria para crear el trabajador)**, `categoria_reporte` (obra / operaciones / rotativo, default `obra`) | Oficina, al aprobar |

Desde 2026-09-08 la ficha digital es **1:1 con la de papel** (antes se excluían tallas y cuenta;
oficina pidió integrarlas). Lo único que sigue fuera es la firma. Validación de forma en `backend/src/schemas/solicitudesIngreso.schema.js` (mini-DSL de
`validateBody`, `{ strip: true }`: toda clave no declarada se descarta — anti mass-assignment);
reglas de negocio en `services/solicitudIngreso.service.js` (`_normalizarFicha`: DV del RUT, trims,
`''` → `NULL`, `formatRut` antes de guardar). Los opcionales viajan como `null` cuando van vacíos.

**Fecha de nacimiento creíble (2026-12-15).** Caso real del 2026-12-14: dos solicitudes llenadas desde un
Android llegaron con el día y el mes bien y el **año en curso** (p. ej. 12-03-2026 en vez de
12-03-1985): el calendario del celular abre en la fecha de hoy y el año no se cambió. Bóveda las aceptó, la oficina
las aprobó y el contrato salió «nacido el 12 de marzo de 2026». Regla única (`backend/src/utils/fechaNacimiento.js`
+ espejo `frontend/src/utils/fechaNacimiento.ts`, mismos textos): la fecha es **opcional**, pero si viene debe
ser un día real, **no futura** y dar entre **18 y 80 años** a la fecha de hoy; 80 atrapa un 1926 escrito por 1996.
**Practicantes (decisión de RR.HH., 2026-12-15):** los alumnos en práctica de liceo tienen 15 a 17 años, así que
con un cargo cuyo nombre diga «practicante» (en prod «PRACTICANTES»; `esCargoPracticante`, sin mayúsculas ni
tildes) el mínimo baja a **15** — 15 y no 0 para seguir atrapando el año del celular. Un menor de 18 con otro cargo
no se guarda: «…tendría 17 años: es menor de edad. Solo con el cargo de practicante se puede ingresar a un menor de
18; si no lo es, revisa el año.». Se mide con el cargo **elegido**: en la solicitud, el `cargo_id` de la ficha; en
Editar, el del body o, si el PUT no lo trae, el guardado; en el contrato, `cargo_nombre` de la ficha. El cargo solo
se consulta cuando la fecha da menos de 18 (`problemaFechaNacimientoSegunCargo`). Se aplica en:
`_verificarFechaNacimiento` (crear y aprobar solicitud → 400), el CRUD de trabajadores
(`beforeCreate`/`beforeUpdate` en `index.js` → 400; `''` → `NULL`), los tres formularios (`resolverSegunCargo`
elige `crear…Schema(practicante)` según el cargo elegido; cambiar el cargo revalida la fecha) y el contrato (ver
«Datos personales del trabajador»). En pantalla el campo es `workers/FechaNacimientoCampo.tsx`: bajo el
calendario escribe la fecha con palabras y la edad («Nació el 12 de marzo de 1985 · 41 años»); fuera de rango,
en rojo y no guarda. Un practicante de 15 a 17 se lee **igual que cualquier otro** («Nació el 1 de junio de 2009 ·
17 años»), **sin mención de «menor de edad»**: RR.HH. no quiere ese aviso para los alumnos (se sabe que lo son); el
aviso rojo de menor de edad es solo para los demás cargos (2026-12-15). Límite conocido: «Reactivar» puede cambiar
el cargo sin mandar la fecha, y ahí el servidor no la revisa; el kit sí lo ataja antes de emitir el contrato.
Antes del 2026-12-15 el mínimo era 15 para todos (había 3 practicantes de 17 en prod). ⚠️ Un trabajador con una fecha
vieja fuera de rango no se puede guardar en Editar hasta corregirla (el mensaje dice qué fecha leyó y qué edad da).
Al 2026-12-15 en prod había UNA así: 30-11-1899, la «fecha cero» de una importación antigua.

**Catálogos de datos personales (2026-09-08).** `comuna`, `afp` y `salud` se llenan por dropdown en
los tres formularios (`DatosPersonalesFields`): comuna = **solo Región Metropolitana** (52, con
buscador), AFP = las 7 vigentes, salud = **FONASA + cada isapre**. Listas en
`frontend/src/config/catalogosPersonales.ts`. El backend **no** valida enum a propósito: una ficha o
trabajador guardado antes con texto libre se conserva y el select lo muestra como opción extra
(`toSelectOptions`) para no perderlo al re-guardar. Mismo criterio para **tallas** (`TALLAS_*`) y
**bancos** (`BANCOS_CHILE`, incluye "Otro"). El bloque de pago pregunta primero "¿Paga a cuenta
RUT?": con **Sí** no pide nada más (BancoEstado / vista / N° = RUT sin DV, derivados en el service);
con **No** despliega banco (select), tipo de cuenta (radio vista/corriente) y número.

**Aviso WhatsApp tras enviar (2026-09-08).** Al crear la solicitud, el modal pasa a una pantalla de
confirmación (resumen: trabajador, RUT, obra, cargo, fecha) con botón **"Enviar por WhatsApp"**:
mensaje puro (`solicitudIngresoWhatsApp.ts`) con nombre, obra, fecha de contratación
(dd-mm-aaaa) y solicitante; envío con `utils/whatsappShare.ts` (copia al portapapeles + abre
WhatsApp). Sin permiso adicional: quien puede solicitar puede avisar (no lleva datos sensibles).
Badge y lista se refrescan apenas el POST responde, aunque se cierre con la X.

### Estados

`pendiente` (default) → `aprobada` | `rechazada`. Ambos finales: aprobar o rechazar una solicitud
ya resuelta → **409** "La solicitud ya fue aprobada/rechazada" (guard dentro de la transacción,
`SELECT ... FOR UPDATE`). Colores (DS, color = significado): pendiente **ámbar**, aprobada
**verde**, rechazada **rojo** — dominio `solicitudIngresoEstado` en `utils/statusConfig.ts`.
Listado: pendientes primero, luego `fecha_solicitud DESC`.

### Permisos (mig 108 + `permisos.config.js`, módulo Trabajadores)

| Clave | Quién | Habilita |
|---|---|---|
| `trabajadores.solicitud.crear` | terreno (supervisores / prevencionistas) | `GET /check-rut/:rut`, `POST /`, `GET /` y `GET /:id` **solo las propias**; botón "Nuevo ingreso"; acceso a Consultas aunque no tenga `trabajadores.ver` |
| `trabajadores.solicitud.aprobar` | oficina (administración) | `GET /` y `GET /:id` de **todas**, `GET /pendientes/count` (badge), `PUT /:id/aprobar`, `PUT /:id/rechazar`; pestaña Solicitudes con revisión |

- `GET /` y `GET /:id` aceptan crear **o** aprobar (`checkPermission(CREAR, APROBAR)` = OR); el
  scoping propias/todas lo decide el service con `req.user.p` (403 si la solicitud es ajena y no
  tiene aprobar; 404 si no existe).
- **Sin SoD** solicitante ≠ aprobador: un administrativo puede crear y aprobar su propia solicitud
  (a diferencia de transferencias de inventario).
- Frontend: ambas claves mapeadas en `config/permisosHierarchy.ts` (configuracion / Trabajadores,
  verbos crear / editar). `aprobar` no es permiso sensible.
- La migración 108 inserta el catálogo (`INSERT IGNORE permisos_catalogo`, **antes** del rol por la
  FK) y se los da solo a Super Admin (rol 1). Los roles de terreno/oficina se asignan en
  Configuración → Roles y el usuario debe **re-login** (los permisos viven en el JWT).

### Anti-duplicado por RUT

- El RUT se valida **en vivo** (debounce 400 ms) contra `GET /api/solicitudes-ingreso/check-rut/:rut`
  (gate propio `solicitud.crear`: terreno no tiene `trabajadores.crear`, que es el gate del
  check-rut del módulo Trabajadores). Respuesta
  `{ existe_trabajador, trabajador: {id, nombre, activo} | null, solicitud_pendiente: {id} | null }`.
- Bloquea el envío (aviso **ámbar**, solo texto, sin link) si:
  1. **Ya existe un trabajador con ese RUT — activo O finiquitado.** Texto acordado: "Ya existe un
     trabajador con este RUT (NOMBRE). Revisa si hay un error en la digitación; si el RUT es correcto,
     contacta a administración vía WhatsApp." Si está finiquitado, la oficina lo **reactiva** desde
     Trabajadores en lugar de crear otro (el backend agrega ", finiquitado" al nombre en su 409).
  2. **Ya hay una solicitud `pendiente` con ese RUT** ("Ya hay una solicitud de ingreso pendiente para
     este RUT."). Las rechazadas/aprobadas no bloquean.
- Comparación por `trabajadores.rut_normalized` (columna generada + índice, mig 053; collation
  `_ci` → la K del DV puede ir en mayúscula o minúscula) y por el RUT limpio de las solicitudes
  pendientes. Con RUT incompleto el check responde "no existe" (no molesta mientras se tipea).
- El backend **re-valida** siempre: en `POST /` (RUT inválido por DV → 400; duplicado → 409) y de
  nuevo **dentro de la transacción de aprobar** (pudo crearse por WorkerForm entre la solicitud y la
  aprobación → 409; y si dos aprobaciones pierden la carrera contra `UNIQUE(rut)`, el `ER_DUP_ENTRY`
  se traduce a un 409 de dominio, no al genérico).
- `check-rut` **no** filtra `es_prueba`: un duplicado es duplicado aunque el trabajador sea de prueba.

### Aprobación (transacción) y rechazo

- `aprobar(id, ficha, userId)`: `getConnection` + `beginTransaction` + `SELECT ... FOR UPDATE` +
  guard `pendiente` (409) + RUT único (409) + `SELECT es_prueba FROM obras` (hereda el flag igual que
  el `beforeCreate` del CRUD) + `INSERT trabajadores` (`activo = 1`, `rut` con `formatRut`,
  `empresa_id`, `categoria_reporte`) + `UPDATE solicitudes_ingreso SET <ficha final>, empresa_id,
  estado='aprobada', trabajador_id, resuelto_por, fecha_resolucion=NOW()` + commit (rollback +
  release en cualquier error). Devuelve `{ solicitud, trabajador_id }`. La solicitud guarda la ficha
  **tal como la aprobó la oficina**, no la original de terreno.
- `rechazar(id, motivo, userId)`: motivo obligatorio (400 si falta o viene en blanco), misma
  transacción con guard `pendiente` (409); `estado='rechazada'`, `motivo_rechazo`, `resuelto_por`,
  `fecha_resolucion`.
- Auditoría en `logs_actividad`: el `activityLogger` registra los `PUT` bajo el módulo
  `solicitudes-ingreso` (clave del path) y, además, la aprobación deja un `logManualActivity`
  bajo `solicitudes_ingreso` con `evento: 'solicitud_aprobada'` y el `trabajador_id` creado → una
  aprobación aparece **dos veces** en el Historial (ambas con etiqueta legible: el resolver
  `SOLICITUD_INGRESO_RESOLVER` de `log-config.js` está registrado bajo las dos claves; label
  "nombres apellido (rut)"). Campos nuevos con rótulo en `LABEL_MAP`.

### Después de aprobar (plan Gestiones B5 — 2026-09-14)

- El modal **no se cierra** al aprobar: `RevisarSolicitudModal` desmonta el formulario (suelta el aviso de
  "cambios sin guardar") y muestra **Trabajador creado** con dos botones, cada uno con SU permiso —
  aprobar no implica ninguno de los dos: **Descargar ficha (Word)** [`documentos.laborales.descargar`]
  (`GET /solicitudes-ingreso/:id/doc`, que emite la ficha si la emisión post-commit falló) y **Emitir kit
  de ingreso** [`documentos.laborales.emitir`], que abre `EmitirKitModal` con el trabajador armado desde
  la solicitud **aprobada** (`workerDesdeSolicitud`: las claves personales van presentes aunque sean null,
  así el modal no vuelve a pedir la ficha —que exigiría `trabajadores.ver`— y detecta solo lo que falta
  para el contrato). El padre (`SolicitudesIngresoPanel.onAprobado`) refresca lista, badge y grilla al
  instante; "Cerrar" solo cierra. El kit también se puede emitir después desde la ficha.
- La respuesta del PUT (`{ solicitud, trabajador_id, solicitud_documento_id }`) ahora sí se usa en el
  front (`AprobacionResultado` en `solicitudIngresoSchema.ts`); antes se descartaba.
- **Corregir después de aprobar (pedido Daphne/Paula, 2026-12-15).** Los datos se corrigen en la ficha del
  trabajador (Editar); los documentos ya emitidos son una foto del momento y **no cambian solos**. Solo el
  contrato y la Ficha de Solicitud imprimen la fecha de nacimiento (el resto del kit no: no hay que borrarlos).
  - Contrato: se vuelve a emitir (el modal del kit muestra la fecha de la ficha antes de emitir).
  - Ficha de Solicitud: antes se emitía una sola vez y nunca se rehacía. Ahora `GET /documentos-laborales/trabajador/:id`
    compara la solicitud con la ficha del trabajador y marca la fila con `solicitud_cambios` (**solo** si quien
    pide la lista tiene `documentos.laborales.emitir`: lleva valores de dirección, teléfono y cuenta, y la lista en sí
    pide solo `documentos.ver`); la lista avisa «Cambió en la ficha después de emitirla: …» y ofrece **Actualizar** →
    `POST /documentos-laborales/:id/actualizar-solicitud`: actualiza la fila de `solicitudes_ingreso` con los datos
    corregidos, emite la ficha nueva (plantilla 1.2) con la sección **«Corregida después de aprobar»** (fecha,
    quién y `de → a`; las correcciones anteriores se arrastran en `metadata.correcciones`) y apaga la anterior
    (borrado lógico). Log `solicitud_actualizada`.
  - Qué se compara: SOLO los datos de la persona (nombres, apellidos, fecha de nacimiento, nacionalidad, estado
    civil, dirección, comuna, teléfono, AFP, salud, cargas, tallas y pago). **No** empresa, obra, cargo ni fecha de
    ingreso: son la foto del ingreso y el trabajador cambia de obra o de cargo con el tiempo. Mayúsculas, tildes y
    espacios **no** cuentan como corrección («Pérez» → «PÉREZ»), y un dato que la ficha no tiene (null) nunca borra
    el de la solicitud. Sin cambios reales → 409 `SIN_CAMBIOS`; en un lote de custodia en curso → 409 `EN_LOTE`.

### Aislamiento de datos de prueba

`GET /` y `GET /pendientes/count` **excluyen** las solicitudes cuya obra tiene `es_prueba = 1`
(predicado NULL-safe: una solicitud sin obra por `ON DELETE SET NULL` sigue visible) salvo
`?incluir_prueba=true` — misma regla que el CRUD de trabajadores en Consultas
(`docs/reglas/obras-bodegas.md`). Consecuencia en QA: una solicitud hecha sobre una obra de prueba
**no** aparece en la lista ni en el badge sin el flag. `check-rut` no filtra (ver arriba).

### Tabla `solicitudes_ingreso` (mig 108)

- `id`, `estado ENUM('pendiente','aprobada','rechazada') NOT NULL DEFAULT 'pendiente'`.
- Ficha: `rut VARCHAR(12) NOT NULL` (con `formatRut`, **no UNIQUE**), `nombres VARCHAR(100) NOT NULL`,
  `apellido_paterno VARCHAR(100) NOT NULL`, `apellido_materno VARCHAR(100)`, `cargo_id`, `obra_id`,
  `empresa_id` (la pone la oficina), `fecha_ingreso DATE NOT NULL`, `fecha_nacimiento DATE`,
  `estado_civil VARCHAR(30)`, `direccion VARCHAR(255)`, `comuna VARCHAR(100)`, `afp VARCHAR(60)`,
  `salud VARCHAR(60)`, `nacionalidad VARCHAR(60)`, `telefono VARCHAR(20)`,
  `cargas_familiares TINYINT UNSIGNED`, `observaciones TEXT`.
- Auditoría: `solicitante_id INT NOT NULL`, `fecha_solicitud DATETIME DEFAULT CURRENT_TIMESTAMP`,
  `resuelto_por INT NULL`, `fecha_resolucion DATETIME NULL`, `motivo_rechazo TEXT NULL`,
  `trabajador_id INT NULL` (el creado al aprobar), `created_at`, `updated_at`.
- Índices: `estado`, `solicitante_id`, `rut`. FKs dentro del `CREATE` (idempotente): cargo / obra /
  empresa / trabajador `ON DELETE SET NULL` (depurar o borrar no debe fallar por la solicitud
  histórica); `solicitante_id` y `resuelto_por` → `usuarios` (restrictivas).
- Listados con `LEFT JOIN`: cada fila trae `cargo_nombre`, `obra_nombre`, `empresa_nombre`,
  `solicitante_nombre`, `resuelto_por_nombre`.

### API `/api/solicitudes-ingreso` (`routes/solicitudes-ingreso.routes.js`, montada con `safeRoute`)

| Ruta | Gate | Respuesta / errores |
|---|---|---|
| `GET /check-rut/:rut` | crear | `{ data: { existe_trabajador, trabajador, solicitud_pendiente } }` |
| `POST /` | crear + `validateBody(crear)` | 201 `{ data: solicitud }`; 400 RUT inválido / faltan ○; 409 RUT en trabajadores (activo o finiquitado) o solicitud pendiente |
| `GET /?estado=pendiente\|aprobada\|rechazada\|todas` | crear **o** aprobar | `{ data: solicitud[] }` (default `todas`; 400 estado inválido; solo propias sin aprobar; `?incluir_prueba=true`) |
| `GET /pendientes/count` | aprobar | `{ data: { total } }` (badge; excluye `es_prueba`) |
| `GET /:id` | crear **o** aprobar | `{ data: solicitud }`; 404; 403 si es ajena y no aprueba |
| `PUT /:id/aprobar` | aprobar + `validateBody(aprobar)` | body = ficha completa + `empresa_id` (400 si falta) + `categoria_reporte?` → `{ data: { solicitud, trabajador_id } }`; 409 no pendiente / RUT duplicado |
| `PUT /:id/rechazar` | aprobar + `validateBody(rechazar)` | body `{ motivo }` (400 vacío/blank) → `{ data: solicitud }`; 409 no pendiente |

Las rutas de dos segmentos fijos (`/check-rut/:rut`, `/pendientes/count`) van declaradas **antes**
de `/:id`. Errores con el patrón del repo: `throw Object.assign(new Error(msg), { statusCode })`.

### Archivos

- Backend: `db/migrations/108_solicitudes_ingreso.sql`, `schemas/solicitudesIngreso.schema.js`,
  `services/solicitudIngreso.service.js`, `routes/solicitudes-ingreso.routes.js`, `index.js`
  (`safeRoute` + `allowedFields`), `config/permisos.config.js`, `config/log-config.js`,
  `services/crud.service.js` (blindaje).
- Frontend: `types/entities.ts` (`SolicitudIngreso`, `SolicitudIngresoEstado`, `Trabajador` + 8),
  `hooks/useSolicitudesIngreso.ts`, `components/consultas/{solicitudIngresoSchema.ts,
  SolicitudIngresoForm.tsx, SolicitudesIngresoPanel.tsx, RevisarSolicitudModal.tsx, CreatePanel.tsx}`,
  `components/workers/{DatosPersonalesFields.tsx, WorkerForm.tsx, WorkerQuickView.tsx}`,
  `components/layout/Sidebar.tsx`, `pages/Consultas.tsx`, `pages/Dashboard.tsx` +
  `dashboard/widgets/BandejaDelDia.tsx`, `utils/statusConfig.ts`, `config/permisosHierarchy.ts`.
- **Efectos al aprobar (revisión adversarial 2026-09-08)**: en la misma transacción, otras
  solicitudes PENDIENTES con el mismo RUT quedan `rechazada` con motivo
  "Trabajador ya creado desde la solicitud #N" (evita dos trabajadores por carrera).
- **Permisos de catálogos**: los selects del formulario piden `/obras`, `/cargos` (y `/empresas`
  en la revisión) → el rol de terreno necesita además `obras.ver` + `cargos.ver`; el de oficina
  `empresas.ver` + `obras.ver` + `cargos.ver`. Sin ellos la UI lo avisa explícitamente.
  Follow-up: endpoint `/solicitudes-ingreso/catalogos` gateado por los permisos propios.
- Lista y badge consultan con `incluir_prueba=true` (paridad con la grilla de Consultas).

## Sueldo por cargo (plan Gestiones B3, mig 111 — 2026-09-11)

- Decisión del dueño: los parámetros de sueldo viven **solo por cargo** (sin monto propio por
  trabajador) y **se imprimen en el contrato** (B5 congela en la metadata del documento el valor
  vigente al emitir). Parámetros: `sueldo_base`, `bono_colacion`, `bono_movilizacion` (CLP enteros,
  `INT UNSIGNED`: el pool no usa `decimalNumbers`), `observaciones`.
- Tabla **`cargo_sueldos`** 1:1 con `cargos` (FK `ON DELETE RESTRICT`: el "reciclaje" de cargos del
  CRUD genérico ya no puede borrar el historial → 409 vía `ER_ROW_IS_REFERENCED_2`). Los montos
  NUNCA salen por `/api/cargos` (lo consume terreno con `cargos.ver`).
- **`cargo_sueldos_historial`** append-only: una fila por cada cambio de algún monto (quién, cuándo).
  Editar solo observaciones no genera historial.
- API `/api/cargo-sueldos` (`routes/cargo-sueldos.routes.js`, `services/cargoSueldo.service.js`):
  `GET /` [`cargos.sueldo.ver`] lista cargos activos con `sueldo` (o `null`); `GET /:cargoId`,
  `GET /:cargoId/historial` [ver]; `PUT /:cargoId` [`cargos.sueldo.editar` + `validateBody` strip]
  → transacción `FOR UPDATE` (404 si el cargo no existe) + `INSERT … ON DUPLICATE KEY UPDATE` +
  historial si cambió un monto. Gates **exclusivos** (sin OR con `cargos.editar`). Degradación:
  con la mig 111 pendiente (errno 1146) `GET /` devuelve los cargos con `sueldo: null`.
- Permisos `cargos.sueldo.ver` / `cargos.sueldo.editar` (módulo **Cargos**, `sensible: 'financiero'`
  solo en `permisosHierarchy.ts`; NO en `PERMISOS_FINANCIEROS`). La migración los crea y los da solo
  al Super Administrador; **el dueño asigna a RRHH a mano** (Configuración → Roles + re-login).
- Historial de Actividad: el logger global excluye `/api/cargo-sueldos` (el body trae montos); el
  service registra un log manual `sueldo_cargo_actualizado` con cargo y `cambio_montos`, **sin cifras**;
  `sueldo_base`/`bono_*` están en `EXCLUDED_KEYS`.
- UI: Configuración → Cargos muestra la columna "Sueldo base" y el icono Banknote (solo con `.ver`);
  `CargoSueldoModal` (3 `CurrencyInput`, total mensual, historial colapsable; solo lectura sin `.editar`).
  Lógica pura en `cargoSueldoSchema.ts` (+ test).
- Tests: `backend/tests/cargo_sueldos.test.js` (403 exclusivos, 400 de forma, 404, historial condicional,
  rollback, log sin montos, fallback 1146, `/api/cargos` sin sueldo).

## Desvinculación con causal e historial (plan Gestiones B4, mig 112 — 2026-09-11)

- **Req. 7 del dueño**: la desvinculación exige **causal obligatoria** (catálogo cerrado en
  `backend/src/config/causalesDesvinculacion.js`: art. 159/160/161 del Código del Trabajo + operativas
  LOLS; `LEGADO` = bajas anteriores, no seleccionable), `detalle` obligatorio para art. 160,
  NO_PRESENTACION, RENDIMIENTO y OTRO, y una marca **`no_recontratar`** (precargada según la causal).
  Decisión del dueño 2026-09-10: la marca **solo advierte** (reactivar y la solicitud de ingreso muestran
  causal/fecha; nadie queda bloqueado).
- **Endpoints dedicados** (`routes/trabajadores.routes.js`, `services/desvinculacion.service.js`):
  `PUT /:id/desvincular` [`trabajadores.eliminar`] `{fecha_desvinculacion, causal_codigo, detalle?, no_recontratar?}`
  → transacción `FOR UPDATE` (404 / 409 `YA_DESVINCULADO` / 400 fecha < ingreso o > hoy+30 / 400 causal
  sin detalle) → INSERT en `trabajador_desvinculaciones` (con `fecha_ingreso_periodo`) → UPDATE
  `trabajadores` (`activo=0`, `fecha_desvinculacion`, `causal_desvinculacion`, `no_recontratar`) → cuenta
  asistencias posteriores (se informan, no se tocan). `PUT /:id/reactivar` [`trabajadores.reactivar`] =
  **REINGRESO** desde 2026-11-17 (ver § Reingreso y períodos laborales; la regla vieja «conserva
  `fecha_ingreso`» quedó REVERTIDA). `GET /:id/desvinculaciones` [eliminar OR reactivar] = historial con `detalle`.
  `GET /catalogos/causales-desvinculacion` [auth] = catálogo (2 segmentos: el CRUD captura `/:id`).
- **Gates reales**: hasta hoy `trabajadores.eliminar`/`.reactivar` solo se exigían en la UI y cualquiera con
  `trabajadores.editar` desvinculaba con `PUT /:id {activo:false}`. Ahora `index.js` monta un guard ANTES
  del CRUD: `PUT /:id` descarta `activo`/`fecha_desvinculacion` (ya no están en `allowedFields`) y responde
  400 "recarga la página" si el body solo traía eso; `DELETE /:id` → 405.
- **Visibilidad** (`desvinculacionService.modoSegunPermisos`): `detalle` es antecedente interno → solo
  con `trabajadores.eliminar` o `.reactivar` (`/desvinculaciones` y, desde 2026-09-11 por decisión del
  dueño, también los avisos de ambos check-rut: "Motivo registrado: …"); con `trabajadores.ver` (y siempre
  en el check-rut de oficina, gate `trabajadores.crear`) modo `resumen` = causal/fecha/marca sin detalle;
  el check-rut de solicitudes para terreno solo fecha, artículo y marca. El quick-view para `asistencia.ver`
  no proyecta `causal_desvinculacion`/`no_recontratar` (allow-list de B1).
- **Reporte semanal**: las bajas salen de `trabajador_desvinculaciones` (con columna Causal) con fallback a
  `trabajadores.fecha_desvinculacion` si la mig 112 no corrió → reactivar ya no borra la baja del KPI.
- **Depurar** (`DELETE /:id/depurar`): 409 si hay finiquito emitido o documentos generados por Bóveda.
- **Finiquito (B5)**: la pantalla de éxito de `DesvincularModal` ofrece **Emitir finiquito** (gate
  `documentos.laborales.emitir`) con la baja recién registrada en mano; también desde la ficha del
  trabajador desvinculado. La fila del historial guarda `finiquito_documento_id` (el último emitido es el
  vigente) y `DesvinculacionInfo` muestra "Finiquito emitido". Ver § Finiquito y contrato al aprobar.
- **El antecedente sobrevive a la depuración (mig 113, decisión del dueño tras QA 2026-09-11)**: el
  historial guarda `rut_normalized` + `nombre_snapshot` y la FK a trabajadores es `ON DELETE SET NULL`
  (`trabajador_id = NULL` = ficha depurada). Ambos check-rut consultan `antecedentePorRut` cuando el RUT
  no tiene ficha → "RUT disponible, pero…" con fecha/causal/marca (`trabajador_depurado: true`). Sigue
  siendo solo un aviso. Terreno (solicitud) ve fecha/artículo/marca; con `trabajadores.ver` también el
  nombre de la causal (`checkRut(rut, { conCausal })`).
- **UI**: `DesvincularModal` (fecha, causal, detalle, marca; éxito con causal y aviso de asistencias
  posteriores), `ReingresoModal` (ex `ReactivarModal`; ver § Reingreso y períodos laborales),
  `DesvinculacionInfo` en la ficha rápida, aviso en el check-rut de `WorkerForm`. Lógica pura en
  `desvinculacionSchema.ts` (+ test). Logs: `trabajador_desvinculado` / `trabajador_reactivado` sin `detalle`.
- Pendiente (§10.4 del plan): qué hacer con asistencias registradas después de la fecha de baja.

### Practicantes: «Fin de práctica» (idea de RR.HH., 2026-12-28 — sin migración)

Un practicante termina su práctica: no se le desvincula ni lleva finiquito. **Practicante = el nombre del cargo dice
«practicante»** (`esCargoPracticante`, la misma regla de la edad mínima; en prod «PRACTICANTES»).
- **Ventana**: el botón de la fila y `DesvincularModal` pasan a «Fin de práctica»: fecha de término, observación
  opcional y «No recontratar». Sin causal, y al terminar no ofrece finiquito ni carta de aviso.
- **Backend**: misma ruta y permiso (`PUT /:id/desvincular`, `trabajadores.eliminar`) con la causal `FIN_PRACTICA`
  (`solo_practicante`: no sale en el catálogo que se elige). Cargo y causal deben calzar: otra causal a un practicante,
  o `FIN_PRACTICA` a otro cargo → 400 `CAUSAL_NO_CALZA`. Historial, reingreso y reportes funcionan como con cualquier baja.
- **Sin finiquito**: la ficha no muestra el botón, `emitir` responde 409 `ES_PRACTICANTE` y el atajo «Finiquito
  pendiente» no los cuenta. Vale también para practicantes dados de baja antes de esta regla. Manda el cargo de la
  ficha: si la persona sí tenía contrato, se corrige su cargo y el finiquito vuelve a estar disponible.
- **Color en la lista**: activo = iniciales y etiqueta «Practicante» en azul (`info`); terminado = «Práctica terminada»
  en gris, en vez del rojo «Desvinculado».
- La carta de aviso de la ficha (solo con su permiso) no cambió.
- Staging: `saneoPracticantes.service` siembra dos practicantes ficticios para probarlo.

### Desvinculación registrada por error (sin botón — mig 162, 2026-11-27)

Marcos 2026-11-27: «No quiero crear ningún botón nuevo, ya que esto nunca pasa». **No se reingresa** (abriría un
período nuevo con fecha posterior a la baja: `REINGRESO_SOLAPADO` impide volver a la fecha original) **ni se depura**
(borra toda su asistencia y documentos; además lo impide un finiquito emitido). Se corrige con una **migración de una
sola vez** por trabajador, copiando `162_anular_desvinculacion_por_error.sql`:
- Guardas: el trabajador sigue desvinculado con esa fecha e ingreso, tiene UNA sola baja en el historial y ningún
  finiquito/carta firmados. Si no cumple, no hace nada (otro entorno, ya reingresado, ya firmado → se ve aparte).
- Efecto: finiquito/carta de aviso de esa baja anulados como en «Eliminar» de Documentos laborales (`activo = FALSE`);
  en un lote de custodia, por llevar → «Quedó en oficina», en obra → «Volvió sin firma» (observación «Anulado:
  desvinculación por error»; el lote se cierra si no le queda nada abierto); se borra la fila de
  `trabajador_desvinculaciones`; el trabajador vuelve a `activo = 1` sin causal ni marca, con su `fecha_ingreso`
  intacta (la baja nunca la cambia). La asistencia no se toca. Dos líneas en `logs_actividad` (usuario vacío).
- En el repo (público) va solo el id interno, sin nombre ni RUT. Fuera de Bóveda: romper el finiquito impreso.

## Reingreso y períodos laborales (mig 152 — 2026-11-17)

Un finiquitado que vuelve NO se crea de nuevo (`rut` es UNIQUE): se **reingresa** sobre la misma ficha y
se abre un **período laboral** nuevo. Decisiones del dueño (17-nov): reingreso desde oficina y (2ª etapa)
desde terreno; la ficha muestra el período actual + total histórico; aviso Art. 159 N°4 que no bloquea;
lista en la app de los reactivados con el flujo viejo para corregirlos a mano.

- **Regla central: `trabajadores.fecha_ingreso` = inicio del período ACTUAL.** Revierte «reactivar conserva
  `fecha_ingreso`» (B4): esa regla dejaba contrato, finiquito, filtros, alerta de 10 meses y reporte con la
  fecha del primer período, y abría el hueco entre períodos en Asistencia. Las 7 validaciones que la
  justificaban ahora miran **períodos**.
- **Períodos cerrados = filas de `trabajador_desvinculaciones` con `reactivado_en`**: `[fecha_ingreso_periodo,
  fecha_desvinculacion]`, con foto `empresa_id/obra_id/cargo_id` (mig 152, sin FK; se graba al desvincular y
  se completa al reingresar si venía vacía). Sin tabla nueva. Período actual = `[fecha_ingreso,
  fecha_desvinculacion | abierto]`. Módulo puro `utils/periodosLaborales` (backend y frontend, espejo):
  `periodosDe`, `motivoFuera`/`fueraDePeriodo` → `pre_contrato | finiquitado | entre_periodos | null`.
- **`PUT /:id/reactivar` = reingreso** [`trabajadores.reactivar`] `{fecha_ingreso (obligatoria), empresa_id?,
  obra_id?, cargo_id?, categoria_reporte?, fecha_termino_contrato?, quitar_marca_no_recontratar?}` →
  `desvinculacionService._reingresarEnConn` (reutilizable dentro de otra transacción): 409 `YA_ACTIVO`;
  400 `REINGRESO_SOLAPADO` si la fecha no es posterior al último egreso; 400 si supera hoy+30, si el
  término es anterior al ingreso o si la obra no existe / está finalizada (`OBRA_FINALIZADA`). Mueve
  `fecha_ingreso`; `fecha_termino_contrato` = la del body o NULL (el término viejo ya venció y marcaba
  «contrato vencido» en el Inicio); empresa/obra/cargo/categoría solo si vienen (nunca null); marca
  `no_recontratar` igual que antes (solo advierte). Log `trabajador_reingresado` con ingreso anterior/nuevo.
- **Asistencia**: la fecha vale dentro de CUALQUIER período (corregir el período 1 sigue permitido); el
  hueco entre una baja y el reingreso se rechaza (400) — bulk, períodos de ausencia (tampoco pueden
  cruzar el hueco) y el Excel (celdas en blanco, no pagan). La lista/ficha del CRUD trae `periodos_cerrados`
  ('desde|hasta,…', subconsulta `sqlCerrados`) y el front bloquea el día con «Bloqueado: entre períodos».
- **Ficha** (`GET /:id/resumen`): los campos de primer nivel cuentan el período actual (`a.fecha >=
  fecha_ingreso`); `total` = todos los períodos; `periodos_laborales` = cerrados con empresa/cargo/causal
  (sin `detalle`). UI: «Asistencia de este período» + «Total histórico», bloque «Historial laboral»,
  documentos de períodos anteriores marcados «Período anterior» (un documento cae en el último período que
  empezó en o antes de su fecha). La completitud de documentos sigue contando todos los períodos (v1).
- **PUT genérico**: si cambia `fecha_ingreso` y hay períodos cerrados, debe ser posterior al último egreso
  (400 `REINGRESO_SOLAPADO`). Solo cuando CAMBIA (WorkerForm reenvía siempre la fecha).
- **Filtros de Gestiones**: «Salió entre» busca en el historial de bajas (un EXISTS, ambas cotas sobre la
  misma baja); «Finiquito pendiente» solo cuenta un FINIQUITO subido desde el ingreso actual; nuevo
  `reingreso_sin_fecha` (chip «Reactivados con ingreso antiguo», gate `trabajadores.ver`) = activos con un
  período cerrado que termina en o después de su ingreso: los reactivados con el flujo viejo. RRHH les
  pone la fecha real de reingreso en Editar y salen solos. Mientras tanto la unión de sus períodos cubre
  todo (sin regresión).
- **Reporte semanal**: «Contrataciones nuevas» marca «(reingreso)»; la tendencia mensual suma los ingresos de
  períodos anteriores (sin duplicar a los reactivados viejos).
- **Art. 159 N°4** (aviso ámbar en `ReingresoModal`, NO bloquea): cuenta los períodos con la MISMA empresa
  que terminaron en los 15 meses previos (`evaluarArt159`): 2º contrato = info, 3º o más = alerta, 3º o más
  con ≥12 meses = «la ley presume contrato indefinido». Dice «al menos N contratos»: las renovaciones dentro
  de un período no quedan registradas. Texto a validar con asesoría legal.
- **UI** `ReingresoModal`: fecha de reingreso (mín. = egreso+1), empresa/obra/cargo/categoría precargados,
  término opcional («vacío = indefinido»); éxito con «Emitir kit de ingreso» y «Actualizar ficha» (abre
  Editar con la ficha RELEÍDA: la fila de la grilla quedó con el ingreso viejo). Lógica pura en
  `reingresoSchema.ts` (+ test).
- **Sin permisos nuevos ni re-login.**
- **Solicitud de reingreso desde terreno (mig 153)**: el check-rut de la ficha de ingreso ya no bloquea un
  RUT FINIQUITADO (estado `reingreso`, aviso ámbar/rojo con el antecedente); `crear` lo guarda con
  `solicitudes_ingreso.tipo='reingreso'` y `trabajador_id` = la ficha existente (sin la mig 153 → 409 como
  antes). `aprobar` [`trabajadores.solicitud.aprobar`, la aprobación misma autoriza] llama
  `_reingresarEnConn` en SU transacción y actualiza la ficha con `COALESCE(?, col)` (lo vacío conserva el
  dato). La ficha en Word se busca por `metadata.solicitud.id` (la del período anterior no la tapa). UI:
  `AvisoReingreso` en la revisión (último egreso, marca, Art. 159), botón «Aprobar reingreso», chip
  «Reingreso» en la lista; tras aprobar, el kit relee la ficha.

## Análisis de trabajadores (Gestiones → «Análisis», mig 163 — 2026-11-27)

Pedido de RR.HH.: un tablero «tipo Power BI» con todo lo que la Bóveda sabe de los trabajadores. Sección propia de
Gestiones (tarjeta en la portada, `?tab=analisis`), con pestañas Dotación · Rotación · Asistencia · Perfil y papeles ·
Costos, KPIs arriba, gráficos (recharts) y **Excel de la pestaña visible** (una hoja por tabla, con los filtros usados).

**Quién ve qué**
- `trabajadores.analisis.ver` (mig 163; solo rol 1 automático, el dueño lo asigna; volver a iniciar sesión). Basta
  para abrir Gestiones aunque no tenga otra sección (menú lateral y `permisosGestiones`).
- **Costos** además exige `cargos.sueldo.ver` (pestaña oculta y 403 en el backend). **Horas extra** (en Asistencia)
  solo con `asistencia.horas_extra.ver`; sin él el backend ni las consulta.
- **Perfil y papeles solo devuelve conteos**: nunca nombres, RUT, dirección ni cuenta. El único listado con nombres es
  «Más faltas» (Asistencia, top 10), el mismo dato que ya ve RR.HH. en Asistencia. El `detalle` interno de las bajas
  no se lee nunca.

**Filtros** (`construirFiltros`): rango `desde`/`hasta` en meses (12 por defecto, máx. 24, nunca pasa del mes en
curso; botones 12 meses / Este año / Año pasado / 24 meses) + empresa, obra, cargo y categoría. Lo inválido se
ignora. Siempre fuera `es_prueba = 1` (trabajador y obra). Empresa/obra/cargo apuntan a:
- dotación, perfil y costos → la ficha **actual**;
- salidas (rotación) → la **foto de la baja** (`trabajador_desvinculaciones.obra_id/cargo_id/empresa_id`, mig 152)
  o la ficha si no hay foto;
- asistencia → la obra **del registro** (`a.obra_id`) y empresa/cargo de la ficha.

**Cómo se cuenta**
- **Dotación al cierre del mes** = trabajadores con algún período laboral que cubre el último día del mes (el mes en
  curso, a hoy). Usa los períodos (`periodosDe` + `periodos_cerrados`): quien salió y volvió no cuenta en el hueco;
  los reactivados con el flujo viejo (período repetido) no cuentan doble.
- **Ingresos** = períodos que empiezan en el mes; **reingreso** = un ingreso que no es el primero de esa persona.
- **Salidas** = filas de `trabajador_desvinculaciones` con fecha en el rango (incluye las `LEGADO`).
  **Rotación del mes** = salidas ÷ promedio de la dotación al cierre del mes anterior y de este. Rotación del rango
  = salidas ÷ dotación promedio del rango. **Permanencia** = días de `fecha_ingreso_periodo` a la baja (promedio y
  mediana). «Ya volvieron» = bajas del rango con `reactivado_en`.
- **Asistencia**: días de lunes a viernes, fila vigente (`a2.id > a.id` en otra obra el mismo día).
  **Ausentismo** = días no presentes salvo vacaciones (`es_presente = 0 AND codigo <> 'V'`) ÷ días registrados
  (mismo criterio del Inicio). Faltas = código `F`.
- **Fichas incompletas** = mismo criterio que el filtro «Falta en la ficha» (`FALTA_DATO` de
  `fiscalizacion.service.js`). Documentos vencidos / por vencer en 30 días: documentos activos de activos.
  Obligatorios completos por obra = activos con TODOS los tipos obligatorios activos cargados.
- **Solicitudes de ingreso** del rango (por `fecha_solicitud`): estados, de reingreso y horas promedio hasta aprobar.
- **Costo mensual ESTIMADO** = (sueldo base + colación + movilización **del cargo**) × activos hoy. No es la
  liquidación (sin horas extra, bonos personales ni leyes sociales) y no depende del rango. Cargos sin sueldo
  (o en 0) van a «sin dato» y no suman.

**Ir al detalle**: pinchar una barra o un KPI con flecha abre **Trabajadores** con ese filtro y los del análisis
(`obra_id`, `cargo_id`, `empresa_id`, `categoria`, `activo`, `salida_desde/hasta`, `falta_dato`, `doc_vigencia`,
`completitud`, `no_recontratar`). Las salidas van con `activo=` (todos): el filtro de salidas de la grilla mira el
historial de bajas, así que también salen quienes ya volvieron. Ojo: la grilla filtra por la obra ACTUAL de la ficha y
oculta las obras finalizadas, así que «salidas de la obra X» puede mostrar menos personas que la barra.

### Por trabajador (2026-11-30, sin migración)

Pestaña **«Por trabajador»**: todas las métricas de UNA persona en el rango de meses elegido (los filtros de empresa,
obra, cargo y categoría se ocultan: no aplican a una persona). Mismo permiso `trabajadores.analisis.ver`.

- **URL** (link propio y «Atrás»): `/consultas?tab=analisis&vista=trabajador&trabajador=<id>`. `vista` también guarda
  la pestaña en las otras (`vista=rotacion`…). `useSeccionGestiones.irA` borra `vista` y `trabajador` al salir del
  Análisis.
- **Cómo se llega**:
  - Buscador con sugerencias (`GET /personas`, motor `utils/busquedaTrabajadores`: sin tildes, RUT sin puntos;
    incluye desvinculados; a igual puntaje, los activos primero).
  - **Vistos recientemente**: los últimos 8, por usuario y navegador (`localStorage`
    `boveda.analisis.recientes.<id>`, comodidad: sin storage no aparece). Se anota al cargar sus datos.
  - Nombres clicables en Asistencia: «Más faltas», «Más ausentismo» (mín. 10 días registrados) y «Más horas
    extra» (con su permiso).
  - Botón **«Métricas»** en la ficha (`WorkerQuickView`) de Gestiones y de Asistencia, si tiene el permiso.
  - Desde «Por trabajador», «Abrir ficha» abre la ficha de Gestiones.
- **Qué muestra** (`GET /trabajador/:id`; 404 si no existe o es de prueba):
  - **Ficha mínima**: nombre, RUT, cargo, obra (y si está finalizada), empresa, categoría, estado, «No recontratar»,
    contrato a plazo. Nunca dirección, cuenta, AFP ni otros datos personales.
  - **Historial laboral**: períodos con causal de salida (`labelCausal`), «volvió», «No recontratar» y la foto
    obra/cargo/empresa de la baja. **Nunca el `detalle` interno.** Antigüedad del período actual y total (períodos
    solapados del flujo viejo de reactivar se unen, no se suman dos veces), salidas y reingresos.
  - **Asistencia del rango**, lunes a viernes con la fila vigente, como el resto del Análisis:
    - Por eso **puede diferir de la ficha** (`/trabajadores/:id/resumen` cuenta todos los días); la pantalla lo
      dice.
    - Ausencias por mes apiladas (faltas · licencias · vacaciones · otras).
    - Ausentismo comparado con el de su obra actual y el de su cargo (mismas reglas y rango).
    - Faltas por día de la semana.
    - **Racha** = más faltas en días hábiles seguidos: viernes y el lunes siguiente cuentan como seguidos; los
      feriados no se saltan.
    - Última falta.
    - Horas extra, solo con `asistencia.horas_extra.ver` (sin él, el backend devuelve `null`).
  - **Papeles**:
    - Obligatorios cargados/total, vencidos y por vencer (30 días).
    - Ficha incompleta (criterio `FALTA_DATO`).
    - Documentos emitidos por Bóveda (`origen = 'generado'`) por tipo: emitidos, firmados, en el rango y último.
    - Amonestaciones, en total y en el rango.
  - **Costo estimado del cargo**, solo con `cargos.sueldo.ver` (sin él, `null`).
- **Excel** de la persona: Resumen, Asistencia mensual, Faltas por día, Historial laboral y Documentos emitidos.

### Costo de cada obra, desde su inicio (pestaña Costos — pedido Daphne 2026-12-01)

Debajo del costo mensual de la dotación de hoy. **El rango de meses no aplica** (cada obra se cuenta de su inicio a
su término u hoy); sí los filtros de empresa y obra. Entran obras en curso y **finalizadas**, nunca las de prueba.
Endpoints `GET /api/analisis-trabajadores/costos/obras[/:id]` (`costoObras.service.js` + cálculos puros
`utils/costoObraCalculos.js`, tests `backend/tests/costo_obras.test.js`).
- **Período**: inicio = `fecha_inicio` → `asistencia_desde` → primera asistencia → `created_at`; fin = (finalizada)
  `fecha_termino` → última asistencia; (en curso) hoy.
- **Sueldos ESTIMADOS** (decisión del dueño: solo estimado, sin leyes sociales ni horas extra): por trabajador y mes,
  sueldo mensual del cargo (base + colación + movilización) × días pagados **de lunes a viernes** en la obra ÷ días de
  lunes a viernes del mes. Días pagados = `cuenta_dia_trabajado = 1` con la fila vigente; los sábados no suman (el
  sueldo mensual ya los cubre). Un mes completo = 1 sueldo y nunca más de uno por persona y mes. **Límites**: cargo y
  sueldo ACTUALES (no hay historial de cargo; `cargo_sueldos_historial` no se lee por fecha); sin asistencia no hay
  sueldos; los días de cargos sin sueldo se cuentan aparte (`dias_sin_sueldo`).
- **Arriendo** (además `inventario.resumen.ver_valores`): ítems `es_consumible = 0` y `propietario = 'dedalius'`; la
  cantidad de cada mes se reconstruye hacia atrás desde `ubicaciones_stock` con el kardex `stock_movimientos`; **mes
  completo** = la cantidad MÁXIMA del mes × `COALESCE(override, valor_arriendo) × (m2 || 1)`, menos el descuento actual
  de la obra. Antes del primer movimiento del kardex no se cuenta («Arriendo desde …»). Precio y descuento actuales.
- **Otros gastos y presupuesto** (además `costos.gestionar`): neto de `costo_gastos` sin planillas ni las categorías
  `sueldos`, `anticipos`, `sueldos_administracion` y `arriendo_equipos` (ya estimadas arriba); presupuesto = costo
  directo + GG + imprevistos (igual que el módulo Costos de obra). % usado: ámbar desde 90 %, rojo sobre 100 %.
- **Ritmo** = promedio de los últimos 3 meses completos; con presupuesto, mes en que se agota al ritmo actual; con
  `fecha_termino` futura, total proyectado a esa fecha. **$ por persona-día** = total ÷ días-persona pagados de cargos CON
  sueldo (un cargo sin sueldo no abarata el día; los días sin sueldo se avisan en el KPI).
- **Arriendo ocioso**: arriendo mensual de hoy de obras finalizadas con stock o en curso sin asistencia hace más de
  30 días (solo si alguna vez tomaron asistencia). «Ver stock» abre Inventario → Stock con la obra elegida (si cerró,
  Obras Finalizadas).
- **Vistas de Costos** (dueño 2026-12-01: «accesible mediante filtro», no una página larga): selector
  `?costo=hoy|obras|ociosos` junto a los filtros. **Costo de hoy** = el estimado mensual de la dotación actual
  (`/costos`); **Por obra** = `CostoObras.tsx` con KPIs, selector En curso / Finalizadas, barra apilada
  sueldos/arriendo/otros, barra de presupuesto y ritmo; tocar una obra la despliega (gasto por mes, sueldos por cargo,
  arriendo por categoría, ítems que más han costado); **Arriendo ocioso** (solo con `inventario.resumen.ver_valores`)
  = KPI + lista con «Ver stock». En Costos no se muestran los meses (no aplican); en Por obra y Ociosos tampoco cargo ni
  categoría. Cada vista pide solo su endpoint. **Excel = la vista visible**: Hoy → hojas de costos; Por obra → «Costo
  por obra» + «Costo por obra y mes»; Ociosos → «Arriendo ocioso» (`tablasCostoObras`).

**Archivos**: `backend/src/services/analisisTrabajadores.service.js` (consultas, una tras otra: pool de 10),
`backend/src/utils/analisisCalculos.js` (puro), `backend/src/routes/analisis-trabajadores.routes.js`
(`/api/analisis-trabajadores/{dotacion,rotacion,asistencia,perfil,costos,personas,trabajador/:id}`),
`frontend/src/components/consultas/analisis/` (`analisis.ts` puro + tablas del Excel, `graficos.tsx`,
`excelAnalisis.ts` perezoso, `AnalisisTrabajadores.tsx` cargado con `React.lazy`, `PanelTrabajador.tsx`, `CostoObras.tsx`,
`BuscadorPersona.tsx`, `useCarga.ts`). Colores de categorías: tokens `--serie-1..4` de `index.css`. Tests:
`backend/tests/analisis_trabajadores.test.js`, `analisis.test.ts`.

**Diseño** (2026-11-30; simplificado y **neutro** el 2026-12-01, el dueño descartó la pasada de color) — piezas en
`graficos.tsx`: pestañas con ícono sobre los filtros; rango rápido y vistas de Costos en control segmentado;
encabezado con la pregunta de cada pestaña y «Viendo: …»; KPI blanco con tile gris (ámbar `tono="aviso"`, rojo
`tono="malo"`, solo si > 0) y minigráfico del rango; rankings `BarrasH` en HTML (barra verde LOLS, «Otras» en gris,
`participacion` = % del total); `ListaPersonas` con iniciales; series en verde LOLS y las tasas en azul
`--brand-secondary`; tarjetas en mampostería (`Rejilla`); «Tabla» lee los formatos (`pesos`/`pct`) de la misma
`Tabla` del Excel. Carga única `useCarga` (caché por URL+params, sin carreras, error por estado HTTP).
Excel con referencia de datos reales de staging: `analisis.golden.test.ts` + `__fixtures__/staging.json`.

## Saldo de vacaciones (feriado legal, mig 164 — 2026-11-30)

Pedido del dueño tras comparar con Buk/Talana: Bóveda ya registraba las vacaciones (estado `V`) pero no sabía cuántos
días le quedan a cada uno, y el finiquito obligaba a digitar el feriado proporcional a mano (§10.3 del plan Gestiones).
**El saldo se CALCULA cada vez**; la tabla solo guarda lo que el cálculo no puede saber.

- **Ganado** (`utils/vacacionesCalculos.ganado`): 1,25 días hábiles por mes completo + 1,25/30 por día suelto (15 al
  año), ambos extremos inclusive. Es el mismo cálculo de la DT para el proporcional (art. 67 y 73).
- **Desde cuándo**: el día siguiente al **saldo inicial** vigente si su fecha de corte es ≥ el ingreso del período
  actual; si no, el **ingreso del período actual** (`trabajadores.fecha_ingreso`). Reingreso: el período anterior se
  pagó en su finiquito → el saldo parte de nuevo y un saldo inicial anterior al ingreso no vale.
- **Usado**: días con `V` en `asistencias` (fila vigente, `VIGENTE` como el Análisis) que caen **lunes a viernes y no
  son feriado** (art. 69: el sábado es inhábil para el feriado). Feriados = tabla `feriados` **sin `tipo='obra'`**
  (`feriadosEntre(…, { sinObra: true })`). Hasta hoy = **tomados**; después = **programados**. El período `V` sigue
  marcando todos los días corridos (no se tocó `crearPeriodo`); el saldo solo descuenta los hábiles. Una licencia
  encima de las vacaciones gana la fila (regla LM) y no descuenta.
- **Disponible** = saldo inicial + ganado − tomados + ajustes. «Después de lo programado» = disponible − programados.
  Puede ser negativo (vacaciones adelantadas: ámbar, no bloquea).
- **Ajustes** (`tipo='ajuste'`, ± con motivo obligatorio, p. ej. feriado progresivo del art. 68, que v1 NO calcula
  solo): cuentan los del período actual cargados **después** (id mayor) del saldo inicial vigente; cargar un saldo
  nuevo los absorbe.
- **Derecho**: antes del año del período actual la ficha dice «Puede exigirlas desde …» (el saldo igual se muestra).
- **Acumula** (art. 70): disponible > 30 días hábiles (más de 2 períodos) → alerta.
- **Saldo sin cargar**: sin saldo inicial y con ingreso > 30 días antes de su primera fila de asistencia en Bóveda
  (o de hoy si no tiene) → el número puede venir inflado (vacaciones tomadas antes de Bóveda).
- **Proporcional al término** (`/proporcional`): días hábiles = disponible al día de la baja (lo programado después
  no existe); a corridos con el método DT (desde el día siguiente a la baja se recorren los hábiles enteros sumando
  sábados, domingos y feriados en medio; la fracción al final). Monto = **sueldo base del cargo / 30 × corridos**,
  redondeado, **solo con `cargos.sueldo.ver`** (si no, `monto: null`). **No incluye gratificación** ni otros fijos:
  pendiente que RRHH (Daphne) confirme la base; la línea es editable.

### Tabla `vacaciones_movimientos` (mig 164)
`id, trabajador_id (FK CASCADE), tipo ENUM('saldo_inicial','ajuste'), fecha, dias DECIMAL(6,2), motivo, creado_por,
creado_en, anulado_en, anulado_por`. Solo inserción: corregir = anular (`anulado_en`) y cargar otra. El saldo inicial
vigente es el último no anulado. Sin la mig (1146) el saldo se calcula igual desde el ingreso y las escrituras dan
409 `MIGRACION_PENDIENTE`.

### API `/api/vacaciones` (`routes/vacaciones.routes.js`, `services/vacaciones.service.js`)
| Ruta | Permiso |
|---|---|
| `GET /trabajador/:id` saldo + movimientos (`cuenta` = si entra hoy al saldo) | `trabajadores.ver` o `asistencia.periodo.crear` |
| `GET /trabajador/:id/simular?desde&hasta` hábiles del rango, `nuevos` (sin los que ya eran V) y `queda` | `asistencia.periodo.crear` |
| `GET /trabajador/:id/proporcional?fecha` (default: la baja) | `documentos.laborales.emitir` (+ `cargos.sueldo.ver` para el monto) |
| `GET /pendientes` (activos sin prueba: `acumulan`, `sin_saldo`) · `GET /plantilla` | `vacaciones.ajustar` |
| `POST /saldos-iniciales` `{fecha_corte, filas:[{rut, dias}]}` ≤ 500, **todo o nada** (400 `FILAS_CON_PROBLEMAS` + `problemas[]`) | `vacaciones.ajustar` |
| `POST /trabajador/:id/movimientos` `{tipo, fecha?, dias, motivo?}` · `DELETE /movimientos/:mid` (anula) | `vacaciones.ajustar` |

RUT se compara sin puntos, guion ni espacios. Fechas futuras y anteriores al ingreso: 400. Log manual sin montos.
Los cálculos en lote (`calcular`) usan 4 queries para N trabajadores (sin N+1).

### Dónde se ve
- **Ficha** (`WorkerQuickView` → `vacaciones/SeccionVacaciones`): disponible, tomados, programados, chips (acumula,
  adelantadas, saldo sin cargar, desde cuándo puede exigirlas) y movimientos; con `vacaciones.ajustar` «Saldo al
  corte» / «Ajustar» (`AjusteVacacionesModal`) y anular. La sección «Asistencia» sigue contando las vacaciones en
  días **corridos** (rótulo «días corridos»).
- **Calendario** (`WorkerCalendarModal`): con estado V y fechas, «Usa N días hábiles (de M corridos) · le quedan X»;
  negativo = aviso ámbar sin bloquear.
- **Finiquito** (`EmitirFiniquitoModal`): agrega «Feriado proporcional (N días hábiles = M corridos, sobre sueldo
  base)» con el monto (o $0 sin permiso de sueldos). Solo pisa una línea con ese texto exacto
  (`aplicarLineaFeriado`); si RRHH la reescribió, se respeta.
- **Inicio** (`dashboard.service`, solo con `vacaciones.ajustar` y sin filtro de obra): `pendingTasks` categoría
  `vacaciones` («N acumulan…» warning, «N sin saldo…» info) + alerta de campana si alguien acumula. La ruta
  `/?vacaciones=acumulan|sin_saldo` abre `VacacionesPendientesModal` **en el Inicio** con la ficha a un clic; la
  pestaña «Sin saldo» trae `CargarSaldosModal` (plantilla `exceljs` con los activos → se llena «Saldo al corte» →
  vista previa → POST). Recordatorio al celular de RR.HH. (`avisosPendientes`): solo «acumulan».
- **Permiso** `vacaciones.ajustar` (módulo Trabajadores, mig 164): solo el Super Administrador; el dueño lo asigna a
  RR.HH. a mano (re-login). Ver el saldo no pide permiso nuevo.
- **Fuera de v1**: columna/filtro en Gestiones, Excel de saldos de todos, comprobante de vacaciones Word, feriado
  progresivo automático, gratificación en la base del proporcional.
- Tests: `backend/tests/vacaciones.test.js`, `frontend/src/components/vacaciones/vacaciones.test.ts`.

## Documentos laborales generados por Bóveda (plan Gestiones B2, mig 110 — 2026-09-11)

Requerimientos 2, 8 y 10 de RRHH: los documentos del ingreso los **emite el sistema**, quedan en la
ficha del trabajador y su descarga o impresión es "solo oficina".

- **Formato**: Word **editable**. Un `.doc` es HTML con cabecera MS Office — no hay conversión ni
  librería nueva. `services/docGenerador.service.js` arma el HTML (`wrapHtml`, `encabezado`,
  `bloqueFirmas`, `fmtCLP`, `fechaLarga`, `sinPuntoFinal`) y el buffer **con BOM UTF-8** (sin BOM Word
  rompe los acentos). El endpoint de impresión devuelve el mismo HTML **sin BOM** (con BOM el iframe
  del navegador cae en quirks mode). Logo: `backend/assets/logo-lols-wordmark.png` (450×198, se imprime
  a 150×66) embebido como data URI; el `logo-lols-green.png` es el isotipo cuadrado y deformaría el
  encabezado. **El logo es el del EMPLEADOR** (2026-09-30): `encabezado(titulo, { empresa })` lo elige con
  `logoDeEmpresa()` — Miguel Ángel Urrutia Aguilera (MAUA, persona natural) por RUT `7.546.352-9` **o** por
  su nombre completo (como lo reconoce el reporte de asistencia; cubre un RUT mal tipeado), y cualquier
  otra empresa imprime el de LOLS. Toda plantilla nueva **debe** pasar `empresa: ctx.empresa` o saldrá con
  el logo de LOLS. MAUA: fuente vectorial `assets/logo-maua.svg` (contornos puros, sin fuentes) y lo que
  se imprime es `logo-maua-wordmark.png` (504×105 = 3× de 168×35, ancho justo de la celda del logo):
  Word no pinta SVG incrustado en un `.doc` HTML y rasterizar en runtime depende de las fuentes del
  cPanel. Si cambia el SVG, regenerar el PNG con sharp (el test fija que la proporción coincida).
  **Página propia por plantilla** (2026-10-01): por defecto todo sale en A4, márgenes de 2,5 cm y Times 12; una
  plantilla puede exportar `pagina` ({ papel, margen, fuente, tamano, interlineado }) y `wrapHtml` agrega una
  sección con nombre (`@page WordSection1` + `div.WordSection1`), que es como Word lee papel y márgenes de un
  .doc HTML. La usa el **ODI (DS 44), que va en UNA hoja carta** como el formato en papel (pedido de RRHH):
  Tahoma, riesgos a 6 pt con viñetas «*» (no `<ul>`: Word les mete sangría), texto legal a 8,5 pt, tabla de
  firmas con huella. Antes salía en 3 hojas. **Si se agrega texto o riesgos, verificar en Word que siga en
  una hoja** (Word COM: vista de impresión + `Repaginate()` antes de `ComputeStatistics(2)` — sin repaginar
  miente — o exportar a PDF y contar páginas). La generación en el navegador (`utils/downloadWord.ts`, `ConstanciaModal.tsx`) se eliminó;
  queda `utils/printHtml.ts` solo para imprimir lo que manda el servidor.
- **Descarga = Word REAL `.docx`** (jefatura 2026-10-26: el `.doc`-HTML no se veía en el celular — Word
  móvil, Google Docs y la vista previa del iPhone/WhatsApp esperan un Word de verdad). El HTML sigue siendo
  la FUENTE: se guarda igual (`.doc` en `uploads/`) y la impresión no cambia; **al descargar** se convierte
  (`services/docxExport.service.js`, `@turbodocx/html-to-docx` fijado en 1.23.1), así que también los
  emitidos antes salen `.docx`. Cubre `/documentos-laborales/:id/download`, `/documentos/download/:id`,
  `/solicitudes-ingreso/:id/doc` y los ZIP (ficha y fiscalización). Solo se convierte un `.doc` que sea
  HTML (`esDocGenerado`); un Word binario subido sale tal cual, y si la conversión falla se entrega el
  `.doc` (log de error). El front guarda con la extensión que manda el servidor
  (`nombreConExtensionDelServidor`). El conversor solo lee estilos en línea y tiene vacíos que el módulo
  corrige y documenta (estilos del `<style>` → en línea, % → pt, margin-top → separador, línea de firma →
  celda con borde superior, div anidado → párrafos, interlineado CSS → puntos EXACTOS, `<br>` en párrafo
  justificado → párrafos). **Si se cambia una plantilla, revisar el .docx en Word** (exportar a PDF y
  contar páginas: el ODI debe seguir en UNA hoja); `tests/docx_export.test.js` cubre lo estructural.
  **Título del encabezado (logo | título | celda vacía)**: si el título cabe en su columna central (44%,
  estimado con anchos de Times negrita) queda centrado en la HOJA; si no cabe (DAS, EPP, RI, finiquito…),
  la celda vacía le cede su ancho para que no se parta en tres líneas y queda centrado en el 72% derecho.
  Antes se cedía siempre y «CONTRATO DE TRABAJO» salía ~2 cm corrido a la derecha (RRHH 2026-10-27).
- **Plantillas** (`backend/src/plantillas/documentos/`, mapa blanco `codigo → plantilla`): cada una
  expone `codigo, version, titulo, requiere(ctx), nombreBase(ctx), build(ctx), metadata(ctx)`. Los textos
  legales son DATO: RRHH los corrige ahí sin tocar lógica. Kit de ingreso = `CONTRATO`, `ODI_D40`,
  `DAS`, `PTS_ALTURA`, `EPP_RECEPCION`, `RI_RECEPCION`; sueltos: `AMONESTACION`, `SOLICITUD_INGRESO` y
  `FINIQUITO` (B5, ver sección propia). `requiere()` devuelve la lista de datos faltantes → 409 `DATOS_FALTANTES`
  **antes** de escribir nada (un kit nunca queda a medias).
- **Contrato**: plazo fijo con días editables (default 15), jornada, gratificación 25% con tope 4,75 IMM
  y pago el día 05 como texto fijo; el **sueldo base se imprime en cifras y en letras**
  (`utils/numeroALetras.js`) tomado de `cargo_sueldos` (mig 111) y queda congelado en `metadata`.
  Sin representante legal de la empresa o sin sueldo del cargo → 409 con el dato que falta.
  **Máximo 3 hojas (RRHH 2026-10-27, plantilla 1.1)**: con la página estándar (A4, 2,5 cm, interlineado 1,5)
  las firmas caían solas en una 4ª hoja. El contrato trae página propia: A4 y Times 12 iguales, márgenes
  superior/inferior 2 cm e interlineado 1,3 — 3 hojas en Word y en la impresión del navegador, aun con
  nombre/domicilio/cargo largos. Los contratos ya emitidos guardan su HTML: para tenerlos en 3 hojas
  hay que **re-emitirlos**. Si se agrega texto al contrato, volver a contar hojas en Word.
  **Emitirlo no guarda `trabajadores.fecha_termino_contrato`** (mig 138, decisión 2026-10-26): la cláusula 9 dice
  «duración de N días» y cita la fecha de INGRESO, que en una renovación es la del primer contrato; emitir tampoco es
  firmar. Calcular «ingreso + N días» daría fechas falsas, así que RRHH la anota a mano en la ficha → Editar.
- **Datos personales del trabajador: obligatorios para el contrato (B2b, tras QA del dueño 2026-09-11)**.
  Antes, un trabajador con la ficha incompleta producía un contrato con **líneas de guiones** en
  nacionalidad, estado civil, fecha de nacimiento y domicilio, y el hueco aparecía recién en el papel
  firmado. Ahora `contrato.plantilla.requiere()` los exige (dirección y comuna **por separado**: con una
  sola de las dos la cláusula imprimía medio domicilio) y el 409 `DATOS_FALTANTES` trae, además de la
  lista legible, `campos_trabajador` con las claves de columna.
  **El modal los pide ahí mismo**: `EmitirKitModal` muestra una caja ámbar con solo los campos que
  faltan, hace `PUT /trabajadores/:id` con **únicamente lo completado** y recién entonces emite —
  guardar primero, emitir después, para que nunca salga un contrato con datos que no quedaron en la
  ficha. ⚠️ El payload **jamás** lleva `null`: el CRUD genérico descarta `undefined` pero conserva
  `null`, así que un null borraría datos existentes (por eso este flujo NO usa `normalizarDatosPersonales`,
  que sí los emite porque `WorkerForm` precarga la ficha completa). Sin `trabajadores.editar` la caja
  sale en solo lectura y el contrato queda bloqueado; el resto del kit se emite igual.
  El resto de las plantillas del kit (ODI, DAS, PTS altura, EPP, Reglamento Interno) **no** heredan el
  requisito: no imprimen esos datos. La ficha rápida avisa los que faltan antes de llegar a emitir.
- **Fecha de nacimiento a la vista al emitir (2026-12-15)**. Una fecha que no es creíble (regla «Fecha de
  nacimiento creíble» en Solicitudes de ingreso) cuenta como **faltante**: `requiere()` agrega el motivo («tendría 0
  años: revisa el año»; un menor de 18 sin cargo de practicante, «es menor de edad») y `camposTrabajadorFaltantes`
  devuelve `fecha_nacimiento`. Con el contrato marcado,
  `EmitirKitModal` muestra SIEMPRE **«Fecha de nacimiento (ficha)»** con la fecha escrita y la edad (no dentro de la
  caja ámbar); si no sirve no emite, y si se corrige ahí viaja en el mismo `PUT /trabajadores/:id` que el resto.
- **Dos fechas en el contrato (caso real 2026-10-13)**. El encabezado ("En Santiago, a …") imprime la
  **Fecha de los documentos** del modal; la cláusula 9 ("ingresó al servicio el día …") imprime la
  **fecha de ingreso de la ficha** (`trabajadores.fecha_ingreso`). Se movió un ingreso del 13 al 14 de
  octubre, se re-emitió el kit cambiando solo la fecha de los documentos y el contrato salió con ambas
  fechas. Desde entonces, con el contrato marcado, `EmitirKitModal` muestra **"Fecha de ingreso
  (ficha)"** editable y, si no coincide con la fecha de los documentos, una caja ámbar que nombra las dos
  (`avisoFechaIngreso`). **No bloquea**: firmar un día e ingresar otro es válido. Si se cambia, viaja en
  el mismo `PUT /trabajadores/:id` que los datos personales, antes de emitir. Sin `trabajadores.editar`
  el campo sale deshabilitado. ⚠️ Cambiar la fecha de ingreso NO toca la asistencia ya guardada: si se
  marcó un día anterior al nuevo ingreso, hay que corregirlo en Asistencia.
- **La restricción vive en el TIPO**: `tipos_documento.codigo` (clave estable) + `restringido`. Un
  contrato **escaneado** subido a un tipo restringido queda bajo el mismo gate. Los tipos del sistema
  se crean con nombre "(Bóveda)" y `obligatorio = 0` (no alteran la completitud); no se pueden desactivar,
  volver obligatorios ni eliminar desde Configuración (409 `TIPO_SISTEMA`), solo renombrar.
- **Estados** (`documentos.estado`): `subido|generado → descargado → en_terreno → firmado` (B6, mig 114;
  `entregado` de la mig 110 quedó sin uso). Excepción a "monótono": un documento devuelto sin firma o que el
  portador no recibió vuelve a `descargado`. `fecha_descarga` guarda la PRIMERA descarga; **las alertas de B7
  cuentan desde `fecha_generacion`**, así re-descargar no silencia el aviso.
- **Permisos** (creados por la mig 110; el dueño los asigna a mano en Configuración → Roles + re-login):
  `documentos.laborales.emitir` y `documentos.laborales.descargar`, ambos **exclusivos** (sin patrón OR).
  `documentos.descargar` NO alcanza para un documento restringido: `GET /documentos/download/:id`
  responde 403 `{error, required:['documentos.laborales.descargar']}`.
- **Eliminar un documento generado (mig 151, dueño 2026-11-06)**: papelera junto a Imprimir/Descargar en
  «Documentos laborales (Bóveda)», **visible solo con `documentos.laborales.eliminar`** (permiso propio,
  exclusivo; por defecto solo Super Administrador). `DELETE /documentos-laborales/:id` = borrado LÓGICO
  (`activo = FALSE`; el archivo queda en el servidor) con log manual `documento_eliminado`. 409 `EN_LOTE`
  si el documento está en un lote de custodia en curso (pendiente de retiro / en terreno): se resuelve en
  Documentos físicos primero. Si era el finiquito de una baja, `finiquito_documento_id` vuelve a NULL (la
  ficha ofrece «Finiquito» de nuevo). `documentos.eliminar` NO alcanza: `DELETE /documentos/:id` sobre un
  generado responde 403 `{required:['documentos.laborales.eliminar']}`. Volver a tenerlo = re-emitir.
  **Quién lo tiene (2026-12-15, mig 172):** además del Super Administrador, **Paula y Daphne (RR.HH.) como permiso
  propio**, para eliminar un contrato con datos malos —aunque ya esté firmado— y volver a emitirlo bien. No va en el
  rol RR.HH. (Matías no lo tiene). Se da o se quita a otra persona en Configuración (permisos de la persona).
- **Los dos empaquetadores excluyen siempre los restringidos**: el ZIP de la ficha
  (`/documentos/download-all/:tid`, con header `X-Documentos-Omitidos: N`) y el ZIP que
  `POST /fiscalizacion/enviar-excel` adjunta **por correo** (el cuerpo del correo indica cuántos se
  omitieron). Sin esto, un permiso de reportes sacaría contratos de la empresa por email.
- **`metadata` (snapshot con la remuneración) nunca sale por `documentos.ver`**: `getByTrabajador` y
  `getVencidos` usan proyección explícita de columnas (nada de `d.*`) y `metadata` está en
  `EXCLUDED_KEYS` del historial. Los logs de emisión/descarga son manuales y no llevan montos.
- **API** (`/api/documentos-laborales`, `safeRoute`):
  `GET /catalogo` (auth) · `GET /trabajador/:id` [documentos.ver] · `POST /emitir/:tid` y
  `POST /kit-ingreso/:tid` [laborales.emitir] · `GET /:id/download` y `GET /:id/html` [laborales.descargar].
  `GET /solicitudes-ingreso/:id/doc` [laborales.descargar]: solicitud **pendiente** → `.docx` al vuelo sin
  persistir; **aprobada** → el documento guardado en la ficha del trabajador (se emite si faltara).
  Al aprobar una solicitud la ficha se emite sola **post-commit**: si falla, se registra un `warn` y la
  aprobación igual se completa (`solicitud_documento_id` en la respuesta).
- **Subida de Word**: `upload.js` acepta `.doc/.docx` y `pdf.service.processFile` los guarda sin convertir
  (no hay Office en cPanel). Flujo real: emitir → editar en Word → firmar → subir el escaneado o el
  `.docx` al mismo tipo restringido; la versión emitida queda como evidencia de lo que generó el sistema.
  Todos los nombres de archivo llevan sufijo `-HHmmss`: dos subidas del mismo trabajador el mismo día
  ya no se pisan (bug latente que existía desde la mig 002).
- **Degradación (D-I)**: si la mig 110 no corrió, cada lectura cae a la consulta legacy por errno 1054
  (`getByTrabajador`, `getFilePath`, `marcarDescargado`, `zip.service`, tipos del sistema, empresas sin
  representante). Emitir responde 409 `MIGRACION_PENDIENTE` en vez de un 500.
- **UI**: `components/documents/` — `EmitirKitModal` (casillas por documento, fecha, días de plazo,
  implementos de EPP, duración de la charla), `EmitirAmonestacionModal` (sucesor de `ConstanciaModal`),
  `DocumentosGeneradosList` (en la ficha rápida, con estado y Descargar/Imprimir gateados) y la lógica
  pura de `documentosLaborales.ts` (+ test). `utils/descargarArchivo.ts` centraliza la descarga: lee el
  403 que viene como Blob y lo muestra con el nombre del permiso que falta (antes el GET fallaba mudo).
  **Imprimir sin nada del navegador (2026-12-02, Marcos probando la carta de aviso: «no puede aparecer en un
  documento de estos»):** `utils/printHtml.ts` agrega al imprimir las 10 cajas del margen de la hoja vacías
  (`@page { @top-left { content: "" } … }`), y así Chrome/Edge no ponen la fecha y hora, el título, el link de Bóveda
  ni el n° de página. Los márgenes del documento no cambian y el Word descargado sale igual. Otro navegador lo
  ignora: ahí se quita a mano («Más ajustes» → «Encabezados y pies de página»).
  La lista de "Documentos Subidos" filtra `origen === 'subido'` y la completitud cuenta **tipos
  obligatorios distintos** (`contarObligatorios`), así el kit generado no la infla.

## Finiquito y contrato al aprobar (plan Gestiones B5 — 2026-09-14, sin migración)

Requerimientos 3 y 6 de RRHH. Reusa las migraciones 110 (tipo `FINIQUITO`, restringido), 111 y 112
(`trabajador_desvinculaciones.finiquito_documento_id`). El **contrato** ya se emite dentro del kit de
ingreso (B2); B5 agrega el CTA tras aprobar (ver § Solicitudes → Después de aprobar) y el **finiquito**.

- **Plantilla** `backend/src/plantillas/documentos/finiquito.plantilla.js` (`FINIQUITO` v1.0, "Finiquito de
  Trabajador"), portada del molde en papel de LOLS/MAUA: comparecencia, cláusulas PRIMERO a CUARTO, cuadro
  de haberes con **total en cifras y en letras**, cierre en **dos** ejemplares, declaración jurada **Ley
  21.389** (retención judicial) y firmas empleador / trabajador (sin huella ni "recibí copia"). Texto legal =
  DATO reemplazable. Registrada en `EMITIBLES` (nunca en `KIT_INGRESO`).
- **Nunca a un practicante** (409 `ES_PRACTICANTE`; ver § Practicantes: «Fin de práctica»).
- **Solo a desvinculados con baja vigente**: es el ÚNICO documento que exige `activo = 0`
  (`emitir()` ramifica el guard: activo → 409 `TRABAJADOR_ACTIVO`; el kit y la amonestación siguen
  rechazando al desvinculado). `ctx.desvinculacion` sale de `desvinculacionService.desvinculacionAbierta`
  = la fila con `reactivado_en IS NULL` (**no** `ultimaDesvinculacion`, que devuelve también bajas ya
  cerradas por una reactivación). Sin fila abierta → 409 `DATOS_FALTANTES` "baja vigente registrada en el
  historial" (no manda a Desvincular: respondería `YA_DESVINCULADO`). Mig 112 pendiente (1146/1054) → 409
  `MIGRACION_PENDIENTE` "Avisa a TI", distinguido a propósito del caso anterior (`estricta: true`).
- **RRHH digita los montos; el sistema NO calcula** (v1, decisión §2b del plan): `haberes[]` (1..10 líneas
  `{concepto, monto}`, CLP entero ≥ 0), `descuentos[]` opcional (≤ 10), total = haberes − descuentos
  (409 si negativo **o si la suma de haberes es 0**: el estado inicial del modal no es un finiquito); el
  total se imprime con `fmtCLP` y `montoEnLetras` **una sola vez** (el molde traía "Son:( pesos)" y habría
  impreso "pesos pesos"). Los montos se aceptan solo como número o string de dígitos (`Number(true)` y
  `Number('')` colarían 1 y 0). Ni indemnizaciones ni feriado proporcional: se agregan como líneas a mano.
  `fecha_finiquito` (default hoy) debe ser ≥ fecha de la baja — se valida el valor **efectivo** que imprime
  `build()`, default incluido, y el calendario real (no basta la forma AAAA-MM-DD); `lugar_firma` default
  "Santiago".
- **La causal impresa siempre tiene artículo**: se imprime `articulo_texto` del catálogo ("Artículo 159, N°
  4 del Código del Trabajo"). Si la baja se registró con una causal **operativa LOLS o LEGADO** (sin
  artículo), quien emite elige la causal legal en el modal (`causal_codigo`, solo del catálogo y con
  artículo). Si la baja **ya tiene** causal legal, manda ella: un `causal_codigo` distinto responde 409
  ("causal coherente con la baja") — el backend lo exige, no solo la UI. La registrada **no se pisa** nunca:
  `metadata.desvinculacion` guarda `causal_registrada` y `causal_impresa`. El `detalle` interno de la
  baja no se imprime ni entra en metadata.
- **Enlace con la baja**: tras persistir, `vincularFiniquito(desvinculacion_id, documento_id)` estampa
  `finiquito_documento_id` con `WHERE id = ? AND reactivado_en IS NULL` (si otro usuario reactivó al
  trabajador entre la lectura y el UPDATE, la fila ya cerrada no recibe el enlace). El **último** emitido es
  el vigente; una reemisión reemplaza el enlace y el documento anterior sigue en la ficha. Si el enlace falla
  (fila cerrada/borrada, 1146, error de BD) el documento **ya existe**: se registra un `warn` y la respuesta
  trae `enlazado: false` — un 500 acá haría reemitir un finiquito que sí quedó guardado. **La UI lo muestra**
  (`avisoEnlaceFiniquito`: caja ámbar + toast de advertencia en el modal y en el éxito de Desvincular) porque
  sin enlace la ficha seguiría ofreciendo "Finiquito" en vez de "Reemitir" y RRHH emitiría otro. Con el
  enlace, `DELETE /:id/depurar` responde 409 `TIENE_FINIQUITO`.
- **API**: el mismo `POST /documentos-laborales/emitir/:tid` [`documentos.laborales.emitir`] con
  `{ codigo: 'FINIQUITO', fecha_finiquito?, lugar_firma?, haberes, descuentos?, causal_codigo? }`
  (`validateBody` con `itemRules` por línea). Respuesta 201 `{ documento_id, nombre_archivo, tipo_codigo,
  estado, desvinculacion_id, enlazado }`. Descarga/impresión por las rutas gateadas de B2; `metadata` lleva
  montos → nunca sale por `documentos.ver`. Log manual `documento_emitido` **sin montos**.
- **UI**: `components/documents/EmitirFiniquitoModal.tsx` (baja de la ficha o del resultado de desvincular;
  si no la tiene la pide a `GET /trabajadores/:id/resumen`; líneas con `CurrencyInput`; total en vivo;
  selector de causal legal solo cuando la registrada no tiene artículo; aviso si ya había finiquito
  emitido; bloqueado si el trabajador está activo o no tiene baja). Se abre desde el éxito de
  `DesvincularModal` y desde `DocumentosGeneradosList` (botón **Finiquito** / **Reemitir finiquito**,
  visible solo con el trabajador desvinculado — condición inversa a Emitir kit / Amonestación). Cuando el
  modal debe leer la baja del resumen (`trabajadores.ver`) y recibe 403, lo dice (no "sin baja"). Lógica
  pura en `documentosLaborales.ts` (`conceptoDiasTrabajados`, `lineasValidas`, `totalFiniquito`,
  `validarFiniquito`, `buildFiniquitoPayload`, `workerDesdeSolicitud`, `avisoEnlaceFiniquito`) y
  `desvinculacionSchema.ts` (`bajaDesdeResultado`) + tests.
- **Modales anidados** (kit dentro de la revisión de solicitud; finiquito dentro de desvincular): `ui/Modal`
  lleva una pila de modales abiertos y **Escape cierra solo el de más arriba** — antes cada modal escuchaba
  `keydown` y una sola tecla cerraba los dos (y desmontaba la pantalla de éxito del padre).
- **Pendiente (§10.3 del plan)**: el feriado proporcional ya lo sugiere Bóveda (§ Saldo de vacaciones, mig 164);
  las indemnizaciones siguen siendo un bloque aparte con vigencia histórica de sueldos.

## Carta de aviso de término (mig 160 — 2026-11-26)

Marcos 2026-11-26, tras ver ejemplos: «necesidades de la empresa, vencimiento de plazo y no concurrencia a sus labores,
esas tres cartas… y que solo Matías pueda imprimir»; sin «Recibí copia» ni «c.c.» al pie («me dice Matías que no es
necesario»).
- **Plantilla `CARTA_AVISO`** (`plantillas/documentos/cartaAviso.plantilla.js`, tipo del sistema restringido): lugar y
  fecha, Señor(a) con RUT y domicilio, «REF.: Aviso de término de contrato de trabajo», causal con su artículo, hechos,
  cotizaciones pagadas hasta el mes anterior (con los comprobantes adjuntos) y firma de la empresa (p.p. el
  representante legal). Logo de la empresa del trabajador (LOLS o MAUA). Textos = dato reemplazable.
- **Solo tres causales** (`CAUSALES_CARTA`): necesidades de la empresa (161 N° 1), vencimiento del plazo (159 N° 4) y no
  concurrencia (160 N° 3, en la carta: «No concurrencia del trabajador a sus labores sin causa justificada»). Con el
  trabajador desvinculado, otra causal legal en la baja → 409 (la carta no puede decir otra cosa que la baja); baja
  operativa LOLS (sin artículo) → se elige una de las tres; la registrada no cambia.
- **Trabajador desvinculado: sale de la baja vigente**, como el finiquito (`DE_LA_BAJA`): fecha de término = la de la
  baja (una `fecha_termino` que llegue se ignora). Botón «Carta de aviso» en la pantalla de éxito de «Desvincular» y en
  la ficha (documentos laborales).
- **Trabajador ACTIVO (2026-12-02, Marcos por pedido de Matías: «que la carta se pueda ver aunque el trabajador no esté
  desvinculado»):** el aviso antes de desvincular. Botón «Carta de aviso» en la ficha también con el trabajador activo.
  Sin baja (no se lee ninguna, tampoco una de un período anterior ya cerrada): quien emite **elige la causal** (una de
  las tres) y **escribe la fecha de término** (`fecha_termino`, obligatoria; el modal propone la de término de contrato
  de la ficha y nunca «hoy»). Faltas para la no concurrencia: los últimos 60 días. **Emitir la carta NO desvincula**:
  eso sigue en Gestiones → Desvincular. Metadata: `desvinculacion: null`, `carta.trabajador_activo: true`. El
  finiquito sigue exigiendo al trabajador desvinculado.
- **Fecha de término y fecha de ingreso (2026-12-01, plantilla v1.1):** «comunicamos a usted que, con fecha {término},
  la empresa … ha decidido poner término al contrato de trabajo que nos vincula desde el {ingreso}, invocando como
  causal la establecida en el …». Antes decía «el contrato que lo vincula con la empresa a contar del día {término}» y
  se leía como si hubiera entrado a trabajar ese día (Matías tuvo que corregir a mano la carta de Pablo Olivos).
  Ingreso = el mismo del finiquito: el del período que cierra la baja (`fecha_ingreso_periodo`, recontratados) o el de
  la ficha; sin ninguno, la carta no se emite y pide la fecha de ingreso.
- **Según la causal**: no concurrencia → días de falta (estado F) de Asistencia de los 60 días antes de la baja
  (`GET /documentos-laborales/carta-aviso/inasistencias/:tid`), marcados de partida; se quitan o agregan a mano.
  Necesidades de la empresa → solo los hechos (obligatorios). **Sin montos ni aviso previo** (Marcos 2026-11-26: «lo
  referido a dinero… sacarlo, solo texto explicando la causal de despido»): lo que se paga va en el finiquito.
  Vencimiento del plazo → nada más.
- **Permiso propio `documentos.cartas_aviso`** («Cartas de aviso de término», marca delicado en Roles): emitir,
  descargar e imprimir la carta. El de documentos laborales NO alcanza (ni por `/documentos-laborales/:id/*` ni por
  `/documentos/download/:id`); al revés, el de cartas no abre otros documentos. La mig 160 se lo da a **Matías** por
  correo (permiso personal) y le cierra la sesión; el Super Administrador lo tiene por ser rol 1. Los demás ven la carta
  en la lista de la ficha, pero con Imprimir/Descargar apagados.

## Cadena de custodia de documentos físicos (plan Gestiones B6, mig 114 — 2026-09-14)


### Cómo se llama cada cosa en pantalla (2026-09-16)

El tablero se lee como un **mapa de ubicación**: contesta dónde están los papeles y quién los tiene, no en
qué paso del trámite van. Los valores de base de datos **no cambian**; esta tabla es la capa de texto, y es
la fuente única: si aparece un rótulo nuevo, va acá.

| Valor en BD | En pantalla (corto / largo) |
|---|---|
| `documentos_lotes.estado = 'pendiente_retiro'` | «En oficina» / «En oficina, listos para retiro» |
| `= 'en_terreno'` | «En terreno» |
| `= 'cerrado'` | «Firmados» / «Firmados en oficina» |
| `items.estado = 'pendiente'` | «Esperando retiro» |
| `= 'retirado'` | «En terreno» |
| `= 'devuelto_sin_firma'` | «Volvió sin firma» |
| `= 'no_entregado'` | «Quedó en oficina» |

**El carril «Firmados en oficina» no significa "todo salió bien".** La migración lo define como *nada queda
en terreno*, y ahí caen también el lote que volvió entero sin firmas y el que el portador nunca retiró
(`no_entregado`: nunca salió de la oficina). Se resolvió sin aguar el título: la **tarjeta** de esos lotes
lleva un chip ámbar —«Volvió sin firmas» o «Nadie lo retiró»— calculado por `desenlaceLote()`
(`components/documentos-fisicos/documentosFisicos.ts`, con test). Si alguna vez se renombra el carril,
ese helper es el que hay que revisar.

**Cabecera ≠ primer carril**: en la cabecera los documentos están impresos y **sin asignar** (no son de
nadie); en el primer carril ya tienen **portador asignado** y esperan que pase a buscarlos. Los textos
usan «sin asignar» vs «esperando retiro» justamente para no pisarse.

**Palabras que se conservan**: «lote» (como folio: *Lote #41*), «portador» (en permisos y código; en
pantalla se prefiere el nombre propio o «quién retira») y «retiro». **Salieron de la UI**: «armado»,
«recepción» (el botón dice «Registrar lo que volvió») y «doble llave» (queda en los comentarios).

Requerimiento 9 de RRHH, **rediseñado con el dueño tras el QA de B5**. El flujo real no es "entregar un
documento al trabajador" sino una cadena de custodia con dos traspasos, ambos en la oficina central:
RRHH (Matías) imprime → el **portador** autorizado (Jhoan Vásquez / Héctor Gómez) retira → el trabajador
firma en la obra (papel) → el portador devuelve los firmados → RRHH recibe.

- **Decisiones del dueño (2026-09-14)**: (1) RRHH declara en Bóveda qué entrega → el portador **confirma en
  Bóveda** que lo recibió → al volver firmados RRHH **confirma la recepción**; (2) "listo para retirar" =
  documento ya **descargado/impreso** (`estado = descargado`), sin paso "impreso" aparte; (3) entran **todos
  los generados** por Bóveda; (4) constancia = **solo el registro** (sin firma digital ni acta); (5) la copia
  firmada se **marca** recibida, no se sube; (6) **doble llave estricta**: RRHH no puede confirmar el retiro
  por el portador (si se le olvida, el lote queda pendiente y B7 lo persigue); (7) sin guía de retiro en Word.
- **El LOTE es la unidad** (`documentos_lotes` + `documentos_lotes_items`): RRHH no registra documento por
  documento. Un lote = lo que imprimió hoy para un portador. Estados del lote: `pendiente_retiro` →
  `en_terreno` (el portador confirmó) → `cerrado` (nada queda en terreno). Ítem: `pendiente` → `retirado` →
  `firmado` | `devuelto_sin_firma`; `no_entregado` si el portador lo desmarcó al confirmar. Los dos últimos
  liberan el documento (`lote_id = NULL`, vuelve a `descargado`) para llevarlo de nuevo. Un documento está
  en **un solo lote abierto** a la vez (`documentos.lote_id`; FOR UPDATE al crear → 409
  `DOCUMENTO_NO_DISPONIBLE` con la lista si otro RRHH se adelantó).
- **Permisos**: `documentos.entrega.registrar` (RRHH: `GET /portadores`, `GET /disponibles`, `POST /`,
  `PUT /:id/recepcion`, `DELETE /:id` anular solo `pendiente_retiro`) y **`documentos.entrega.portar`**
  (portador: `GET /` y `GET /:id` **solo sus lotes**, `PUT /:id/confirmar-retiro` solo si el lote es suyo →
  403 `LOTE_AJENO`). Ambos se CREAN en la mig 114 (catálogo + rol 1 + bump); el dueño asigna: registrar a
  RRHH en Roles; portar por **override de usuario** a Jhoan y Héctor (Config → Usuarios), como Héctor con
  aprobar. `GET /portadores` calcula el permiso efectivo en SQL (rol o grant, sin deny; rol 1 siempre).
- **API** `/api/documentos-lotes` (`safeRoute`; segmentos literales antes de `/:id`). `POST /`
  `{portador_id, documento_ids[], observacion?}` → 201 `{lote_id, portador_id, portador_nombre, n}`; 400
  `PORTADOR_INVALIDO` (inactivo o sin portar). `PUT /:id/confirmar-retiro {documento_ids}` = los que SÍ
  recibió (vacío = ninguno → lote cerrado). `PUT /:id/recepcion {firmados[], sin_firma[]}` parcial: el lote se
  cierra cuando no queda ningún ítem `retirado`; 409 `LOTE_NO_EN_TERRENO` si el portador aún no confirmó.
  `GET /pendientes/count` → `{por_confirmar, en_terreno, alcance: 'todos'|'propios'}` (badge + Bandeja).
  `GET /documentos-laborales/trabajador/:id` agrega `lote_id, lote_estado, lote_retirado_en, portador_nombre,
  fecha_firmado` (consulta aparte condicionada a `hasCols('documentos','lote_id')` para no tocar el fallback
  de la mig 110).
- **Degradación (D-I)**: sin la mig 114 las lecturas devuelven vacío/ceros y las escrituras 409
  `MIGRACION_PENDIENTE`. Logs manuales `lote_creado` / `lote_retirado` / `lote_recepcion` / `lote_anulado`
  con **conteos** (nunca nombres ni RUT de trabajadores); el logger global excluye `/api/documentos-lotes`.
  Depurar un trabajador borra sus ítems (CASCADE); el lote queda como histórico.
- **UI**: Gestiones → pestaña **Documentos físicos** (`?tab=fisicos`; el portador sin `trabajadores.ver` cae
  ahí directo; Gestiones es visible para él en el menú). `DocumentosFisicosPanel` (rediseño 2026-09-15:
  **tablero de custodia** con tres carriles en el orden del flujo —Por confirmar → En terreno → Cerrados—;
  tarjeta = portador, N docs, resumen, qué pasó y hace cuánto (en terreno: «N días en terreno» desde el
  retiro confirmado, azul; ámbar/rojo si pasó el umbral de aviso/crítico de B7 — jefatura 2026-10-21), y la acción que le toca a quien mira
  («Confirmar retiro» portador / «Registrar recepción» RRHH); RRHH ve arriba cuántos documentos impresos
  esperan lote; móvil = un carril a la vez (propuesta A del lienzo, dueño 2026-10-21: cabecera en una franja «N impresos sin lote · recargar · + Lote», sin el título repetido del carril, la sección «‹ Documentos físicos» en el centro del encabezado y sin selector de obra, que esta vista no usa); `agruparLotesPorEstado`/`lineaTiempoLote` con test) · `NuevoLoteModal` (documentos impresos agrupados **obra → trabajador**
  con casilla por trabajador —un kit de 6 = 1 clic—, buscador, filtro por obra, portador recordado en
  `localStorage`) · `LoteDetalleModal` (portador + por confirmar: casillas pre-marcadas y **"Recibí estos
  documentos"**, pensado para el celular; RRHH + en terreno: por documento Firmado / Sin firma / Sigue en
  terreno con todo pre-marcado como firmado; RRHH + por confirmar: anular). **Ningún texto del apartado se corta
  con «…»** (dueño 2026-10-21): tarjetas de lote, cabecera, alertas, Nuevo lote, detalle, títulos de modal,
  custodia en la ficha y tarjetas del Inicio parten línea —dos «Recepción…» no se distinguen—; en el
  teléfono el estado y su fecha bajan a la línea siguiente. Badge ámbar en el botón y grupo
  "Documentos físicos" en la Bandeja del Día (`useLotesPendientes`, store de módulo). La ficha del trabajador
  muestra "En terreno · con Jhoan desde …" y "Firmado …" en la lista de generados (`statusConfig` gana
  `en_terreno` y `firmado`). Lógica pura en `documentos-fisicos/documentosFisicos.ts` (+ test).
- **Tenencia en terreno: máximo 4 DÍAS HÁBILES** (jefatura 2026-10-21), contados **desde la hora exacta en
  que el portador confirma el retiro** (dueño 2026-10-21; antes el día del retiro contaba entero como día 1 y
  se perdía la tarde). Cada día termina al cumplirse un día hábil a esa misma hora y el plazo vence al
  cuarto: aceptado el mié 21 a las 16:26 → día 1 hasta el jue 22 16:26, día 2 hasta el vie 23, día 3 hasta
  el lun 26 (el fin de semana queda dentro del día que lo cruza), día 4 hasta el **mar 27 16:26**; desde ahí
  está atrasado. Sábados, domingos y feriados (tabla `feriados`) no cuentan; aceptado en día no hábil, el
  reloj parte el primer hábil siguiente a las 00:00 y entonces cada día hábil cuenta entero (vence al final
  del cuarto, sin hora). La hora sale de `retirado_en` (`retirado_hora`, `DATE_FORMAT … '%H:%i'`) y «ahora»
  de `ahoraChile()` (`utils/fechaChile.js`). Cálculo puro en `backend/src/utils/tenenciaTerreno.js`
  (`MAX_DIAS_HABILES_TERRENO = 4`); `listar`/`obtener` devuelven
  `tenencia {dia, max, vence_el, vence_hora, atrasado, dias_atraso}` en los lotes en terreno. La tarjeta lo
  muestra como barra de 4 tramos («Día 1 de 4 · Vence el mar 27, 16:26»): verde, ámbar el último día
  («Último día: vence el mar 27, 16:26»), rojo atrasado.
  **Ventana al iniciar sesión** (`AlertaAtrasosAlEntrar`, `GET /documentos-lotes/atrasados`): en CADA inicio
  de sesión mientras haya lotes atrasados —RRHH ve todos con su portador; el portador, solo los suyos—, con
  los documentos aún en terreno. La marca `sgdl_recien_ingreso` (sessionStorage, la pone `login`) evita que
  se repita al recargar. **Las alertas B7 se alinearon (2026-10-21)**: todo lo EN TERRENO —el lote
  (LOTE_EN_TERRENO) y sus documentos— alerta por esta tenencia (aviso el día 4, crítico desde el 5; `dias`
  = día hábil), ignorando los umbrales por tipo y los días de LOTE_EN_TERRENO (su interruptor `activo` sí
  vale; Configuración la muestra como regla fija). Las otras etapas siguen en días corridos con sus umbrales.
- **Velocidad neta**: RRHH 2 acciones por viaje (crear lote / registrar recepción), portador 1 tap, el
  trabajador no toca nada. Los umbrales de alerta viven en B7 (sección siguiente).

## Alertas de documentos sin firmar (plan Gestiones B7, mig 115 — 2026-09-15)

Requerimiento 11 de RRHH: ver en el Inicio lo que lleva demasiado tiempo sin cerrar el ciclo de firma, con
umbrales que RRHH ajusta sin tocar código. **Solo in-app** (Bandeja del Día + Gestiones → Documentos
físicos); sin correo en v1 (un cron de email sería un follow-up con el patrón de avisos diarios, mig 084).

- **Umbrales por categoría** (`documentos_alertas_config`, seed en la mig 115): `categoria` =
  `tipos_documento.codigo` para los documentos (CONTRATO 3/10, ODI/DAS/PTS/EPP/RI 3/10, FINIQUITO 3/7,
  AMONESTACION 3/10, SOLICITUD_INGRESO 5/15 **desactivada** porque no se firma en obra) más dos de lote:
  `LOTE_SIN_CONFIRMAR` 1/3 y `LOTE_EN_TERRENO` 7/14. `dias_aviso` = ámbar, `dias_critico` = rojo, con
  **crítico ≥ aviso** (regla cruzada en `beforeUpdate`: 400 `UMBRALES_INVERTIDOS`). Categorías fijas: la UI
  solo edita etiqueta, días y activo (Configuración → Sistema & Correo → **Alertas de Documentos**, permiso
  `sistema.alertas_documentos.gestionar`, creado en la mig 115 y asignado a mano).
- **Qué cuenta**: documentos `origen = 'generado'`, activos, en estado `generado` (sin imprimir),
  `descargado` (impreso: por retirar, o *por confirmar* si ya está en un lote pendiente) o `en_terreno`;
  `firmado` sale del radar. Los días se cuentan desde **`fecha_generacion`** — nunca desde la descarga:
  volver a imprimir no silencia el aviso (D-D de la mig 110). Trabajadores de prueba (`es_prueba = 1`) no
  alertan. Los lotes cuentan desde `creado_en` (sin confirmar) o `retirado_en` (en terreno).
- **API** `GET /api/documentos-alertas/pendientes` [`documentos.entrega.registrar`, `cacheControl(60)`] →
  `{ total, criticos, por_tipo[], por_etapa{sin_imprimir, por_retirar, por_confirmar, en_terreno}, lotes{sin_confirmar,
  en_terreno}{total, criticos, items[]}, items[] }`; `GET/PUT /api/documentos-alertas/config[/:id]`
  [`sistema.alertas_documentos.gestionar`] (CRUD genérico acotado a listar/editar). Degradación: sin la mig
  115/114/110 la respuesta es la estructura vacía (200), nunca 500.
- **UI**: Bandeja del Día, grupo **Documentos físicos**: para RRHH una fila por tipo ("3 contratos de trabajo
  sin firmar · 2 críticos"), tope de 4 tipos + "+N tipos más", y una fila por categoría de lote; crítico =
  rojo. El portador (sin `registrar`) sigue viendo el contador simple de sus lotes por confirmar. Estas
  filas **cuentan** en el encabezado de la Bandeja ("N pendientes · M críticas") y en el "Bandeja
  vacía" (fix 2026-10-16: antes se pintaban sin contarse y quien solo tenía lotes pendientes veía la
  bandeja vacía). Los grupos externos se declaran una vez en `BandejaDelDia` (`externos`) y de ahí
  salen conteo (`bandejaConteo.ts`, con test) y render. **Desde 2026-10-20 RRHH las ve en la tarjeta
  «Gestiones» del Inicio** (`DocumentosInicio`): cifra de documentos fuera de plazo, píldora de críticos,
  etapas donde se atascan y «dónde están ahora» (impresos sin lote vía `GET /documentos-lotes/disponibles`,
  lotes en oficina y en terreno vía `useLotesPendientes`); su «Ver más» abre el detalle de Gestiones con el
  **flujo por etapa** (`FlujoDocumentos`, `GET /documentos-lotes/flujo` [registrar], dueño 2026-10-21) y
  «Otros pendientes». **El portador** (portar sin registrar) ve primero «Tus documentos»
  (`GET /documentos-lotes/mios` [portar]: sus lotes en oficina y en sus manos con documentos y tenencia,
  y cuántos devolvió esta semana). El «Actualizar» del
  encabezado del Inicio también la refresca. El portador sigue viendo sus lotes como pendiente. En la
  pestaña Documentos físicos, la franja **"Documentos sin firmar fuera de plazo"** (`AlertasDocumentosStrip`)
  resume por etapa y, desplegada, lista trabajador · tipo · días · portador y los lotes atascados (con
  "Abrir"). Store de módulo `useDocumentosAlertas` (gate `registrar`); lógica pura en
  `documentos-fisicos/documentosAlertas.ts` (+ test).
- **Cartel del supervisor en el Inicio — QUITADO 2026-10-21** (el dueño: lo reemplazan la ventana al iniciar
  sesión y la tarjeta «Tus documentos»; el endpoint `GET /documentos-alertas/mios` queda). Historia:
  (pedido de Matías, RRHH, 2026-10-19; contexto: el gerente no
  supo de un contrato que llevaba 15 días sin volver porque las alertas solo las veía RRHH). Quien tiene
  `documentos.entrega.portar` ve arriba del Inicio un cartel grande (`AvisoAtrasosPortador`) con **lo
  suyo**: los documentos de sus lotes abiertos que ya pasaron el aviso de su tipo (mismos umbrales y
  misma cuenta desde `fecha_generacion`), y sus lotes sin retirar o en terreno pasados del aviso del
  lote. Rojo si hay algo crítico, ámbar si solo aviso; lista los 5 más atrasados (tipo, trabajador,
  obra, días) y lleva a Gestiones → Documentos físicos. **No se cierra**: se va cuando RRHH registra lo
  que volvió firmado. API `GET /api/documentos-alertas/mios` [`documentos.entrega.portar`, `cacheControl(60)`]
  → `{ documentos{total, criticos, items[]}, lotes{sin_retirar[], en_terreno[]}, por_devolver }`;
  degradación 1146/1054 → vacío. Lo **impreso sin lote** (sin portador) no le aparece a ningún
  supervisor: es de RRHH (franja de Documentos físicos).

## Empresas: representante legal (mig 110)

`empresas.representante_nombre` y `representante_rut` se editan en Configuración → Empresas y se
imprimen en el contrato y el finiquito (en el finiquito, en la declaración jurada de la Ley 21.389). Sin
ellos, emitir un contrato o un finiquito responde 409 con el dato que falta.
En v1 solo LOLS y MAUA emiten (decisión del dueño 2026-09-11).
