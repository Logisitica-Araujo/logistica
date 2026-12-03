/***********************************************************************
 * TRASPASOS FADERMEX — 11_Fondos.gs
 * ---------------------------------------------------------------------
 * Fondos con dibujo (🎨). Los dibujos están en el archivo Fondos.html (no en un .gs):
 * Apps Script carga TODOS los .gs en cada petición de la página, y 240 KB de dibujos
 * la hacían lenta. Los .html solo se leen cuando se piden. Cada fondo queda en memoria 6 h.
 ***********************************************************************/
function _fondosArchivo() { return JSON.parse(HtmlService.createHtmlOutputFromFile('Fondos').getContent()); }
/** Versión de Fondos.html (para el detector de archivos desactualizados); 10 min en memoria. */
function _fondosVer() {
  const c = CacheService.getScriptCache(); let v = c.get('fondos_ver');
  if (!v) { try { v = String(_fondosArchivo()._ver || 'sin versión'); } catch (e) { v = ''; } c.put('fondos_ver', v || '-', 600); }
  return v === '-' ? '' : v;
}

/** Un fondo (lo pide la página al elegirlo). No necesita sesión: son solo dibujos. */
function apiFondo(k) {
  return _api(function () {
    k = String(k || '').replace(/[^a-z0-9]/gi, '');
    if (!k) return '';
    const c = CacheService.getScriptCache(), ya = c.get('fondo_' + k);
    if (ya) return ya;
    const todos = _fondosArchivo(), guardar = {};
    Object.keys(todos).forEach(function (x) { if (x !== '_ver' && todos[x].length < 95000) guardar['fondo_' + x] = todos[x]; });
    try { c.putAll(guardar, 21600); } catch (e) { }
    return todos[k] || '';
  });
}
/** Todos (para las muestras del panel 🎨; se piden una vez y la página los guarda). */
function apiFondos() { return _api(function () { return _fondosArchivo(); }); }

/** Registra qué fondo usa esta computadora (hoja RES_Fondos: un renglón por área y cuenta). */
const FONDOS_ENC = ['Área', 'Nombre del área', 'Cuenta', 'Fondo', 'Nombre del fondo', 'Elegido el', 'Visto por última vez'];
function _hojaFondos() {
  const ss = _libro();
  let sh = ss.getSheetByName('RES_Fondos');
  if (sh) return false;
  sh = ss.insertSheet('RES_Fondos');
  sh.getRange(1, 1).setValue('RES_Fondos  —  RESULTADOS · Qué fondo (🎨) usa cada computadora. La app lo escribe sola · NO editar a mano.');
  sh.getRange(2, 1, 1, FONDOS_ENC.length).setValues([FONDOS_ENC]);
  try { sh.setTabColor('#8A94A0'); sh.setFrozenRows(2); sh.getRange(2, 1, 1, FONDOS_ENC.length).setFontWeight('bold'); } catch (e) { }
  __TB = {};
  return true;
}
function apiFondoElegido(token, k, nombre, elegido) {
  return _api(function () {
    const c = _ctx(token);
    k = String(k || '').replace(/[^a-z0-9]/gi, '').slice(0, 30);
    if (!k) return false;
    _hojaFondos();
    const t = _tb('RES_Fondos'), ahora = _ahoraTxt();
    const f = t.filas().filter(function (x) { return String(x['Área']) === c.area && String(x['Cuenta']).toLowerCase() === c.email; })[0];
    const datos = { 'Área': c.area, 'Nombre del área': c.area === TR.AREA_ADMIN ? 'Administración' : R.nom(_areas(), c.area), 'Cuenta': c.email,
                    'Fondo': k, 'Nombre del fondo': String(nombre || k).slice(0, 60), 'Visto por última vez': ahora };
    if (!f) { datos['Elegido el'] = ahora; t.agregar(datos); }
    else {
      if (String(f['Fondo']) !== k) datos['Elegido el'] = (elegido ? ahora : String(f['Elegido el'] || ahora));
      t.actualizar(f._fila, datos);
    }
    return true;
  });
}

/* Versión del paquete (detector de archivos desactualizados) */
var __V11 = '2026-12-03f';
