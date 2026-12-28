# Reglas — Asistencia

## Estados de asistencia (`estados_asistencia`, seed mig 006 + 065)

Cada estado tiene 2 flags con semántica DISTINTA:
- **`es_presente`**: ¿estuvo físicamente en obra? (afecta fiscalización, dashboard, alertas de faltas).
- **`cuenta_dia_trabajado`**: ¿cuenta como día trabajado para nómina? (SOLO lo usa el Excel resumen; mig 049).
- Regla clave: **el Excel suma por `cuenta_dia_trabajado`, no por `es_presente`** (mig `049_cuenta_dia_trabajado.sql`).

| Código | Nombre | es_presente | cuenta_dia | Notas |
|---|---|---|---|---|
| P/A* | Asiste | ✓ | ✓ | Presente normal |
| F | Falta | ✗ | ✗ | **Injustificada** — alimenta Art. 160 |
| FJ | Falta justificada | ✗ | ✗ | Mig 118. **NO** entra a Art. 160 ni al conteo de faltas (filtran `codigo='F'`). No paga el día; si jefatura decide pagarla, se cambia `cuenta_dia_trabajado` y nada más. **Mismo rojo que F** (mig 119, jefatura 07-10: "la sigla ya hace la diferencia") |
| AT | Atraso (legacy) | ✓ | — | Absorbido por JI en UI/WhatsApp |
| JI | Jornada Incompleta | ✓ | ✓ | Media jornada cuenta día completo |
| LM | Licencia Médica | ✗ | ✗ | Paga ISAPRE/Mutual, no la empresa |
| V | Vacaciones | ✗ | ✓ | Legales, pagadas |
| PR/PSG | Permiso sin goce | ✗ | ✗ | |
| TO | Traslado de Obra | ✓ | ✓ | Día de viaje se paga |
| NAC | Nacimiento | ✗ | ✓ | Legal pagada (mig 065) |
| DF | Defunción | ✗ | ✓ | Legal pagada (mig 065) |
| MT | Matrimonio | ✗ | ✓ | Legal pagada (mig 065) |

- En el WhatsApp diario salen en una línea A/F/JI/TO/V/LM siempre (aunque estén en 0) y cualquier otro código si tiene
  registros; ninguno queda fuera, para que la suma cuadre con el Total (2026-11-18: el AL —accidente laboral— no salía porque el conteo era una lista cerrada)
  (`frontend/src/components/attendance/mensajeAsistenciaDiaria.ts`).

## Registro diario

- Único por `(trabajador_id, obra_id, fecha)` — UK en `asistencias` (mig 004/006).
- **Feriados** (`feriados.activo=1`) bloquean el registro masivo (`asistencia.service.js`, validación bulk).
- **Sincronizar feriados nacionales** (Configuración → Feriados, permiso `asistencia.feriado.gestionar`;
  `POST /api/feriados/sync {year}`, año actual o siguiente). Desde 2026-10-26 prueba fuentes en orden y usa
  la primera con una lista creíble (≥12 feriados del año, sin regionales): **Gobierno Digital**
  (`apis.digital.gob.cl`, hoy caída) → **boostr.cl** (gratis, sin llave; trae los adicionales por ley y los
  irrenunciables) → **tabla verificada** `backend/src/config/feriadosChile.js` → **Nager.Date** (último
  recurso, **parcial**: no conoce los adicionales chilenos —omitió el 17-09-2027 de la Ley 20.983— y la
  pantalla lo advierte). Guardar = agrega los que faltan y actualiza nombre/irrenunciable de los
  **nacionales**; un feriado de obra/patronal en la misma fecha se respeta; no borra nada. Elecciones y
  feriados por ley especial **no** vienen de ninguna fuente fija: se cargan a mano. **Cada año** conviene
  agregar el año siguiente a la tabla, contrastando dos fuentes (ante diferencias manda la ley).
- Bulk valida fines de semana (sáb/dom lanzan error) y futuro máximo 30 días (`MAX_DIAS_FUTURO`).
- **Día cerrado** (Marcos 2026-11-18: «que no tenga la opción de marcar la asistencia si ya pasó, que mejor lo vea
  Daphne»): la asistencia se marca **el mismo día** (hora de Chile; cierra a las 23:59, sin margen). Un día anterior
  solo lo marca, corrige, borra o traslada quien tiene **`asistencia.dias_pasados`** («Marcar días que ya pasaron»,
  mig 154: Super Administrador y RR.HH.; mig 159: también el Gerente, don Luis; cualquier día) o **`asistencia.dias_pasados_mes`** («Marcar días pasados del
  mes», mig 155: **jefes de obra** = rol «Supervisor de Obra», confirmado por Daphne el mismo 18-11: «que en obra
  pasen asistencia si se olvidaron cualquier día del mes»; solo días del **mes en curso**: un mes anterior ya cerró
  para la nómina y queda para RR.HH.). Ambos van aparte de los escalones de la matriz de Roles (marca «delicado»: no
  se regalan al subir de nivel); se dan o quitan en Configuración. El servidor lo hace cumplir en `/bulk`,
  `/borrar-dia` y `/traslado-obra` (`middleware/diaCerrado.js`, 403
  `codigo: 'DIA_CERRADO'` con el día). Los **períodos** (licencias, vacaciones) no cambian: se siguen ingresando hacia
  atrás. En pantalla (`AttendanceDailyTab`, `utils/fechaChile.diaCerradoPara`): si no puede, el día se ve con «Este
  día ya cerró… avísele a RR.HH.» (o «Es de un mes que ya cerró…» para el jefe de obra), los estados y campos
  bloqueados y sin Guardar/Repetir/Borrar (el calendario y el detalle se pueden abrir para ver); si puede, «{obra} no
  pasó la lista este día… puede pasarla ahora» (al jefe: «hasta el último día del mes») o «Día que ya pasó», y queda
  a su nombre (`registrado_por`). En el Inicio, «Pasar la lista» de la ficha sale solo si puede marcar el día más
  reciente sin lista. La campana y el aviso «Importante» siguen siendo solo de `asistencia.dias_pasados`.
- **Quién recibe el aviso «Importante»** (Marcos 2026-11-26: «Paula, Matías, Daphne y don Luis son los que usan el
  sistema»; él y Mauricio lo ven por control): quien tiene `asistencia.dias_pasados` = RR.HH. (Paula, Matías,
  Daphne), Gerente (don Luis, mig 159) y Super Administrador (Marcos, Mauricio). Al celular a las 8:00 solo llega a
  quien está en el horario de avisos (`avisosPendientes.HORARIO`): RR.HH. y don Luis, no los Super Administrador.
  **Al Super Administrador el número no se le queda** (Marcos 2026-11-26: «nosotros creamos el dashboard, programamos
  pero no usamos el sistema»): al abrir la campana el número rojo se va y la campana queda gris; vuelve roja solo con
  un aviso nuevo (otro día sin lista en una obra, otra obra, otra obra en preparación). Lo visto queda en su navegador
  (`layout/campanaVistos.ts`). Para los demás se queda hasta que la lista se guarde.
