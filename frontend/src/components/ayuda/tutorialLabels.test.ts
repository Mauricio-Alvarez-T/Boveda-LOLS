import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * Guard anti-drift: el realce (spotlight) de los tutoriales ubica los botones de las
 * pantallas reales POR SU TEXTO. Si alguien renombra uno de estos botones en
 * producción, el tutorial se rompe en silencio (tsc no lo ve: es un string). Este
 * test lee el SOURCE de cada componente real y exige que la etiqueta siga existiendo.
 * Si falla: actualizar el componente o la etiqueta-objetivo en los runners de Ayuda.
 */
const src = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

const CASOS: Array<{ archivo: string; etiquetas: string[] }> = [
    { archivo: 'inventario/nuevo-movimiento/NuevoMovimientoWizardView.tsx', etiquetas: ['Crear solicitud', 'Crear movimiento', 'Siguiente'] },
    { archivo: 'inventario/TransferenciaActionsMenu.tsx', etiquetas: ['Revisar y aprobar', 'Registrar lo que llegó'] },
    { archivo: 'inventario/transferencia-detail/RecibirForm.tsx', etiquetas: ['Esta es toda la entrega', 'Faltan más viajes'] },
    { archivo: 'inventario/transferencia-detail/AprobarForm.tsx', etiquetas: ['Confirmar Aprobación'] },
    { archivo: 'inventario/transferencia-detail/MaterialesRecepcionPanel.tsx', etiquetas: ['Cerrar entrega (total)', 'Registrar viaje (parcial)'] },
    // Botones del modal: aprobar / rechazar lo declarado (2026-10-21; antes «Confirmar» con causa).
    { archivo: 'inventario/DiscrepanciaDetail.tsx', etiquetas: ['Resolver', 'Descartar', 'Aprobar y ajustar stock', 'Rechazar lo declarado'] },
    // Asistencia — pantalla diaria y acciones del header (icon-only: texto en title/aria-label).
    { archivo: 'attendance/ui/AttendanceHeaderActions.tsx', etiquetas: ['Guardar', 'Marcar Feriado', 'Quitar Feriado', 'Repetir día anterior', 'Reporte Mensual', 'Compartir por WhatsApp'] },
    // Celular (9A, 2026-12-15): el reporte está en el menú de la isla; el tutorial resalta antes el botón que lo abre.
    { archivo: 'attendance/ui/MenuIslaMovil.tsx', etiquetas: ['Reporte Mensual'] },
    { archivo: 'attendance/ui/IslaGuardarMovil.tsx', etiquetas: ['Fecha, obra y más opciones'] },
    { archivo: 'attendance/TrasladoObraModal.tsx', etiquetas: ['Completar Traslado'] },
    { archivo: 'attendance/WorkerCalendarModal.tsx', etiquetas: ['Confirmar Período'] },
    { archivo: 'attendance/actividades/ActividadesSugeridasList.tsx', etiquetas: ['Nueva lista'] },
    { archivo: 'attendance/actividades/ActividadSugeridaForm.tsx', etiquetas: ['Crear lista'] },
    { archivo: 'attendance/actividades/ActividadSugeridaAsistencia.tsx', etiquetas: ['Guardar asistencia'] },
    // Vehículos — página (lista/modal) y panel de documentos.
    { archivo: '../pages/Vehiculos.tsx', etiquetas: ['Nuevo vehículo', 'Editar vehículo', 'Guardar'] },
    { archivo: 'vehiculos/VehiculoDocumentos.tsx', etiquetas: ['Agregar', 'Subir documento', 'Guardar registro'] },
    // Gestiones (archivo pages/Consultas.tsx; rename solo de etiqueta 2026-09-11) — página + CreatePanel + ficha.

    { archivo: '../pages/Consultas.tsx', etiquetas: ['Gestiones', 'CREAR'] },
    // «Guardar» del modal de trabajador: los modales de la página viven en ConsultasModales.tsx desde 2026-12-01.
    { archivo: 'consultas/ConsultasModales.tsx', etiquetas: ['Guardar'] },
    { archivo: 'consultas/TrabajadoresGrilla.tsx', etiquetas: ['Editar trabajador'] },

    // Las etiquetas del menú lateral viven en menuLateral.ts desde 2026-10-23 (la regla pura que comparten el Sidebar
    // y la ficha de Soporte · usuarios); el Sidebar solo les pone ícono y contador.
    { archivo: 'layout/menuLateral.ts', etiquetas: ["label: 'Gestiones'"] },
    { archivo: 'consultas/crearItems.ts', etiquetas: ['Trabajador', 'Nuevo ingreso'] },
    { archivo: 'workers/WorkerQuickView.tsx', etiquetas: ['Ver documento'] },
];

describe('etiquetas de botones que los tutoriales resaltan (no romper en silencio)', () => {
    CASOS.forEach(({ archivo, etiquetas }) => {
        const contenido = src(archivo);
        etiquetas.forEach(lbl => {
            it(`${archivo} contiene "${lbl}"`, () => {
                expect(contenido).toContain(lbl);
            });
        });
    });
});
