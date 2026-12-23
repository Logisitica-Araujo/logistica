/***********************************************************************
 * APP GESTORES 2 — 14_LIMPIEZA.gs   (nuevo en 0.6.0)
 * Proyecto: Apps Script del archivo "App Gestores · Datos"
 * ---------------------------------------------------------------------
 * Limpia APP_Problemas de los avisos repetidos que dejó el error del robot
 * (DIS-02 del pedido #16260 anotado cada ~4 minutos desde el 16-nov).
 *
 * Se usa en DOS pasos, desde el editor (elige la función arriba y Ejecutar):
 *   1) limpiezaProblemas_VistaPrevia()  → NO borra nada. Crea la pestaña
 *      "VISTA_PREVIA_Limpieza" con lo que se quedaría y lo que se archivaría.
 *   2) limpiezaProblemas_Archivar()     → Primero guarda TODO APP_Problemas en
 *      un archivo nuevo de respaldo ("Archivo APP_Problemas AAAA-MM-DD") y
 *      después deja en APP_Problemas solo el primer renglón de cada problema.
 *
 * Qué cuenta como "repetido": mismo Codigo + mismo Quien + mismo Detalle.
 * Se queda el PRIMERO (el más viejo) con su número, su fecha y su "Resuelto".
 * Si alguno de los repetidos estaba marcado Resuelto, el que se queda también.
 * Todo lo que se quede se sigue pudiendo editar en la hoja como siempre.
 ***********************************************************************/

function _limpiezaAgrupar_() {
  var sh = _hoja(APPG.H.PROBLEMAS);
  var datos = sh.getDataRange().getValues();
  var enc = datos[0].map(function (h) { return String(h).trim(); });
  var cCod = enc.indexOf('Codigo'), cQuien = enc.indexOf('Quien'), cDet = enc.indexOf('Detalle'), cRes = enc.indexOf('Resuelto'), cFecha = enc.indexOf('FechaHora');
  var grupos = {}, orden = [];
  for (var i = 1; i < datos.length; i++) {
    var f = datos[i];
    if (f.join('') === '') continue;
    var k = [f[cCod], f[cQuien], f[cDet]].join('|');
    if (!grupos[k]) { grupos[k] = { fila: f.slice(), veces: 0, primera: f[cFecha], ultima: f[cFecha], resuelto: false }; orden.push(k); }
    var g = grupos[k];
    g.veces++; g.ultima = f[cFecha];
    if (_si(f[cRes])) g.resuelto = true;
  }
  var quedan = orden.map(function (k) { var g = grupos[k]; if (g.resuelto) g.fila[cRes] = true; return g.fila; });
  return { sh: sh, enc: enc, datos: datos, grupos: grupos, orden: orden, quedan: quedan, cRes: cRes };
}

/** PASO 1 · Vista previa: no borra nada. */
function limpiezaProblemas_VistaPrevia() {
  var r = _limpiezaAgrupar_();
  var total = r.datos.length - 1, quedan = r.quedan.length, archivan = total - quedan;
  var libro = _libro();
  var vp = libro.getSheetByName('VISTA_PREVIA_Limpieza') || libro.insertSheet('VISTA_PREVIA_Limpieza');
  vp.clear();
  var cuerpo = r.orden.map(function (k) {
    var g = r.grupos[k], p = k.split('|');
    return [p[0], p[1], p.slice(2).join('|'), g.veces, g.primera, g.ultima, 1, g.veces - 1];
  });
  cuerpo.sort(function (a, b) { return b[3] - a[3]; });   // los más repetidos arriba
  var filas = [['Codigo', 'Quien', 'Detalle', 'Veces anotado', 'Primera vez', 'Última vez', 'Se queda (1)', 'Se archiva']].concat(cuerpo);
  vp.getRange(1, 1, 1, 8).setValues([['RESUMEN: ' + total + ' renglones hoy · se quedan ' + quedan + ' · se archivan ' + archivan + ' (nada se ha borrado todavía)', '', '', '', '', '', '', '']]);
  vp.getRange(2, 1, filas.length, 8).setValues(filas);
  vp.setFrozenRows(2);
  var msg = 'Vista previa lista en la pestaña VISTA_PREVIA_Limpieza.\n\nHoy hay ' + total + ' renglones en APP_Problemas.\nSe quedarían ' + quedan + ' (uno por problema).\nSe archivarían ' + archivan + ' repetidos.\n\nNo se borró nada.';
  try { SpreadsheetApp.getUi().alert('Limpieza de APP_Problemas', msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { Logger.log(msg); }
  return msg;
}

/** PASO 2 · Respaldo completo en archivo nuevo + deja solo el primero de cada problema. */
function limpiezaProblemas_Archivar() {
  var candado = LockService.getScriptLock();
  candado.waitLock(60000);   // espera a que termine la vuelta del robot; mientras, nadie escribe en la hoja
  try {
    var r = _limpiezaAgrupar_();
    var total = r.datos.length - 1, quedan = r.quedan.length;
    if (quedan === total) return 'No hay repetidos. No se cambió nada.';

    // 1) Respaldo: TODO APP_Problemas tal como está, en un archivo nuevo junto al de la app.
    var nombre = 'Archivo APP_Problemas ' + _ahora('yyyy-MM-dd HH-mm');
    var copia = SpreadsheetApp.create(nombre);
    var hojaCopia = copia.getSheets()[0]; hojaCopia.setName('APP_Problemas');
    if (r.datos.length > hojaCopia.getMaxRows()) hojaCopia.insertRowsAfter(hojaCopia.getMaxRows(), r.datos.length - hojaCopia.getMaxRows());
    hojaCopia.getRange(1, 1, r.datos.length, r.enc.length).setValues(r.datos);
    try {
      var carpeta = DriveApp.getFileById(_libro().getId()).getParents();
      if (carpeta.hasNext()) DriveApp.getFileById(copia.getId()).moveTo(carpeta.next());
    } catch (e) { /* si no se puede mover, queda en Mi unidad */ }
    SpreadsheetApp.flush();
    if (copia.getSheets()[0].getLastRow() !== r.datos.length) throw new Error('El respaldo no quedó completo. No se tocó APP_Problemas.');

    // 2) APP_Problemas: encabezado + el primero de cada problema.
    var sh = r.sh;
    sh.getRange(2, 1, Math.max(1, sh.getMaxRows() - 1), r.enc.length).clearContent();
    if (quedan) sh.getRange(2, 1, quedan, r.enc.length).setValues(r.quedan);
    var sobran = sh.getMaxRows() - (quedan + 1) - 50;   // deja 50 renglones vacíos para lo nuevo
    if (sobran > 0) sh.deleteRows(quedan + 2 + 50, sobran);

    // 3) El número de problema sigue desde el más alto que existía (no se reusan números).
    PropertiesService.getScriptProperties().setProperty('PROBLEMA_ULTIMO', String(Math.max(total, Number(PropertiesService.getScriptProperties().getProperty('PROBLEMA_ULTIMO') || 0))));
    _log('administradora', 'LIMPIEZA_PROBLEMAS', 'Antes ' + total + ' · quedan ' + quedan + ' · respaldo: ' + copia.getUrl());
    var msg = 'Listo.\n\nRespaldo completo: ' + nombre + '\n' + copia.getUrl() + '\n\nAPP_Problemas tenía ' + total + ' renglones y ahora tiene ' + quedan + '.';
    try { SpreadsheetApp.getUi().alert('Limpieza de APP_Problemas', msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { Logger.log(msg); }
    return msg;
  } finally {
    candado.releaseLock();
  }
}
