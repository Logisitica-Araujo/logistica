/***********************************************************************
 * TRASPASOS FADERMEX — 11_Fondos.gs
 * ---------------------------------------------------------------------
 * Fondos con dibujo (🎨). Los dibujos están en el archivo Fondos.html (no en un .gs):
 * Apps Script carga TODOS los .gs en cada petición de la página, y 240 KB de dibujos
 * la hacían lenta. Los .html solo se leen cuando se piden. Cada fondo queda en memoria 6 h.
 ***********************************************************************/
function _fondosArchivo() { return JSON.parse(HtmlService.createHtmlOutputFromFile('Fondos').getContent()); }

/** Un fondo (lo pide la página al elegirlo). No necesita sesión: son solo dibujos. */
function apiFondo(k) {
  return _api(function () {
    k = String(k || '').replace(/[^a-z0-9]/gi, '');
    if (!k) return '';
    const c = CacheService.getScriptCache(), ya = c.get('fondo_' + k);
    if (ya) return ya;
    const todos = _fondosArchivo(), guardar = {};
    Object.keys(todos).forEach(function (x) { if (todos[x].length < 95000) guardar['fondo_' + x] = todos[x]; });
    try { c.putAll(guardar, 21600); } catch (e) { }
    return todos[k] || '';
  });
}
/** Todos (para las muestras del panel 🎨; se piden una vez y la página los guarda). */
function apiFondos() { return _api(function () { return _fondosArchivo(); }); }

/* Versión del paquete (detector de archivos desactualizados) */
var __V11 = '2026-12-03a';