- **Recordatorio de listas olvidadas** (Marcos 2026-11-19: «a los supervisores tendría que aparecer un cartelito en
  asistencia que diga te olvidaste ayer o X días de pasar lista… y cuando lo tome desaparece»): arriba del registro
  diario de la obra elegida (`attendance/RecordatorioListaOlvidada.tsx` + `recordatorioLista.ts`), cartel ámbar «Se
  le olvidó pasar la lista de ayer» / «… en N días de este mes» con un botón por día (abre ese día; 5 a la vista, el
  resto al desplegar). Solo los días que **todavía puede pasar** (los del mes en curso); los de un mes anterior van en
  una línea aparte («ya cerraron: esos los pasa RR.HH.») y por sí solos no muestran el cartel. Cada día sale al
  guardarlo (vuelve a preguntar a `GET /dashboard/asistencia/sin-lista?obra_id=` con el evento de asistencia
  guardada) y cuando no queda ninguno el cartel se va. Lo ve quien tiene `asistencia.guardar` y NO
  `asistencia.dias_pasados` (RR.HH. tiene la campana). Mientras se está en uno de esos días no se muestra (ahí ya
  está «{obra} no pasó la lista este día»).
- **Ventana laboral = la UNIÓN de los períodos laborales** del trabajador (reingreso, mig 152 — ver
  `rrhh-trabajadores.md` § Reingreso y períodos laborales): antes del primer ingreso, después del finiquito
  vigente o **entre una baja y el reingreso** no se registra (400 desde 2026-11-17; antes salía 500), ni en
  bulk ni en períodos de ausencia (que tampoco pueden cruzar ese hueco); el Excel deja esas celdas en blanco
  y no pagan. Corregir días de un período anterior sigue permitido. Front y back usan
  `utils/periodosLaborales` (`fueraDePeriodo` / `motivoFuera`).
- Modo "Reporte Global": sin obra seleccionada (`selectedObra=null`), consolidado de todas las obras.
- Obras con `participa_asistencia=0` no aparecen en el selector de obra en /asistencia
  (`ObraSelector.tsx` route-aware + guard en `AttendanceDailyTab.tsx`; mig 075).

### Lista a medio pasar guardada en el teléfono (2026-12-04)

El jefe de obra marca 30-50 trabajadores y recién al final toca «Guardar»; si la app se cerraba antes (llamada, el
sistema la mata, recarga, sin señal al guardar), perdía todo. Ahora cada cambio de una fila se anota en el acto en el
teléfono (`localStorage`, `boveda.asistencia.borradores.<userId>`, una entrada por obra y fecha —`ALL_<fecha>` en la
vista global—, como mucho 10, vencen a los 7 días). Lógica pura con test en `components/attendance/borradorLista.ts`;
el cableado, en `hooks/attendance/useAttendanceData.ts` (anotar al editar, aplicar al cargar) y
`useAttendanceActions.ts` (`alGuardar`: borrar cuando Bóveda confirma el «Guardar»).

- Se guardan solo los **cambios** del usuario (parches por trabajador: estado, tipo de ausencia, observación, horas,
  horas extra), con una **firma** de lo que había en Bóveda al cargar el día: las filas guardadas (con sus valores) y
  quiénes están en la lista.
- **Al volver a cargar ese día** (misma obra y fecha), si la firma es la misma los cambios se aplican, el botón
  «Guardar» queda en rojo (sin guardar) y aparece «Retomamos la lista donde quedó · N trabajadores cambiados, guardada
  en este teléfono a las HH:MM. Falta tocar «Guardar»», con «Descartar cambios» (pide confirmar y recarga lo de Bóveda).
- **Si la firma cambió** —alguien más guardó la lista, se corrigió una fila, entró o salió un trabajador— el borrador
  se descarta **entero**: nunca se mezclan cambios viejos con una lista que cambió.
- Se borra al confirmar Bóveda el «Guardar» (si el guardado falla, queda), con «Descartar cambios» o al vencer.
- Nunca en la demo de Ayuda (usuario 0) ni en «Ver como». La app no salta sola a Asistencia: los cambios vuelven
  cuando se abre ese mismo día y obra (hoy, al entrar a Asistencia).

### Pasar lista en el celular: pantalla completa y barra de Guardar (2026-12-04)

El dueño eligió la **propuesta A** del lienzo «Pasar lista a pantalla completa» (Design, 04-12): las mismas tarjetas de
siempre, pero la lista usa todo el teléfono y «Guardar» baja al pulgar. Solo celular (`< md`); el computador no cambia.

- **A ras de borde y todo el alto:** sin el marco de tarjeta ni el pie «N trabajadores»; la columna es `flex-1` (antes
  una altura calculada que no contaba la franja de pruebas ni las pestañas) y anula el aire de `MainLayout`
  con márgenes negativos (`-mb-[var(--fondo-panel)]`). Desde 2026-12-16 la tablet y el computador también
  llenan el alto hasta el borde, sin altura calculada (`docs/reglas/diseno.md` §8.16).
- **Sin nada arriba: opción 9A «Menú y lupa primero»** (Marcos 2026-12-15, lienzo «La lista de Asistencia a pantalla
  completa»; pidió «la mayor cantidad de espacio vertical» y eliminar la barra de arriba, no esconderla ni achicarla). Al
  pasar lista en el celular no están la barra de arriba (cuenta, campana, obra), ni las pestañas Asistencia/Actividades, ni la
  línea de fecha y contadores (duró un día: la fecha plegada del mismo 15-12). La primera tarjeta queda pegada al borde y
  todo lo demás vive en la isla de abajo. El computador y la tablet (≥ 768 px) no cambian.
  - **Cuándo va sin barra:** `asistenciaSinBarra` (`islaGuardar.ts`, con test): obra que pasa lista, o «Todas las obras»
    con `asistencia.tomar.global`. En «Reporte Global» sin ese permiso y en una obra que no pasa lista no hay isla: ahí
    **se quedan la barra y las pestañas**, o la persona no podría cambiar de obra ni salir.
  - **Actividades es una hoja que sube sobre la lista** (Marcos 2026-12-16; ver «En el celular» en Lista de trabajadores en
    actividades sugeridas).
  - `useSinBarraMovil` (`PageHeaderContext`) es del layout y sirve para otra página, con una condición: la página debe
    ofrecer la obra y la campana por su cuenta (las secciones están en la barra de abajo, `diseno.md` §9.22). La barra no se esconde con CSS, se
    desmonta: si no, la campana preguntaría al servidor dos veces.
  - La isla está en **todos** los estados de la lista (cargando, sin trabajadores, día cerrado…): es la única salida.
- **Menú de la isla** (`ui/MenuIslaMovil.tsx`, botón de los dos interruptores, como el «Centro de control» de Mac y
  iPhone): sube un panel con la **fecha** ‹ › (tope 30 días adelante), los **contadores** grandes (Total y por estado; al
  tocar uno la lista muestra solo esos y el panel se cierra; Total los muestra todos) y los azulejos **Obra**, **Actividades**,
  **Avisos**, **Empresa**, **Reporte** (mes, año y «Exportar Excel»). Las secciones ya no van aquí: están en la barra de abajo (2026-12-16). Cada
  azulejo sale según el permiso de siempre; Avisos, solo si hay. Se cierra al elegir, al tocar lo oscuro o con Escape; cambiar de día no
  lo cierra, para ver los contadores del día nuevo.
  - El **número rojo** de la campana «Importante» va en el botón del menú (`useAvisosImportantes`, compartido con la
    campana de arriba; al Super Administrador se le va al abrir Avisos).
  - Los contadores no se achican al filtrar por un estado (`contadores` de `useAttendanceData`; los del computador cuentan
    lo que se ve, como siempre).
  - **Filtro puesto = píldora «Viendo solo … ✕» sobre la isla**: con los contadores guardados en el menú, una lista corta
    parecería que falta gente. Un toque lo quita.
