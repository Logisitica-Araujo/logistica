/***********************************************************************
 * TRASPASOS FADERMEX — 10_Archivo.gs
 * ---------------------------------------------------------------------
 * ARCHIVAR LO VIEJO (menú 🔄 Traspasos → 📦 Archivar lo viejo)
 *
 * Para que la página siga rápida, lo ya TERMINADO de hace más de N meses
 * (CFG_Ajustes → archivar_meses, 6) se pasa a hojas ARCH_… del mismo archivo:
 *   RES_Traspasos   → ARCH_Traspasos   (solo Entregado / Incidencia / Eliminado)
 *   RES_Movimientos → ARCH_Movimientos (la historia de esos traspasos y lo viejo de pedidos/cajas)
 *   RES_Avisos, RES_Escaneos, RES_Etiquetas, RES_Sesiones → ARCH_… (por fecha)
 * Nada se borra: el buscador y "Buscar en el historial" también buscan en lo archivado.
 * Mientras se archiva (≈1 min) la página pide esperar, para que nadie guarde a medias.
 ***********************************************************************/

const ARCH = {
  'RES_Traspasos': 'ARCH_Traspasos', 'RES_Movimientos': 'ARCH_Movimientos', 'RES_Avisos': 'ARCH_Avisos',
  'RES_Escaneos': 'ARCH_Escaneos', 'RES_Etiquetas': 'ARCH_Etiquetas', 'RES_Sesiones': 'ARCH_Sesiones'
};
const MANT_MSG = 'MANTENIMIENTO: estamos archivando lo viejo para que la página siga rápida. Espera un minuto y vuelve a intentar; no se guardó nada.';

/** Modo mantenimiento: mientras está activo, ninguna petición de la página entra (ver _ctx). */
function _enMantenimiento() { try { return !!CacheService.getScriptCache().get('mantenimiento'); } catch (e) { return false; } }
function _mantenimiento(on) {
  const c = CacheService.getScriptCache();
  if (on) c.put('mantenimiento', '1', 600); else c.remove('mantenimiento');
}

function _corteArchivo() {
  const meses = Math.max(1, Number(_ajuste('archivar_meses', 6)) || 6);
  const d = new Date(); d.setMonth(d.getMonth() - meses);
  return { meses: meses, fecha: Utilities.formatDate(d, TR.ZONA, 'yyyy-MM-dd') };
}
function _dia(v) { return String(_txt(v) || '').slice(0, 10); }

/** Hoja de archivo con los mismos encabezados que la original (agrega los que falten al final). */
function _hojaArchivo(origen, encOrigen) {
  const ss = _libro(), nombre = ARCH[origen];
  let sh = ss.getSheetByName(nombre);
  if (!sh) {
    sh = ss.insertSheet(nombre);
    sh.getRange(1, 1).setValue(nombre + '  —  ARCHIVO de ' + origen + ' (lo terminado de hace meses). La app lo consulta en el buscador · NO editar a mano.');
    sh.getRange(TR.FILA_ENC, 1, 1, encOrigen.length).setValues([encOrigen]);
    try { sh.setFrozenRows(2); sh.setTabColor('#8A94A0'); sh.getRange(TR.FILA_ENC, 1, 1, encOrigen.length).setFontWeight('bold'); } catch (e) { }
  }
  const lc = Math.max(1, sh.getLastColumn());
  let enc = sh.getRange(TR.FILA_ENC, 1, 1, lc).getValues()[0].map(function (h) { return String(h).trim(); });
  const faltan = encOrigen.filter(function (h) { return h && enc.indexOf(h) < 0; });
  if (faltan.length) { sh.getRange(TR.FILA_ENC, enc.length + 1, 1, faltan.length).setValues([faltan]); enc = enc.concat(faltan); }
  return { sh: sh, enc: enc };
}

