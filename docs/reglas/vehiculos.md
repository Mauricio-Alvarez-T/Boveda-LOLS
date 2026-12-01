# Reglas — Vehículos

## Entidades por vehículo (migs 069-074)

- **Seguros** (`vehiculos_seguros`): tipo, compañía, póliza, monto, `fecha_inicio` →
  `fecha_vencimiento`.
- **Revisiones técnicas** (`vehiculos_revisiones`): tipo, resultado (aprobado/rechazado/otro),
  planta, `fecha` → `fecha_vencimiento`; `direccion` (mig 071) y `periodicidad` (mig 072).
- **Mantenciones** (`vehiculos_mantenciones`): tipo, taller, costo, km_al_realizar,
  `fecha_proxima` opcional.
- **Permisos de circulación** (`vehiculos_permisos_circulacion`, mig 074): emisión/vencimiento.
- **Documentos** (`vehiculo_documentos`, mig 077 + **100**): archivo (PDF/imagen) por categoría
  (permiso de circulación, seguro contra terceros, primera inscripción, póliza) + `fecha`,
  `fecha_vencimiento` y `observaciones`. ⚠️ Los tres son **OPCIONALES**: lo único obligatorio es el
  archivo — hay documentos que no vencen (el padrón) y los ya cargados no tienen esos datos. **No
  llevan alerta por email** (no existen `dias_alerta`/`email_alerta` en la tabla): su aviso es el
  contador in-app. **Al editar** (2026-10-21) se corrigen esos datos y se ve el **archivo actual** con
  Ver / Cambiar: elegir otro lo SOBRESCRIBE al guardar (`PUT /vehiculos/:id/documentos/:docId/archivo`,
  multipart, `vehiculos.editar`). El archivo anterior queda en disco (nada se borra en duro); el documento
  apunta al nuevo.
- **Un registro vigente por tipo** (Marcos 2026-10-21: «si ya está vencido no nos sirve, que se
  sobrescriba»): cada vehículo tiene UN documento por categoría, UNA revisión por tipo (técnica / gases) y
  UNA mantención por tipo. Crear uno nuevo da de baja (`activo = 0`) a los anteriores del mismo tipo
  (`_reemplazarAnteriores`, después del INSERT: si el alta falla, el anterior sigue). Antes el permiso del año
  pasado seguía en la ficha y en el contador como «vencido» aunque ya estuviera el nuevo. El formulario avisa
  «Este vehículo ya tiene … el nuevo lo reemplaza». **«Renovar»** aparece en lo vencido o por vencer
  (≤ 30 días): abre el mismo registro con las fechas en blanco y pide el archivo nuevo (en documentos es
  obligatorio; en revisiones/mantenciones, el certificado es opcional) — sobrescribe, no crea otro.
- **Adjunto en revisiones y mantenciones** (mig 102): `nombre_archivo` + `ruta_archivo` en
  `vehiculo_revisiones` y `vehiculo_mantenciones` — el certificado de la revisión o la boleta del
  taller quedan pegados al registro, no sueltos como documento aparte. **Opcional**. Se sube en una
  segunda llamada (`POST /vehiculos/:id/(revisiones|mantenciones)/:regId/archivo`, multipart) después
  de guardar el registro como JSON, para no convertir esos endpoints en form-data. La descarga va por
  `GET .../archivo` autenticado; **`ruta_archivo` nunca sale en el JSON** (helper `sinRuta`), igual
  que en documentos. Al editar o renovar el registro se ve el adjunto actual: «Cambiar» sube otro (el mismo
  `POST`, que sobrescribe; vale `vehiculos.crear` o `vehiculos.editar`).
- Las **imágenes se comprimen en el navegador** antes de subir (`utils/compressImage`, objetivo
  ≤ 500 KB) en TODOS los adjuntos del módulo — documentos, revisiones y mantenciones. Los PDF suben
  tal cual. Tope duro de 10 MB en multer.
- Validación de campos obligatorios en formularios de Permiso y Mantención.