- **Isla blanca de abajo** (Marcos 2026-12-15, vista 2 del lienzo «6 vistas para Guardar y WhatsApp»; reemplaza la
  barra de un botón del 04-12). `ui/IslaGuardarMovil.tsx`; lógica con test en `islaGuardar.ts` (los textos de fallo y
  de día cerrado siguen saliendo de `barraGuardar.ts`). Flota sobre la lista y sobre la barra de secciones (blanca, bordes redondos como los
  botones de la app); al bajar por la lista la barra se esconde y la isla ocupa su lugar, sobre la barrita del iPhone; la lista deja espacio abajo para que la
  última fila se vea. Pedidos: que un toque sin querer no guarde, que no se pueda mandar el WhatsApp de una lista sin
  guardar, poder corregir después de guardar. Desde la 9A el orden es **menú · lupa · riel · WhatsApp**.
  - **Segunda línea «Obra · Mar 15-12»** en el riel y en «Guardada»: es lo único que dice en reposo de qué obra y de qué
    día es la lista. La obra se corta con «…»; el número del día, nunca. Bajo ~390 px el riel dice solo «Guardar»
    («Reintentar») y la fecha va sin el día de la semana; en 320 px queda solo la fecha. Se decide por el ancho del riel
    (`@container`), no de la pantalla.
  - **Deslizar para guardar:** riel verde suave «Desliza para guardar» con un botón verde que se arrastra hasta el
    final (≥ 92 % del recorrido) y recién ahí guarda. Solo cuenta un arrastre que empieza en el botón: un toque en el
    riel o en el botón sin arrastrar no guarda, sale «Desliza el botón hasta el final para guardar.». Con teclado,
    Enter/espacio/Fin guardan. Guardando: «Guardando…» en el riel. Guardar desde la isla no muestra el aviso verde de
    abajo («Asistencia guardada correctamente»): taparía justo el WhatsApp; la isla ya dice «Guardada».
  - **WhatsApp con candado** (gris, insignia de candado) hasta que lo que se ve sea lo guardado: al tocarlo la isla se
    sacude y dice por qué («Primero guarda la lista de esta obra: WhatsApp se activa al guardar.»; quien no puede
    guardar: «…quien pasa la lista tiene que guardarla primero.»; día cerrado sin lista: «…no hay nada que enviar.»;
    fin de semana o feriado: «Día no laboral…»). En el celular ya **no se puede enviar una lista sin guardar** (el
    cartel «Enviar sin guardar» queda solo en el computador). Sin obra (Reporte Global) o sin permiso: no aparece.
  - **Guardada:** píldora «✓ Guardada ✎ Corregir» con la obra y el día debajo (la hora ya no cabe: la lee el lector de
    pantalla) + **WhatsApp redondo verde** (mismo flujo de siempre; sin la palabra «Enviar»).
  - **Lista bloqueada después de guardar (solo celular):** los A/F/JI/TO se ven apagados y al tocarlos sale «La lista ya
    está guardada y bloqueada. Para cambiarla, toca «Corregir».»; las horas, H. extra y nota del Detalle tampoco se
    cambian. **«Corregir»** la abre (vale para ese día y esa obra; se cierra al cambiar de día u obra): vuelve el riel y
    el WhatsApp con candado hasta guardar de nuevo («Lista abierta para corregir. Al terminar, guarda de nuevo y vuelve a
    enviar.»). Si no cambió nada y desliza, se vuelve a bloquear **sin guardar de nuevo** (no cambia quién la guardó).
    Caso típico: llegó un trabajador tarde después de enviar la lista → Corregir, JI y la hora en Detalle, deslizar y
    Enviar. Los límites de días pasados no cambian (jefes de obra: días del mes en curso; antes, RR.HH.).
  - **Si el guardado falla:** franja ámbar sobre la isla («Sin señal: no se pudo guardar» solo cuando el servidor no
    respondió; si rechazó, «No se pudo guardar», y el motivo sale en un aviso **arriba** de la pantalla —abajo taparía la isla—)
    y el riel dice «Desliza para reintentar». En Reporte Global (sin obra) sí sale «Asistencia guardada correctamente»,
    también arriba: ahí la isla no queda en «Guardada». Día cerrado (con candado), «Día no laboral», «Sin trabajadores» o sin permiso de
    guardar: sin riel, solo el título (el porqué está en la tarjeta de arriba de la lista); mientras carga, «Cargando…»; el WhatsApp activo (redondo verde) si la lista está guardada.
  - En el celular el Guardar ya no es rojo: es el botón verde del riel (vista elegida por Marcos el 15-12). Ya no sale
    el texto «N cambios sin guardar · A salvo en este teléfono» (el borrador del teléfono sigue funcionando igual).
- **Lupa:** en la isla, al lado del menú. Abre el buscador **arriba** de la lista (no dentro de la isla: abajo lo taparía el teclado) y se vuelve X
  mientras está abierto; con una búsqueda escrita lleva un punto verde.
- Es la única franja fija de la pantalla y la eligió el dueño: cambia lo de «sin franjas fijas» de Marcos (27-11) solo
  en el celular.

## Borrado correctivo (goma de borrar) — 2026-08-26

- **Botón goma** en la barra del Registro Diario (junto a Guardar): borra la asistencia
  GUARDADA de uno o varios trabajadores en la fecha visible. Nace del caso real: marcaron
  a los 194 trabajadores en el día equivocado y no existía deshacer.
- `POST /asistencias/borrar-dia` (`asistencia.service.borrarDia`): valida fecha/ids
  (tope 500), selecciona los ids exactos y borra por esos ids (race-safe). **Gate:
  `asistencia.guardar`** — quien puede guardar puede corregir; sin permiso nuevo
  (evita migración + re-login).
- **Alcance (v2, 2026-08-26 — caso TOESCA)**: la goma borra "el DÍA del trabajador".
  Con obra seleccionada: las filas de ESA obra (cualquier estado) MÁS las filas del
  mismo día en OTRAS obras cuyo estado no sea TO — bajo la regla "fila vigente" esas
  filas ajenas son duplicados/errores por definición (caso real: se marcó el 27-ago
  antes de un traslado; la fila vieja era invisible en la vista de la obra nueva y
  el Excel global la seguía pintando, mientras el Excel por obra salía vacío). El TO
  de origen (par TO+A) SE PRESERVA y `traslados_restantes` lo avisa. En Reporte
  Global: el día COMPLETO, TO+A incluidos.
- El DELETE es físico; `log_asistencia` cae por FK CASCADE. Queda **un log de
  auditoría** en `logs_actividad` (type DELETE) con fecha, obra, cuántos y la lista
  de trabajadores. El fallo del log jamás revierte el borrado.
- UI: el modal se alimenta de **`GET /asistencias/borrables?fecha&obra_id`**
  (`getBorrables`, mismo gate) — NO de la grilla, que deja invisibles: (1) miembros
  de la obra con la fila del día en otra obra, (2) FINIQUITADOS con filas (la vista
  filtra `t.activo=1` pero el Excel los pinta), (3) filas en obras finalizadas.
  El endpoint los incluye todos (solo `es_prueba=1` queda fuera) y detalla dónde
  vive cada fila; el modal muestra badges ("registro en X", "TO en X (se conserva)",
  "Finiquitado"). Selección explícita + "Seleccionar todos" + confirm final.
- ⚠️ Si el día borrado está cubierto por un **período de ausencia** (V/LM), el período
  sigue vivo: al recargar, el día se rehidrata desde el período. Para eso está el
  eliminador de períodos, no la goma.
