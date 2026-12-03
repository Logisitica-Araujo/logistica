/***********************************************************************
 * TRASPASOS FADERMEX — 05_Instalar.gs
 * ---------------------------------------------------------------------
 * Menú "🔄 Traspasos" dentro de la hoja y la instalación inicial.
 * Instalar / reparar se puede correr las veces que quieras: solo agrega
 * lo que falta, nunca borra nada.
 ***********************************************************************/

/** Si alguien edita a mano un catálogo (CAT_…) o los ajustes (CFG_…), la página lo ve al momento. */
function onEdit(e) {
  try { const n = e && e.range ? e.range.getSheet().getName() : ''; if (/^(CAT_|CFG_)/.test(n)) _tbRenovar(); else _datosCambiaron(); } catch (err) { }
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🔄 Traspasos')
    .addItem('Instalar / reparar', 'instalar')
    .addItem('Revisar configuración', 'revisarConfiguracion')
    .addSeparator()
    .addItem('📦 Archivar lo viejo (para que siga rápida)', 'archivarViejos')
    .addSeparator()
    .addItem('🧹 Limpiar para lanzamiento (empezar de cero)', 'limpiarParaLanzamiento')
    .addToUi();
}

function instalar() {
  const hechos = [];
  _tbRenovar();
  _secreto();
  hechos.push('Llave de seguridad de sesiones lista.');

  // 1) Estatus nuevo: "Entregado por gestor, falta confirmar"
  const te = _tb(TR.H.ESTATUS);
  const claves = te.filas().map(function (f) { return String(f['Clave']).trim().toUpperCase(); });
  if (claves.indexOf('ENTREGADO_GESTOR') < 0) {
    te.agregar({
      'Clave': 'ENTREGADO_GESTOR', 'Nombre en pantalla': 'Entregado por gestor, falta confirmar',
      'Significado': 'El gestor lo marcó entregado en su app (con o sin foto). Falta que el destino lo escanee.',
      'Quién lo provoca': 'Gestor desde su app', 'Color texto (hex)': '0E7C66', 'Color fondo (hex)': 'D9F2EA',
      'Orden': 5, 'Muestra': 'Entregado por gestor, falta confirmar', 'Estado en app de gestores': 'ENTREGADO (gestor)'
    });
    hechos.push('Se agregó el estatus ENTREGADO_GESTOR a CAT_Estatus.');
  }

  // 1a) Estatus nuevo: "Entregado parcial" (llegó una parte; el resto todavía no sale del origen)
  if (claves.indexOf('ENTREGADO_PARCIAL') < 0) {
    te.agregar({
      'Clave': 'ENTREGADO_PARCIAL', 'Nombre en pantalla': 'Entregado parcial',
      'Significado': 'El destino recibió una parte de los bultos; el resto todavía no sale (se quedó en el origen o en Recepción). No es incidencia.',
      'Quién lo provoca': 'El destino al recibir, cuando el gestor se llevó solo una parte', 'Color texto (hex)': '9A5B00', 'Color fondo (hex)': 'FFE9C7',
      'Orden': 6, 'Muestra': 'Entregado parcial', 'Estado en app de gestores': ''
    });
    hechos.push('Se agregó el estatus ENTREGADO_PARCIAL a CAT_Estatus.');
  }

  // 1b) Estatus nuevo: "En Recepción Oficinas"
  if (claves.indexOf('EN_RECEPCION') < 0) {
    te.agregar({
      'Clave': 'EN_RECEPCION', 'Nombre en pantalla': 'En Recepción Oficinas',
      'Significado': 'Un gestor lo dejó en el stand de Recepción Oficinas. Espera a que lo recoja su área o un gestor.',
      'Quién lo provoca': 'Gestor en la computadora de Recepción Oficinas', 'Color texto (hex)': '8A4B12', 'Color fondo (hex)': 'F6E7D8',
      'Orden': 4, 'Muestra': 'En Recepción Oficinas', 'Estado en app de gestores': ''
    });
    hechos.push('Se agregó el estatus EN_RECEPCION (En Recepción Oficinas).');
  }

  // 1c) Columnas nuevas: PIN de entrada por área, usuario y NIP para quien no tiene credencial
  [[TR.H.TRASPASOS, 'Incidencia'], [TR.H.TRASPASOS, 'Bultos pendientes'], [TR.H.TRASPASOS, 'Pendientes en'], [TR.H.TRASPASOS, 'Editado'], [TR.H.SOLICITUDES, 'Lado'], [TR.H.SOLICITUDES, 'Responsable (área)'], [TR.H.SOLICITUDES, 'Cuenta'], [TR.H.SOLICITUDES, 'Tipo'], [TR.H.SOLICITUDES, 'Destino nuevo'],
   [TR.H.AREAS, 'PIN de entrada'], [TR.H.PERSONAS, 'Usuario'], [TR.H.PERSONAS, 'NIP'],
   [TR.H.GESTORES, 'Usuario'], [TR.H.GESTORES, 'NIP']].forEach(function (x) {
    if (_agregarColumna(x[0], x[1])) hechos.push('Columna "' + x[1] + '" agregada en ' + x[0] + '.');
  });

  // 1d) Área Recepción Oficinas (computadora del patio)
  const ta0 = _tb(TR.H.AREAS);
  if (!ta0.filas().some(function (f) { return String(f['Prefijo de folio']).trim().toUpperCase() === 'REC'; })) {
    ta0.agregar({ 'Prefijo de folio': 'REC', 'Nombre del área': 'Recepción Oficinas', 'Sucursal (ID)': 'OFI',
                  'Correo de la cuenta': 'jaraujo@fadermex.com', 'Activa': 'SI',
                  'Notas': 'Computadora del patio: los gestores dejan y recogen traspasos.' });
    __AREAS = null;
    hechos.push('Se agregó el área REC (Recepción Oficinas) con tu correo.');
  }

  // 2) Un contador de folios por cada área
  const tf = _tb(TR.H.FOLIOS);
  const ya = {};
  tf.filas().forEach(function (f) { ya[String(f['Prefijo']).trim().toUpperCase()] = true; });
  const nuevos = Object.keys(_areas()).filter(function (id) { return !ya[id]; })
    .map(function (id) { return { 'Prefijo': id, 'Último número': 0, 'Actualizado': _ahoraTxt() }; });
  tf.agregarVarias(nuevos);
  if (nuevos.length) hechos.push('Contadores de folio agregados: ' + nuevos.map(function (n) { return n['Prefijo']; }).join(', '));

  // 3) Ajustes que la app usa
  const ta = _tb(TR.H.AJUSTES);
  const params = ta.filas().map(function (f) { return _norm(f['Parámetro']); });
  const faltan = [
    ['revisar_avisos_cada_seg', 45, 'Cada cuántos segundos la página revisa si hay traspasos nuevos para el área.'],
    ['pin_administrador', '', 'PIN para entrar al Modo administrador. Vacío = sin PIN. Recomendado si tu cuenta está abierta en una computadora compartida.'],
    ['botican_archivo', 'https://docs.google.com/spreadsheets/d/1a3n7z962Ik6c1YrcD7RxkJEAWWK6a9xuA5LDrr2sffc/edit', 'Archivo con la bitácora de pedidos Botican (hoja Envios). Ahí se escribe el gestor en "Recolección de Gestor".'],
    ['botican_pasa_a_sucursal', 'Vértiz', 'Botican: pedidos cuya "Dirección entrega" dice "Sucursal Vértiz" no los lleva un gestor: alguien de Producción los pasa mano a mano escaneando su credencial. Pon aquí la(s) sucursal(es), separadas por coma (ej. Vértiz, Roma). Vacío = desactivado.'],
    ['archivar_meses', 6, 'Menú 📦 Archivar lo viejo: lo terminado de hace más de estos meses pasa a las hojas ARCH_… (se sigue encontrando en el buscador).'],
    ['domicilio_archivo', 'https://docs.google.com/spreadsheets/d/1lv35lbab-GCrv-H81xjBh2CpfO2F-EUIIN3kcWHSsHU/edit', 'Archivo "Pedidos Logistica-Fadermex 2026" (hoja Envios). Ahí se escribe la fecha y el gestor en "✎ Fecha de recolección" y "Recolectado por:".'],
    ['domicilio_sucursales', 'Nueva Roma, Vertiz, Doctores, Ecatepec, Coapa', 'Sucursales cuyo PV tiene la pestaña "Recolección pedidos a domicilio" (separadas por coma).'],
    ['carpeta_manuales', 'https://drive.google.com/drive/folders/1ZGOY7huAekZEnC_B9i_AY4oL84pMS_hl', 'Carpeta de Drive con los manuales en PDF (solo la ven los administradores, para actualizarlos).'],
    ['manual_sucursales', '', 'Link de Drive del PDF "Manual de Sucursales" (PV, Rebotica, Botican, Morelia). Sale en el botón ❓ Ayuda.'],
    ['manual_oficinas_recepcion', '', 'Link de Drive del PDF "Manual de Oficinas y Recepción". Sale en el botón ❓ Ayuda de Oficinas, Logística y Recepción.'],
    ['manual_recepcion', '', 'Link de Drive del PDF "Manual de Recepción Oficinas". Es el ÚNICO manual que ve la computadora de Recepción.'],
    ['manual_administradores', '', 'Link de Drive del PDF "Manual de Administradores". Solo lo ven los administradores.'],
    ['manual_proceso', '', 'Link de Drive del documento del proceso implementado (certificación). Solo administradores. Vacío = no se muestra.'],
    ['rutas_nota_coapa', 'Coapa: lunes, miércoles y viernes antes de las 13:00.', 'Nota al pie de la sección "Rutas de recolección" (sucursal foránea). Vacío = no se muestra.'],
    ['rutas_nota_ecatepec', 'Ecatepec: martes y jueves.', 'Nota al pie de la sección "Rutas de recolección" (sucursal foránea). Vacío = no se muestra.'],
    ['rutas_nota_viernes', 'Viernes: lo recolectado en la ruta de 16:00 a 17:00 se envía el lunes.', 'Nota al pie de la sección "Rutas de recolección". Vacío = no se muestra.'],
    ['horas_alerta_sin_salida', 36, 'Horas que puede estar un traspaso de Oficinas sin salida en Recepción antes de avisar a Logística, al área y a administración.'],
    ['ops_ignorar_hasta_fila', 0, 'La revisión de Operaciones ignora las filas hasta este número (lo llena solo "Limpiar para lanzamiento").'],
    ['ops_columna_folio', 'A', 'Hoja Operaciones: columna (letra) donde va el folio del traspaso o de la caja.'],
    ['ops_columna_paqueteria', 'K', 'Hoja Operaciones: columna (letra) de la paquetería (DHL, Estafeta…).'],
    ['ops_columna_guia', 'M', 'Hoja Operaciones: columna (letra) del número de guía. Con guía, el traspaso pasa solo a "Enviado por paquetería".']
  ].filter(function (p) { return params.indexOf(_norm(p[0])) < 0; })
   .map(function (p) { return { 'Parámetro': p[0], 'Valor': p[1], 'Qué hace': p[2] }; });
  ta.agregarVarias(faltan);

  // 3b) Tamaño general de etiqueta: el rollo de todas las sucursales es de 50 × 20 mm.
  //     Solo se cambia si todavía tiene los valores de ejemplo (62 × 100).
  const fAn = ta.filas().filter(function (f) { return _norm(f['Parámetro']) === 'etiqueta_ancho_mm'; })[0];
  const fAl = ta.filas().filter(function (f) { return _norm(f['Parámetro']) === 'etiqueta_alto_mm'; })[0];
  if (fAn && fAl && Number(fAn['Valor']) === 62 && Number(fAl['Valor']) === 100) {
    ta.actualizar(fAn._fila, { 'Valor': 50, 'Qué hace': 'Ancho de la etiqueta en mm (rollo de todas las sucursales: 5 cm).' });
    ta.actualizar(fAl._fila, { 'Valor': 20, 'Qué hace': 'Alto de la etiqueta en mm (rollo de todas las sucursales: 2 cm).' });
    hechos.push('Tamaño general de etiqueta: 50 × 20 mm.');
  }

  // 4) Hoja de impresoras: una fila por área, para poner el tamaño de etiqueta de cada una
  if (_crearHojaImpresoras()) hechos.push('Se creó la hoja CAT_Impresoras: llena el tamaño de etiqueta de cada área.');
  ['Margen superior (mm)', 'Margen izquierdo (mm)', 'Orientación', 'Formato'].forEach(function (h) {
    if (_agregarColumna(TR.H.IMPRESORAS, h)) hechos.push('Columna "' + h + '" agregada en CAT_Impresoras (opcional).');
  });
  const imp = _impresoras();
  hechos.push('Impresoras configuradas: ' + (Object.keys(imp).length
    ? Object.keys(imp).map(function (id) { return id + ' ' + imp[id].ancho + '×' + imp[id].alto; }).join(', ')
    : 'ninguna (todas usan el tamaño general de CFG_Ajustes)') + '.');

  // 5) Cajas para Morelia y revisión automática de guías en "Operaciones"
  if (_crearHojaCajas()) hechos.push('Se creó la hoja RES_Cajas (cajas para Morelia).');
  try { if (_hojaFondos()) hechos.push('Se creó la hoja RES_Fondos (qué fondo usa cada computadora).'); } catch (e) { }
  if (_crearHojaAvatares()) hechos.push('Se creó la hoja CAT_Avatares: escribe el correo de cada persona en "Correo o área" para que vea su avatar.');
  if (_crearHojaFechas()) hechos.push('Se creó la hoja CAT_FechasEspeciales (avisos de eventos: fiesta de fin de año, Día del Químico…). Agrega ahí tus fechas.');
  if (_crearHojaRutas()) hechos.push('Se creó la hoja CAT_RutasRecoleccion (rutas y horarios de recolección): edítala para cambiar la sección "Rutas de recolección" sin tocar el código.');
  if (_crearHojaRecolBotican()) hechos.push('Se creó la hoja RES_RecoleccionesBotican (acuses de recolección de pedidos Botican).');
  ['Tipo', 'Se dejó en', 'Estado', 'Editado'].forEach(function (h) { if (_agregarColumna(TR.H.BOTICAN, h)) hechos.push('Columna "' + h + '" agregada en RES_RecoleccionesBotican.'); });
  try {
    const E = _envios();
    if (!E.C.fprod) { _asegurarColFprod(E); hechos.push('Bitácora de Botican: se creó la columna "' + COL_FPROD + '".'); }
    const n = _rellenarFprod();
    if (n) hechos.push('Bitácora de Botican: se llenó la fecha y hora de ' + n + ' pedido(s) que Producción ya había pasado a sucursal.');
  } catch (e) { hechos.push('⚠ Columna de fecha de Producción en Botican: ' + e.message); }
  try { const L = _leerEnvios(); hechos.push('Conexión con la bitácora de Botican (Envios): OK, ' + L.filas.length + ' pedidos recientes.'); }
  catch (e) { hechos.push('⚠ No pude leer la bitácora de Botican: ' + e.message); }
  if (_crearHojaRecolDomicilio()) hechos.push('Se creó la hoja RES_RecoleccionesDomicilio (acuses de recolección de pedidos a domicilio en los PV).');
  try { const L = _leerDomicilio(); hechos.push('Conexión con Pedidos Logística (Envios): OK, ' + L.filas.length + ' pedidos recientes.'); }
  catch (e) { hechos.push('⚠ No pude leer Pedidos Logística (Envios): ' + e.message); }
  if (_crearActivador()) hechos.push('Activado: cada ' + TR.OPS.CADA_MIN + ' min se revisan las guías en "Operaciones".');
  try { if (_crearActivadorEdicion()) hechos.push('Activado: al escribir en "Operaciones" (columnas folio / paquetería / guía) el traspaso se actualiza al momento.'); }
  catch (e) { hechos.push('⚠ No pude crear el activador "al editar Operaciones": ' + e.message); }
  try {
    const r = sincronizarOperaciones(true);
    hechos.push('Revisión de Operaciones: ' + r.n + ' traspaso(s) pasaron a "Enviado por paquetería".' +
      (r.omitidos.length ? ' Sin cambiar: ' + r.omitidos.slice(0, 15).map(function (o) { return o.folio + ' (' + o.motivo + ')'; }).join('; ') : ''));
  } catch (e) { hechos.push('⚠ Revisión de Operaciones: ' + e.message); }
  try { _guiasOperaciones(); hechos.push('Conexión con la hoja "Operaciones": OK.'); }
  catch (e) { hechos.push('⚠ No pude leer "Operaciones": ' + e.message); }

  // 6) Logo (esto también pide el permiso de Drive la primera vez)
  try { if (_logo()) hechos.push('Logo leído correctamente.'); } catch (e) { hechos.push('No pude leer el logo: ' + e.message); }

  const msg = 'Listo.\n\n• ' + hechos.join('\n• ') + '\n\n' + _textoRevision();
  try { SpreadsheetApp.getUi().alert('Traspasos', msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { Logger.log(msg); }
  return msg;
}

function revisarConfiguracion() {
  const msg = _textoRevision();
  try { SpreadsheetApp.getUi().alert('Revisión', msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { Logger.log(msg); }
  return msg;
}

function _textoRevision() {
  const A = _areas();
  const sinCorreo = Object.keys(A).filter(function (id) { return A[id].activa && !A[id].correos.length; });
  const personas = _tb(TR.H.PERSONAS).filas().length;
  const gestores = _tb(TR.H.GESTORES).filas().length;
  const admins = _tb(TR.H.ADMINS).filas().filter(function (f) { return _activo(f['Activo']); }).length;
  const l = [];
  l.push(sinCorreo.length
    ? '⚠ Áreas SIN correo (nadie puede entrar como ellas): ' + sinCorreo.join(', ') + '. Llénalo en CAT_Areas → "Correo de la cuenta".'
    : '✓ Todas las áreas tienen correo.');
  l.push(personas ? '✓ ' + personas + ' persona(s) en CAT_Personas.' : '⚠ CAT_Personas está vacía: nadie podrá crear traspasos con credencial.');
  l.push(gestores ? '✓ ' + gestores + ' gestor(es) en CAT_Gestores.' : '⚠ CAT_Gestores está vacía: las sucursales no podrán registrar la salida con la credencial del gestor.');
  l.push('✓ ' + admins + ' administrador(es) activos.');
  const env = _enviosOficinas();
  l.push(env.lista.length ? '✓ ' + env.lista.length + ' sugerencia(s) en CAT_EnviosOf.' : '• CAT_EnviosOf vacía o sin crear: no se muestran sugerencias de qué mandar a Oficinas.');
  if (env.sinArea.length) l.push('⚠ En CAT_EnviosOf hay áreas que no existen en CAT_Areas (revisa que se escriban igual): ' + env.sinArea.join(', '));
  return l.join('\n');
}

function _crearHojaImpresoras() {
  const ss = _libro();
  if (ss.getSheetByName(TR.H.IMPRESORAS)) return false;
  const sh = ss.insertSheet(TR.H.IMPRESORAS);
  const enc = ['Área (prefijo)', 'Área', 'Impresora (marca y modelo)', 'Ancho etiqueta (mm)', 'Alto etiqueta (mm)', 'Notas',
               'Margen superior (mm)', 'Margen izquierdo (mm)', 'Orientación', 'Formato'];
  sh.getRange(1, 1).setValue('CAT_Impresoras  —  CATÁLOGO · La app LEE esta hoja · Solo administradores la editan.  ' +
    'Tamaño de etiqueta de cada área. En "Área (prefijo)" puede ir el área (NR), la sucursal (Nueva Roma = todas sus áreas) o TODAS. ' +
    'Si Ancho/Alto quedan vacíos, se usa el de CFG_Ajustes. Márgenes para mover la impresión; Orientación Horizontal/Vertical; Formato AUTO/MINI/CHICA/COMPLETA.');
  sh.getRange(2, 1, 1, enc.length).setValues([enc]);
  const A = _areas();
  const filas = Object.keys(A).map(function (id) { return [id, R.nom(A, id), 'PENDIENTE', '', '', '', '', '', '', '']; });
  if (filas.length) sh.getRange(3, 1, filas.length, enc.length).setValues(filas);
  try {
    sh.setTabColor('#1F63D6');
    sh.getRange(1, 1, 1, enc.length).merge().setBackground('#DCE8FF').setFontColor('#1F63D6').setFontWeight('bold').setWrap(true);
    sh.setRowHeight(1, 36);
    sh.getRange(2, 1, 1, enc.length).setBackground('#1F63D6').setFontColor('#FFFFFF').setFontWeight('bold');
    sh.setFrozenRows(2);
    [16, 30, 30, 20, 20, 40, 18, 18, 14, 14].forEach(function (w, i) { sh.setColumnWidth(i + 1, w * 7); });
  } catch (e) { }
  __TB = {};
  return true;
}

/** Hoja CAT_RutasRecoleccion: horarios y paradas de las rutas (la página la lee; solo administradores la editan). */
/** Avatares: imagen junto a la información de la cuenta (arriba) y en la bienvenida. Solo para quien esté en la hoja. */
function _crearHojaAvatares() {
  const ss = _libro(), nombre = 'CAT_Avatares';
  if (ss.getSheetByName(nombre)) return false;
  const sh = ss.insertSheet(nombre), enc = ['Correo o área', 'Nombre', 'Imagen', 'Activo'];
  sh.getRange(1, 1).setValue(nombre + '  —  CATÁLOGO · Avatar junto a la información de la cuenta. "Correo o área" = el correo con el que entra (ej. persona@fadermex.com) o el prefijo del área. ' +
    'Imagen = link de Drive de la foto (compartida con la cuenta de la app) o una imagen ya convertida (data:image…).');
  sh.getRange(2, 1, 1, enc.length).setValues([enc]);
  sh.getRange(3, 1, 2, enc.length).setValues([
    ['', 'Oscar Jiménez', 'data:image/jpeg;base64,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', 'SI'],
    ['', 'Perla Rodríguez', '', 'SI']
  ]);
  try { sh.setTabColor('#00AEEF'); sh.setFrozenRows(2); sh.getRange(1, 1, 1, enc.length).merge().setWrap(true).setFontWeight('bold'); sh.setRowHeight(1, 48);
        sh.getRange(2, 1, 1, enc.length).setBackground('#0086C4').setFontColor('#FFFFFF').setFontWeight('bold'); sh.setColumnWidth(3, 160); } catch (e) { }
  __TB = {}; _tbRenovar();
  return true;
}

/** Fechas especiales: avisos con cuenta regresiva arriba de la página y, si se quiere, un fondo especial ese día. */
const FECHAS_ENC = ['Fecha', 'Avisar desde', 'Cada año', 'Título', 'Mensaje', 'Emoji', 'Liga (opcional)', 'Fondo ese día', 'Activo'];
function _crearHojaFechas() {
  const ss = _libro(), nombre = 'CAT_FechasEspeciales';
  if (ss.getSheetByName(nombre)) return false;
  const sh = ss.insertSheet(nombre);
  sh.getRange(1, 1).setValue(nombre + '  —  CATÁLOGO · Avisos de eventos en la página (franja arriba con cuenta regresiva y en la bienvenida). ' +
    'Fecha = el día del evento · Avisar desde = desde cuándo se muestra · Cada año SI = se repite (ej. Día del Químico) · ' +
    'Fondo ese día (opcional): azul, puntos, oscuro, lab, noche, molec, tabla, fiesta.');
  sh.getRange(2, 1, 1, FECHAS_ENC.length).setValues([FECHAS_ENC]);
  sh.getRange(3, 1, 2, FECHAS_ENC.length).setValues([
    ['2026-12-11', '2026-12-01', 'NO', 'Fiesta de fin de año', 'Es tiempo de ¡CELEBRAR! Viernes 11 de diciembre, 1:00 p.m. · Casa De Las Tías Restaurant, Jesús A. Flores #28, Col. Observatorio, Miguel Hidalgo (esquina González Calderón, a dos cuadras de la Prepa 4). ¡Seamos puntuales!',
     '🎉', 'https://www.google.com/maps/search/?api=1&query=Jes%C3%BAs+A.+Flores+28,+Observatorio,+Miguel+Hidalgo,+CDMX', 'fiesta', 'SI'],
    ['2026-12-01', '2026-12-01', 'SI', '¡Feliz Día del Químico!', 'Gracias a todos los químicos de FADERMEX y Botican por su trabajo de cada día.', '🧪', '', 'lab', 'SI']
  ]);
  try {
    sh.setTabColor('#0B2E5C'); sh.setFrozenRows(2);
    sh.getRange(1, 1, 1, FECHAS_ENC.length).merge().setWrap(true).setFontWeight('bold');
    sh.setRowHeight(1, 48);
    sh.getRange(2, 1, 1, FECHAS_ENC.length).setBackground('#0B2E5C').setFontColor('#FFFFFF').setFontWeight('bold');
    sh.getRange(3, 1, 200, 2).setNumberFormat('yyyy-mm-dd');
  } catch (e) { }
  __TB = {}; _tbRenovar();
  return true;
}

function _crearHojaRutas() {
  const ss = _libro();
  if (ss.getSheetByName(TR.H.RUTAS)) return false;
  const sh = ss.insertSheet(TR.H.RUTAS);
  sh.getRange(1, 1).setValue('CAT_RutasRecoleccion  —  CATÁLOGO · La página LEE esta hoja (sección "Rutas de recolección" y "Próxima ruta") · Solo administradores la editan.  ' +
    'Una fila por ruta. Paradas en orden, separadas por →  (la entrega en Oficinas se agrega sola al final si dice SI). "Hasta" vacío = hora fija. Para quitar una ruta, pon NO en Activa. Color en hex (#RRGGBB).');
  sh.getRange(2, 1, 1, RUTAS_ENC.length).setValues([RUTAS_ENC]);
  sh.getRange(3, 1, RUTAS_BASE.length, RUTAS_ENC.length).setNumberFormat('@').setValues(RUTAS_BASE.map(function (r) { return r.map(String); }));
  try {
    sh.setTabColor('#E8853F');
    sh.getRange(1, 1, 1, RUTAS_ENC.length).merge().setBackground('#FDEBDD').setFontColor('#A9501E').setFontWeight('bold').setWrap(true);
    sh.setRowHeight(1, 52);
    sh.getRange(2, 1, 1, RUTAS_ENC.length).setBackground('#E8853F').setFontColor('#FFFFFF').setFontWeight('bold');
    sh.setFrozenRows(2);
    [8, 14, 14, 46, 16, 22, 50, 40, 12, 12].forEach(function (w, i) { sh.setColumnWidth(i + 1, w * 7); });
  } catch (e) { }
  __TB = {};
  return true;
}

function _crearHojaCajas() {
  const ss = _libro();
  if (ss.getSheetByName(TR.H.CAJAS)) return false;
  const sh = ss.insertSheet(TR.H.CAJAS);
  const enc = ['Folio caja', 'Fecha', 'Hora', 'Destino', 'Traspasos', 'Bultos', 'Creó', 'Paquetería', 'Guía', 'ETA', 'Estatus', 'Última actualización'];
  sh.getRange(1, 1).setValue('RES_Cajas  —  RESULTADOS · La app ESCRIBE aquí sola · NO editar a mano.  ' +
    'Cajas que arma Logística para Morelia. Estatus: ARMADA (esperando guía en Operaciones) → ENVIADA → RECIBIDA.');
  sh.getRange(2, 1, 1, enc.length).setValues([enc]);
  try {
    sh.setTabColor('#1B7F38');
    sh.getRange(1, 1, 1, enc.length).merge().setBackground('#DFF3E5').setFontColor('#1B7F38').setFontWeight('bold').setWrap(true);
    sh.setRowHeight(1, 36);
    sh.getRange(2, 1, 1, enc.length).setBackground('#1B7F38').setFontColor('#FFFFFF').setFontWeight('bold');
    sh.setFrozenRows(2);
    [12, 12, 8, 14, 40, 8, 26, 14, 22, 16, 12, 18].forEach(function (w, i) { sh.setColumnWidth(i + 1, w * 7); });
  } catch (e) { }
  __TB = {};
  return true;
}

function _crearHojaRecolBotican() {
  const ss = _libro();
  if (ss.getSheetByName(TR.H.BOTICAN)) return false;
  const sh = ss.insertSheet(TR.H.BOTICAN);
  const enc = ['Acuse', 'Fecha', 'Hora', 'Pedido', 'Contacto entrega', 'Lugar', 'Área', 'Gestor', 'Credencial', 'Registró (cuenta)', 'Tipo', 'Se dejó en', 'Estado', 'Editado'];
  sh.getRange(1, 1).setValue('RES_RecoleccionesBotican  —  RESULTADOS · La app ESCRIBE aquí sola · NO editar a mano.  ' +
    'Acuse digital de cada recolección de pedidos en Botican (sustituye la bitácora en papel). Un renglón por pedido.');
  sh.getRange(2, 1, 1, enc.length).setValues([enc]);
  try {
    sh.setTabColor('#7A3E9D');
    sh.getRange(1, 1, 1, enc.length).merge().setBackground('#F1E6F8').setFontColor('#7A3E9D').setFontWeight('bold').setWrap(true);
    sh.setRowHeight(1, 36);
    sh.getRange(2, 1, 1, enc.length).setBackground('#7A3E9D').setFontColor('#FFFFFF').setFontWeight('bold');
    sh.setFrozenRows(2);
  } catch (e) { }
  __TB = {};
  return true;
}

/** Activador de tiempo para sincronizarOperaciones (solo uno). */
function _crearActivador() {
  const ya = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'sincronizarOperaciones'; });
  if (ya) return false;
  ScriptApp.newTrigger('sincronizarOperaciones').timeBased().everyMinutes(TR.OPS.CADA_MIN).create();
  return true;
}

/**
 * 🧹 EMPEZAR DE CERO (para el lanzamiento oficial).
 *  1. Hace una COPIA completa del archivo en tu Drive (respaldo).
 *  2. Vacía los traspasos de prueba y todo su historial (RES_ e IMP_Recolecciones).
 *  3. Regresa los folios a 0001 en todas las áreas y cajas.
 *  4. Marca hasta qué fila de "Operaciones" hay datos viejos, para no confundirlos con los nuevos folios.
 * NO toca catálogos (áreas, personas, gestores, administradores, impresoras) ni ajustes.
 */
function limpiarParaLanzamiento() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('🧹 Limpiar para lanzamiento',
    'Esto BORRA todos los traspasos, cajas, avisos, escaneos y su historial, y regresa los folios a 0001.\n' +
    'Antes se guarda una copia completa del archivo en tu Drive.\n\nPara continuar escribe: BORRAR', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || String(r.getResponseText()).trim().toUpperCase() !== 'BORRAR') {
    ui.alert('Cancelado. No se borró nada.');
    return 'cancelado';
  }
  const msg = _limpiar(Session.getActiveUser().getEmail());
  ui.alert('Listo', msg, ui.ButtonSet.OK);
  return msg;
}

function _limpiar(quien) {
  if (!_esAdmin(quien)) throw new Error('Solo un administrador puede limpiar.');
  return _conCandado(function () {
    const ss = _libro();
    const nombreRespaldo = 'RESPALDO Traspasos antes de lanzamiento ' + _ahoraTxt();
    const copia = DriveApp.getFileById(ss.getId()).makeCopy(nombreRespaldo);
    const hojas = [TR.H.TRASPASOS, TR.H.MOV, TR.H.ESCANEOS, TR.H.ETIQUETAS, TR.H.SOLICITUDES, TR.H.AVISOS, TR.H.CAJAS, 'IMP_Recolecciones'];
    const borradas = [];
    hojas.forEach(function (h) {
      const sh = ss.getSheetByName(h);
      if (!sh) return;
      const n = sh.getLastRow() - TR.FILA_ENC;
      if (n > 0) { sh.getRange(TR.FILA_ENC + 1, 1, n, Math.max(1, sh.getLastColumn())).clearContent(); borradas.push(h + ' (' + n + ')'); }
    });
    const tf = _tb(TR.H.FOLIOS);
    tf.filas().forEach(function (f) { tf.actualizar(f._fila, { 'Último número': 0, 'Actualizado': _ahoraTxt() }); });
    let ops = '';
    try {
      const sh = SpreadsheetApp.openById(_idOperaciones()).getSheetByName(TR.OPS.HOJA);
      const ult = sh ? sh.getLastRow() : 0;
      const ta = _tb(TR.H.AJUSTES);
      const f = ta.filas().filter(function (x) { return _norm(x['Parámetro']) === 'ops_ignorar_hasta_fila'; })[0];
      if (f) ta.actualizar(f._fila, { 'Valor': ult }); else ta.agregar({ 'Parámetro': 'ops_ignorar_hasta_fila', 'Valor': ult, 'Qué hace': 'La revisión de Operaciones ignora las filas hasta este número.' });
      __AJ = null;
      ops = 'En "Operaciones" se ignorarán las filas 1 a ' + ult + ' (son de antes del lanzamiento).';
    } catch (e) { ops = '⚠ No pude leer Operaciones: ' + e.message; }
    __TB = {};
    _adminLog(quien, 'LIMPIAR PARA LANZAMIENTO', 'Todo', borradas.join(', '), 'Folios en 0', 'Respaldo: ' + copia.getUrl());
    return 'Respaldo guardado en tu Drive: "' + nombreRespaldo + '"\n' + copia.getUrl() + '\n\n' +
      'Vaciado: ' + (borradas.join(', ') || 'ya estaba vacío') + '.\nFolios de todas las áreas regresan a 0001.\n' + ops +
      '\n\nCatálogos, personas, impresoras y ajustes NO se tocaron.';
  });
}


/** Activador "Al editar" en el archivo de Operaciones (solo uno). */
function _crearActivadorEdicion() {
  const ya = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'alEditarOperaciones'; });
  if (ya) return false;
  ScriptApp.newTrigger('alEditarOperaciones').forSpreadsheet(_idOperaciones()).onEdit().create();
  return true;
}

/** Agrega una columna al final de la fila de encabezados si no existe. */
function _agregarColumna(hoja, nombre) {
  const sh = _libro().getSheetByName(hoja);
  if (!sh) return false;
  const lc = Math.max(1, sh.getLastColumn());
  const enc = sh.getRange(TR.FILA_ENC, 1, 1, lc).getValues()[0].map(function (h) { return _norm(h); });
  if (enc.indexOf(_norm(nombre)) >= 0) return false;
  const cel = sh.getRange(TR.FILA_ENC, lc + 1);
  cel.setValue(nombre);
  try {
    const prev = sh.getRange(TR.FILA_ENC, lc);
    cel.setBackground(prev.getBackground()).setFontColor(prev.getFontColor()).setFontWeight('bold');
  } catch (e) { }
  __TB = {}; _tbRenovar();
  return true;
}

/* Versión del paquete (detector de archivos desactualizados) */
var __V05 = '2026-12-03e';