/**
 * Pasa al archivo los renglones de `origen` para los que sacar(obj) es true. Regresa cuántos.
 * Reescribe la hoja original con lo que se queda (los colores son formato condicional: se conservan).
 */
function _archivarHoja(origen, sacar, probar) {
  const sh = _libro().getSheetByName(origen);
  if (!sh) return { n: 0, folios: [] };
  const lc = Math.max(1, sh.getLastColumn()), n = sh.getLastRow() - TR.FILA_ENC;
  if (n <= 0) return { n: 0, folios: [] };
  const enc = sh.getRange(TR.FILA_ENC, 1, 1, lc).getValues()[0].map(function (h) { return String(h).trim(); });
  const v = sh.getRange(TR.FILA_ENC + 1, 1, n, lc).getValues();
  const queda = [], va = [], folios = [];
  v.forEach(function (fila) {
    if (fila.every(function (x) { return String(x).trim() === ''; })) return;
    const o = {}; enc.forEach(function (h, i) { if (h) o[h] = fila[i]; });
    if (sacar(o)) { va.push(fila); if (o['Folio']) folios.push(String(o['Folio']).trim()); } else queda.push(fila);
  });
  if (probar || !va.length) return { n: va.length, folios: folios };
  const A = _hojaArchivo(origen, enc);
  const pos = enc.map(function (h) { return h ? A.enc.indexOf(h) : -1; });
  const filasA = va.map(function (fila) { const r = A.enc.map(function () { return ''; }); fila.forEach(function (x, i) { if (pos[i] >= 0) r[pos[i]] = x; }); return r; });
  A.sh.getRange(A.sh.getLastRow() + 1, 1, filasA.length, A.enc.length).setValues(filasA);
  // Reescribir la hoja original solo con lo que se queda
  sh.getRange(TR.FILA_ENC + 1, 1, n, lc).clearContent();
  if (queda.length) sh.getRange(TR.FILA_ENC + 1, 1, queda.length, lc).setValues(queda);
  return { n: va.length, folios: folios };
}

/** Cuenta (probar = true) o archiva lo viejo. */
function _archivarTodo(probar) {
  const corte = _corteArchivo().fecha;
  const fin = { ENTREGADO: 1, INCIDENCIA: 1, ELIMINADO: 1 };
  const t = _archivarHoja(TR.H.TRASPASOS, function (o) {
    const est = String(o['Estatus'] || '').trim().toUpperCase();
    return fin[est] && (_dia(o['Última actualización']) || _dia(o['Fecha creación'])) < corte;
  }, probar);
  const archivados = {}; t.folios.forEach(function (f) { archivados[R.limpio(f)] = true; });
  // Folios que siguen vivos (su historia NUNCA se archiva aunque sea vieja)
  const vivos = {};
  if (!probar) _tb(TR.H.TRASPASOS).columna('Folio').forEach(function (f) { vivos[R.limpio(f)] = true; });
  else _traspasos().forEach(function (x) { if (!archivados[R.limpio(x.folio)]) vivos[R.limpio(x.folio)] = true; });
  const m = _archivarHoja(TR.H.MOV, function (o) {
    const k = R.limpio(o['Folio']);
    return archivados[k] || (!vivos[k] && _dia(o['Fecha']) < corte);
  }, probar);
  const porFecha = function (o) { return _dia(o['Fecha']) && _dia(o['Fecha']) < corte; };
  const r = { corte: corte, traspasos: t.n, movimientos: m.n };
  ['AVISOS', 'ESCANEOS', 'ETIQUETAS', 'SESIONES'].forEach(function (k) {
    r[k.toLowerCase()] = _archivarHoja(TR.H[k], function (o) {
      // Etiquetas de un traspaso que sigue vivo se quedan (el Centro de Impresión las usa)
      if (k === 'ETIQUETAS' && vivos[R.limpio(o['Folio'])]) return false;
      return porFecha(o);
    }, probar).n;
  });
  return r;
}