- Anti-regresión: `backend/tests/asistencia_borrar.test.js`.

## Registro vigente (duplicados cross-obra) — 2026-08-24

La UK es `(trabajador, obra, fecha)` → pueden existir 2+ filas del mismo día en obras
distintas (traslado TO+A intencional; duplicados históricos por re-guardar tras cambiar
la obra del trabajador o por períodos en otra obra).

- **Regla**: un trabajador tiene UN estado por día. La fila VIGENTE es la de `id` MÁS
  ALTO (la última registrada). Excepción: el par TO(origen)+A(destino) del traslado es
  legítimo — cada obra ve su propia fila en la vista POR OBRA; en scopes globales gana
  la más nueva (A destino).
- **Lectura**: `_filaVigente()` dedupea en `getByObraAndFecha('ALL')` y en `getReporte`
  sin obra (calendario del trabajador, lista diaria global, Excel global, WhatsApp).
  Con obra NO se dedupea. Alertas/dashboard/reporte semanal/quick-view usan guard SQL
  equivalente (`NOT EXISTS` fila más nueva en otra obra / `MAX(id)` por fecha).
- **Escritura**: `bulkCreate` y `crearPeriodo` eliminan en la misma transacción los
  duplicados MÁS ANTIGUOS del día en otras obras (`_limpiarDuplicadosCrossObra`);
  nunca borran filas TO ni filas más nuevas (re-guardar la obra origen tras un
  traslado no mata la fila real del destino).
- **Saneo histórico**: migración `101_dedupe_asistencias_cross_obra.sql` (conserva la
  más reciente, preserva pares TO; incluye SELECT de dimensionamiento comentado).
- Nota: en el Excel GLOBAL solo se ve la observación de la fila vigente — la
  observación "Traslado a: X" del TO aparece en el export POR OBRA origen.
- Las alertas Art. 160 atribuyen la falta a la obra DONDE OCURRIÓ (`a.obra_id`), no a
  la obra actual del trabajador (cambio 2026-08-24; antes `t.obra_id`).

## Faltas reiteradas (Art. 160 N°3 Código del Trabajo)

`asistencia.service.js → getAlertasFaltas(obraId, mes, anio)` evalúa 3 reglas sobre faltas `F` del
mes calendario (deduplicadas por día):
1. **2 días seguidos** de falta.
2. **2 lunes** con falta en el mes.
3. **3+ faltas** acumuladas en el mes.

Consumo: dashboard (top 20) y **aviso en el WhatsApp diario** ("⚠️ VERIFICAR ASISTENCIA" con las
fechas DD/MM/YYYY) vía `GET /asistencias/alertas/:obraId?mes&anio` (permiso `asistencia.ver`).

`getAlertasFaltas` es un filtro de **`getFaltasMes(obraId, mes, anio)`**, que devuelve a TODOS los
trabajadores con al menos una `F` en el mes (fechas, `total_faltas`, `obra_nombre` de su falta más
reciente y `alertas` vacío si no gatillan regla). La tarjeta **«Asistencia» del Inicio** (dueño
2026-10-20: "era un dato muy usado en versiones anteriores"; precisó que van SOLO los reiterados) usa
`/dashboard/summary` → `faltasMes = { reiterados, lista (200, más faltas arriba) }`: 3 filas en la
tarjeta (obra · faltas: días + chips de regla, rojo = 2 seguidos) y la lista completa con RUT en el
detalle; la fila abre Asistencia con `?q=RUT`. `trabajadoresConAlertas` (top 20) se mantiene.

Desde la tarjeta «Pulso del día» (2026-10-20) `/dashboard/summary` trae además **`ausentesHoy =
{ fecha, total, porEstado: [{ codigo, nombre, n }] (más numeroso primero), lista (tope 500) }`**: los no
presentes de hoy con la regla de fila vigente; `ausentesDetalle` conserva sus 20 de antes. **«Hoy» es el
día de Chile** (`utils/fechaChile.js`, `America/Santiago`): con `toISOString()` el Inicio preguntaba desde
las ~21:00 por el día siguiente; lo mismo vale para «ayer», el ranking de obras y el mes de las faltas.
**Obras sin guardar hoy** (`attendanceStatus`, tarjeta y detalle de Asistencia, pendientes del Inicio):
solo cuentan las obras que deben marcar — activas, no finalizadas ni de prueba, con
`participa_asistencia = 1` y **al menos un trabajador activo** (2026-10-20: antes una obra sin
trabajadores figuraba siempre como pendiente).

**Desde qué día pasa lista cada obra** (Marcos 2026-11-20, mig 156: BASCUÑAN 991 se creó hace más de un mes para
Inventario y hormigón, pero recién el lunes 16 se empezó a pasar asistencia, y el Inicio la mostraba en rojo desde
octubre). `obras.asistencia_desde` con `participa_asistencia = 1`:
- **vacía = «En preparación»**: la obra existe (Inventario, hormigón, herramientas) pero todavía no hay gente
  trabajando; **no avisa días sin lista**. Toda obra nueva parte así (formulario de obra).
- **con fecha = «Pasa lista desde»** ese día: desde ahí cuenta para obras sin lista, la campana y el recordatorio.
- **Se pone sola**: el día que se guarda la **primera lista** de una obra en preparación (`/bulk`,
  `asistencia.service._marcarInicioAsistencia`, después del commit; solo si está vacía — una fecha puesta a mano no
  se toca).
- **A mano** (`obras.editar`): chip «Asis» de Configuración → Obras («Asis · desde 16 nov», «Asis · preparando»,
  «Asis» atenuado si no participa) con tres opciones (En preparación · Pasa lista desde [fecha] · No pasa
  asistencia), el formulario de la obra y «Cambiar» bajo el calendario del Inicio.
- Migración: cada obra existente tomó el día de su **primera lista propia** (sin las filas de licencias/vacaciones);
  las que nunca guardaron una quedan en preparación.
- **Obra en preparación que ya tiene gente** (Marcos 2026-11-20, vista previa aprobada: «que pase un aviso si sigue
  en preparación… para el jefe que se haya olvidado o no sabe, y que a Daphne también le llegue»):
  `GET /api/dashboard/asistencia/en-preparacion?obra_id=` (`asistencia.ver`; `asistenciaSinLista.getEnPreparacion`)
  = obras activas, no finalizadas ni de prueba, participando, sin `asistencia_desde` y con trabajadores activos que ya
  ingresaron. Avisa en tres lugares, hasta que se guarda la primera lista o RR.HH. pone la fecha:
  - **Jefe de obra**, en Asistencia (`attendance/AvisoObraEnPreparacion`, ámbar, arriba del registro): «Esta obra
    todavía no pasa lista… si ya empezaron, guarde la lista de hoy». RR.HH. no lo ve.
  - **RR.HH.**, en la campana «Importante» (ámbar, junto a las obras sin lista): «Ya empezó…» abre las tres opciones
    con «Pasa lista desde» hoy; «Preguntarle» manda el WhatsApp.
  - **Celular**, en la ronda de las 8:00 (días hábiles, cada mañana mientras siga así): al jefe de esa obra
    (`asistencia.guardar` + `usuarios.obra_id`, etiqueta `aviso-preparacion`) y a RR.HH. (`asistencia.dias_pasados`,
    etiqueta `importante-preparacion`, importante).

