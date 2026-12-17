# Mapa: ventanas del celular que pasan de hoja a página completa

> Levantado el 2026-12-17 sobre `develop` (4afcd1c1 + 7763c33e). Pedido del dueño: las ventanas de acción del
> celular deben funcionar como **«Nueva solicitud»** de Inventario (página completa), no como la **ficha rápida del
> trabajador** de Asistencia (hoja que sube desde abajo), porque en el iPhone, con el sistema de gestos, muchas veces
> se cerraba el trabajo en curso.

## Los dos formatos

| | Hoja inferior (hoy, casi todo) | Página completa (lo que se quiere) |
|---|---|---|
| Ejemplo | Ficha rápida del trabajador (`workers/WorkerQuickView.tsx`) | Nueva solicitud (`inventario/nuevo-movimiento/NuevoMovimientoWizard.tsx`) |
| Cómo se ve | Sube desde abajo, barrita arriba, X, lo de atrás oscurecido | Ocupa toda la pantalla: «← Volver», título y paso arriba, un solo scroll, botones abajo |
| Se cierra con | Arrastrar la barrita o la cabecera hacia abajo · tocar lo oscuro · X | Solo «Volver» / «Cancelar» (ningún gesto la cierra) |
| Atrás del teléfono | **No lo maneja:** el gesto de atrás o el botón Atrás de Android sacan de la pantalla de atrás y la ventana se pierde con lo escrito | Retrocede un paso; en el primero sale (`useAtrasDelTelefono`) |
| Si la app se cierra | Se pierde todo | Borrador en el teléfono y se retoma solo (`borradorSolicitud.ts`) |

**Por qué hay tantas:** casi todas salen de una sola pieza. En el celular, el `Modal` de `components/ui/Modal.tsx` (L194)
**siempre** es hoja: se cierra al arrastrar más de 150 px (L212), al tocar lo oscuro (L201) o con la X, y no deja una
entrada en el historial. Desde el 2026-12-04 solo se arrastra desde la barrita y la cabecera (`hooks/useArrastreHoja.ts`),
pero los otros dos cierres y el Atrás siguen. Solo 17 formularios preguntan antes de cerrar con cambios
(`useFormDirtyProtection` → `data-modal-dirty`).

**Inventario:** 88 ventanas `Modal` en 73 archivos + 3 hojas propias (ficha rápida, filtros de Gestiones, Actividades).

## Paso 0 — una sola pieza para todas ✅ (2026-12-17)

1. **El Atrás en un hook:** `hooks/useAtrasDelTelefono.ts`, con la lógica pura y sus tests en `utils/pilaPaginas.ts`.
   Ahora es una pila: con dos páginas abiertas (ficha + Editar), el Atrás cierra solo la de arriba. «Nueva solicitud»
   ya lo usa.
2. **La cáscara en una primitiva:** `ui/PaginaMovil.tsx` (`MarcoPagina`, `CabeceraPagina`): `fixed inset-0 z-[1000]
   bg-card` (z de los `Modal`: lo que se abre encima después queda arriba), «← Volver» + título + subtítulo + franja
   segura de arriba, un solo scroll y pie fuera del scroll.
3. **`Modal` con `movil="pagina"`:** bajo 768 px usa `MarcoPagina` en vez de la hoja (`title` → título, `description`
   → subtítulo, `footer` → pie, `headerAction` → derecha). En el computador no cambia nada. **Convertir una ventana es
   poner la opción y probarla** en 360 y 393 px (mirar lo pegado abajo dentro del cuerpo: debe calzar con `px-4`).
4. **Salir con cambios sin guardar** (Volver o Atrás) pregunta, reusando `data-modal-dirty`.
5. **Borrador en el teléfono** solo donde hay mucho que escribir (ya existe en Pedir, Registrar entrega, Pasar lista y
   Factura).

Regla: `docs/reglas/diseno.md` §8.17.

## Nivel 1 — pasar ya (mucho que escribir o marcar, y se usa en terreno con el celular)

