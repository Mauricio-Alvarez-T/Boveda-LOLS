/**
 * Al abrir un tutorial la pantalla parte arriba: sube el primer contenedor desplazado por sobre `desde` (en la app es el
 * de MainLayout, no la ventana). Sin esto, el video se abría donde estaba la tarjeta, con el título y «Volver» ocultos.
 */
export function subirAlComienzo(desde?: Element | null): void {
    let el = desde?.parentElement ?? null;
    while (el && el.scrollTop === 0) el = el.parentElement;
    el?.scrollTo({ top: 0 });
}