**Obras que no pasaron la lista en días anteriores** (Marcos 2026-11-18: «al jefe de obra se le olvidó mandar; que
Daphne lo vea en la tarjeta y al entrar al otro día»). **`GET /api/dashboard/asistencia/sin-lista?obra_id=`**
(`asistencia.ver`; `asistenciaSinLista.service`): mira el **último mes** — los días hábiles de los **30 días
corridos anteriores** (lunes a viernes, sin feriados activos y **sin hoy**: hoy ya lo dice «Faltan …»; Marcos
2026-11-18: «me pidieron que guarde el último mes para controlar si algún día faltó pasar lista»; al principio eran
5 hábiles). Mismas obras que deben marcar (activas, no finalizadas
ni de prueba, `participa_asistencia = 1`) y además que **ya pasaban lista ese día** (`asistencia_desde`, ver abajo),
ya iniciadas (`fecha_inicio`) y con algún trabajador activo ingresado a esa fecha. «Pasó la lista» = el mismo criterio que «guardada hoy» (filas que no cubre un período activo,
o fila para toda la dotación). Por obra: los días sin lista con **qué pasó** (`nadie` o `solo_periodos`: solo
estaban las licencias o vacaciones), el **encargado** (`obras.encargado_nombre`) y **quién guardó la última lista**
antes de hoy (`asistencias.registrado_por`); también los días que **sí** guardó (`guardadas`, para el calendario).
Al guardar un día, ese día deja de contar (y la obra sale cuando no le queda ninguno). Se ve en tres lugares:
- **Tarjeta «Asistencia»**: una casilla a lo ancho bajo «Ausentes hoy / Faltas reiteradas», solo si hay alguna
  («1 · Obra no pasó la lista · ayer · DOMEYKO»), y la tarjeta pasa a **rojo** como con los reiterados. Pincharla
  abre el detalle (sin mover la pantalla, como las otras cifras).
- **Detalle**: primera sección, «Requiere acción · obras que no pasaron la lista», una ficha por obra
  (`ObrasSinLista`) con el **calendario del mes** de lunes a viernes (sin lista = rojo relleno; guardada = verde suave, Marcos 19-11;
  antes de empezar a pasar lista, feriado o no correspondía = borde punteado; hoy = borde; debajo «Pasa lista desde
  el lunes 16 de noviembre · Cambiar») y los días sin lista con qué pasó (los 3 más recientes;
  el resto al desplegar). Cada día sin lista —en el calendario o en la lista— abre Asistencia en esa obra y ese día
  (`/asistencia?fecha=YYYY-MM-DD` + la obra elegida arriba; la fecha solo se acepta si no es futura). «Pedir la
  lista» por WhatsApp (más de 3 días: agrupados por mes).
- **Campana «Importante»** (`layout/CampanaImportante.tsx`, junto al nombre; opción A del lienzo, Marcos
  2026-11-18: «que le llegue a su perfil importante si alguien se olvidó de pasar lista»): para quien tiene
  `asistencia.dias_pasados`, **solo si hay alguna obra** del último mes, roja con el número de obras. Al abrirla:
  cada obra con sus días y el encargado, «Pasar la lista» (el día más reciente) y «Pedir la lista»; «Ver el
  detalle» abre el del Inicio. **Se queda hasta que la lista se guarde**: vuelve a preguntar al cambiar de pantalla,
  al guardar la asistencia (evento `boveda-asistencia-guardada`) y cada 5 min. No sale en «Ver como». En el Inicio,
  «Pasar la lista» de las fichas también es solo para ese permiso (los demás pueden abrir el día para verlo).
- **Aviso «Importante» al celular** (`avisosPendientes.mensajeImportante`): en la ronda de la mañana (la hora del
  recordatorio, 8:00 por defecto), a quien del `HORARIO` tiene `asistencia.dias_pasados`, si alguna obra no pasó la
  lista **el último día hábil** (solo ese día: lo más viejo queda en la campana y el Inicio). Va **antes y aparte** del
  recordatorio (etiqueta `importante-sin-lista`): «Importante: una obra no pasó la lista — DOMEYKO no pasó la lista
  ayer, martes 17. Encargado: … Toque para pasarla o pedirla.» En el computador **no se va solo** de la pantalla
  (`requireInteraction`, `sw-avisos.js`).
- **Ventana al entrar** (`AvisoSinListaAlEntrar`, en MainLayout): solo lo **reciente**, los últimos **5 días
  hábiles** (`soloRecientes`; el mes completo queda en el Inicio, para no repetir cada día algo de hace semanas);
  **una vez al día** por persona (marca en
  `localStorage` con el día de Chile del servidor), solo a **RR.HH.** (`asistencia.ver` + `asistencia.dias_pasados`,
  desde la mig 154; antes `trabajadores.editar` o `documentos.laborales.emitir`), nunca en «Ver como». Si hay otra ventana abierta (documentos fuera de plazo,
  novedades), espera a que se cierre. «Ver el detalle» abre el detalle de Asistencia del Inicio.

**`GET /api/dashboard/asistencia?obra_id=`** (`asistencia.ver`; `inicioAsistencia.service`, fase 2 del
detalle del Inicio, se pide al abrirlo). Tres bloques, cada uno `null` sin su permiso o si falla:
- `proximos` — períodos activos (`asistencia.periodo.ver`) que **empiezan** en (hoy, hoy+14] o
  **terminan** en [hoy, hoy+14), con `vuelve = fin + 1` (el front lo corre al día hábil), y feriados
  activos de [hoy, hoy+14]. Trabajadores activos, sin prueba; con obra, la obra actual del trabajador.
- `descuentos` (`asistencia.exportar_excel`) — días del mes por trabajador en estados con
  `cuenta_dia_trabajado = 0` (F, LM, PSG…) y días JI aparte; fila vigente, sin prueba. **Referencia**:
  el cálculo oficial (base 30, relleno de febrero, horas JI) sigue siendo el Excel.
- `horasExtra` (`asistencia.horas_extra.ver`) — `SUM(horas_extra)` del mes por obra del registro.
- Fase 3 (`asistencia.ver`), días hábiles (lunes a viernes) con la fila vigente:
  - `tendencia` — 6 meses (el actual, parcial): `tasa` = no presentes **sin contar vacaciones (V)** /
    días registrados; `tasaFaltas` = solo F. Mes sin registros → `tasa: null` (no 0 %).
  - `faltasObra` — F del mes hasta hoy por obra del registro, con su tasa sobre los días de esa obra.
  - `patronFinde` — trabajadores activos con **2 o más F en viernes o lunes en los últimos 60 días**
    (ausentismo pegado al fin de semana que la regla de 2 días seguidos no ve). Es una alerta para
    conversar, **no** una causal del Art. 160.

## Lista de trabajadores en actividades sugeridas (`actividades_sugeridas`, mig 038/040/116)

**En el celular es una hoja con flecha para volver** (Marcos 2026-12-16: «el botón de actividades no tiene la opción de
volver atrás»; eligió la opción 4, «Hoja que se baja», del lienzo «Actividades en el celular: cómo volver a la lista»).
Solo < 768 px; en el computador sigue en la página, igual que antes. `actividades/HojaActividades.tsx`.

- Sube sobre la lista de asistencia, que queda asomada detrás y **montada**: lo que se estaba marcando sigue ahí al volver.
- **Una sola flecha:** de una lista (o de «Nueva lista») vuelve a las listas del mes; de ahí, a pasar lista. «Nueva lista»
  está en la cabecera de la hoja y el mes ocupa todo el ancho.
