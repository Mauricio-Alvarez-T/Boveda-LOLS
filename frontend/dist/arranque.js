/*
 * Lo que corre antes de que arranque la app. Va en un archivo propio y no escrito dentro de index.html porque en
 * producción la política de seguridad (backend/src/config/csp.js: script-src 'self') bloquea el código escrito en el
 * HTML: el modo oscuro parpadeaba en claro y la tipografía no se aplicaba (2026-12-02). Test: src/arranque.test.ts.
 */
(function () {
  // Tema guardado, antes del primer pintado (sin esto, en oscuro se ve la pantalla clara un instante).
  // Por defecto claro: oscuro solo si se eligió 'dark', o 'system' con el sistema en oscuro.
  try {
    var t = localStorage.getItem('sgdl_theme');
    var sysDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (t === 'dark' || (t === 'system' && sysDark)) {
      document.documentElement.classList.add('dark');
    }
  } catch (e) { /* modo privado o almacenamiento bloqueado: queda claro */ }

  // Tipografía sin bloquear (2026-10-21, celular lento): el HTML la pide con `preload` y aquí se aplica como hoja
  // agregada por script, que el navegador no espera para seguir. Mientras llega, la letra del sistema.
  var pre = document.querySelector('link[rel="preload"][as="style"]');
  if (pre) {
    var hoja = document.createElement('link');
    hoja.rel = 'stylesheet';
    hoja.href = pre.href;
    document.head.appendChild(hoja);
  }
})();