## Estados de vencimiento (UI)

Lógica en `frontend/src/utils/vencimientos.ts` (pura y testeada), chip en
`components/vehiculos/EstadoVencimiento.tsx`:
- **Venció hace Nd** (rojo/destructive): `dias_restantes < 0`.
- **Vence hoy / Vence en Nd** (ámbar): `0 … 30` — **hoy cuenta como POR VENCER**, no como vencido.
- **Vigente** (verde): > 30 días. Sin fecha → no se pinta chip.
- ⚠️ Las fechas se parsean a mano (`parseFechaLocal`): `new Date('2026-08-24')` es medianoche **UTC**
  y en Chile cae el día anterior, corriendo todos los avisos un día.

## Leasing (migs 095 + 103)

- **Ver sin editar (2026-10-21, pedido de Daphne)**: el sello «Leasing ›» de la fila es un botón que abre
  `LeasingDetalle` (estado, inicio, término, traspaso si terminó, aviso 30 días) en modo lectura, con
  `vehiculos.ver`. «Editar leasing» abre el formulario del vehículo y solo aparece con `vehiculos.editar`.
  El clic en el sello no selecciona la fila (`stopPropagation`).

- `es_leasing` + **fechas de contrato** `leasing_fecha_inicio` / `leasing_fecha_termino` (mig 103).
- **La sección de CUOTAS se retiró del formulario** (jefatura 2026-08-27, 2ª vuelta; antes ya se había
  quitado el toggle "Pagada"). La tabla `vehiculo_leasing_cuotas` conserva los datos históricos sin
  UI; el form ya NO envía `cuotas` (el backend solo las toca si vienen en el payload).
- **Término de leasing** (mig 104): checkbox `leasing_terminado` + campo `leasing_traspaso_a`
  ("Traspaso a:", visible solo con el check marcado). Un leasing terminado **deja de avisar** en el
  contador de vencimientos — ya fue gestionado. El traspaso solo persiste si terminado=1.
- El checkbox de seguro se llama **"Alerta de renovación de seguro"** (misma columna
  `avisar_alerta_seguro` de mig 103).
- **El fin del leasing entra al contador de vencimientos** (30 días antes, mismo umbral que todo):
  categoría `leasing`, subtipo `fin_leasing`, etiqueta "Fin de leasing". Pre-migración la consulta
  degrada a vacío (catch ER_BAD_FIELD_ERROR).
- `avisar_leasing_30d` (mig 106, default 1): checkbox **"Avisar 30 días antes"** dentro del bloque
  de leasing, pegado a las fechas. En 0, el término de ESE leasing no cuenta en el aviso. Cierra la
  asimetría: era la única fuente con fecha sin interruptor propio, y silenciarla obligaba a marcar
  "Término de leasing" — que significa otra cosa (contrato finalizado) y arrastra el traspaso.
  **`leasing_terminado` y `avisar_leasing_30d` son independientes**: el primero dice que el contrato
  ya acabó, el segundo si se quiere el recordatorio. Ambos filtran por separado en la consulta.
  Pre-migración el filtro cae a la consulta sin él (todo avisa, comportamiento previo). Al desmarcar
  "¿Es leasing?" el flag se reenvía en 1, para que reactivar el leasing no arranque silenciado.
- `avisar_alerta_seguro` (mig 103, default 1): checkbox "Avisar alerta de seguro" en el form del
  vehículo. En 0, los seguros de ESE vehículo no cuentan en el aviso. Pre-migración el filtro cae a
  la consulta sin filtro (comportamiento previo).
- ⚠️ **Bug corregido 2026-08-27** ("el leasing no se guarda"): el modal de edición recibe la fila del
  LISTADO, que no trae cuotas (solo `getById` las trae) → el form abría vacío y al guardar PISABA
  las cuotas con `[]`. Fix: `VehiculoForm` se hidrata desde `GET /vehiculos/:id` al montar en modo
  edición. Regla: todo form de edición que maneje colecciones hijas debe hidratarse del DETALLE, no
  de la fila de la lista.
