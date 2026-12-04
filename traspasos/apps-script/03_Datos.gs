/***********************************************************************
 * TRASPASOS FADERMEX — 03_Datos.gs
 * ---------------------------------------------------------------------
 * Lectura de catálogos y de traspasos, sesión (12 h), folios y bitácoras.
 ***********************************************************************/

/* ======================= CATÁLOGOS ======================= */

function _tipoSuc(v) {
  const n = _norm(v);
  if (n.indexOf('oficina') >= 0) return 'OFICINAS';
  if (n.indexOf('foran') >= 0) return 'FORANEA';
  if (n.indexOf('independ') >= 0) return 'INDEPENDIENTE';
  return 'SUCURSAL';
}

var __AREAS = null;
/** Mapa de áreas: id → {id, corto, suc, sucNombre, tipo, correos[], activa} */
function _areas() {
  if (__AREAS) return __AREAS;
  const suc = {};
  _tb(TR.H.SUCURSALES).filas().forEach(function (f) {
    const id = String(f['ID']).trim().toUpperCase();
    if (id) suc[id] = { nombre: String(f['Nombre']).trim(), tipo: _tipoSuc(f['Tipo']), activa: _activo(f['Activa']) };
  });
  const A = {};
  _tb(TR.H.AREAS).filas().forEach(function (f) {
    const id = String(f['Prefijo de folio']).trim().toUpperCase();
    if (!id) return;
    const sid = String(f['Sucursal (ID)']).trim().toUpperCase();
    const s = suc[sid] || { nombre: '', tipo: 'SUCURSAL', activa: true };
    A[id] = {
      id: id,
      corto: String(f['Nombre del área']).trim(),
      suc: sid,
      sucNombre: s.nombre,
      tipo: s.tipo,
      correos: String(f['Correo de la cuenta'] || '').toLowerCase().split(/[\s,;]+/)
                 .filter(function (c) { return c.indexOf('@') > 0; }),
      activa: _activo(f['Activa']) && s.activa,
      pin: String(f['PIN de entrada'] == null ? '' : f['PIN de entrada']).trim()
    };
  });
  __AREAS = A;
  return A;
}

function _nom(id) { return R.nom(_areas(), id); }

var __ESTATUS = null;
function _estatus() {
  if (__ESTATUS) return __ESTATUS;
  const lista = _tb(TR.H.ESTATUS).filas().map(function (f) {
    const hex = function (v, d) { const s = String(v || '').replace('#', '').trim(); return /^[0-9a-fA-F]{6}$/.test(s) ? '#' + s : d; };
    return {
      clave: String(f['Clave']).trim().toUpperCase(),
      nombre: String(f['Nombre en pantalla']).trim(),
      significado: String(f['Significado'] || ''),
      color: hex(f['Color texto (hex)'], '#4E5B67'),
      fondo: hex(f['Color fondo (hex)'], '#E8ECF0'),
      orden: Number(f['Orden']) || 99
    };
  }).filter(function (e) { return e.clave; });
  lista.sort(function (a, b) { return a.orden - b.orden; });
  __ESTATUS = lista;
  return lista;
}
function _mapaEstatus() {
  const m = {};
  _estatus().forEach(function (e) { m[e.clave] = e.nombre; });
  return m;
}

function _esAdmin(email) {
  const e = String(email || '').toLowerCase();
  if (!e) return false;
  return _tb(TR.H.ADMINS).filas().some(function (f) {
    return String(f['Correo']).trim().toLowerCase() === e && _activo(f['Activo']);
  });
}

/** Eventos de CAT_FechasEspeciales (la página decide cuáles mostrar según la fecha de hoy). */
function _fechasEspeciales() {
  try {
    if (!_libro().getSheetByName('CAT_FechasEspeciales')) return [];
    return _tb('CAT_FechasEspeciales').filas().filter(function (f) { return _activo(f['Activo']) && String(f['Título'] || '').trim(); }).map(function (f) {
      return { fecha: String(_txt(f['Fecha'])).slice(0, 10), desde: String(_txt(f['Avisar desde']) || _txt(f['Fecha'])).slice(0, 10), anual: _si(f['Cada año']),
               titulo: String(f['Título']).trim(), msg: String(f['Mensaje'] || '').trim(), emoji: String(f['Emoji'] || '📅').trim(),
               liga: String(f['Liga (opcional)'] || '').trim(), fondo: String(f['Fondo ese día'] || '').trim().toLowerCase() };
    }).filter(function (e) { return /^\d{4}-\d{2}-\d{2}$/.test(e.fecha); });
  } catch (e) { return []; }
}

