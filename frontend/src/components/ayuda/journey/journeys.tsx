import type { LucideIcon } from 'lucide-react';
import {
    FileText, ShoppingBag, Send, Undo2, ArrowLeftRight, Warehouse, ShieldCheck, AlertTriangle,
    CheckSquare, SearchCheck, Truck, Archive, Settings,
    CalendarOff, CopyPlus, FileSpreadsheet, Share2, CalendarClock, CalendarPlus,
    Pencil, ClipboardCheck, Wrench, UserPlus, UserPen, Clock3, Eraser, PackageCheck, ListChecks, PackageOpen, Lightbulb,
} from 'lucide-react';
import type { Origen, Destino } from '../../../utils/inferMovimiento';

/**
 * Catálogo de tutoriales del Centro de ayuda, organizados por FLUJO DE TRABAJO
 * (end-to-end), no por función. Los `disponibles` traen `modo` + `textos` y se
 * recorren con `JourneyRunner` sobre las pantallas reales de la app.
 */
export interface JourneyDef {
    id: string;
    modulo: string;

    /** Nombres ANTERIORES del módulo (p. ej. 'consultas' → hoy 'Gestiones'): el buscador de Ayuda los indexa (buscarJourneys.ts). */

    alias?: string[];
    titulo: string;
    descripcion: string;
    icon: LucideIcon;
    estado: 'disponible' | 'proximamente';
    duracion?: string;
    /** Modo del wizard en el paso "crear" (solo journeys disponibles). */
    modo?: 'pedir' | 'mover';
    /** Ruta preseteada para guiar un flujo de "Mover" (origen/destino + toggle). */
    escenario?: { origen: Origen; destino: Destino; ordenGerencia?: boolean };
    /** true si el flujo nace sin aprobación (envío directo / orden de gerencia) → stepper Crear→Recibir. */
    sinAprobacion?: boolean;
    /** true si el recorrido termina resolviendo una discrepancia (paso extra "Resolver"). */
    conDiscrepancia?: boolean;
    /** Motor que recorre el journey. 'solicitudes' (default) = wizard+detalle; 'asistencia'/'vehiculos'/'consultas' = pantalla real en sandbox. */
    runner?: 'solicitudes' | 'asistencia' | 'vehiculos' | 'consultas';
    /** Flujo concreto del runner de Asistencia: define qué pantalla montar, qué botón resaltar, la instrucción y el recap (ver AsistenciaJourneyRunner). */
    asistenciaFlujo?: 'diaria' | 'traslado' | 'feriado' | 'repetir' | 'export-excel' | 'whatsapp' | 'periodo' | 'actividades';
    /** Flujo concreto del runner de Vehículos (ver VehiculosJourneyRunner). */
    vehiculoFlujo?: 'registrar' | 'editar' | 'documento' | 'revision' | 'mantencion';
    /** Flujo concreto del runner de Gestiones (ver ConsultasJourneyRunner; la clave interna sigue siendo 'consultas'). */
    consultaFlujo?: 'ver-trabajador' | 'ver-doc' | 'registrar' | 'editar';
    /** Textos de ayuda por fase del recorrido. */
    textos?: { crear: string; aprobar: string; recibir: string; fin: string };
    /** Resumen de pasos al completar (si se omite, uno por defecto). */
    recap?: string[];
    /**
     * Video corto del tutorial, grabado en el celular con la app real y datos inventados (18-12-2026):
     * `public/tutoriales/<archivo>.mp4` + su póster `<archivo>.jpg`. Ver `docs/reglas/ayuda.md`.
     */
    video?: {
        archivo: string;
        duracion: string;
        /** El título grande de su portada: se lista en la carpeta de su sección. */
        nombre: string;
        /** El video manda a tocar un botón de ese menú: no se muestra mientras la página no lo tenga (`menusNuevos.ts`). */
        necesita?: 'barra' | 'isla';
    };
    /** true = solo video, sin recorrido interactivo: queda completado al verlo hasta el final. */
    soloVideo?: boolean;
    /**
     * Quién ve el tutorial: basta UNO de estos permisos (como el menú). El Super Administrador ve todos. Sin `permisos`,
     * lo ven todos. Así cada cargo ve solo lo que usa (`journeysVisibles.ts`).
     */
    permisos?: readonly string[];
}

