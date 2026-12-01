/**
 * Piezas puras de la página Gestiones (pages/Consultas.tsx) y de sus modales (ConsultasModales.tsx).
 * Sin JSX ni imports de componentes: el jest del front solo corre `.ts`.
 */

/** DATE de MySQL llega como 'YYYY-MM-DD' (o ISO datetime) → DD/MM/YYYY legible. */
export const formatFechaIngreso = (f?: string | null): string | null => {
    if (!f) return null;
    const [y, m, d] = String(f).slice(0, 10).split('-');
    return y && m && d ? `${d}/${m}/${y}` : null;
};

/** Etiqueta legible (MM/AAAA) del filtro «cumplen 10 meses» (YYYY-MM); vacío si no hay mes válido. */
export const etiquetaAniversario = (mes: string): string => {
    const m = /^(\d{4})-(\d{1,2})$/.exec(mes);
    return m ? `${m[2].padStart(2, '0')}/${m[1]}` : '';
};

export type TipoModalCatalogo = 'empresa' | 'obra' | 'cargo' | 'tipodoc';

export interface ModalCatalogo {
    tipo: TipoModalCatalogo;
    titulo: string;
    /** `id` del <form> que envía el botón de la cabecera (lo define cada formulario de Configuración). */
    formId: string;
    boton: string;
    /** Al guardar, ¿se recargan los catálogos de los filtros? Tipo de documento no: no alimenta esos selects. */
    recargaCatalogos: boolean;
}

/** Los cuatro «Crear» de catálogo que se abren desde Gestiones: mismo modal, cambia el formulario. */
export const MODALES_CATALOGO: readonly ModalCatalogo[] = [
    { tipo: 'empresa', titulo: 'Nueva Empresa', formId: 'empresa-form', boton: 'Guardar', recargaCatalogos: true },
    { tipo: 'obra', titulo: 'Nueva Obra / Proyecto', formId: 'obra-form', boton: 'Guardar', recargaCatalogos: true },
    { tipo: 'cargo', titulo: 'Nuevo Cargo', formId: 'cargo-form', boton: 'Crear', recargaCatalogos: true },
    { tipo: 'tipodoc', titulo: 'Nuevo Tipo de Documento', formId: 'tipodoc-form', boton: 'Guardar', recargaCatalogos: false },
];