- `update()` de vehículos filtra la whitelist por columnas EXISTENTES (`existingCols`): se puede
  desplegar código de mig 103 antes de correrla sin romper el guardado.

## Contador de vencimientos en el menú (decisión usuario 2026-08-24)

- `GET /vehiculos/vencimientos?dias=30` (`vehiculos.service.getVencimientos`) junta **las 5 fuentes
  del vehículo**: documentos, revisiones, mantenciones, seguros y permisos de circulación. Devuelve
  `{ items, total, vencidos, por_vencer, dias }` ordenado por urgencia.
- ⚠️ **Las licencias de conducir NO entran** en este contador (el aviso es de los papeles del
  vehículo). Además `trabajadores.licencia_vencimiento` viene de una importación vieja y trae fechas
  `1899-11-30`: con licencias dentro, el badge marcaba **85** y el panel decía "venció hace 46.288
  días". Siguen disponibles en `getAlertas`/`getVencidas` (correo), que es donde se usaban.
- Piso `FECHA_MINIMA = '2000-01-01'` en las 5 consultas: cualquier vencimiento anterior es basura de
  importación, no un vencimiento real. Y se descartan filas con `dias_restantes` nulo — ojo que
  `Number(null)` es `0` y pasa un `isFinite`, con lo que se mostrarían como "Vence hoy".
- Cuenta **lo ya vencido + lo que vence dentro de 30 días**. Lo vencido NO sale del conteo hasta que
  se renueva: si saliera, dejaría de avisar justo cuando más importa.
- El Sidebar muestra `total` junto a "Vehículos" (rojo si `vencidos > 0`, ámbar si solo hay por
  vencer). El número es un **botón**: abre `VencimientosPanel` con el detalle, sin navegar. Menú
  colapsado → el número va sobre el ícono y no es clickeable.
- **Checkbox "Avisar 30 días antes" por registro** (mig 105, `avisar_30d` en documentos, revisiones
  y mantenciones; default 1): solo los registros marcados cuentan en el número del menú / panel /
  bandeja. Es el mismo patrón de `avisar_alerta_seguro` (nivel vehículo) llevado a nivel de registro.
  Pre-migración los filtros caen a la consulta sin filtro (todo avisa, comportamiento previo). En
  documentos el flag se escribe en un UPDATE best-effort aparte del INSERT/UPDATE base — el alta
  sigue funcionando con la migración pendiente. El bloque de email pasó a llamarse "Alerta de
  vencimiento (correo)" para distinguirlo del aviso in-app.
- **Las 6 fuentes del contador y su interruptor** (estado tras mig 106): documentos, revisiones y
  mantenciones → `avisar_30d`; seguros → `avisar_alerta_seguro`; leasing → `avisar_leasing_30d`;
  **permisos de circulación → sin interruptor** (avisan siempre; único hueco que queda).
- ⚠️ **Todos estos checkboxes controlan SOLO el aviso in-app** (número del menú, panel y bandeja del
  Inicio). **NO controlan los correos** de `scripts/alertas_vehiculos.js`, que se disparan por
  `dias_alerta` + `email_alerta` de cada registro y no consultan ninguno de estos flags. Desmarcar
  un checkbox NO silencia el correo.
- Hook `useVencimientosVehiculos`: fetch silencioso (un error deja el badge en 0, no toast), refresco
  cada 10 min, y no llama nada sin permiso `vehiculos.ver`.
- **El mismo número, desglosado en 3 niveles** (pedido 2026-08-24), todos con `VencimientosBadge` para
  que se lean como la misma cosa: menú → tarjeta de empresa → fila del vehículo. El desglose se calcula
  **en la página** agrupando `items` por `vehiculo_id` y mapeando a empresa con la lista de vehículos
  que ya tiene cargada — no hay endpoints de agregados. El badge del vehículo lleva en el tooltip QUÉ
  vence ("Revisión de gases: venció hace 16d").