- **El botón está también en «Todas las obras»** (Marcos 2026-12-16: «no veo el botón de actividades»; antes solo salía con
  una obra elegida), para quien tiene `asistencia.tomar.global`. Ahí salen las listas de todas las obras, con el nombre
  entero, y «Nueva lista» pregunta para qué obra es. Elegirla ahí **no cambia** la obra de pasar lista: la flecha devuelve a
  la misma vista. En el computador sigue pidiendo una obra elegida.
- También se sale tirando la hoja hacia abajo desde su barrita o su cabecera (más de 110 px, o rápido; diseno.md §8.14),
  tocando lo oscuro, con Escape o con el «Atrás» del teléfono, que hace lo mismo que la flecha: cada pantalla es una entrada
  del historial (`?tab=actividades`, `&actividadId=`, `&nueva=1`; reglas con test en `pasosHoja.ts`). Un enlace directo
  abre la hoja y la flecha igual sabe volver.
- **Con algo sin guardar** (una lista a medio armar, asistencia marcada) pregunta antes de salir. El «Atrás» del teléfono no
  pregunta: el navegador no deja frenarlo con el enrutador actual.

Antes "Sábados extra". **Jefatura 2026-09-21: eliminar toda referencia a que los trabajos
extraordinarios sean "trabajos de los días sábados".** Renombrado completo (tablas, ruta API,
claves de permiso, archivos) en la migración 116.

- Qué es: una **lista** de trabajadores, por obra, asignados a actividades sugeridas; se envía
  por WhatsApp y luego se registra quién asistió. Aislada de la asistencia diaria.
- **Semana, no día.** La lista se asigna a una semana **lunes a viernes** identificada por su
  lunes en la columna `semana` (DATE). El selector del form ofrece 4 semanas: la pasada, la en
  curso (por defecto) y las 2 siguientes —el personal se pide como máximo dos semanas antes, dueño
  2026-10-21— (`utils/semanas.ts`: `opcionesSemanas`,
  `fmtSemana` → "Semana lun 21/09 – vie 25/09"). Fines de
  semana descartados. Las listas históricas (fechas de sábado) migraron al lunes de su semana.
- Validación (`actividadesSugeridas.service.js` → `validarSemana`): debe ser lunes; no anterior
  al lunes de la **semana pasada** (`SEMANAS_ATRAS = 1`, dueño 2026-10-21: muchos olvidan la lista
  y la arman el lunes siguiente a la actividad; la de hace dos semanas ya no) — 400 "Solo se puede
  armar la lista desde la semana pasada en adelante"; máx. 1 año.
  **Sin cruce con feriados** (una semana no "coincide" con un feriado).
- **Una lista ACTIVA por obra y semana** (UNIQUE `uniq_obra_semana_activa` sobre la columna
  generada `semana_activa` = `semana`, o NULL si está cancelada + `SELECT … FOR UPDATE`); 409 "Ya
  existe una lista para esta obra en esa semana" → la UI abre la existente (la activa).
  **Una lista cancelada libera la semana** (mig 135, dueño 2026-10-23: Héctor Herrera armó una
  lista con la semana equivocada y al cancelarla no podía armar la correcta). Si se canceló, no
  habrá actividad → se puede armar otra para esa obra y semana. La cancelada se conserva
  (historial; la lista muestra ambas con su estado), no se borra.
- Flujo/estados (ENUM interno intacto): `citada` (UI "Creada") → `realizada` (registro) →
  `cancelada` (soft-delete; detalle `cancelado`). Solo se edita en `citada`; la semana no se edita.
- **Corregir después de registrar** (Héctor Herrera, EW 195, 2026-12-14: guardó la asistencia el viernes y
  el lunes tuvo que sacar a uno y sumar a tres). La asistencia de una lista `realizada` se puede volver a
  guardar **sin límite de fecha** (el «día cerrado» es solo de la asistencia diaria) con `…registrar`.
  **No se quita a nadie**: al que no fue se le marca «No» (queda en «No asistieron» y no cuenta en el
  informe). Para sumar a alguien, «Agregar trabajador fuera de la lista» (`AddFromOtherObraModal` con
  `incluirObraAnfitriona`) ofrece **también la obra de la lista** («{obra} (esta obra)», primera): antes
  solo mostraba las otras obras y a un trabajador de la misma obra que no venía en la lista no había
  cómo agregarlo. Al **armar** la lista la ventana sigue mostrando solo las otras obras (los de la obra
  ya están en pantalla).
- **Una persona, una asistencia por semana** (Daphne/Marcos 2026-12-14: Pablo Isla quedó «asistió» en
  EW 195 y en Conferencia 622 la misma semana y salía dos veces en el informe de pagos; «en la semana
  están fijos en una sola obra», la lista es la de la actividad de esa semana). `registrarAsistencia`
  rechaza con **409** a quien se guarda como «asistió» y ya figura `asistio` en la lista **no cancelada**
  de **otra obra** de esa misma semana: «{trabajador} ya tiene asistencia esta semana en la lista de
  {obra}. Márquelo «No» aquí, o pida que lo corrijan en esa obra.» (varios: los nombra a todos). No se
  guarda nada de esa lista hasta resolverlo. **Gana el primero que guarda**; el otro jefe de obra tiene
  que pedir la corrección. Estar **citado** en dos listas sí se permite (se sabe a cuál fue recién ese
  día), y marcarlo «No» siempre se puede. Las obras de prueba no bloquean. Concurrencia: se bloquean
  con `FOR UPDATE` **todas las listas de la semana en orden de id**, así dos obras que guardan a la vez
  van una tras otra y no hay interbloqueo. **La semana se lee FUERA de la transacción** (`db.query`):
  una lectura dentro, antes del `FOR UPDATE`, fija la foto de REPEATABLE READ antes de esperar el
  bloqueo y la segunda obra no vería lo que la primera acaba de guardar (probado con dos sesiones en
  la copia local el 2026-12-14: con la lectura adentro el repetido no aparece). El aviso sale
  como toast (12 s). El texto no menciona el sábado (jefatura 2026-09-21).
- **Eliminar definitivamente (mig 136, jefatura 2026-10-26).** Para listas armadas por error,
  en CUALQUIER estado (también `realizada`): `DELETE /:id/definitivo` borra la cabecera y sus
  trabajadores (`SELECT … FOR UPDATE`; detalle antes que cabecera) y la lista **deja de contar en
  el informe**. No se puede deshacer. Permiso propio `asistencia.actividades_sugeridas.eliminar`
  (crítico; solo Super Admin por defecto — distinto de `…cancelar`, que tiene terreno). El log
  global excluye la ruta; la ruta registra qué se borró (semana, obra, estado, trabajadores,
  asistieron). UI: botón "Eliminar" junto al estado en el detalle, con ventana de confirmación;
  en una `citada` sugiere "Cancelar lista" si solo no habrá actividad.
- **SIN horas (jefatura 2026-08-17)**: solo asistió/no asistió + observación. Columnas
  `horas_default`/`horas_trabajadas` muertas en BD.
- No se permite armar listas para obra inactiva ni con trabajadores finiquitados; 1..500.
- Permisos: `asistencia.actividades_sugeridas.{ver,crear,editar,cancelar,registrar,enviar_whatsapp}`
  (+ `informe` mig 117 y `eliminar` mig 136)
  (las claves `asistencia.sabados_extra.*` se repuntaron en la mig 116; **re-login general**
  vía `roles.version + 1`).
