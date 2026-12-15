/**
 * Cabecera de fecha del Registro Diario en el celular (Marcos 2026-12-15): parte plegada en una sola línea
 * («Mar 15-12» + Total + estados) y el selector de fecha se despliega al tocar la fecha.
 */

const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

/** «Jue 04-12» a partir de «2026-12-04». */
export const fechaCorta = (iso: string): string => {
    const d = new Date(iso + 'T12:00:00');
    if (Number.isNaN(d.getTime())) return iso;
    return `${DIAS_CORTOS[d.getDay()]} ${iso.slice(8, 10)}-${iso.slice(5, 7)}`;
};

/** Cuánto hay que bajar la lista, con el selector abierto, para que se pliegue solo. */
export const BAJADA_PARA_PLEGAR = 56;

/**
 * Con el selector abierto, ¿el scroll de la lista lo pliega? `desde` = el punto más alto visto desde que se abrió (se
 * puede abrir con la lista ya bajada). Subir nunca pliega, y el scroll nunca lo ABRE: así achicar o agrandar la
 * cabecera no puede dejarla saltando.
 */
export const plegarAlBajar = (desde: number, scrollTop: number): { plegar: boolean; desde: number } =>
    scrollTop < desde
        ? { plegar: false, desde: scrollTop }
        : { plegar: scrollTop - desde > BAJADA_PARA_PLEGAR, desde };