- **Cuarto lugar donde aparece: la tarjeta «Vehículos» del Inicio** (Inicio H, 2026-10-16; antes era
  el primer grupo de la "Bandeja del día"): cifra grande de vencidos (o por vencer), círculo rojo si
  algo venció, ámbar si solo hay por vencer, verde si no hay nada en 30 días, y 3 filas
  "PATENTE · Revisión de gases" + "venció hace 16d" que llevan a /vehiculos (2026-10-20: el Inicio pasó a
  una tarjeta por módulo; desde el 2026-10-22 su «Ver más» abre el calendario + ficha de
  `GET /vehiculos/papeles`, § siguiente, y «Actualizar» del Inicio también refresca este número). La
  bandeja ya no los lista (sería mostrar lo mismo dos veces).
- `useVencimientosVehiculos` es un **store de módulo** (`useSyncExternalStore`), no estado por
  componente: hay 3 consumidores montados a la vez (menú, página, bandeja). Con un `useState` por hook
  eran 3 requests y 3 verdades distintas — al guardar un documento se actualizaba el contador de la
  página y el del menú quedaba viejo. Un solo intervalo de refresco para todos (refcount).
- `VehiculoDocumentos` recibe `onCambio` y la página le pasa `refetch`: al guardar o borrar un
  documento los contadores se actualizan solos, sin esperar el refresco de 10 minutos.

## Papeles por vehículo (`GET /vehiculos/papeles`, detalle del Inicio, 2026-10-22)

- `vehiculos.service.getPapeles(dias, { todos })`, con `vehiculos.ver`, ruta antes de `/:id`. Alimenta el
  detalle «Calendario + ficha» del Inicio (`DetalleVehiculos`; lógica en `fichasVehiculosInicio.ts`, con
  test). **Va aparte de `getVencimientos` a propósito**: el número del menú (y la tarjeta y la franja del
  Inicio) no cambia. `?dias=` es la ventana de «por vencer» (entero ≥ 0; otra cosa → 30); sin `?todos=1`
  solo vienen los vehículos que requieren acción, del más vencido al menos. Devuelve
  `{ dias, total_vehiculos (la flota activa entera), vehiculos }`.
- **Cinco papeles por vehículo, siempre en este orden**: permiso ← documento `permiso_circulacion` + tabla
  antigua `vehiculo_permisos`; póliza ← documento `poliza` + tabla antigua `vehiculo_seguros` (cualquier
  tipo); técnica y gases ← revisión `tecnica` / `gases`; mantención ← `fecha_proxima` de
  `vehiculo_mantenciones` (todas las del vehículo, de cualquier tipo). Estado: `vencido` (< 0),
  `por_vencer` (0 … dias, hoy incluido), `vigente`, `sin_fecha` (tiene registros, ninguno con fecha válida;
  mismo piso `FECHA_MINIMA`) o `sin_registro`. Solo registros activos de vehículos activos.
- **Manda el registro más reciente** (el vencimiento más lejano; a igual fecha el id más nuevo, y los
  documentos antes que las tablas antiguas): un duplicado viejo vencido no pinta rojo si ya está el nuevo.
  Por eso una ficha puede contar MENOS que el menú, que suma todas las filas.
- **`avisa`**: documentos, revisiones y mantenciones → `avisar_30d`; seguros antiguos →
  `avisar_alerta_seguro` del vehículo; permisos antiguos → siempre; leasing → `avisar_leasing_30d`
  (columna ausente → avisa). El semáforo pinta según la fecha real aunque no avise; `requiere_accion`,
  `vencidos`, `peor_dias` y `otros` solo cuentan lo que avisa.
- **`otros`**: lo que requiere acción y no es de los cinco —documento `seguro_terceros`, revisión
  `mecanica`, fin de leasing (`es_leasing = 1`, `leasing_terminado = 0`) y otras categorías de documento con
  fecha—, con nombre legible («Seguro a terceros», «Fin de leasing») y también el más reciente por tipo.