| # | Ventana | Dónde se abre | Archivo | Qué se pierde hoy |
|---|---|---|---|---|
| 1 | **Ficha rápida del trabajador** (captura del dueño) | Asistencia (nombre), Gestiones, Inicio, Análisis | `workers/WorkerQuickView.tsx` (hoja propia, L304) | Es la puerta a Editar, Documentos, Vacaciones y Asistencia: al cerrarse se va lo abierto encima |
| 2 | Editar / Registrar trabajador | Gestiones, Asistencia, ficha rápida | `consultas/ConsultasModales.tsx` L68 · `attendance/AttendanceDailyTab.tsx` L967 · `workers/WorkerQuickView.tsx` L708 (`WorkerForm`, ~16 campos) | Datos personales y del contrato |
| 3 | Documentos del trabajador (subir) | Asistencia, ficha rápida | mismos L967 / L708 (`DocumentUploader`) | Archivo elegido y sus datos |
| 4 | Nuevo ingreso · Ficha de solicitud | Gestiones | `consultas/ConsultasModales.tsx` L85 (`SolicitudIngresoForm`) | La ficha entera |
| 5 | Revisar solicitud de ingreso | Gestiones | `consultas/RevisarSolicitudModal.tsx` L543 | Correcciones a la ficha |
| 6 | Registrar entrega / otro viaje (solicitud de materiales) | Inventario → Transferencias | `inventario/TransferenciaDetail.tsx` L708 (`MaterialesRecepcionPanel`) | La observación del viaje |
| 7 | Revisar y aprobar materiales | Inventario → Transferencias | `inventario/TransferenciaDetail.tsx` L695 (`MaterialesAprobacionPanel`) | Cantidades aprobadas por ítem |
| 8 | Calendario / asignar período | Asistencia | `attendance/WorkerCalendarModal.tsx` L245 | El período a medio marcar |
| 9 | Agregar trabajadores (de otra obra / fuera de la lista) | Asistencia → Actividades | `attendance/actividades/AddFromOtherObraModal.tsx` L102 | La selección |
| 10 | Hormigón: registrar uso | Inventario → Bombas | `inventario/BombasHormigonTab.tsx` L465 | ~16 campos |
| 11 | Factura nueva / editar (+ «Crear ítem nuevo» encima) | Inventario → Facturas | `inventario/facturas/FacturaFormModal.tsx` L422 y L642 | Cabecera e ítems (tiene borrador) |
| 12 | Nuevo lote de documentos | Gestiones → Documentos físicos | `documentos-fisicos/NuevoLoteModal.tsx` L128 | Los documentos elegidos |
| 13 | Detalle de lote (el portador confirma, RRHH registra) | Gestiones → Documentos físicos | `documentos-fisicos/LoteDetalleModal.tsx` L144 | Marcas por documento |

Orden sugerido, en tres tandas: **trabajadores** (1–5) ✅ 2026-12-17, **inventario** (6, 7, 10, 11) ✅ 2026-12-17,
**asistencia y lotes** (8, 9, 12, 13) ✅ 2026-12-17. **El nivel 1 está completo.**

> Corrección al levantar la tanda de inventario: en el flujo del catálogo, Aprobar (`AprobarForm`) y Registrar entrega
> (`RecibirForm`, con borrador) **no son ventanas**: van dentro del detalle de la solicitud, que en el celular ya ocupa
> la pantalla. Las ventanas 6 y 7 son las del flujo «Solicitud de materiales».

## Nivel 2 — pasar después (formularios medianos o largos, más de oficina)

| Área | Ventana | Archivo |
|---|---|---|
| Trabajadores | Reingresar trabajador | `workers/ReingresoModal.tsx` L154 |
| | Desvincular trabajador | `workers/DesvincularModal.tsx` L120 |
| Documentos | Carta de aviso de término | `documents/EmitirCartaAvisoModal.tsx` L180 |
| | Kit de ingreso | `documents/EmitirKitModal.tsx` L240 |
| | Carta de amonestación | `documents/EmitirAmonestacionModal.tsx` L99 |
| | Finiquito | `documents/EmitirFiniquitoModal.tsx` L230 |
| Vacaciones | Cargar saldos / Ajuste | `vacaciones/CargarSaldosModal.tsx` L89 · `vacaciones/AjusteVacacionesModal.tsx` L66 |
| Vehículos | Vehículo nuevo / editar (`VehiculoForm`, ~18 campos) | `pages/Vehiculos.tsx` L852 |
| | Empresa · Vender vehículo | `pages/Vehiculos.tsx` L861 · L868 |
| Inventario | Ítem nuevo / editar | `inventario/ResumenToolbar.tsx` L147 · `inventario/InventarioMaestroGrid.tsx` L574 |
| Presupuestos | Cargar gasto (con fotos) · Cobro · Partida · Datos del presupuesto · Importar Excel | `costos/GastoModal.tsx` L177 · `CobroModal.tsx` L86 · `PartidaModal.tsx` L93 · `PorcentajesModal.tsx` L89 · `ImportarExcelModal.tsx` L99 |
| Ideas y soporte | Buzón de ideas (texto + fotos; **se usa desde el celular**) | `ideas/ProponerMejoraModal.tsx` L355 |
| | Cuéntale a soporte qué pasó | `soporte/AvisoSoporte.tsx` L106 |
| | Versión del arreglo · Mover a un apartado · Nuevo apartado | `soporte/ArregloApartados.tsx` L120 · L175 · L226 |
| Configuración | Formularios de tablas: Cargo, Conductor, Empresa, Estado de asistencia, Tipo de ausencia, Tipo de documento, Usuario (**un cambio en `CrudTable` los cubre a todos**) | `ui/CrudTable.tsx` L430 |
| | Crear empresa, obra, cargo o tipo de documento desde Gestiones | `consultas/ConsultasModales.tsx` L163 |
| | Rol · Permisos de una persona · Sueldo por cargo | `settings/matriz/RolesPanel.tsx` L157 · `pages/Settings.tsx` L645 · `settings/CargoSueldoModal.tsx` L87 |
| Sitio web | Publicar · Importar obras · Importar textos · Aprobar video | `sitio-web/PublicarModal.tsx` L111 · `ImportarObrasModal.tsx` L69 · `textos/ImportarTextosModal.tsx` L61 · `textos/VideoSitio.tsx` L268 |