- **WhatsApp (lista y asistencia)**: cabecera `*Lista de trabajadores en actividades sugeridas*` +
  `Semana lun dd/mm – vie dd/mm — Obra X`; la actividad de cada rubro va DEBAJO de su grupo
  (`_Actividad: …_` desde `observaciones_por_cargo`; solo en el mensaje de la lista); observación
  global al final; sin emojis.
  **El de asistencia nombra solo a quienes NO fueron** (2026-12-28: a los demás se les paga todo
  y quedaba muy largo): `Asistieron: N/M`, luego «No asistieron» con nombre y observación. Si fueron
  todos dice «No faltó nadie.». Quien quedó sin marcar (`asistio` NULL) va aparte en «Sin registrar»,
  nunca como ausente. El detalle de los que sí fueron está en el Excel del informe.
  Builders puros en `frontend/src/components/attendance/actividades/actividadesWhatsApp.ts`
  (+ tests). UI: pestaña "Actividades" en Asistencia (`?tab=actividades&actividadId=`), botones
  "Nueva lista" / "Crear lista" / "Guardar asistencia" (los resalta el tutorial de Ayuda).
- Historial de actividad: las filas anteriores conservan `modulo='sabados-extra'`; el frontend
  las rotula "Actividades sugeridas" (`logNormalizer.ts`).
- **Informe de asistencia (mig 117, 2026-09-21).** Permiso propio
  `asistencia.actividades_sugeridas.informe` (Paula prepara pagos por cargo). Dos endpoints:
  `GET /resumen-semana?semana=` (gate `…ver`) devuelve `por_cargo`, totales y las semanas con
  asistencia; `GET /informe-excel?semana=` (gate `…informe`) entrega el Excel de **dos hojas**:
  "Por cargo" (todos los que asistieron agrupados por cargo) y "Por obra" (obra → cargo →
  trabajadores), columnas N°/apellidos/nombres/RUT/cargo/obra/observación, total por grupo y
  general. **Solo listas `realizada` y filas `asistio`**; excluye obras de prueba e **incluye**
  finalizadas (es historial de pago). Sin montos (pendiente). La semana por defecto es la última
  con asistencia; se elige con un selector. Se ve en **Inicio** (widget `ActividadesSemana`) y en
  **Gestiones** (botón "Informe actividades" → modal con el mismo bloque). Etiqueta de semana
  compartida en `backend/src/utils/semana.js` y `frontend/src/utils/semanas.ts`.

## Excel de nómina — pago base 30 días (mes comercial)

Regla jefatura 2026-08-17: los pagos SIEMPRE se calculan base 30 — mes de 31 se trunca a
30, febrero (28/29) se redondea a 30. Implementado en `generarExcel`:

- **Grilla de 31 columnas de día** (antes 30). Días inexistentes del mes = "fantasma":
  header sin día de semana, fill gris estructural, jamás fechas del mes siguiente
  (bug corregido: `new Date(y, 1, 29)` desbordaba febrero al 1-2 de marzo).
- **Q1/Q2 aditivas** por `cuenta_dia_trabajado` + marcador FDS (sin cambio) sobre los
  días 1-15 y 16-30. **El día 31 SOLO descuenta**: Q2 = `MAX(0, aditivo − COUNTIF(celda 31,
  códigos no-pago))`. Códigos que descuentan el 31: los con `cuenta_dia_trabajado=0`
  (F/LM/PSG) más `'-'` (estado desconocido). El 31 asistido/FDS/vacío es NEUTRO
  (vacío no descuenta → exports históricos no cambian). Falta el 31 → Q1+Q2 = 29.
  **EXCEPCIÓN ingreso el 31 (jefatura 2026-08-27)**: si la `fecha_ingreso` del
  trabajador es EXACTAMENTE el día 31 del mes exportado, el 31 con código pagador
  (`cuenta_dia_trabajado=1`) SUMA 1 a Q2 — sin ella quedaba en 0 pese a haber
  trabajado (días 1-30 fuera de contrato). F el 31 sigue dando 0; ningún otro
  trabajador cambia. DESC Q2 lo explicita: `Dia 31 (ingreso el 31, A): suma 1`.
- **Relleno de meses cortos** (días 29/30 de febrero): pagan como FDS solo si el
  contrato cubre el último día real del mes Y ese día no quedó en código no-pago
  (LM 20→28-feb = 19 días, no 21 — la ausencia a fin de mes extiende su descuento).
- **Columnas DESCUENTOS Q1 / DESCUENTOS Q2** (tras cada conteo de quincena): detalle
  visible por código con día de semana (`F: lunes 07, miercoles 09`), días hábiles sin
  registro, rangos fuera de contrato y penalización del 31 — para que remuneraciones
  cuadre sin abrir notas.
- Horas extra del día 31 real SÍ suman a TOTAL HRS EXTRA.
- **Columna BALANCE HRS ORDINARIO ELIMINADA** (jefatura 2026-08-17: sin utilidad en el
  flujo de remuneraciones). Columnas finales: TOTAL DIAS TRABAJADOS, HRS DESCONTADAS (JI),
  TOTAL HRS EXTRA, OBSERVACIONES.
- Tests: `backend/tests/excel_export.test.js` (suite "Excel base 30").

## Horas extra

- `asistencias.horas_extra DECIMAL(4,2)`; gateado por permiso `asistencia.horas_extra.ver`.
- Sin permiso: inputs ocultos en UI y columna HE en blanco en Excel (estructura preservada).

## Períodos de ausencia (`periodos_ausencia`, mig 012)

- Rango `fecha_inicio`–`fecha_fin` con estado asociado; pre-llenan la asistencia diaria.
- **Vacaciones (V) marcan TODOS los días corridos del rango** (solo LM salta los no laborables). El **saldo de
  vacaciones** (mig 164, `rrhh-trabajadores.md` § Saldo de vacaciones) descuenta solo los V de lunes a viernes que
  no son feriado nacional; al asignar un período V el modal muestra cuántos hábiles usa y cuánto le queda.
- **Vacaciones masivas (mig 175, pedido de Daphne 2026-12-23).** Botón amarillo «Vacaciones» (el color de la V) en Asistencia (computador y
  tablet; en el celular no está), con el permiso propio `asistencia.vacaciones_masivas` (rol «RR.HH»: Paula, Matías y
  Daphne; y el rol 1). `VacacionesMasivasModal`: las mismas fechas para quienes se marquen de la lista en pantalla (la
  obra, o todas); la selección parte vacía. Muestra los hábiles que descuenta, cómo queda el saldo (aviso, no bloquea) y
  los días con asistencia ya guardada, que pasan a V. **Nunca reemplaza un período existente** (a diferencia de asignar
  de a uno): quien tenga cualquier período activo que se cruce, no tenga obra, esté finiquitado o el rango salga de su
  contrato queda bloqueado con el motivo, y se resuelve en su calendario. Máximo 62 días corridos. Cada trabajador va en
  su transacción con `crearPeriodo` (en SU obra): si uno falla, los demás quedan y la ventana dice quién faltó; repetir
  no duplica. No hay «deshacer» masivo: se anula de a uno en el calendario. API:
  `POST /asistencias/periodos/vacaciones-masivas/revisar` (no escribe) y `POST …/vacaciones-masivas` (≤ 50 por llamada; la
  app manda de a 25). Tests: `backend/tests/vacaciones_masivas.test.js`, `frontend/…/vacacionesMasivas.test.ts`.