- Conductor: `vehiculos.conductor_id` → `conductores.nombre` y `conductores.telefono` (`conductor_telefono`,
  mig 132; § siguiente). «Avisar a {conductor}» de la ficha y el ícono de WhatsApp de cada fila de «Próximos
  60 días» abren **el chat de ese número** con el texto listo; sin teléfono (o sin conductor), WhatsApp se abre
  con el texto y la persona elige el contacto, como antes.
- Consultas en secuencia (no `Promise.all`: el hosting tiene 10 conexiones) que toleran columnas ausentes
  (`ER_BAD_FIELD_ERROR`) igual que `getVencimientos`.
- **Enlace `/vehiculos?vehiculo=<id>&papel=<clave>`** («Subir el nuevo» de la ficha): la página espera los
  vehículos y las empresas, elige la empresa del vehículo (inactiva o sin empresa → «Sin empresa»), lo abre
  y limpia la URL (`replace`). Con `papel` (`permiso`, `poliza`, `tecnica`, `gases`, `mantencion`),
  `VehiculoDocumentos` hace UNA vez, en el panel que se ve: «Renovar» sobre el más reciente de ese tipo si
  está vencido o por vencer y se puede editar, o «Agregar» con ese tipo si no hay ninguno y se puede crear.
  Sin permiso no abre nada.

## Teléfono del conductor (mig 132, 2026-10-22)

Pedido del dueño: «cuando esté en producción, que el WhatsApp le llegue a la persona que está a cargo de ese
vehículo» (= el «Conductor asignado»). Antes `conductores` solo tenía el nombre.

- **Columna** `conductores.telefono VARCHAR(20) NULL`. Es **de la persona, no del vehículo**: cambiarlo desde un
  vehículo cambia el número en todos los que maneja ese conductor.
- **Formato**: celular chileno, se guarda `+569XXXXXXXX`. Se acepta lo que la gente escribe (espacios, guiones,
  puntos, paréntesis, `+56` / `56` / `0056`, y al pegar desde Contactos o WhatsApp también las marcas invisibles
  que trae el número y los guiones tipográficos); lo que queda tiene que ser 9 dígitos que empiezan con 9. Fijos, otros
  países, letras o dígitos de más/de menos → **400** «El teléfono … debe ser un celular chileno de 9 dígitos que
  empiece con 9 (ej.: 9 1234 5678).» (`code: TELEFONO_INVALIDO`). Vacío → `NULL` (sin teléfono). Regla en
  `backend/src/utils/telefono.js` (la que manda) y la misma en `frontend/src/utils/celular.ts` (aviso en el
  formulario); con test en los dos lados.
- **Historial de actividad**: el número no se guarda en `logs_actividad` (`conductor_telefono` en `EXCLUDED_KEYS`
  y `telefono` del módulo conductores; el de trabajadores y empresas sí va).
- **Dónde se llena**:
  - **Formulario del vehículo** — «Teléfono del conductor», opcional, justo debajo de «Conductor asignado»
    (deshabilitado sin nombre). Lo usa quien tiene `vehiculos.crear` / `vehiculos.editar` **aunque no tenga
    `conductores.editar` ni Configuración** (Leonardo). Se precarga con el número que ya tiene el conductor (del
    detalle del vehículo o del catálogo); al cambiar el nombre se muestra el del nuevo conductor (o vacío).
    **El form manda `conductor_telefono` SOLO si la persona tocó el campo**: lo precargado no se reenvía, para no
    pisar el número de otro conductor ni borrar uno que el form no alcanzó a leer. Backend
    (`vehiculos.service` create/update): `conductor_telefono` ausente → no se toca; vacío → lo borra; se valida
    **antes de escribir nada** (inválido = 400 sin crear conductor ni vehículo) y va al conductor resuelto
    (`conductor_nombre` → `resolveConductorId`; si no viene el nombre, el conductor actual del vehículo). Teléfono
    con texto y sin conductor → 400 `TELEFONO_SIN_CONDUCTOR`. Un PUT con solo el teléfono es válido.
  - **Configuración → Conductores** — columna «Teléfono» y campo «Teléfono (WhatsApp)» en `ConductorForm`; CRUD
    genérico con `telefono` en `allowedFields` y `beforeCreate`/`beforeUpdate` que normalizan.