/** Ruta del video (o de su póster) servido desde `public/tutoriales/`. */
export const rutaVideo = (j: Pick<JourneyDef, 'video'>, ext: 'mp4' | 'jpg' = 'mp4'): string | null =>
    j.video ? `/tutoriales/${j.video.archivo}.${ext}` : null;

const FIN = '¡Recorriste el flujo completo! Así se ve de principio a fin en la app real.';

export const JOURNEYS: JourneyDef[] = [
    {
        id: 'catalogo', permisos: ['inventario.transferencias.solicitar', 'inventario.transferencias.aprobar', 'inventario.transferencias.recibir'],
        modulo: 'Solicitudes',
        icon: FileText,
        titulo: 'Solicitar un producto del catálogo',
        video: { archivo: 'solicitudes-catalogo', duracion: '39 s', nombre: 'Pedir del catálogo' },
        descripcion: 'De principio a fin: pedir un material del catálogo, aprobarlo y recibirlo en la obra.',
        estado: 'disponible',
        duracion: 'Interactivo · 4 min',
        modo: 'pedir',
        textos: {
            crear: 'Paso 1 — Crear la solicitud. Elige la obra de destino, agrega ítems del catálogo y crea la solicitud. Tú pides; otra persona decidirá de qué bodega sale.',
            aprobar: 'Paso 2 — Aprobar. La solicitud quedó pendiente. Ahora, como aprobador, revisa y elige de qué bodega(s) sale cada ítem.',
            recibir: 'Paso 3 — Recibir. Ya está aprobada. Cuando el material llega a la obra, registra lo que llegó (un viaje o la entrega completa).',
            fin: FIN,
        },
    },
    {
        id: 'catalogo-materiales', permisos: ['inventario.transferencias.solicitud_materiales', 'inventario.transferencias.aprobar'],
        modulo: 'Solicitudes',
        icon: ShoppingBag,
        titulo: 'Solicitar dentro y fuera del catálogo',
        video: { archivo: 'solicitudes-catalogo-materiales', duracion: '49 s', nombre: 'Pedir fuera del catálogo' },
        descripcion: 'Una solicitud que mezcla ítems del catálogo con materiales que hay que comprar o traer de otra obra.',
        estado: 'disponible',
        duracion: 'Interactivo · 5 min',
        modo: 'pedir',
        textos: {
            crear: 'Paso 1 — Crear. Agrega ítems del catálogo y, en la pestaña "Otros materiales", lo que no está en el catálogo. Luego crea la solicitud.',
            aprobar: 'Paso 2 — Aprobar. Elige el origen de los ítems de catálogo y, para cada material extra, decide si se compra o se trae de otra obra.',
            recibir: 'Paso 3 — Recibir. Registra lo que llegó para cerrar la entrega.',
            fin: FIN,
        },
        recap: [
            'Creaste la solicitud con ítems del catálogo y materiales extra.',
            'Se aprobó: origen de los de catálogo + comprar/traer los materiales.',
            'Se registró la recepción y quedó Recibida.',
        ],
    },

    // Solo video (21-12-2026, Marcos: «un video sobre las pendientes explicando»): qué es Pendientes, Aprobadas y Recibidas.
    {
        id: 'tus-pedidos', permisos: ['inventario.transferencias.solicitar', 'inventario.transferencias.solicitud_materiales'], modulo: 'Solicitudes', icon: ListChecks,
        titulo: 'Ver cómo van tus pedidos',
        descripcion: 'Qué son Pendientes, Aprobadas y Recibidas, y cómo ver en qué paso va cada pedido.',
        alias: ['pendientes', 'aprobadas', 'recibidas', 'estado del pedido'],
        estado: 'disponible', soloVideo: true, video: { archivo: 'solicitudes-pedidos-v2', duracion: '38 s', nombre: 'Tus pedidos' },
    },

    // Solo video (21-12-2026): lo que hace la obra cuando llega el camión. No tiene recorrido propio.
    {
        id: 'recibir-material', permisos: ['inventario.transferencias.recibir'], modulo: 'Solicitudes', icon: PackageCheck,
        titulo: 'Recibir el material en la obra',
        descripcion: 'Cuando llega el camión: contar lo que bajó, anotarlo y cerrar la entrega, o dejarla abierta si faltan viajes.',
        estado: 'disponible', soloVideo: true, video: { archivo: 'solicitudes-recibir', duracion: '44 s', nombre: 'Recibir material' },
    },

    // Solo video (21-12-2026, Marcos: «como recibir segun lo que llego si esta completo o incompleto»): llegó una parte.
    {
        id: 'recibir-parte', permisos: ['inventario.transferencias.recibir'], modulo: 'Solicitudes', icon: PackageOpen,
        titulo: 'Cuando llega solo una parte',
        descripcion: 'El camión trajo solo una parte: anotar lo que llegó, «Faltan más viajes» y, cuando llega el resto, cerrar la entrega.',
        alias: ['incompleto', 'parcial', 'faltan más viajes', 'otro viaje'],
        estado: 'disponible', soloVideo: true, video: { archivo: 'solicitudes-recibir-parte', duracion: '59 s', nombre: 'Llegó una parte' },
    },

    // Solo video (21-12-2026, la jefa le dijo a Marcos que faltaba): programar el hormigón en Inventario → Hormigón.
    // Lo ve quien puede programarlo (`inventario.bombas.crear`: supervisores, prevencionistas, coordinación, gerencia).
    {
        id: 'pedir-hormigon', permisos: ['inventario.bombas.crear'], modulo: 'Inventario', icon: Truck,
        titulo: 'Pedir hormigón',
        descripcion: 'Programar el hormigonado: obra, día, hora de inicio, vibradores y bomba; mandarlo al grupo por WhatsApp y guardarlo.',
        alias: ['bomba', 'hormigonado', 'programar hormigón', 'vibrador', 'hora de inicio'],
        estado: 'disponible', soloVideo: true, video: { archivo: 'inventario-hormigon-v3', duracion: '59 s', nombre: 'Pedir hormigón' },
    },

    // Solo video (21-12-2026, Marcos: «si tienen una idea como escribir o detallar la idea para compartir»). Para todos.
    {
        id: 'compartir-idea', permisos: [], modulo: 'Ideas', icon: Lightbulb,
        titulo: 'Compartir una idea',
        descripcion: 'Cómo contarla para que se entienda: dónde, qué pasa y qué te gustaría; dictarla, sumar un pantallazo y ver si la aceptan.',
        alias: ['idea', 'mejora', 'sugerencia', 'proponer'],
        estado: 'disponible', soloVideo: true, video: { archivo: 'ideas-compartir-v2', duracion: '55 s', nombre: 'Compartir una idea', necesita: 'barra' },
    },

    // ── MOVER (flujos físicos; la ruta se presetea para guiar cada uno) ──
    {
        id: 'envio-directo', permisos: ['inventario.transferencias.push_directo'], modulo: 'Solicitudes', icon: Send,
        titulo: 'Envío directo a una obra',
        descripcion: 'Enviar material de una bodega a una obra sin pasar por aprobación.',
        estado: 'disponible', duracion: 'Interactivo · 3 min', modo: 'mover', sinAprobacion: true,
        escenario: { origen: { tipo: 'bodega', id: 101 }, destino: { tipo: 'obra', id: 1 } },
        textos: {
            crear: 'Paso 1 — Crear el envío. La ruta ya viene puesta (bodega → obra). Agrega los ítems y crea el movimiento. Nace En Tránsito, sin aprobación.',
            aprobar: '',
            recibir: 'Paso 2 — Recibir. Cuando llega a la obra, registra lo que llegó para cerrar.',
            fin: FIN,
        },
        recap: ['Creaste un envío directo de bodega a obra (sin aprobación).', 'Nació En Tránsito, listo para recibir.', 'Se recibió y quedó Recibida.'],
    },
    {
        id: 'devolucion', permisos: ['inventario.transferencias.devolucion'], modulo: 'Solicitudes', icon: Undo2,
        titulo: 'Devolver material a bodega',
        video: { archivo: 'solicitudes-devolucion', duracion: '47 s', nombre: 'Devolver a bodega' },
        descripcion: 'Devolver material sobrante de una obra a una bodega.',
        estado: 'disponible', duracion: 'Interactivo · 4 min', modo: 'mover',
        escenario: { origen: { tipo: 'obra', id: 1 }, destino: { tipo: 'bodega', id: 101 } },
        textos: {
            crear: 'Paso 1 — Crear la devolución. La ruta ya viene puesta (obra → bodega). Agrega lo que devuelves y crea el movimiento.',
            aprobar: 'Paso 2 — Aprobar. Como encargado de bodega, revisa y aprueba la devolución.',
            recibir: 'Paso 3 — Recibir. Registra lo que llegó a bodega para cerrar.',
            fin: FIN,
        },
        recap: ['Creaste una devolución de obra a bodega.', 'Se aprobó.', 'Se recibió en bodega y quedó Recibida.'],
    },
    {
        id: 'traslado-obras', permisos: ['inventario.transferencias.intra_obra'], modulo: 'Solicitudes', icon: ArrowLeftRight,
        titulo: 'Trasladar entre obras',
        video: { archivo: 'solicitudes-traslado-obras', duracion: '54 s', nombre: 'Trasladar a otra obra' },
        descripcion: 'Mover material de una obra a otra.',
        estado: 'disponible', duracion: 'Interactivo · 4 min', modo: 'mover',
        escenario: { origen: { tipo: 'obra', id: 1 }, destino: { tipo: 'obra', id: 2 } },
        textos: {
            crear: 'Paso 1 — Crear el traslado. La ruta ya viene puesta (obra → obra). Agrega los ítems y crea el movimiento.',
            aprobar: 'Paso 2 — Aprobar el traslado entre obras.',
            recibir: 'Paso 3 — Recibir en la obra de destino.',
            fin: FIN,
        },
        recap: ['Creaste un traslado entre obras.', 'Se aprobó.', 'Se recibió y quedó Recibida.'],
    },
    {
        id: 'movimiento-bodegas', permisos: ['inventario.transferencias.intra_bodega'], modulo: 'Solicitudes', icon: Warehouse,
        titulo: 'Mover entre bodegas',
        descripcion: 'Mover material de una bodega a otra.',
        estado: 'disponible', duracion: 'Interactivo · 4 min', modo: 'mover',
        escenario: { origen: { tipo: 'bodega', id: 101 }, destino: { tipo: 'bodega', id: 102 } },
        textos: {
            crear: 'Paso 1 — Crear el movimiento entre bodegas. La ruta ya viene puesta. Agrega los ítems y crea el movimiento.',
            aprobar: 'Paso 2 — Aprobar el movimiento entre bodegas.',
            recibir: 'Paso 3 — Recibir en la bodega de destino.',
            fin: FIN,
        },
        recap: ['Creaste un movimiento entre bodegas.', 'Se aprobó.', 'Se recibió y quedó Recibida.'],
    },
    {
        id: 'orden-gerencia', permisos: ['inventario.transferencias.orden_gerencia'], modulo: 'Solicitudes', icon: ShieldCheck,
        titulo: 'Orden de gerencia',
        descripcion: 'Movimiento ejecutivo que omite la aprobación (requiere motivo).',
        estado: 'disponible', duracion: 'Interactivo · 3 min', modo: 'mover', sinAprobacion: true,
        escenario: { origen: { tipo: 'bodega', id: 101 }, destino: { tipo: 'obra', id: 1 }, ordenGerencia: true },
        textos: {
            crear: 'Paso 1 — Emitir la orden. La ruta viene puesta y el modo "Orden de gerencia" activado. Escribe el motivo (obligatorio) y crea el movimiento. Omite la aprobación.',
            aprobar: '',
            recibir: 'Paso 2 — Recibir. Registra lo que llegó para cerrar.',
            fin: FIN,
        },
        recap: ['Emitiste una orden de gerencia (con motivo, sin aprobación).', 'Nació En Tránsito.', 'Se recibió y quedó Recibida.'],
    },

    {
        id: 'discrepancias', permisos: ['inventario.transferencias.diferencias_ver'], modulo: 'Solicitudes', icon: AlertTriangle,
        titulo: 'Resolver una discrepancia',
        descripcion: 'Cuando quien recibe declara otra cantidad: al stock entra lo enviado y la diferencia queda pendiente para aprobarla o rechazarla.',
        estado: 'disponible', duracion: 'Interactivo · 5 min', modo: 'pedir', conDiscrepancia: true,
        textos: {
            crear: 'Paso 1 — Crear la solicitud (catálogo) como siempre.',
            aprobar: 'Paso 2 — Aprobar la solicitud.',
            recibir: 'Paso 3 — Recibir MENOS de lo enviado (baja una cantidad) y pulsa "Esta es toda la entrega". Eso genera una discrepancia.',
            fin: FIN,
        },
        recap: [
            'Creaste y aprobaste una solicitud.',
            'Al recibir se declaró menos de lo enviado → al stock entró lo enviado y la diferencia quedó pendiente.',
            'La resolviste: aprobar suma o resta lo declarado (destino y origen); descartar deja lo enviado.',
        ],
    },

    // ── Otros módulos ──
    {
        id: 'asistencia', permisos: ['asistencia.guardar'], modulo: 'Asistencia', icon: CheckSquare,
        titulo: 'Registrar asistencia diaria',
        video: { archivo: 'asistencia-pasar-la-lista', duracion: '38 s', nombre: 'Pasar la lista' },
        descripcion: 'Marcar el estado de cada trabajador del día y guardar.',
        estado: 'disponible', duracion: 'Interactivo · 3 min', runner: 'asistencia', asistenciaFlujo: 'diaria',
    },
    {
        id: 'asistencia-ji', permisos: ['asistencia.guardar'], modulo: 'Asistencia', icon: Clock3,
        titulo: 'Jornada incompleta (JI)',
        descripcion: 'Cuando alguien trabajó menos horas: JI trae el horario de la obra y solo se baja la hora de salida.',
        estado: 'disponible', soloVideo: true, video: { archivo: 'asistencia-jornada-incompleta', duracion: '29 s', nombre: 'Jornada incompleta' },
    },
    {
        id: 'asistencia-corregir', permisos: ['asistencia.guardar'], modulo: 'Asistencia', icon: Eraser,
        titulo: 'Corregir una lista ya guardada',
        descripcion: 'Si la guardaste con un error: Corregir, cambiar la letra, guardar otra vez y mandarla de nuevo.',
        estado: 'disponible', soloVideo: true, video: { archivo: 'asistencia-corregir', duracion: '32 s', nombre: 'Corregir la lista' },
    },
    {
        id: 'asistencia-traslado', permisos: ['asistencia.guardar'], modulo: 'Asistencia', icon: ArrowLeftRight,
        titulo: 'Trasladar un trabajador de obra',
        video: { archivo: 'asistencia-traslado', duracion: '35 s', nombre: 'Traslado de obra' },
        descripcion: 'Marcar a alguien con estado TO y enviarlo a otra obra desde la asistencia del día.',
        estado: 'disponible', duracion: 'Interactivo · 3 min', runner: 'asistencia', asistenciaFlujo: 'traslado',
    },
    {
        id: 'asistencia-periodo', permisos: ['asistencia.periodo.crear'], modulo: 'Asistencia', icon: CalendarClock,
        titulo: 'Justificar una ausencia por período',
        video: { archivo: 'asistencia-periodo', duracion: '46 s', nombre: 'Justificar por período' },
        descripcion: 'Asignar Vacaciones, Licencia u otra ausencia a un rango de días desde el calendario del trabajador.',
        estado: 'disponible', duracion: 'Interactivo · 4 min', runner: 'asistencia', asistenciaFlujo: 'periodo',
    },
    {
        id: 'asistencia-feriado', permisos: ['asistencia.feriado.gestionar'], modulo: 'Asistencia', icon: CalendarOff,
        titulo: 'Marcar un día como feriado',
        descripcion: 'Declarar un feriado para la obra (y cómo quitarlo) desde la pantalla diaria.',
        estado: 'disponible', duracion: 'Interactivo · 2 min', runner: 'asistencia', asistenciaFlujo: 'feriado',
    },
    {
        id: 'asistencia-repetir', permisos: ['asistencia.guardar'], modulo: 'Asistencia', icon: CopyPlus,
        titulo: 'Repetir el día anterior',
        descripcion: 'Copiar la asistencia del último día laboral para no marcar todo de nuevo; luego revisas y guardas.',
        estado: 'disponible', duracion: 'Interactivo · 2 min', runner: 'asistencia', asistenciaFlujo: 'repetir',
    },
    {
        id: 'asistencia-actividades', permisos: ['asistencia.actividades_sugeridas.crear'], modulo: 'Asistencia', icon: CalendarPlus,
        titulo: 'Armar una lista de actividades sugeridas y registrar asistencia',
        video: { archivo: 'asistencia-actividades', duracion: '51 s', nombre: 'Actividades sugeridas', necesita: 'isla' },
        descripcion: 'Crear la lista de trabajadores en actividades sugeridas de una semana y luego marcar quién asistió.',
        estado: 'disponible', duracion: 'Interactivo · 4 min', runner: 'asistencia', asistenciaFlujo: 'actividades',
    },
    {
        id: 'asistencia-excel', permisos: ['asistencia.exportar_excel'], modulo: 'Asistencia', icon: FileSpreadsheet,
        titulo: 'Exportar el reporte a Excel',
        video: { archivo: 'asistencia-reporte-excel', duracion: '38 s', nombre: 'Reporte del mes', necesita: 'isla' },
        descripcion: 'Descargar el reporte mensual de asistencia en una planilla Excel.',
        estado: 'disponible', duracion: 'Interactivo · 1 min', runner: 'asistencia', asistenciaFlujo: 'export-excel',
    },
    {
        id: 'asistencia-whatsapp', permisos: ['asistencia.enviar_whatsapp'], modulo: 'Asistencia', icon: Share2,
        titulo: 'Compartir la asistencia por WhatsApp',
        video: { archivo: 'asistencia-whatsapp', duracion: '25 s', nombre: 'La lista por WhatsApp' },
        descripcion: 'Generar el resumen del día y compartirlo por WhatsApp con un toque.',
        estado: 'disponible', duracion: 'Interactivo · 2 min', runner: 'asistencia', asistenciaFlujo: 'whatsapp',
    },
    {
        id: 'consulta-trabajador', permisos: ['trabajadores.ver'], modulo: 'Gestiones', alias: ['consultas'], icon: SearchCheck,
        titulo: 'Consultar un trabajador',
        video: { archivo: 'gestiones-consultar-trabajador-v2', duracion: '37 s', nombre: 'Buscar un trabajador', necesita: 'barra' },
        descripcion: 'Buscar un trabajador y abrir su ficha (datos, contacto y documentación).',
        estado: 'disponible', duracion: 'Interactivo · 2 min', runner: 'consultas', consultaFlujo: 'ver-trabajador',
    },
    {
        id: 'consulta-documento', permisos: ['documentos.ver'], modulo: 'Gestiones', alias: ['consultas'], icon: FileText,
        titulo: 'Ver los documentos de un trabajador',
        video: { archivo: 'gestiones-ver-documentos', duracion: '30 s', nombre: 'Ver sus documentos' },
        descripcion: 'Abrir la ficha de un trabajador y ver uno de sus documentos.',
        estado: 'disponible', duracion: 'Interactivo · 2 min', runner: 'consultas', consultaFlujo: 'ver-doc',
    },
    {
        id: 'consulta-registrar', permisos: ['trabajadores.crear', 'trabajadores.solicitud.crear'], modulo: 'Gestiones', alias: ['consultas'], icon: UserPlus,
        titulo: 'Registrar un trabajador',
        video: { archivo: 'gestiones-pedir-ingreso', duracion: '50 s', nombre: 'Pedir un ingreso' },
        descripcion: 'Dar de alta un trabajador nuevo con sus datos, empresa, obra y cargo.',
        estado: 'disponible', duracion: 'Interactivo · 3 min', runner: 'consultas', consultaFlujo: 'registrar',
    },
    {
        id: 'consulta-editar', permisos: ['trabajadores.editar'], modulo: 'Gestiones', alias: ['consultas'], icon: UserPen,
        titulo: 'Editar un trabajador',
        descripcion: 'Actualizar los datos de un trabajador existente.',
        estado: 'disponible', duracion: 'Interactivo · 2 min', runner: 'consultas', consultaFlujo: 'editar',
    },
    {
        id: 'vehiculo-registrar', permisos: ['vehiculos.crear'], modulo: 'Vehículos', icon: Truck,
        titulo: 'Registrar un vehículo',
        descripcion: 'Dar de alta un vehículo en una empresa de flota: patente, marca, modelo y datos.',
        estado: 'disponible', duracion: 'Interactivo · 3 min', runner: 'vehiculos', vehiculoFlujo: 'registrar',
    },
    {
        id: 'vehiculo-editar', permisos: ['vehiculos.editar'], modulo: 'Vehículos', icon: Pencil,
        titulo: 'Editar un vehículo',
        descripcion: 'Actualizar los datos de un vehículo existente (conductor, kilómetros, etc.).',
        estado: 'disponible', duracion: 'Interactivo · 2 min', runner: 'vehiculos', vehiculoFlujo: 'editar',
    },
    {
        id: 'vehiculo-documento', permisos: ['vehiculos.crear', 'vehiculos.editar'], modulo: 'Vehículos', icon: FileText,
        titulo: 'Subir un documento del vehículo',
        descripcion: 'Adjuntar el permiso de circulación, seguro u otro documento a un vehículo.',
        estado: 'disponible', duracion: 'Interactivo · 2 min', runner: 'vehiculos', vehiculoFlujo: 'documento',
    },
    {
        id: 'vehiculo-revision', permisos: ['vehiculos.crear'], modulo: 'Vehículos', icon: ClipboardCheck,
        titulo: 'Registrar una revisión técnica',
        descripcion: 'Anotar la revisión técnica (o de gases) de un vehículo y su vencimiento, con aviso por correo.',
        estado: 'disponible', duracion: 'Interactivo · 3 min', runner: 'vehiculos', vehiculoFlujo: 'revision',
    },
    {
        id: 'vehiculo-mantencion', permisos: ['vehiculos.crear'], modulo: 'Vehículos', icon: Wrench,
        titulo: 'Registrar una mantención',
        descripcion: 'Dejar registro de una mantención del vehículo y agendar la próxima con aviso por correo.',
        estado: 'disponible', duracion: 'Interactivo · 3 min', runner: 'vehiculos', vehiculoFlujo: 'mantencion',
    },
    { id: 'obras', permisos: ['obras.ver'], modulo: 'Obras', icon: Archive, titulo: 'Obras finalizadas', descripcion: 'Consultar el historial de obras ya terminadas.', estado: 'proximamente' },
    { id: 'configuracion', permisos: ['usuarios.ver'], modulo: 'Configuración', icon: Settings, titulo: 'Configuración del sistema', descripcion: 'Usuarios, roles, empresas, obras y catálogos.', estado: 'proximamente' },
];