/** Avatar de la cuenta (CAT_Avatares: "Correo o área" → Imagen y Nombre). null si no tiene. */
function _avatarDe(email, area) {
  try {
    if (!_libro().getSheetByName('CAT_Avatares')) return '';
    const e = String(email || '').toLowerCase(), a = String(area || '').toUpperCase();
    const f = _tb('CAT_Avatares').filas().filter(function (x) {
      if (!_activo(x['Activo'])) return false;
      const k = String(x['Correo o área'] || '').trim();
      return k && (k.toLowerCase() === e || k.toUpperCase() === a);
    });
    // Primero el que coincide con el correo (la persona), luego el del área
    f.sort(function (x, y) { return (String(y['Correo o área']).toLowerCase() === e) - (String(x['Correo o área']).toLowerCase() === e); });
    return f.length ? { img: _imagen(String(f[0]['Imagen'] || '').trim(), true), nombre: String(f[0]['Nombre'] || '').trim() } : null;
  } catch (err) { return null; }
}

function _catalogos() {
  const A = _areas();
  const areas = Object.keys(A).map(function (id) {
    const a = A[id];
    return { id: id, corto: a.corto, suc: a.suc, sucNombre: a.sucNombre, tipo: a.tipo, activa: a.activa, nombre: R.nom(A, id) };
  });
  const paq = _tb(TR.H.PAQ).filas()
    .filter(function (f) { return f['Paquetería'] && _activo(f['Activa']); })
    .map(function (f) { return String(f['Paquetería']); });
  const motivos = { REIMPRESION: [], ELIMINACION: [], INCIDENCIA: [] };
  _tb(TR.H.MOTIVOS).filas().forEach(function (f) {
    const t = String(f['Tipo']).trim().toUpperCase();
    if (motivos[t] && f['Motivo'] && _activo(f['Activo'])) motivos[t].push(String(f['Motivo']));
  });
  return {
    areas: areas,
    estatus: _estatus(),
    paqueterias: paq,
    motivos: motivos,
    ajustes: {
      revisarSeg: Number(_ajuste('revisar_avisos_cada_seg', 45)) || 45,
      etiquetaAncho: Number(_ajuste('etiqueta_ancho_mm', 50)) || 50,
      etiquetaAlto: Number(_ajuste('etiqueta_alto_mm', 20)) || 20,
      horasSinSalida: Number(_ajuste('horas_alerta_sin_salida', 36)) || 36,
      logo: _logo(),
      urlHoja: _libro().getUrl(),
      // Manuales en PDF (links de Drive en CFG_Ajustes). Al subir una versión nueva en Drive, todas las áreas ven la nueva.
      manuales: {
        suc: String(_ajuste('manual_sucursales', '') || '').trim(),
        ofi: String(_ajuste('manual_oficinas_recepcion', '') || '').trim(),
        rec: String(_ajuste('manual_recepcion', '') || '').trim(),
        adm: String(_ajuste('manual_administradores', '') || '').trim(),
        proc: String(_ajuste('manual_proceso', '') || '').trim(),
        carpeta: String(_ajuste('carpeta_manuales', '') || '').trim()
      }
    },
    impresoras: _impresoras(),
    enviosOf: _enviosOficinas().lista,
    rutas: _rutasRecoleccion(),
    fechas: _fechasEspeciales(),
    rutasNotas: [_ajuste('rutas_nota_coapa', ''), _ajuste('rutas_nota_ecatepec', ''), _ajuste('rutas_nota_viernes', '')]
      .map(function (x) { return String(x || '').trim(); }).filter(Boolean)
  };
}

/**
 * Rutas de recolección (hoja CAT_RutasRecoleccion): solo lectura en la página, se editan en la hoja.
 * Columnas: Ruta | Desde (HH:MM) | Hasta (HH:MM, vacío = hora fija) | Paradas (separadas por →, coma o |) |
 *           Entrega en Oficinas (SI/NO) | Realiza | Qué recolecta | Observación | Color (hex) | Activa (SI/NO)
 * Si la hoja todavía no existe (no se ha corrido instalar), se usan las rutas base de abajo.
 */
const RUTAS_BASE = [
  [1, '09:00', '', 'Vértiz · BOTICAN → Doctores → Roma', 'SI', 'José Luis y Antonio', 'Recolecta fórmulas BOTICAN y traspasos para Coapa o Ecatepec.', '', '#E8853F', 'SI'],
  [2, '10:00', '11:00', 'Roma → Doctores → Vértiz → Roma', 'SI', 'Bela', 'Traspasos entre sucursales y fórmula de Roma.', '', '#115E59', 'SI'],
  [3, '12:30', '', 'Vértiz → Doctores → Vértiz', 'NO', 'Belén', 'Recetas IMSS y traspasos.', '', '#7A6B47', 'SI'],
  [4, '14:40', '15:10', 'Vértiz · BOTICAN → Doctores → Roma', 'SI', 'Belén', 'Fórmulas BOTICAN, traspasos de Vértiz y Doctores, fórmulas Doctores–Roma y entrega de fórmulas BOTICAN en Oficinas.', 'Puede llevar algún traspaso ligero a Sucursal Vértiz.', '#A9501E', 'SI'],
  [5, '16:00', '17:00', 'Roma → Doctores → Vértiz · BOTICAN → Roma', 'SI', 'Bela', 'Fórmulas BOTICAN, traspasos de Vértiz y Doctores, fórmulas Doctores–Roma y entrega de fórmulas BOTICAN en Oficinas.', '', '#4A4B2E', 'SI']
];
const RUTAS_ENC = ['Ruta', 'Desde (HH:MM)', 'Hasta (HH:MM)', 'Paradas (en orden, separadas por →)', 'Entrega en Oficinas (SI/NO)', 'Realiza', 'Qué recolecta', 'Observación', 'Color (hex)', 'Activa (SI/NO)'];

