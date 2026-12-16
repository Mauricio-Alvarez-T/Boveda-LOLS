/**
 * Pila de modales abiertos (a nivel de módulo). Con modales ANIDADOS — kit de ingreso dentro de la revisión
 * de una solicitud, finiquito dentro de desvincular — Escape debe cerrar SOLO el de más arriba: antes cada
 * Modal escuchaba keydown por su cuenta y una sola tecla cerraba los dos (y desmontaba la pantalla de éxito).
 * También la mira la hoja de Actividades: con una ventana encima, Escape es de la ventana.
 */
export const modalesAbiertos: symbol[] = [];
