/**
 * Abre la vista previa de impresión del navegador con un documento HTML COMPLETO (ya envuelto por
 * el servidor: GET /documentos-laborales/:id/html). El usuario imprime o "Guarda como PDF".
 * Iframe oculto para evitar bloqueadores de pop-ups. Sucesor de utils/downloadWord.ts (la
 * generación pasó al backend en el plan Gestiones B2).
 */

/**
 * Sin la fecha, el título, el link de Bóveda ni el número de página que el navegador pone en los márgenes al imprimir
 * (Marcos 2026-12-02, probando la carta de aviso: «no puede aparecer en un documento de estos»). Declarar las cajas del
 * margen de la hoja (vacías) hace que Chrome/Edge no pongan sus encabezados y pies; los márgenes del documento no
 * cambian. Solo al imprimir: el Word descargado sale igual. Otro navegador lo ignora (ahí: «Más ajustes» → quitar
 * «Encabezados y pies de página»).
 */
const CAJAS_MARGEN = ['top-left-corner', 'top-left', 'top-center', 'top-right', 'top-right-corner',
    'bottom-left-corner', 'bottom-left', 'bottom-center', 'bottom-right', 'bottom-right-corner'];
export const CSS_SIN_ENCABEZADO_NAVEGADOR = `@page { ${CAJAS_MARGEN.map(c => `@${c} { content: ""; }`).join(' ')} }`;

/** El HTML del documento con ese CSS al final del <head> (o al principio, si no trae <head>). */
export function sinEncabezadoNavegador(htmlCompleto: string): string {
    const estilo = `<style>${CSS_SIN_ENCABEZADO_NAVEGADOR}</style>`;
    const i = htmlCompleto.search(/<\/head>/i);
    return i >= 0 ? htmlCompleto.slice(0, i) + estilo + htmlCompleto.slice(i) : estilo + htmlCompleto;
}

export function printDoc(htmlCompleto: string) {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) { document.body.removeChild(iframe); return; }
    doc.open();
    doc.write(sinEncabezadoNavegador(htmlCompleto));
    doc.close();

    // Contenido 100% inline (logo en data URI, sin recursos externos) → listo casi de inmediato.
    setTimeout(() => {
        try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
        } finally {
            setTimeout(() => { if (iframe.parentNode) document.body.removeChild(iframe); }, 1500);
        }
    }, 300);
}