function _rutasRecoleccion() {
  const hora = function (v) {
    if (v instanceof Date) return ('0' + v.getHours()).slice(-2) + ':' + ('0' + v.getMinutes()).slice(-2);
    const m = String(v == null ? '' : v).match(/(\d{1,2})\s*[:.hH]\s*(\d{2})/);
    return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
  };
  const si = function (v) { return /^(si|sí|s|x|1|true|verdadero)$/i.test(String(v == null ? '' : v).trim()); };
  let filas = RUTAS_BASE;
  const sh = _libro().getSheetByName(TR.H.RUTAS);
  if (sh) {
    filas = sh.getLastRow() > TR.FILA_ENC ? sh.getRange(TR.FILA_ENC + 1, 1, sh.getLastRow() - TR.FILA_ENC, RUTAS_ENC.length).getValues() : [];
  }
  const out = filas.map(function (f) {
    const paradas = String(f[3] == null ? '' : f[3]).split(/\s*(?:→|->|\||;|,)\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
    const color = /^#[0-9a-f]{6}$/i.test(String(f[8] || '').trim()) ? String(f[8]).trim() : '#5D6C7A';
    return { ruta: String(f[0]).trim(), desde: hora(f[1]), hasta: hora(f[2]), paradas: paradas, oficinas: si(f[4]), realiza: String(f[5] || '').trim(),
             que: String(f[6] || '').trim(), obs: String(f[7] || '').trim(), color: color, activa: sh ? (String(f[9]).trim() === '' ? true : si(f[9])) : true };
  }).filter(function (r) { return r.desde && r.activa && (r.paradas.length || r.oficinas); });
  out.sort(function (a, b) { return a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0; });
  return out;
}

/**
 * Guía "¿Qué se manda a cada área de Oficinas?" (hoja CAT_EnviosOf).
 * Columnas: Documentos | Área   (encabezados en la fila 2; el Área es el NOMBRE como en CAT_Areas, ej. "Coordinación PV").
 * Regresa { lista: [{doc, area}], sinArea: ['Nombre que no existe', ...] }.
 */
function _enviosOficinas() {
  const out = { lista: [], sinArea: [] };
  const libro = _libro();
  const sh = libro.getSheetByName('CAT_EnviosOf') ||
    libro.getSheets().filter(function (h) { return _norm(h.getName()).replace(/[^a-z]/g, '') === 'catenviosof'; })[0];
  if (!sh || sh.getLastRow() <= TR.FILA_ENC) return out;
  const lc = Math.max(2, sh.getLastColumn());
  const enc = sh.getRange(TR.FILA_ENC, 1, 1, lc).getValues()[0].map(_norm);
  let cDoc = enc.findIndex(function (h) { return h.indexOf('document') >= 0 || h.indexOf('que se manda') >= 0; });
  let cArea = enc.findIndex(function (h) { return h.indexOf('area') === 0; });
  if (cDoc < 0) cDoc = 0;
  if (cArea < 0) cArea = 1;
  // nombre (o prefijo) del área → prefijo, solo áreas de Oficinas
  const A = _areas(), porNombre = {};
  Object.keys(A).forEach(function (id) {
    if (A[id].tipo !== 'OFICINAS' || id === 'REC') return;
    porNombre[_norm(A[id].corto)] = id;
    porNombre[_norm(id)] = id;
  });
  sh.getRange(TR.FILA_ENC + 1, 1, sh.getLastRow() - TR.FILA_ENC, lc).getValues().forEach(function (f) {
    const doc = String(f[cDoc] == null ? '' : f[cDoc]).trim();
    const nombre = String(f[cArea] == null ? '' : f[cArea]).trim();
    if (!doc || !nombre) return;
    const id = porNombre[_norm(nombre)] || porNombre[_norm(nombre.replace(/^oficinas\s*[·\-]\s*/i, ''))];
    if (id) out.lista.push({ doc: doc, area: id });
    else if (out.sinArea.indexOf(nombre) < 0) out.sinArea.push(nombre);
  });
  return out;
}

/**
 * Logo de CFG_Ajustes → logo_empresa.
 * Un link de Google Drive ("…/file/d/ID/view") NO es una imagen: el navegador
 * la muestra rota. Aquí se lee el archivo de Drive y se manda ya como imagen.
 * Sirve con cualquier link de Drive, aunque no esté compartido al público.
 */
function _logo() { return _imagen(String(_ajuste('logo_empresa', '') || '').trim()); }
/** Imagen para la página: si es un link de Drive se convierte (y se guarda 6 h en memoria); si es data:/https, tal cual. */
function _imagen(v, chica) {
  if (!v) return '';
  const esDrive = /drive\.google\.com|docs\.google\.com|googleusercontent\.com/i.test(v);
  const m = v.match(/(?:\/d\/|[?&]id=)([-\w]{20,})/);
  if (!esDrive || !m) return v;
  const id = m[1];
  const cache = CacheService.getScriptCache();
  const k = (chica ? 'mini_' : 'logo_') + id;
  const ya = cache.get(k);
  if (ya) return ya;
  try {
    const archivo = DriveApp.getFileById(id);
    // Avatares: la miniatura que genera Drive (pocos KB) en lugar de la foto completa → la página no se hace pesada.
    if (chica) {
      try {
        const t = archivo.getThumbnail();
        if (t && t.getBytes().length) {
          const u = 'data:' + (t.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(t.getBytes());
          if (u.length < 95000) cache.put(k, u, 21600);
          return u;
        }
      } catch (e) { }
    }
    const b = archivo.getBlob();
    const uri = 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
    if (uri.length < 95000) cache.put(k, uri, 21600);      // 6 h en memoria
    return uri;
  } catch (e) {
    return 'https://drive.google.com/thumbnail?id=' + id + '&sz=w400';
  }
}

/**
 * Configuración de impresora por área o por sucursal (hoja CAT_Impresoras).
 * En "Área (prefijo)" puede ir el prefijo del área (NR), el ID o nombre de la
 * sucursal (NR / Nueva Roma: aplica a todas sus áreas) o TODAS.
 * Columnas (por nombre; las opcionales pueden faltar):
 *   Ancho etiqueta (mm) · Alto etiqueta (mm) · Margen superior (mm) · Margen izquierdo (mm)
 *   Orientación (Horizontal / Vertical) · Formato (AUTO, MINI, CHICA, COMPLETA) · Impresora (marca y modelo)
 * Regresa { 'NR': {ancho, alto, arriba, izq, girar, formato, modelo}, ... } ya resuelto por área.
 * Si un área no tiene fila, usa el tamaño general de CFG_Ajustes.
 */
function _impresoras() {
  const out = {};
  const libro = _libro();
  const sh = libro.getSheetByName(TR.H.IMPRESORAS) ||
    libro.getSheets().filter(function (h) { return _norm(h.getName()).indexOf('impresora') >= 0; })[0];
  if (!sh || sh.getLastRow() <= TR.FILA_ENC) return out;
  const lc = sh.getLastColumn();
  const enc = sh.getRange(TR.FILA_ENC, 1, 1, lc).getValues()[0].map(_norm);
  const col = function (prueba) { for (let i = 0; i < enc.length; i++) if (prueba(enc[i])) return i; return -1; };
  const cId = col(function (h) { return h.indexOf('prefijo') >= 0 || h === 'area' || h.indexOf('sucursal') === 0; });
  const cAn = col(function (h) { return h.indexOf('ancho') >= 0; });
  const cAl = col(function (h) { return h.indexOf('alto') >= 0; });
  const cArr = col(function (h) { return h.indexOf('margen sup') >= 0 || h.indexOf('arriba') >= 0; });
  const cIzq = col(function (h) { return h.indexOf('margen izq') >= 0 || h.indexOf('izquierd') >= 0; });
  const cOri = col(function (h) { return h.indexOf('orienta') >= 0; });
  const cFmt = col(function (h) { return h.indexOf('formato') >= 0; });
  const cMod = col(function (h) { return h.indexOf('impresora') >= 0 || h.indexOf('modelo') >= 0; });
  if (cId < 0 || cAn < 0 || cAl < 0) return out;
  const num = function (f, c) { return c >= 0 ? Number(String(f[c]).replace(',', '.')) || 0 : 0; };
  const filas = sh.getRange(TR.FILA_ENC + 1, 1, sh.getLastRow() - TR.FILA_ENC, lc).getValues();
  const conf = {};
  filas.forEach(function (f) {
    const k = _norm(f[cId]);
    const an = num(f, cAn), al = num(f, cAl);
    if (!k || !(an > 0) || !(al > 0)) return;
    conf[k] = {
      ancho: an, alto: al, arriba: num(f, cArr), izq: num(f, cIzq),
      girar: cOri >= 0 && _norm(f[cOri]).indexOf('vert') === 0,
      formato: cFmt >= 0 ? String(f[cFmt] || '').trim().toUpperCase() : '',
      modelo: cMod >= 0 ? String(f[cMod] || '') : ''
    };
  });
  const A = _areas();
  Object.keys(A).forEach(function (id) {
    const a = A[id];
    const c = conf[_norm(id)] || conf[_norm(a.corto)] || conf[_norm(R.nom(A, id))] ||
              conf[_norm(a.suc)] || conf[_norm(a.sucNombre)] || conf['todas'] || conf['todos'];
    if (c) out[id] = c;
  });
  return out;
}


/* ======================= SESIÓN =======================
 * Quién eres lo dice tu cuenta de Google (@fadermex.com).
 * El "token" guarda en qué área estás trabajando en esa computadora y
 * cuándo vence (12 h, se cambia en CFG_Ajustes). Va firmado: no se
 * puede falsificar ni cambiar de área a mano.
 * ====================================================== */

function _email() {
  return String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
}

function _secreto() {
  const p = PropertiesService.getScriptProperties();
  let s = p.getProperty('TR_SECRETO');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('TR_SECRETO', s); }
  return s;
}
function _firmar(txt) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(txt, _secreto()));
}