## Nivel 3 — acciones cortas (1 a 3 campos o una decisión): falta decidir

Perder una de estas cuesta poco. **Decisión del dueño:** ¿también página completa (todo igual), o siguen como hoja pero
sin cierre por gesto (solo X / Cancelar)?

Traslado de obra (`attendance/TrasladoObraModal.tsx` L78) · Borrar asistencia (`attendance/modals/BorrarAsistenciaModal.tsx` L127) ·
Rechazar solicitud / recepción (`inventario/TransferenciaDetail.tsx` L720 · L737) · Envío con faltante
(`inventario/FaltanteDecisionModal.tsx` L49) · Resolver o rehacer una diferencia (`inventario/DiscrepanciaDetail.tsx` L626 ·
`DiscrepanciaRehacerModal.tsx` L92) · Finalizar obra (`obras/FinalizarObraModal.tsx` L61) · Cerrar / reabrir obra en
Presupuestos (`costos/CierreObra.tsx` L223 · L274) · Agregar obra a Presupuestos (`costos/AgregarObraModal.tsx` L47) ·
Depurar registro de trabajador (`consultas/ConsultasModales.tsx` L115) · Actualizar solicitud de ingreso
(`documents/ActualizarSolicitudModal.tsx` L45) · Pedir la lista / «ya empezó» (`layout/ListaImportante.tsx` L105) ·
Colores de las marcas (`inventario/FacturasTab.tsx` L462) · Acciones con confirmación del sitio web (`sitio-web/piezas.tsx` L96).

## Se quedan como hoja (no hay trabajo que perder)

- **Confirmaciones:** Eliminar lista, Eliminar documento, ¿Cerrar transferencia?, Guardar cambios del sitio, Borrar
  apartado, Resincronizar, Asistencia no guardada.
- **Avisos al entrar:** Obra que no pasó la lista, Documentos fuera de plazo, Novedades, Cómo permitir los avisos.
- **Solo lectura:** Detalle del registro (Historial), Factura #, Detalle de ítem, Detalle de costos (3), Publicación #,
  Leasing, Vencimientos, Vacaciones pendientes, Resumen de la acción, Visor de adjuntos, Asistencia a actividades
  sugeridas, Mi cuenta, Filtros de Gestiones (`pages/Consultas.tsx` L679, hoja propia).

## Ya están en el formato nuevo

- **Nueva solicitud / Mover** (Inventario): página completa, Atrás por pasos y borrador. Es el modelo.
- **Tanda de asistencia y lotes (2026-12-17):** Calendario / asignar período (también desde la ficha rápida, donde
  queda como página encima), Agregar trabajadores (de otra obra / fuera de la lista, desde Actividades), Nuevo lote y
  Detalle de lote. Las cuatro preguntan antes de salir con algo marcado.
- **Tanda de inventario (2026-12-17):** Registrar entrega / otro viaje y Revisar y aprobar (materiales), Hormigón:
  registrar uso, Factura nueva / editar y «Crear ítem nuevo» encima. Las tres primeras ahora preguntan antes de salir
  con cambios (`useFormDirtyProtection`); la factura, al salir, guarda el borrador como ya hacía con la X. En el
  celular, Revisar y aprobar lleva un solo scroll (la lista ya no tiene el suyo de 52 % del alto).
- **Tanda de trabajadores (2026-12-17):** ficha rápida (página propia bajo 768 px; entre 768 y 1023 sigue la hoja),
  Editar / Registrar trabajador, Documentos, Nuevo ingreso · Ficha de solicitud y Revisar solicitud de ingreso
  (`movil="pagina"`).
- **Pasar lista** (Asistencia): pantalla completa y borrador (`attendance/borradorLista.ts`).
- **Actividades** (`attendance/actividades/HojaActividades.tsx`): casi pantalla entera con flecha (la lista de asistencia
  se asoma arriba, opción de Marcos 2026-12-16). Desde el 2026-12-17 ya no se cierra arrastrando ni tocando lo oscuro, y
  perdió la barrita: sale con la flecha, Escape o el Atrás.

## Decisiones pendientes del dueño

1. Nivel 3: ¿página completa o hoja sin cierre por gesto?
2. Atrás del teléfono en un formulario de un solo paso, con cambios: ¿pregunta antes de salir, o sale y guarda un
   borrador? **Por ahora pregunta** (lo que ya hacía la X).
3. ~~Ficha rápida en el celular: ¿página completa, con Editar y Documentos como páginas encima?~~ Hecho así con la
   tanda de trabajadores («Sí, empieza», 2026-12-17).
