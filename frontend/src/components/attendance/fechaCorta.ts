const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

/** «Jue 04-12» a partir de «2026-12-04»: la fecha de la isla y del menú de «Pasar lista» en el celular. */
export const fechaCorta = (iso: string): string => {
    const d = new Date(iso + 'T12:00:00');
    if (Number.isNaN(d.getTime())) return iso;
    return `${DIAS_CORTOS[d.getDay()]} ${iso.slice(8, 10)}-${iso.slice(5, 7)}`;
};