/** Menú: 📦 Archivar lo viejo. Primero dice cuánto se va a mover y pide confirmar. */
function archivarViejos() {
  const ui = SpreadsheetApp.getUi();
  __TB = {};
  const c = _corteArchivo(), p = _archivarTodo(true);
  const total = p.traspasos + p.movimientos + p.avisos + p.escaneos + p.etiquetas + p.sesiones;
  if (!total) { ui.alert('📦 Archivar lo viejo', 'No hay nada terminado de antes del ' + c.fecha + ' (' + c.meses + ' meses). Todo está al día.', ui.ButtonSet.OK); return; }
  const r = ui.alert('📦 Archivar lo viejo',
    'Se pasará al archivo lo terminado de antes del ' + c.fecha + ' (' + c.meses + ' meses):\n\n' +
    '• ' + p.traspasos + ' traspasos (entregados, con incidencia o eliminados)\n' +
    '• ' + p.movimientos + ' movimientos de su historia\n' +
    '• ' + p.avisos + ' avisos, ' + p.escaneos + ' escaneos, ' + p.etiquetas + ' etiquetas, ' + p.sesiones + ' sesiones\n\n' +
    'Nada se borra: queda en las hojas ARCH_… y se sigue encontrando en el buscador.\n' +
    'Durante ≈1 minuto la página pedirá esperar. Mejor hazlo cuando casi nadie la esté usando.\n\n¿Continuar?',
    ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  const hecho = _archivarAhora();
  ui.alert('📦 Archivar lo viejo', '✓ Listo. Se archivaron ' + hecho.traspasos + ' traspasos, ' + hecho.movimientos + ' movimientos, ' +
    hecho.avisos + ' avisos, ' + hecho.escaneos + ' escaneos, ' + hecho.etiquetas + ' etiquetas y ' + hecho.sesiones + ' sesiones.\n\nLa página ya se puede usar normal.', ui.ButtonSet.OK);
}

/** Archiva con la página en mantenimiento y con el candado (nadie guarda a la mitad). */
function _archivarAhora() {
  _mantenimiento(true);
  try {
    Utilities.sleep(8000);               // deja terminar lo que ya estaba guardándose
    return _conCandado(function () {
      __TB = {};
      const r = _archivarTodo(false);
      __TB = {};
      _datosCambiaron();
      _adminLog(_email(), 'ARCHIVAR LO VIEJO', 'Terminado antes del ' + r.corte, '', r.traspasos + ' traspasos · ' + r.movimientos + ' movimientos', '');
      return r;
    }, 60000);
  } finally { _mantenimiento(false); }
}

/* ======================= Consultar lo archivado ======================= */

function _hayArchivo(nombre) { return !!_libro().getSheetByName(nombre); }

/** Busca un traspaso en el archivo (solo consulta: lo archivado ya no se modifica). */
function _buscarArchivado(folio) {
  if (!_hayArchivo(ARCH['RES_Traspasos'])) return null;
  const f = R.folioDe(folio);
  const fs = _tb(ARCH['RES_Traspasos']).donde('Folio', f);
  if (!fs.length) return null;
  const t = _tObj(fs[fs.length - 1]);
  t.archivado = true;
  return t;
}
/** Todos los traspasos archivados (para "Buscar en el historial"). */
function _traspasosArchivados() {
  if (!_hayArchivo(ARCH['RES_Traspasos'])) return [];
  return _tb(ARCH['RES_Traspasos']).filas().map(_tObj).filter(function (t) { return t.folio; })
    .map(function (t) { t.archivado = true; return t; });
}
/** Movimientos de un folio: los recientes y, si hay, los archivados. */
function _movsDe(folio) {
  const k = String(folio || '').trim();
  let m = _tb(TR.H.MOV).donde('Folio', k);
  if (_hayArchivo(ARCH['RES_Movimientos'])) m = _tb(ARCH['RES_Movimientos']).donde('Folio', k).concat(m);
  return m;
}