function _crearToken(email, area, admin, como) {
  // 0 (o vacío) en CFG_Ajustes = la sesión no se cierra sola.
  let horas = Number(_ajuste(admin || como ? 'sesion_horas_admin' : 'sesion_horas_sucursal', 0)) || 0;
  if (!(horas > 0)) horas = 24 * 365 * 10;
  const exp = Date.now() + horas * 3600000;
  // 3er campo: 1 = modo administrador · 2 = administrador "viendo como" un área · 0 = área normal
  const p = [email, area, admin ? 1 : como ? 2 : 0, exp].join('|');
  return { token: Utilities.base64EncodeWebSafe(p) + '.' + _firmar(p), exp: exp };
}

/** Valida el token. Lanza SESION_EXPIRADA si no sirve. */
function _ctx(token) {
  const partes = String(token || '').split('.');
  if (partes.length !== 2) throw new Error('SESION_EXPIRADA');
  let p;
  try { p = Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString(); }
  catch (e) { throw new Error('SESION_EXPIRADA'); }
  if (_firmar(p) !== partes[1]) throw new Error('SESION_EXPIRADA');
  const d = p.split('|');
  if (Date.now() > Number(d[3])) throw new Error('SESION_EXPIRADA');
  const yo = _email();
  if (yo && yo !== d[0]) throw new Error('SESION_EXPIRADA');
  if (typeof _enMantenimiento === 'function' && _enMantenimiento()) throw new Error(MANT_MSG);
  // Los poderes de administrador solo existen en el modo Administración.
  // Si un administrador entra como su área, trabaja como cualquier usuario.
  const admin = d[1] === TR.AREA_ADMIN && d[2] === '1' && _esAdmin(d[0]);
  // Si el área guardada en esta computadora ya no existe (por ejemplo, se cambió su prefijo
  // en CAT_Areas: NR → NR-PV), la computadora debe volver a elegir su área.
  if (d[1] !== TR.AREA_ADMIN && !_areas()[d[1]]) throw new Error('AREA_NO_EXISTE:' + d[1]);
  // Administrador "viendo como" un área: si dejó de ser administrador, la sesión ya no sirve.
  const como = d[2] === '2';
  if (como && !_esAdmin(d[0])) throw new Error('SESION_EXPIRADA');
  __COMO = como ? d[0] : '';
  return { email: d[0], area: d[1], admin: admin, exp: Number(d[3]), puedeAdmin: _esAdmin(d[0]), como: como };
}

