# Ayuda (Centro de ayuda) — Reglas

Pantalla `/ayuda` (`frontend/src/pages/CentroAyuda.tsx`). Catálogo de tutoriales en
`frontend/src/components/ayuda/journey/journeys.tsx` (`JOURNEYS`), uno por tarea, agrupados por módulo.

## 1. Quién ve cada tutorial (18-12-2026)

- Cada tutorial declara `permisos`: lo ve quien tenga **uno** de ellos (igual que el menú). Así cada cargo ve solo lo
  que usa: por ejemplo, un Supervisor de Obra ve los de la lista diaria pero no los de feriados ni vehículos.
- El **Super Administrador (rol 1) ve todos**. Para revisar lo que ve otra persona: Soporte → «Ver como».
- **RR.HH. también ve todos** (Marcos 21-12-2026, mig 174): Daphne no veía los de Inventario, y Paula, Matías y Daphne
  son quienes responden las dudas de la gente. Es el permiso `ayuda.ver_todos` («Ver todos los tutoriales de Ayuda»,
  del rol RR.HH.; a otra persona se le da en Configuración). Arriba dice «Aquí ves todos, para ayudar a quien tenga dudas» en vez de «los de tu cargo».
- Sin `permisos` lo verían todos; el test exige que todo tutorial los declare y que cada permiso exista en
  `backend/src/config/permisos.config.js` (un permiso mal escrito lo escondería a todos menos al Super Administrador).
- Regla pura con test: `journeysVisibles.ts` / `journeysVisibles.test.ts`. Aplica en celular y computador.
- El menú «Ayuda» sigue visible para todos (`menuLateral.ts`); si una persona no tiene ningún tutorial, ve
  «Todavía no hay videos para tu cargo».

## 2. Videos cortos

- **Solo videos** (Marcos 22-12-2026: «solo los videos por el momento, separados con las carpetas, y saca lo que tenía
  como tipo de ayuda»). Se quitó la parte «Paso a paso» (avance, buscador, tarjetas y recorridos) y el botón «Practicar
  paso a paso» de cada video. El código de los recorridos sigue en `components/ayuda` sin uso, por si se quieren de
  vuelta. Quedan sin ninguna ayuda las 12 tareas que no tienen video: las 5 de vehículos, feriado, repetir día, editar
  trabajador, envío directo, entre bodegas, orden de gerencia y discrepancias.
- **Un video no se muestra si nombra un botón que esa página no tiene** (22-12-2026). `video.necesita` = `barra` («Su
  barra», la de abajo) o `isla` (el botón negro de Asistencia); `menusNuevos.ts` mira al compilar si ese menú existe.
  Son cuatro: «Reporte del mes», «Actividades sugeridas», «Buscar un trabajador» y «Compartir una idea». En test se ven;
  en la página real aparecen solos cuando llegue el menú nuevo del celular.
- **Videos en carpetas por sección** (Marcos 21-12-2026, eligió la «C · Carpetas» de la maqueta: «carpetas por
  sección me gustó esa vista»): una carpeta por sección con tres portadas en abanico, cuántos videos y cuánto duran,
  y los nombres cortos (`video.nombre` = el título grande de la portada). Orden de la barra: Asistencia, Gestiones,
  Inventario; los de Solicitudes van en **Inventario** (así dicen sus portadas). Al tocarla, solo sus videos y «Todas
  las secciones» para volver; el Atrás del teléfono también vuelve, sin salir de Ayuda (la
  carpeta y el video van en la dirección: `?seccion=…&video=…`); al terminar un video se sigue
  en la misma carpeta. Quien tiene videos de UNA sola sección los ve directo, sin carpeta. En el computador las
  carpetas van lado a lado (3). Lógica y tests: `journey/carpetasVideos.ts`.
- **Cada video:** una portada (2 columnas en el celular, 6 en el computador), sin texto debajo (la portada trae el
  nombre). Tocarla abre el video y parte solo. Lo visto lleva «✓ Visto».
- Archivos en `frontend/public/tutoriales/<archivo>.mp4` + póster `<archivo>.jpg` (720×1280, ~1,5 MB). El test revisa
  que existan. El reproductor usa `preload="none"`: el video se baja solo cuando la persona lo toca (datos móviles).
- Visto hasta el final = queda anotado como visto en su cuenta (`tutorial_progreso`).
- Cómo se hacen (molde de recetas, voz, compresión): fuera del repo, en `Downloads\tutoriales-boveda\fuente\molde`
  (LEEME.md). Cada video muestra también cómo se corrige un error (regla de Marcos, 17-12-2026).