- **Quién lo ve** (dato personal): solo quien tiene **`vehiculos.ver`**. `getAll`/`getById`/`getPapeles` lo
  traen como `conductor_telefono` (rutas con `vehiculos.ver`); `ocultarCamposSinPermiso`
  (`middleware/ocultarCampos.js`) lo quita de `/api/conductores` (`telefono`) y de POST/PUT de `/api/vehiculos`
  (`conductor_telefono`) a quien no tiene ese permiso. Sin `vehiculos.ver`, Configuración → Conductores no
  muestra la columna ni el campo **y no envía `telefono`** (mandarlo vacío borraría un número que no ve).
- **Cómo se usa al avisar**: `utils/whatsappShare.ts` → `avisarPorWhatsApp(telefono, texto)`: con celular válido
  abre `https://api.whatsapp.com/send?phone=569XXXXXXXX&text=…` (en el celular abre la app, directo en el chat;
  sin `await` antes del `window.open` para no perder el toque en Safari); sin número hace lo de siempre
  (`shareViaWhatsApp`: hoja de compartir en el teléfono, WhatsApp sin número en el computador).
  `telefonoAvisar(v)` (`fichasVehiculosInicio.ts`) elige el número: el del conductor asignado si es válido.
- **Pre-migración**: las consultas se repiten sin la columna si da `ER_BAD_FIELD_ERROR` (el teléfono llega null);
  el CRUD de conductores descarta `telefono` si la columna no existe (`hasCols`) y el UPDATE desde el vehículo se
  omite: el guardado nunca da 500 por la mig 132 pendiente.
- **Staging**: el saneo (`saneoStaging.limpiarRastros`) deja `conductores.telefono` en NULL, para que «Avisar» de
  test no le escriba a una persona real. El que se cargue a mano para probar dura hasta el próximo saneo.

## Cierre de la venta (mig 165, dueño 01-dic-2026)

Vender (`POST /vehiculos/:id/vender`, mig 094) deja el vehículo fuera de la flota. Después hay trámites que se
olvidaban; cada venta en **Vehículos → Vendidos** tiene su **«Cierre de la venta»**:

- **Comprobante de venta** (PDF o foto, obligatorio para cerrar): se puede subir al vender (opcional en el formulario)
  o después desde la tarjeta. «Cambiar» lo reemplaza (el anterior queda en disco).
- Casillas **obligatorias**: **Seguro dado de baja**, **TAG devuelto**, **GPS dado de baja / retirado**. Sin «No
  aplica» (decisión del dueño): todo vehículo vendido marca las tres.
- **Comprobante del TAG**: se puede adjuntar, **no es obligatorio** (solo la casilla cuenta).
- Venta **cerrada** = comprobante + 3 casillas (`backend/src/services/ventaCierre.js`, con test). Chip «Pendiente: N de
  4» / «Venta cerrada»; las sin cerrar van primero; la tarjeta «Vehículos vendidos» muestra «N sin cerrar».
- Permisos: ver con `vehiculos.ver`; marcar y subir con `vehiculos.editar` (sin él, solo lectura).
- API: `PUT /vehiculos/ventas/:ventaId/cierre` (`{ seguro_baja?, tag_devuelto?, gps_baja? }` booleanos reales,
  `validateBody`), `PUT|GET /vehiculos/ventas/:ventaId/archivo/(comprobante|tag)` (multipart `archivo`, 10 MB, PDF/
  JPG/PNG/WEBP; se guarda en `uploads/vehiculos/ventas/<ventaId>/`). Las rutas de disco no salen en el JSON;
  `GET /vehiculos/ventas` trae `faltantes` (claves en orden `comprobante, seguro, tag, gps`) y `completa`.
  Sin la mig 165 el listado sale igual con `faltantes: null` y no se avisa de nada.