function _exigirAdmin(c) {
  if (!c.admin) throw new Error('Solo un administrador puede hacer esto.');
}


/* ======================= TRASPASOS ======================= */

function _tObj(f) {
  return {
    folio: String(f['Folio']).trim(),
    fecha: _txt(f['Fecha creación']),
    hora: _txt(f['Hora']),
    origen: String(f['Origen (prefijo)']).trim().toUpperCase(),
    destino: String(f['Destino (prefijo)']).trim().toUpperCase(),
    desc: String(f['Descripción'] || ''),
    bultos: Number(f['Bultos']) || 1,
    por: String(f['Creado por'] || ''),
    cred: String(f['Credencial'] || ''),
    sinCred: _si(f['Sin credencial']),
    estatus: String(f['Estatus'] || '').trim().toUpperCase(),
    ubic: String(f['Ubicación actual'] || '').trim().toUpperCase(),
    ruta: String(f['Ruta'] || '').trim().toUpperCase(),
    gestor: String(f['Gestor'] || ''),
    fechaRec: _txt(f['Fecha recolección']),
    paqueteria: String(f['Paquetería'] || ''),
    guia: String(f['Guía'] || ''),
    fechaEnt: _txt(f['Fecha entrega']),
    recibio: String(f['Recibido por'] || ''),
    bultosRec: String(f['Bultos recibidos'] || ''),
    // Bultos que se quedaron (el gestor se llevó solo una parte) y dónde: área de origen o REC (stand).
    pend: Number(f['Bultos pendientes']) || 0,
    pendEn: String(f['Pendientes en'] || '').trim().toUpperCase(),
    recib: (String(f['Bultos recibidos'] || '').match(/^(\d+)\s+de/) || [0, 0])[1] * 1,
    incidencia: String(f['Incidencia'] || ''),
    editado: String(f['Editado'] || ''),
    reimp: Number(f['Reimpresiones']) || 0,
    solicitud: _si(f['Eliminación solicitada']),
    act: _txt(f['Última actualización']),
    _fila: f._fila
  };
}