- **Justificativo adjunto (mig 118, 2026-10-06).** Un archivo por período (foto o PDF, JPG/PNG/WEBP,
  ≤10 MB) en `uploads/justificativos/<periodo_id>/`; columnas `justificativo_*` en
  `periodos_ausencia`. La **ruta nunca sale al JSON** (`getPeriodos` la quita y expone
  `tiene_justificativo`); se descarga por `GET /asistencias/periodos/:id/justificativo` (gate
  `asistencia.periodo.ver`). Subir/reemplazar y quitar: `POST`/`DELETE` misma ruta, gate
  `asistencia.periodo.crear` (quien asigna la falta adjunta su respaldo; sin permiso nuevo). Al
  reemplazar se borra el archivo anterior del disco; al cancelar el período el archivo se conserva
  (soft delete). El service acepta cualquier estado; **la UI ofrece el botón solo en FJ** (jefatura
  13-10-2026: fuera de la Falta a secas — no se pidió; si aparece el papel, se cambia el estado a FJ)
  (`WorkerCalendarModal`: "Tomar foto" abre la cámara con `capture`, "Subir archivo" acepta
  galería o PDF). **Vista previa antes de confirmar** (imagen directa; PDF embebido donde el
  navegador lo pinta, ficha donde no — `utils/archivos.ts`, compartido con vehículos); las fotos se
  **comprimen** al subir (`compressImage`, objetivo 500 KB, igual que vehículos). El adjunto viaja en
  una **segunda llamada** tras crear el período: si falla, el período queda igual y se avisa con
  `toast.warning`. Los períodos con adjunto muestran un clip en "Resumen de períodos activos" que abre
  el **visor en modal** (`JustificativoViewer` → `ui/VisorAdjunto`), no una pestaña: en el celular una
  pestaña con un blob PDF se vuelve descarga sin nombre. **El visor tiene zoom** (jefatura 07-10: ahí
  van recetas y certificados con letra chica): botones +/−/ajustar, rueda, doble clic/doble toque y
  pellizco (`touch-action: pan-x pan-y` para que el navegador no agrande la página entera); la vista
  previa antes de confirmar también se abre en grande tocando la imagen o el botón "Ver más grande".
  Tests: `backend/tests/asistencia_justificativo.test.js`.
- El WhatsApp diario enriquece las líneas de ausencia con el rango ("N días: ini → fin"); fallback
  "1 día: fecha" si el estado es de tipo período sin período registrado.

## Categoría de reporte

- `trabajadores.categoria_reporte` ∈ {obra, operaciones, rotativo} (mig 008): agrupa el WhatsApp
  diario y filtra reportes.

## Reporte WhatsApp diario

- Texto: `components/attendance/mensajeAsistenciaDiaria.ts` (función pura, con test); lo arma y envía
  `useAttendanceExport.ts → handleShareWhatsApp`. Permiso `asistencia.enviar_whatsapp`. Emojis permitidos en WhatsApp
  (NO en UI de la app — ahí lucide).
- **Mensaje corto** (2026-12-28, en prueba en staging): obra y fecha, totales por estado en una línea, ausencias
  con nombre y rango, aviso de faltas reiteradas, **cuántos asistieron por cargo** (de más a menos; Operaciones y Personal
  rotativo aparte si hay) y el enlace del Excel al final. Se probó sin los cargos y se pidió que volvieran: no quitarlos.
- **Enlace corto y tarjeta** (mig 176): `POST /asistencias/enlace-reporte` (`asistencia.ver`) crea `/api/r/<código>` de 10
  letras al azar que **vence en 24 horas**; en la tabla `enlaces_reporte` queda solo el SHA-256 del código. Se abre sin
  sesión, igual que el enlace largo, y **nunca lleva Horas Extra**. La página trae las etiquetas `og:` con que WhatsApp arma
  la tarjeta «Descargar Excel de asistencia»: la ve cualquiera del chat, por eso no nombra la obra ni a trabajadores. Al
  abrirla la descarga parte sola. Si no se puede crear el enlace corto, va el largo (`/asistencias/d/:token`).
- **Advertencia si el día no tiene la lista guardada** (Marcos 2026-11-27, caso RIVAS VICUÑA 25-11: la pantalla
  propone «A» a todos y el WhatsApp salió como lista pasada; la campana decía, con razón, que no la pasó). Al tocar
  WhatsApp con una obra elegida, en día hábil, con trabajadores y **sin lista guardada** —misma regla que la campana:
  filas propias; las de licencias/vacaciones/permisos solas no cuentan (`de_periodo` de GET /asistencias/obra/:id),
  o fila para toda la dotación (`components/attendance/listaGuardada.ts`)— sale «Esta asistencia no ha sido
  guardada» (`modals/AvisoAsistenciaNoGuardada`, hoja desde abajo en el celular): **Guardar y enviar** (guarda y
  después arma el mensaje; si el guardado falla no envía), **Enviar sin guardar** o Cancelar. Quien no puede guardar
  (día o mes cerrado, sin `asistencia.guardar`): **Enviar con el aviso** o Cancelar. Enviada sin guardar, el mensaje
  parte con `⚠️ *ASISTENCIA NO GUARDADA EN BÓVEDA*` + «Las «A» son las propuestas por defecto: falta pasarla y
  guardarla.». También sale si la lista estaba guardada pero **se cambió algo sin volver a guardar** (el Guardar está
  en rojo): otro texto («tiene cambios que no se guardaron») y el mensaje dice «Tiene cambios que no se guardaron: lo
  guardado en Bóveda es distinto.». Lista guardada sin cambios, fines de semana y feriados: el botón sigue igual.
  **En el celular (desde 2026-12-15)** el WhatsApp está en la isla de abajo y queda con candado hasta guardar: ahí el
  cartel no sale porque no se puede enviar sin guardar (ver «Pasar lista en el celular»).
- **Color del botón Guardar** (Marcos 2026-11-27: «que el botón … esté en rojo mientras no se guarde y que cuando se
  guarde cambie a color verde para que en terreno sepan»): **rojo** si el día no tiene lista guardada (misma regla de
  arriba) o se cambió algo después de guardar; **verde con visto** cuando lo que se ve es lo guardado; **gris con
  candado** («Cerrado») en un día cerrado para esa persona (`diaCerradoPara`). En el computador lleva texto
  (Guardar / Guardada / Cerrado: al lado está la goma, también roja); en el celular el Guardar vive en la barra de
  abajo de la lista desde el 04-12 (ver «Pasar lista en el celular»). Sin obra elegida,
  cargando, sin trabajadores, fin de semana, feriado o sin `asistencia.guardar`: como siempre. Es el ÚNICO
  recordatorio en la pantalla: Marcos no quiere franjas fijas («para que el cartel no esté todo el tiempo ahí
  molestando»); el cartel solo sale al tocar WhatsApp. Lógica: `estadoBotonGuardar` (`listaGuardada.ts`, con test).
  Reemplaza la luz ámbar de «falta guardar» (`ui/AvisoPendiente`, 2026-10-20). Los permisos de días pasados no cambian
  (jefes de obra siguen con los días del mes en curso, mig 155: Marcos no lo decidió).

## Accesos retirados (03-12-2026, simplificación)

Sin llamador en el frontend (ni en develop ni en main) y retirados: `POST /asistencias/batch`, `PUT /asistencias/:id`
(con su `log_asistencia`, que nadie más escribe), `GET /asistencias/resumen/:obraId`, `GET /asistencias/log/:id`,
`GET|POST /asistencias/horarios/:obraId` (los horarios van por `/config-horarios/obra/:id`) y `GET|POST /config-horarios/`
(config global en `configuracion_asistencia`, sin pantalla). Las tablas no se tocaron. `bulkCreate` conserva la rama
`obraId === 'ALL'` (la usaba `/batch`). Si algo externo los llamaba, ahora recibe 404.