- **Aviso diario** desde el **día siguiente a registrar la venta** (`DATE(created_at) < hoy de Chile`) hasta cerrarla,
  a **todos los que ven Vehículos**: al celular en el recordatorio diario (lun-vie sin feriados, a la hora del
  recordatorio; ver `seguridad-rbac.md` § Recordatorios), en la campana («Ventas de vehículos sin cerrar») y en la
  Bandeja del día del Inicio (grupo «Ventas de vehículos», una fila por patente con lo que falta). Todos llevan a
  `/vehiculos?vendidos=1`, que abre el grupo «Vendidos».

## Alertas por email

- Por registro: `dias_alerta` (default 30) + `email_alerta`; badge "Nd · Email" en la ficha.
- Script `backend/scripts/alertas_vehiculos.js`; cron cPanel diario `0 8 * * *`.
- Envía SOLO cuando `DATEDIFF(fecha, CURDATE()) = dias_alerta` (un único aviso, no spamea).
- Flags: `--forzar`, `--test` (dry run), `--dias N`.

## UI (patrón de referencia de la app)

- Vehículos es el **patrón master-detail canónico**: card único `rounded-3xl`, lista full-width con
  separadores y acento de selección, panel detalle 420px con Section/ItemRow/Empty, formularios en
  Modal, auto-selección del primer ítem en desktop. Las demás páginas convergen a este patrón
  (plan v2, Fases 3/5).
- Filtros: texto libre + dropdowns (patente/marca/modelo/tipo) generados de los datos.
- **Patente: la validación de formato AVISA, no bloquea** (mig 107, `frontend/src/utils/patente.ts`).
  Motivo: en Chile conviven varios formatos vigentes y exigir uno solo impedía cargar vehículos
  reales (caso 2026-08-31: no se podía registrar una moto). Formatos reconocidos, por
  Decreto 53/1984 MTT art. 2 y 2º bis — **el formato lo define el número de RUEDAS, no el tipo**:
  `LLLL+NN` (4+ ruedas: autos, camionetas, camiones, buses, maquinaria y remolques del Registro
  Especial), `LLL+NN` (motos, formato actual), `LL+NNN` (motos antiguas), `LL+NNNN` (vehículos
  anteriores a 2007) y `LLL+NNN` (carros de arrastre municipales REMUCAR — formato de fuente
  secundaria, no normativa). **Las patentes antiguas siguen vigentes: no hay recambio obligatorio.**
  Si no calza con ninguno se muestra una advertencia ámbar bajo el campo y se puede guardar igual.
- **Tipos** (mig 107): camioneta, camión, auto, furgón, bus, **moto, maquinaria, remolque**, otro.
- **Recuadro de revisión técnica por último dígito** (DS 156/1990 art. 7): aplica a autos y
  **también a motos** (el art. 7 lo dice expresamente; la 1ª revisión de moto dura 2 años). **NO
  aplica a maquinaria** (cada 4 años, DTO 289/1995) ni a **remolques** (cada 6 meses, art. 7 inc. 1º)
  → para esos dos tipos el recuadro se oculta, para no mostrar un mes equivocado.
- **Recordatorio de revisión SEMESTRAL** (decisión del dueño 2026-08-31): el art. 7 inc. 1º del
  DS 156 somete a revisión **cada 6 meses** a los vehículos de carga de más de 1.750 kg y a
  camionetas/jeeps/furgones de la RM inscritos **a nombre de persona jurídica** — buena parte de una
  flota de empresa. **El sistema NO lo decide solo**: depende del peso real y de la región de
  inscripción, datos que no se registran. Se muestra un recuadro ámbar bajo el del calendario, con
  el texto de la regla, y **la persona evalúa si su caso aplica**. Oculto en motos (ninguna causal
  puede darse) y en maquinaria/remolque (ahí no se muestra ningún recuadro).

## Permisos

- `vehiculos.ver / crear / editar / eliminar` + `vehiculos.configurar_alertas` (mig 073).