/**
 * Cuántos bultos se lleva el gestor y qué se queda. it = { lleva, motivo }, v = resultado de la regla (v.resto
 * = se lleva lo que faltaba). 'donde' = área donde se quedan los que no se lleva (origen o REC).
 * Regresa { cambios, lleva, quedan, detalle } para guardar y para la línea de tiempo.
 */
function _salidaBultos(t, it, v, donde) {
  const max = v && v.resto ? t.pend : t.bultos;
  let lleva = Math.floor(Number(it && it.lleva));
  if (!(lleva >= 1 && lleva <= max)) lleva = max;
  const quedan = max - lleva;
  const cambios = { 'Bultos pendientes': quedan, 'Pendientes en': quedan ? donde : '' };
  const motivo = String((it && it.motivo) || '').trim();
  const detalle = (v && v.resto ? 'Se lleva ' + lleva + ' bulto(s) que faltaba(n)' : (quedan ? 'Se lleva ' + lleva + ' de ' + t.bultos : '')) +
    (quedan ? ' · se queda(n) ' + quedan + ' en ' + _nom(donde) + (motivo ? ' (' + motivo + ')' : '') : '');
  return { cambios: cambios, lleva: lleva, quedan: quedan, detalle: detalle };
}

function _traspasos() {
  return _tb(TR.H.TRASPASOS).filas().map(_tObj).filter(function (t) { return t.folio; });
}

/**
 * Todos los traspasos para la revisión automática (apiDatos). Si nada cambió desde que otra computadora
 * los leyó (misma versión de datos), se toman de la memoria del servidor en vez de releer la hoja:
 * con 30 computadoras abiertas, cada cambio provoca UNA lectura completa, no 30.
 */
function _traspasosEnMemoria(ver) {
  const c = CacheService.getScriptCache(), base = 'snap|' + ver;
  try {
    const n = Number(c.get(base) || 0);
    if (n > 0) {
      const claves = []; for (let i = 0; i < n; i++) claves.push(base + '|' + i);
      const partes = c.getAll(claves);
      if (claves.every(function (k) { return partes[k] != null; })) return JSON.parse(claves.map(function (k) { return partes[k]; }).join(''));
    }
  } catch (e) { }
  const lista = _traspasos();
  try {
    const j = JSON.stringify(lista), TAM = 90000, guardar = {};
    let i = 0;
    for (let p = 0; p < j.length; p += TAM) guardar[base + '|' + (i++)] = j.slice(p, p + TAM);
    if (i <= 40) { guardar[base] = String(i); c.putAll(guardar, 300); }       // 5 min; hasta ~3.6 MB
  } catch (e) { }
  return lista;
}

/** Un traspaso por su folio: va DIRECTO a su renglón (no lee toda la hoja). */
function _buscarT(folio) {
  const f = R.folioDe(folio);
  if (!f) return null;
  const m = _mapaDe([f]);
  if (m[f]) return m[f];
  return typeof _buscarArchivado === 'function' ? _buscarArchivado(f) : null;       // ¿ya se archivó? (solo consulta)
}
/** { folio: traspaso } de los folios pedidos. Pocos → búsqueda directa; muchos → una sola lectura de la hoja. */
function _mapaDe(folios) {
  const fs = [], mapa = {};
  (folios || []).forEach(function (x) { const k = R.folioDe(x); if (k && fs.indexOf(k) < 0) fs.push(k); });
  if (!fs.length) return mapa;
  const filas = fs.length <= 15 ? _tb(TR.H.TRASPASOS).dondeVarios('Folio', fs).map(_tObj) : _traspasos();
  filas.forEach(function (t) { const k = R.limpio(t.folio); if (fs.indexOf(k) >= 0) mapa[k] = t; });   // si se repite, gana el último
  return mapa;
}

/** Cambia columnas de un traspaso (por nombre de encabezado) y marca la hora. */
/** Movimientos de un folio: los recientes y, si existe la hoja ARCH_Movimientos, también los archivados. */
function _movsDe(folio) {
  const k = String(folio || '').trim();
  let m = _tb(TR.H.MOV).donde('Folio', k);
  if (_libro().getSheetByName('ARCH_Movimientos')) m = _tb('ARCH_Movimientos').donde('Folio', k).concat(m);
  return m;
}

function _actualizarT(t, cambios) {
  if (t.archivado) throw new Error(t.folio + ' está archivado (se terminó hace meses): ya no se puede modificar.');
  cambios['Última actualización'] = _ahoraTxt();
  _tb(TR.H.TRASPASOS).actualizar(t._fila, cambios);
}