- El repo es público: los videos solo pueden llevar datos inventados.
- **Solo tareas que se hacen en el celular** (Marcos 18-12-2026: «Solo los de celular»). Cuáles quedan fuera es una
  propuesta, por confirmar con él: sin video, con su recorrido paso a paso, feriado y repetir día (no existen en el
  celular), registrar y editar trabajador, vehículos, envío directo, entre bodegas, orden de gerencia y discrepancias.
  Período sí existe en el celular: Marcos decidió hacerlo (18-12-2026); video «Justificar una ausencia por período»
  (20-12-2026, `recetas/10-periodo.mjs`; el error: partir un día tarde, se ve en el resumen y se elige de nuevo). Solicitudes (19-12-2026): hechos con la pantalla de Inventario de hoy
  pedir del catálogo, pedir fuera del catálogo, devolver a bodega y trasladar a otra obra (solo lo que hace la persona
  de obra en el celular; la aprobación se nombra, no se muestra). Si cambia el diseño de Inventario en el celular, se
  vuelven a grabar con las mismas recetas (`recetas/11` a `14` del molde).
  «Recibir el material en la obra» (21-12-2026, Marcos: «Sí, hazlo hoy»): solo video (`soloVideo`, no hay recorrido),
  `recetas/16-recibir-material.mjs`; el error real: anota 3 en vez de 30, la app avisa «Declaras menos de lo enviado»,
  Cancelar, corregir y cerrar. En la app el formulario de recibir NO se abre como ventana: sale al final del detalle y
  la pantalla no baja sola (el video lo dice: «baja hasta el final»).
  «Pedir hormigón» (21-12-2026, la jefa le dijo a Marcos que faltaba): solo video, en la carpeta Inventario,
  `recetas/17-pedir-hormigon.mjs`; Inventario → Hormigón → «+» → obra, día, trabajo, hormigón y m³; el error real:
  Guardar sin tipo de bomba → «Indica el tipo de bomba» en rojo; luego bomba y origen, WhatsApp al grupo y Guardar (el
  botón de WhatsApp solo está dentro del formulario, por eso va antes de Guardar). Lo ve quien tiene
  `inventario.bombas.crear`. El 22-12-2026 Marcos pidió sumar la hora y el vibrador: después de los m³ se pone la hora de
  inicio y se escribe el tipo de vibrador y de quién es (la app no tiene opción «no necesito»: se deja vacío). La app
  NO tiene hora de término; Marcos eligió mostrar solo la de inicio y no agregar el campo.
  Pedidos de Marcos del 21-12-2026 («un video sobre las pendientes explicando y como recibir segun lo que llego si
  esta completo o incompleto» y «otro sobre si tienen una idea como escribir o detallar la idea»), cada uno de menos de un
  minuto, solo video:
  · «Tus pedidos» (`recetas/18-tus-pedidos.mjs`): Pendientes = esperan aprobación, tocar uno muestra su paso; el error:
    buscarlo en Pendientes cuando ya lo aprobaron → Aprobadas (vienen en camino) → Recibidas. Ojo: el filtro del servidor
    es por estado exacto, así que un pedido «Entrega en curso» (llegó una parte) solo sale en «Todas».
  · «Llegó una parte» (`recetas/19-llego-una-parte.mjs`): el completo ya lo enseña «Recibir material»; aquí llegan 20 de
    30 puntales; el error: «Esta es toda la entrega» → «Declaras menos de lo enviado» → Cancelar → «Faltan más viajes»;
    el segundo viaje trae lo que faltaba y se cierra.
  · «Compartir una idea» (`recetas/20-compartir-idea.mjs`, carpeta **Ideas**, para todos): desde la pantalla de la que se
    habla, Todo → Su idea (la app manda sola la pantalla y la obra); el error: escribir solo «No me gusta la
    asistencia» → contar dónde, qué pasa y qué le gustaría; Dictar y pantallazo; Mis ideas. Una carpeta de un solo
    video muestra una sola portada.
  «Registrar un trabajador» (20-12-2026): video de lo que hace la obra en el celular, pedir el ingreso con la Ficha de
  solicitud (`recetas/15-pedir-ingreso.mjs`; el error real: el calendario del Android deja el año de hoy en la fecha de
  nacimiento → rojo, no deja enviar → se corrige el año). Dar de alta en la oficina sigue sin video.

## 3. Aviso «Videos nuevos» al entrar (22-12-2026)

- Marcos: «mañana cuando inicien sesión todos, según su perfil de trabajo, le llegue la notificación de los videos
  nuevos… pero solo una vez que le aparezca, si quieren ver o si no cerrar ventana, pero que todos sepan».
- Sale **una vez por persona**, desde el **23-12-2026** (en test, desde ya), con cuántos videos tiene **su cargo** y de qué
  secciones. Botones «Ver los videos» (lleva a Ayuda) y «Cerrar».
- «Una vez» se anota en su cuenta (`tutorial_progreso`, id `aviso-videos-2026-12`) al mostrarse: no se repite aunque
  cambie de equipo. Sale en el celular y en el computador.
- Espera su turno si hay otra ventana abierta (documentos fuera de plazo, obras sin lista…). No sale en «Ver como» ni
  estando en Ayuda; si el servidor no responde, no sale y se intenta la próxima vez.
- Para avisar de otra tanda: clave y fecha nuevas en `avisoVideos.ts` (con test).

## 4. Traslado de obra

- En la app real, trasladar (TO) con marcas SIN guardar las borra; por eso el video y el recorrido dicen «guarda
  primero». No hay botón para deshacer un traslado.