/** Siguiente folio de un área, con candado para que nunca se repita. Llamar DENTRO de _conCandado. */
function _siguienteFolio(prefijo) {
  const tf = _tb(TR.H.FOLIOS);
  let fila = null, ultimo = 0;
  tf.filas().forEach(function (f) {
    if (String(f['Prefijo']).trim().toUpperCase() === prefijo) { fila = f._fila; ultimo = Number(f['Último número']) || 0; }
  });
  // Por si alguien movió el contador a mano: si el folio ya existe, se brinca al siguiente libre
  // (búsqueda directa del folio, sin leer toda la hoja).
  const dig = Number(_ajuste('folio_digitos', 4)) || 4;
  const tt = _tb(TR.H.TRASPASOS);
  let n = ultimo + 1, folio = prefijo + '-' + String(n).padStart(dig, '0');
  for (let i = 0; i < 500 && tt.dondeVarios('Folio', [folio]).length; i++) { n++; folio = prefijo + '-' + String(n).padStart(dig, '0'); }
  if (fila) tf.actualizar(fila, { 'Último número': n, 'Actualizado': _ahoraTxt() });
  else tf.agregar({ 'Prefijo': prefijo, 'Último número': n, 'Actualizado': _ahoraTxt() });
  return folio;
}


/* ======================= BITÁCORAS ======================= */

var __COMO = '';   // correo del administrador cuando trabaja "como" un área (se marca en la historia)
function _movObj(t, accion, antes, despues, x) {
  x = x || {};
  if (__COMO && String(x.detalle || '').indexOf('administrador como') < 0) x.detalle = (x.detalle ? x.detalle + ' · ' : '') + 'hecho por administrador como ' + __COMO;
  return {
    'ID': _id('M'), 'Fecha': _hoy(), 'Hora': _hora(), 'Folio': t.folio, 'Acción': accion,
    'Estatus anterior': antes || '', 'Estatus nuevo': despues || '',
    'Dónde ocurrió (área)': x.donde ? _nom(x.donde) : '', 'Persona': x.persona || '',
    'Credencial': x.cred || '', 'Medio': x.medio || '', 'Equipo': x.equipo || '', 'Detalle': x.detalle || ''
  };
}
function _mov(t, accion, antes, despues, x) { _tb(TR.H.MOV).agregar(_movObj(t, accion, antes, despues, x)); }

function _avisoObj(para, folio, msg) {
  return { 'Fecha': _hoy(), 'Hora': _hora(), 'Para (área)': para, 'Folio': folio, 'Mensaje': msg, 'Visto': 'NO' };
}
function _aviso(para, folio, msg) { if (para) _tb(TR.H.AVISOS).agregar(_avisoObj(para, folio, msg)); }

function _adminLog(email, accion, objeto, antes, despues, motivo) {
  _tb(TR.H.ADMINLOG).agregar({
    'Fecha': _hoy(), 'Hora': _hora(), 'Administrador': email, 'Acción': accion,
    'Objeto': objeto, 'Antes': antes || '', 'Después': despues || '', 'Motivo': motivo || ''
  });
}

function _etiquetasObj(t, bultos, impresion, persona, motivo) {
  return bultos.map(function (b) {
    return { 'Fecha': _hoy(), 'Hora': _hora(), 'Folio': t.folio, 'Bulto': b + ' de ' + t.bultos,
             'Impresión': impresion, 'Persona': persona || '', 'Motivo': motivo || '' };
  });
}


/* ======================= PERSONAS Y GESTORES ======================= */

/**
 * ¿Quién es? Por credencial escaneada  →  d = 'EMP-0153'  ó  {codigo:'EMP-0153'}
 *            o tecleando usuario y NIP →  d = {usuario:'sofia', nip:'123TAB'}
 * "usuario" puede ser la columna Usuario o el No. de empleado.
 * tipo = 'PERSONA' | 'GESTOR' | '' (cualquiera). Regresa null si no coincide.
 * 5 NIP equivocados con el mismo usuario lo bloquean 15 minutos.
 */
function _identificar(d, tipo) {
  if (d == null) return null;
  if (typeof d !== 'object') d = { codigo: d };
  const cod = _normCod(d.codigo);
  const usr = String(d.usuario || '').trim();
  const nip = String(d.nip || '').trim().toUpperCase();
  if (!cod && !usr) return null;

  let bloqueo = null;
  if (!cod) {
    bloqueo = CacheService.getScriptCache();
    const n = Number(bloqueo.get('nip_' + _norm(usr)) || 0);
    if (n >= 5) throw new Error('Demasiados NIP equivocados con ese usuario. Espera 15 minutos.');
  }

  const buscar = function (hoja, t) {
    if (!_libro().getSheetByName(hoja)) return null;
    const f = _tb(hoja).filas().filter(function (p) {
      if (!_activo(p['Activo'])) return false;
      if (cod) return _normCod(p['Código de credencial']) === cod;
      const u = _norm(usr);
      const esEl = (_norm(p['Usuario']) === u && u) || (t === 'PERSONA' && _normCod(p['No. empleado']) === _normCod(usr) && _normCod(usr));
      return esEl && nip && String(p['NIP'] == null ? '' : p['NIP']).trim().toUpperCase() === nip;
    })[0];
    if (!f) return null;
    // Un empleado de CAT_Personas cuyo puesto/área diga "gestor" también cuenta como gestor.
    const esGestor = t === 'GESTOR' || /gestor/i.test(String(f['Puesto'] || '') + ' ' + String(f['Área (prefijo)'] || ''));
    return {
      tipo: esGestor ? 'GESTOR' : 'PERSONA',
      nombre: String(f['Nombre completo']),
      codigo: cod ? String(f['Código de credencial']) : '',
      usuario: String(f['Usuario'] || usr),
      num: String(f['No. empleado'] || ''),
      area: String(f['Área (prefijo)'] || '').trim().toUpperCase(),
      // cómo se identificó (para la bitácora)
      via: cod ? String(f['Código de credencial']) : 'usuario ' + String(f['Usuario'] || usr)
    };
  };
  // Se busca en las DOS hojas: cualquier persona registrada se puede identificar.
  // Si está en CAT_Gestores (aunque también esté en CAT_Personas) cuenta como GESTOR.
  // "tipo" solo decide en qué hoja se busca primero.
  const r = tipo === 'PERSONA'
    ? (buscar(TR.H.PERSONAS, 'PERSONA') || buscar(TR.H.GESTORES, 'GESTOR'))
    : (buscar(TR.H.GESTORES, 'GESTOR') || buscar(TR.H.PERSONAS, 'PERSONA'));
  // Respaldo de la caché: si no la encontró, vuelve a leer las hojas (por si la dieron de alta hace un momento).
  if (!r && !d.__fresco) {
    _tbRenovar(); delete __TB[TR.H.PERSONAS]; delete __TB[TR.H.GESTORES];
    return _identificar(Object.assign({}, d, { __fresco: true }), tipo);
  }
  if (bloqueo) {
    const k = 'nip_' + _norm(usr);
    if (r) bloqueo.remove(k); else bloqueo.put(k, String(Number(bloqueo.get(k) || 0) + 1), 900);
  }
  return r;
}

function _personaPorCodigo(d) { return _identificar(d, 'PERSONA'); }
function _gestorPorCodigo(d) { return _identificar(d, 'GESTOR'); }

/** Lo que se le manda a la página: SOLO el nombre, nunca el código de la credencial. */
function _publico(q) {
  if (!q) return null;
  const a = _areas()[q.area];
  return { tipo: q.tipo, nombre: q.nombre, area: q.area, areaNombre: a ? R.nom(_areas(), q.area) : '', conCredencial: !!q.codigo };
}

/** Texto de error cuando no se reconoce a alguien. */
function _noReconocido(d, que) {
  if (d && typeof d === 'object' && !d.codigo) return 'Usuario o NIP incorrectos' + (que ? ' (' + que + ')' : '') + '.';
  return 'Esa credencial no está registrada' + (que ? ' (' + que + ')' : '') + ' o está desactivada. Revisa CAT_Personas / CAT_Gestores.';
}

/** Valida un PIN (de área o de administrador). 5 errores = 15 min de bloqueo. */
function _validarPin(clave, esperado, pin) {
  if (!esperado) return true;
  const cache = CacheService.getScriptCache();
  const k = 'pin_' + clave;
  const n = Number(cache.get(k) || 0);
  if (n >= 5) throw new Error('Demasiados PIN equivocados. Espera 15 minutos.');
  if (!String(pin || '').trim()) throw new Error('PIN_REQUERIDO');
  if (String(pin).trim().toUpperCase() === String(esperado).trim().toUpperCase()) { cache.remove(k); return true; }
  cache.put(k, String(n + 1), 900);
  throw new Error('PIN incorrecto.');
}

/** Registra (una sola vez) a quien todavía no tiene credencial. */
function _registrarSinCredencial(nombre, num, area) {
  const tp = _tb(TR.H.PERSONAS);
  const ya = tp.filas().filter(function (p) { return _normCod(p['No. empleado']) === _normCod(num); })[0];
  if (ya) return { nombre: String(ya['Nombre completo'] || nombre), num: String(num) };
  tp.agregar({
    'No. empleado': num, 'Nombre completo': nombre, 'Código de credencial': '', 'Área (prefijo)': area,
    'Tiene credencial': 'NO', 'Activo': 'SI', 'Alta': _hoy(), 'Notas': 'Registrado desde la app al crear un traspaso'
  });
  return { nombre: nombre, num: String(num) };
}

/* Versión del paquete (detector de archivos desactualizados) */
var __V03 = '2026-12-04a';
