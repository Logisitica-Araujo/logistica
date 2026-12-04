/***********************************************************************
 * TRASPASOS FADERMEX — 04_Api.gs
 * ---------------------------------------------------------------------
 * Lo que la página le pide al servidor. Cada función regresa
 * {ok:true, datos} o {ok:false, error}.
 ***********************************************************************/

/**
 * Abre la página (la URL /exec de la implementación).
 * URL terminada en /SALIR (…/exec/SALIR) → saca a esa computadora de su área y muestra
 * la pantalla para elegir área. Sirve para la computadora de Recepción, que no tiene botón "Salir".
 */
function doGet(e) {
  const t = HtmlService.createTemplateFromFile('Index');
  const ruta = String((e && e.pathInfo) || '').replace(/\//g, '').trim().toLowerCase();
  t.salir = ruta === 'salir' || !!(e && e.parameter && e.parameter.cambiar);
  return t
    .evaluate()
    .setTitle(TR.NOMBRE_APP)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function include(nombre) {
  return HtmlService.createHtmlOutputFromFile(nombre).getContent();
}

/** El código de las reglas, para que la página valide igual que el servidor. */
function fuenteReglas() {
  return TR_REGLAS.toString();
}


/* ======================= ENTRADA ======================= */

/** Quién eres y en qué áreas puedes trabajar. */
function apiInicio() {
  return _api(function () {
    const yo = _email();
    if (!yo) throw new Error('No pude identificar tu cuenta de Google. Entra con tu correo @fadermex.com.');
    const A = _areas();
    const admin = _esAdmin(yo);
    // Se muestran TODAS las áreas, pero solo se pueden elegir las que tienen tu correo en CAT_Areas.
    const areas = Object.keys(A)
      .filter(function (id) { return A[id].activa; })
      .map(function (id) {
        return { id: id, nombre: R.nom(A, id), suc: A[id].sucNombre || 'Oficinas', tipo: A[id].tipo,
                 mia: A[id].correos.indexOf(yo) >= 0, pin: !!A[id].pin };
      });
    if (!areas.some(function (a) { return a.mia; }) && !admin) {
      throw new Error('Tu correo ' + yo + ' no tiene un área asignada. Pide a un administrador que lo agregue en la hoja CAT_Areas.');
    }
    return { email: yo, admin: admin, adminPin: !!String(_ajuste('pin_administrador', '') || '').trim(), areas: areas, logo: _logo() };
  });
}

/** Detector: qué versión tiene cada archivo .gs pegado en Apps Script ('' = falta o es viejo). */
function apiVersiones() {
  return _api(function () { return {
    '01_Config': typeof __V01 !== 'undefined' ? __V01 : '',
    '02_Reglas': typeof __V02 !== 'undefined' ? __V02 : '',
    '03_Datos': typeof __V03 !== 'undefined' ? __V03 : '',
    '04_Api': typeof __V04 !== 'undefined' ? __V04 : '',
    '05_Instalar': typeof __V05 !== 'undefined' ? __V05 : '',
    '06_Cajas': typeof __V06 !== 'undefined' ? __V06 : '',
    '07_Recepcion': typeof __V07 !== 'undefined' ? __V07 : '',
    '08_Botican': typeof __V08 !== 'undefined' ? __V08 : '',
    '09_Domicilio': typeof __V09 !== 'undefined' ? __V09 : '',
    '10_Archivo': typeof __V10 !== 'undefined' ? __V10 : '',
    '11_Fondos': typeof __V11 !== 'undefined' ? __V11 : '',
    'Fondos.html': typeof _fondosVer === 'function' ? _fondosVer() : ''
  }; });
}

/** Elegir el área de esta computadora (o "Administración"). */
function apiEntrar(area, dispositivo, pin) {
  return _api(function () {
    const yo = _email();
    if (!yo) throw new Error('No pude identificar tu cuenta de Google.');
    const admin = _esAdmin(yo);
    const A = _areas();
    area = String(area || '').toUpperCase();
    if (area === TR.AREA_ADMIN) {
      if (!admin) throw new Error('Solo los administradores pueden entrar a Administración.');
      _validarPin(yo + '_ADMIN', String(_ajuste('pin_administrador', '') || ''), pin);
    }
    let como = false;
    if (area !== TR.AREA_ADMIN) {
      if (!A[area] || !A[area].activa) throw new Error('Esa área no existe o está desactivada.');
      if (A[area].correos.indexOf(yo) >= 0) _validarPin(yo + '_' + area, A[area].pin, pin);
      else if (admin) { como = true; _validarPin(yo + '_ADMIN', String(_ajuste('pin_administrador', '') || ''), pin); }   // administrador: entra a cualquier área con SU PIN
      else throw new Error('Tu correo no tiene permiso para esa área.');
    }
    return _sesionNueva(yo, area, admin, como, dispositivo);
  });
}

/** Desde el modo administrador: entrar "como" cualquier área (ya se validó el PIN de administrador). */
function apiVerComo(token, area) {
  return _api(function () {
    const c = _ctx(token);
    if (!c.admin && !c.como) throw new Error('Solo un administrador puede ver la página como otra área.');
    area = String(area || '').toUpperCase();
    const A = _areas();
    if (!A[area] || !A[area].activa) throw new Error('Esa área no existe o está desactivada.');
    return _sesionNueva(c.email, area, true, true, 'Ver como (administrador)');
  });
}

function _sesionNueva(yo, area, admin, como, dispositivo) {
    const A = _areas();
    const modoAdmin = admin && area === TR.AREA_ADMIN;
    const tk = _crearToken(yo, area, modoAdmin, como);
    _tb(TR.H.SESIONES).agregar({
      'Fecha': _hoy(), 'Hora': _hora(), 'Cuenta': yo, 'Equipo': area,
      'Evento': como ? 'ENTRADA (ADMINISTRADOR COMO ÁREA)' : 'ENTRADA', 'Dispositivo': String(dispositivo || '').substring(0, 150)
    });
    return {
      token: tk.token,
      ctx: { email: yo, area: area, admin: modoAdmin, puedeAdmin: admin, como: como, exp: tk.exp, avatar: _avatarDe(yo, area),
             areaNombre: area === TR.AREA_ADMIN ? 'Administración' : R.nom(A, area) },
      cat: _catalogos()
    };
}

/** Al volver a abrir la página con una sesión guardada. */
function apiReanudar(token) {
  return _api(function () {
    const c = _ctx(token);
    const A = _areas();
    c.areaNombre = c.area === TR.AREA_ADMIN ? 'Administración' : R.nom(A, c.area);
    c.avatar = _avatarDe(c.email, c.area);
    return { ctx: c, cat: _catalogos() };
  });
}

function apiSalir(token) {
  return _api(function () {
    try {
      const c = _ctx(token);
      _tb(TR.H.SESIONES).agregar({ 'Fecha': _hoy(), 'Hora': _hora(), 'Cuenta': c.email, 'Equipo': c.area, 'Evento': 'SALIDA', 'Dispositivo': '' });
    } catch (e) { }
    return true;
  });
}


/* ======================= DATOS DE LA PANTALLA ======================= */

/**
 * Todo lo que la pantalla necesita, en un solo viaje:
 *  traspasos  → los de esta área (o todos, si es Administración)
 *  activos    → todos los que siguen en movimiento (para validar escaneos al instante)
 *  avisos, solicitudes (admin)
 */
function apiDatos(token, verCliente) {
  return _api(function () {
    const c = _ctx(token);
    // Si nada cambió desde la última revisión de esta computadora, no se lee ninguna hoja.
    const ver = _verDatos();
    if (verCliente && verCliente === ver) return { sinCambios: true, ver: ver };
    const A = _areas();
    const todos = _traspasosEnMemoria(ver).filter(function (t) { return t.estatus !== 'ELIMINADO'; });
    // En pantalla: lo que sigue en camino (siempre) y lo terminado de los últimos N días (CFG_Ajustes → dias_visibles, 60).
    // Lo más viejo no se borra: se consulta con apiHistorial o con el buscador de folio.
    const dias = Number(_ajuste('dias_visibles', 60)) || 60;
    const corte = Utilities.formatDate(new Date(Date.now() - dias * 86400000), TR.ZONA, 'yyyy-MM-dd');
    const terminado = function (t) { return t.estatus === 'ENTREGADO' || t.estatus === 'INCIDENCIA'; };
    const reciente = function (t) { return !terminado(t) || String(t.act || t.fecha) >= corte; };

    // El código de la credencial nunca sale a la pantalla.
    const limpiar = function (t) { const o = {}; Object.keys(t).forEach(function (k) { if (k !== '_fila' && k !== 'cred') o[k] = t[k]; }); o.por = String(o.por || '').split(' · ')[0]; return o; };
    const activos = todos.filter(reciente).map(limpiar);

    let mios;
    if (c.area === TR.AREA_ADMIN) {
      mios = activos;
    } else {
      mios = activos.filter(function (t) {
        return t.origen === c.area || t.ubic === c.area || R.esEntrante(t, c.area, A);
      });
    }

    // Avisos: los de esta área, y en sucursales también los de su "hermana" (PV ↔ Rebotica)
    const para = {};
    para[c.area] = true;
    if (c.area !== TR.AREA_ADMIN && A[c.area] && (A[c.area].tipo === 'SUCURSAL' || A[c.area].tipo === 'FORANEA')) {
      Object.keys(A).forEach(function (id) { if (A[id].suc === A[c.area].suc) para[id] = true; });
    }
    if (c.admin) para[TR.AREA_ADMIN] = true;
    const avisos = _tb(TR.H.AVISOS).ultimas(500)
      .filter(function (f) { return para[String(f['Para (área)']).trim().toUpperCase()]; })
      .slice(-40).reverse()
      .map(function (f) {
        return { fecha: _txt(f['Fecha']), hora: _txt(f['Hora']), folio: String(f['Folio']),
                 msg: String(f['Mensaje']), visto: _si(f['Visto']), para: String(f['Para (área)']) };
      });

    let solicitudes = [];
    // También a quien PUEDE ser administrador aunque esté trabajando como su área (no en Recepción):
    // así ve el numerito en "Modo administrador" y le suena cuando llega una solicitud.
    if (c.admin || (c.puedeAdmin && c.area !== 'REC')) {
      solicitudes = _tb(TR.H.SOLICITUDES).filas()
        .filter(function (f) { return _norm(f['Estado']) === 'pendiente'; })
        .map(function (f) {
          return { id: String(f['ID']), fecha: _txt(f['Fecha']), folio: String(f['Folio']),
                   solicito: String(f['Solicitó']), area: String(f['Área']), motivo: String(f['Motivo']), lado: String(f['Lado'] || ''),
                   tipo: _norm(f['Tipo']) === 'cambio de destino' ? 'DESTINO' : 'CANCELACION', destinoNuevo: String(f['Destino nuevo'] || '') };
        });
    }

    return { ver: ver, traspasos: mios, activos: activos, avisos: avisos, solicitudes: solicitudes, cajas: _cajasVisibles(), ahora: _ahoraTxt(), diasVisibles: dias, domicilio: _domicilioActivo(c.area), pasaA: c.area === BOT.AREA ? _sucursalesMano() : [] };
  });
}

/**
 * Historial: busca en TODOS los traspasos (también los que ya no se muestran), por fechas de creación.
 * f = { desde:'yyyy-MM-dd', hasta:'yyyy-MM-dd', destino, origen, estatus, texto }
 * Cada área solo encuentra lo que envió o recibió; administración y Recepción buscan en todo.
 */
function apiHistorial(token, f) {
  return _api(function () {
    const c = _ctx(token);
    const A = _areas();
    f = f || {};
    const desde = String(f.desde || '').slice(0, 10), hasta = String(f.hasta || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) throw new Error('Elige las fechas Desde y Hasta.');
    if (desde > hasta) throw new Error('La fecha Desde no puede ser después de Hasta.');
    const todoVe = c.admin || c.area === TR.AREA_ADMIN || c.area === 'REC';
    const dest = String(f.destino || '').toUpperCase(), orig = String(f.origen || '').toUpperCase(), est = String(f.estatus || '').toUpperCase();
    const txt = _norm(f.texto || '');
    // Si la búsqueda llega a fechas ya archivadas, también se busca en el archivo.
    const conArchivo = typeof _corteArchivo === 'function' && desde < _corteArchivo().fecha;
    const base = conArchivo ? _traspasos().concat(_traspasosArchivados()) : _traspasos();
    const lista = base.filter(function (t) {
      if (t.estatus === 'ELIMINADO' && !c.admin) return false;
      const fe = String(t.fecha || '').slice(0, 10);
      if (fe < desde || fe > hasta) return false;
      if (!todoVe && t.origen !== c.area && !R.mismaSuc(A, t.destino, c.area) && t.ubic !== c.area) return false;
      if (dest && t.destino !== dest) return false;
      if (orig && t.origen !== orig) return false;
      if (est && t.estatus !== est) return false;
      if (txt && _norm([t.folio, t.desc, t.por, t.gestor, t.guia, t.paqueteria, t.recibio].join(' ')).indexOf(txt) < 0) return false;
      return true;
    }).sort(function (a, b) { return String(b.fecha + ' ' + b.hora).localeCompare(String(a.fecha + ' ' + a.hora)); });
    const limpiar = function (t) { const o = {}; Object.keys(t).forEach(function (k) { if (k !== '_fila' && k !== 'cred') o[k] = t[k]; }); o.por = String(o.por || '').split(' · ')[0]; return o; };
    return { total: lista.length, lista: lista.slice(0, 300).map(limpiar), todoVe: todoVe };
  });
}

/** Historia completa de un traspaso (línea de tiempo). */
function apiDetalle(token, folio) {
  return _api(function () {
    const c = _ctx(token);
    // Pedido de Botican (#15975): no es traspaso, pero tiene su línea de tiempo de recolección.
    if (/^#/.test(String(folio || '').trim())) {
      const b = _detalleBotican(folio, c);
      if (!b) throw new Error('El pedido ' + folio + ' todavía no tiene movimientos (aún no se recolecta).');
      return b;
    }
    // Pedido a domicilio de un PV (NRREM-00008579): solo si no es un traspaso.
    if (!_buscarT(folio)) {
      const pd = _detalleDomicilio(folio);
      if (pd) return pd;
    }
    // Caja para Morelia (CJ-0001): sus traspasos, guía y estatus.
    if (/^CJ-\d+$/.test(R.limpio(folio))) {
      const cj = _cajas().filter(function (x) { return R.limpio(x.folio) === R.limpio(folio); })[0];
      if (!cj) throw new Error('No encontré la caja ' + folio + '.');
      const o = {}; Object.keys(cj).forEach(function (k) { if (k !== '_fila') o[k] = cj[k]; });
      return { caja: o };
    }
    const t = _buscarT(folio);
    if (!t || (t.estatus === 'ELIMINADO' && !c.admin)) throw new Error('No encontré el folio ' + folio + '.');
    const f = R.limpio(t.folio);
    const mov = _movsDe(t.folio)
      .filter(function (m) { return R.limpio(m['Folio']) === f; })
      .map(function (m) {
        return { fecha: _txt(m['Fecha']), hora: _txt(m['Hora']), accion: String(m['Acción']),
                 nuevo: String(m['Estatus nuevo'] || ''), donde: String(m['Dónde ocurrió (área)'] || ''),
                 persona: String(m['Persona'] || ''), medio: String(m['Medio'] || ''), detalle: String(m['Detalle'] || '') };
      });
    delete t._fila; delete t.cred;
    t.por = String(t.por || '').split(' · ')[0];
    return { traspaso: t, movimientos: mov };
  });
}


/* ======================= CREDENCIALES ======================= */

/** d = 'credencial'  ó  {codigo}  ó  {usuario, nip} */
function apiPersona(token, d) {
  return _api(function () {
    _ctx(token);
    const p = _personaPorCodigo(d);
    if (!p) throw new Error(_noReconocido(d));
    return _publico(p);
  });
}

function apiGestor(token, d) {
  return _api(function () {
    _ctx(token);
    const g = _gestorPorCodigo(d);
    if (!g) throw new Error(_noReconocido(d));
    return _publico(g);
  });
}

/** Cualquiera: persona o gestor (Recepción Oficinas). */
function apiIdentificar(token, d) {
  return _api(function () {
    _ctx(token);
    const q = _identificar(d, '');
    if (!q) throw new Error(_noReconocido(d));
    return _publico(q);
  });
}


/* ======================= CREAR TRASPASO ======================= */

/** ¿Esta área trabaja con la cuenta abierta, sin credencial? (Oficinas) */
function _sinCredencial(area) {
  const a = _areas()[area];
  return !!a && a.tipo === 'OFICINAS';
}

/** En Oficinas quien hace la acción es la cuenta abierta. Si en CAT_Personas hay columna "Correo", se usa su nombre. */
function _personaDeCuenta(c) {
  let nombre = '';
  try {
    const f = _tb(TR.H.PERSONAS).filas().filter(function (p) { return String(p['Correo'] || '').trim().toLowerCase() === c.email && _activo(p['Activo']); })[0];
    if (f) nombre = String(f['Nombre completo'] || '');
  } catch (e) { }
  return { tipo: 'PERSONA', nombre: nombre || c.email, codigo: '', via: 'cuenta ' + c.email, area: c.area };
}

/**
 * d = { codigo }  ó  { usuario, nip }  (en Oficinas no hace falta: se usa la cuenta abierta)
 *     + destino, desc, bultos
 */
function apiCrear(token, d) {
  return _api(function () {
    const c = _ctx(token);
    const me = c.area;
    if (me === TR.AREA_ADMIN) throw new Error('Para crear un traspaso entra como un área, no como Administración.');
    const A = _areas();
    if (!A[me]) throw new Error('Tu área ya no existe en CAT_Areas.');
    d = d || {};
    const dest = String(d.destino || '').toUpperCase();
    if (!A[dest] || !A[dest].activa) throw new Error('Elige un destino válido.');
    if (dest === me) throw new Error('El destino no puede ser tu misma área.');
    if (R.esPausa(dest)) throw new Error('Recepción Oficinas es solo un punto de paso, no un destino. Elige el área que lo va a recibir.');
    const desc = String(d.desc || '').trim();
    if (!desc) throw new Error('Describe qué envías.');
    const bultos = Math.max(1, Math.min(99, parseInt(d.bultos, 10) || 1));

    let persona;
    if (_sinCredencial(me)) {
      persona = _personaDeCuenta(c);
    } else {
      const quien = d.codigo ? { codigo: d.codigo } : { usuario: d.usuario, nip: d.nip };
      if (!quien.codigo && !String(quien.usuario || '').trim()) throw new Error('Escanea tu credencial, o teclea tu usuario y NIP.');
      persona = _personaPorCodigo(quien);
      if (!persona) throw new Error(_noReconocido(quien));
    }
    const sinCred = !persona.codigo;
    const cred = persona.via;

    return _conCandado(function () {
      const folio = _siguienteFolio(me);
      const via = (A[me].tipo === 'FORANEA' || A[dest].tipo === 'FORANEA') ? 'VIA_LOGISTICA' : 'DIRECTA';
      const por = persona.nombre;   // el código de la credencial va aparte (columna Credencial), nunca a la vista
      const fila = {
        'Folio': folio, 'Fecha creación': _hoy(), 'Hora': _hora(),
        'Origen (prefijo)': me, 'Origen': R.nom(A, me), 'Destino (prefijo)': dest, 'Destino': R.nom(A, dest),
        'Descripción': desc, 'Bultos': bultos, 'Creado por': por, 'Credencial': cred, 'Sin credencial': sinCred ? 'SI' : 'NO',
        'Estatus': 'NUEVO', 'Ruta': via, 'Reimpresiones': 0, 'Eliminación solicitada': 'NO',
        'Última actualización': _ahoraTxt()
      };
      _tb(TR.H.TRASPASOS).agregar(fila);
      const t = { folio: folio, bultos: bultos };
      const lista = [];
      for (let i = 1; i <= bultos; i++) lista.push(i);
      _tb(TR.H.MOV).agregarVarias([
        _movObj(t, 'CREADO', '', 'NUEVO', { donde: me, persona: persona.nombre, cred: cred,
          medio: persona.codigo ? 'CREDENCIAL' : (_sinCredencial(me) ? 'CUENTA DE OFICINAS' : 'USUARIO Y NIP'), equipo: me,
          detalle: via === 'VIA_LOGISTICA' ? 'Ruta con paquetería vía Logística' : '' }),
        _movObj(t, 'ETIQUETAS IMPRESAS', '', '', { donde: me, persona: persona.nombre, detalle: bultos + ' etiqueta(s)' })
      ]);
      _tb(TR.H.ETIQUETAS).agregarVarias(_etiquetasObj(t, lista, 'ORIGINAL', persona.nombre, ''));
      _aviso(dest, folio, 'Nuevo traspaso para ti desde ' + R.nom(A, me));
      const nuevo = _tObj(fila);          // ya lo tenemos: no hace falta volver a leer la hoja
      delete nuevo.cred; delete nuevo._fila;
      return nuevo;
    });
  });
}

function _buscarFila(folio) {
  const f = R.limpio(folio);
  const filas = _tb(TR.H.TRASPASOS).filas();
  for (let i = filas.length - 1; i >= 0; i--) if (R.limpio(filas[i]['Folio']) === f) return filas[i];
  throw new Error('No encontré el folio ' + folio + '.');
}


/* ======================= ESCÁNER: CONFIRMAR LOTE ======================= */

/**
 * d = { modo: 'RECIBIR'|'ENTREGAR', gestorCodigo, items:[{folio, faltan, inc:{tipo, llegaron, detalle}}], escaneos:[{texto,resultado,mensaje}] }
 * Si llegó con incidencia (faltan) es obligatorio explicar qué pasó; si llegó incompleto, cuántos bultos llegaron.
 * El servidor vuelve a validar cada folio (la página ya lo hizo, pero aquí manda la verdad).
 */
function apiConfirmarLote(token, d) {
  return _api(function () {
    const c = _ctx(token);
    const me = c.area;
    if (me === TR.AREA_ADMIN) throw new Error('Para escanear entra como un área.');
    d = d || {};
    const modo = String(d.modo || '').toUpperCase();
    if (modo !== 'RECIBIR' && modo !== 'ENTREGAR') throw new Error('Modo no válido.');
    const A = _areas();
    const E = _mapaEstatus();
    let gestor = null, receptor = null;
    if (modo === 'ENTREGAR') {
      // Se lo puede llevar cualquier persona registrada (CAT_Gestores o CAT_Personas).
      gestor = _gestorPorCodigo(d.gestor || d.gestorCodigo);
      if (!gestor) throw new Error('Primero identifica a quien se lo lleva (credencial, o usuario y NIP).');
    } else if (_sinCredencial(me)) {
      receptor = _personaDeCuenta(c);
    } else {
      // Sucursales: es obligatorio registrar quién recibe.
      receptor = _personaPorCodigo(d.receptor);
      if (!receptor) throw new Error(d.receptor ? _noReconocido(d.receptor) : 'Escanea la credencial de quien recibe.');
    }

    if (modo === 'ENTREGAR') (d.items || []).forEach(function (it) {
      if (it.lleva != null && it.max != null && Number(it.lleva) < Number(it.max) && !String(it.motivo || '').trim())
        throw new Error(it.folio + ': se lleva ' + it.lleva + ' de ' + it.max + '. Elige por qué se quedan los demás.');
    });
    if (modo === 'RECIBIR') (d.items || []).forEach(function (it) {
      if (!it.faltan) return;
      const inc = it.inc || {};
      if (!R.INCIDENCIAS[inc.tipo]) throw new Error(it.folio + ': elige qué pasó (llegó dañado, incompleto o ambos).');
      if (String(inc.detalle || '').trim().length < 3) throw new Error(it.folio + ': explica qué pasó (es obligatorio).');
      if (inc.tipo !== 'DANADO' && !(String(inc.llegaron) !== '' && Number(inc.llegaron) >= 0)) throw new Error(it.folio + ': escribe cuántos bultos llegaron.');
    });

    const res = _conCandado(function () {
      const movs = [], avisos = [], resultados = [], vistos = {};

      // Si escanearon la etiqueta de una CAJA, se reciben todos los traspasos que trae.
      const cajas = _mapaCajas();
      const items = [], cajasTocadas = {};
      (d.items || []).forEach(function (it) {
        const k = R.folioDe(it.folio);
        if (cajas[k]) { cajasTocadas[k] = true; cajas[k].traspasos.forEach(function (f) { items.push({ folio: f, faltan: false }); }); }
        else { items.push(it); if (it.caja && cajas[R.folioDe(it.caja)]) cajasTocadas[R.folioDe(it.caja)] = true; }
      });
      // Solo los traspasos de este lote, directo de sus renglones (no toda la hoja)
      const mapa = _mapaDe(items.slice(0, 300).map(function (it) { return it.folio; }));

      items.slice(0, 300).forEach(function (it) {
        const k = R.folioDe(it.folio);
        if (vistos[k]) return;
        vistos[k] = true;
        const t = mapa[k];
        const v = modo === 'RECIBIR' ? R.recibir(t, me, A, E) : R.salir(t, me, A, E, 'ENTREGAR');
        if (v.k !== 'ok') { resultados.push({ folio: it.folio, ok: false, msg: v.m }); return; }
        const antes = t.estatus;

        if (modo === 'ENTREGAR') {
          const sb = _salidaBultos(t, it, v, me);
          const cam = Object.assign({ 'Gestor': gestor.nombre, 'Fecha recolección': _ahoraTxt(), 'Ubicación actual': '' }, sb.cambios);
          if (!v.resto) cam['Estatus'] = 'RECOLECTADO';
          _actualizarT(t, cam);
          movs.push(_movObj(t, v.resto ? 'RECOLECTADO: BULTO(S) QUE FALTABAN' : (sb.quedan ? 'RECOLECTADO PARCIAL (' + sb.lleva + ' DE ' + t.bultos + ')' : 'RECOLECTADO POR GESTORÍA'),
            antes, v.resto ? antes : 'RECOLECTADO',
            { donde: me, persona: gestor.nombre, cred: gestor.via, medio: gestor.codigo ? 'CREDENCIAL DEL GESTOR' : 'USUARIO Y NIP DEL GESTOR', equipo: me, detalle: sb.detalle }));
          avisos.push(_avisoObj(t.destino, t.folio, 'Va en camino para ti · lo lleva ' + gestor.nombre +
            (v.resto ? ' · son los ' + sb.lleva + ' bulto(s) que faltaban' : sb.quedan ? ' · vienen ' + sb.lleva + ' de ' + t.bultos + ' (se quedó ' + sb.quedan + ' en ' + R.nom(A, me) + ')' : '')));
          resultados.push({ folio: t.folio, ok: true, msg: 'Entregado a ' + gestor.nombre + (sb.quedan ? ' (' + sb.lleva + ' de ' + (v.resto ? sb.lleva + sb.quedan : t.bultos) + ')' : '') });
          return;
        }

        const nota = v.salto ? 'Llegó sin registro de recolección (se saltó ese paso). ' : '';
        if (v.accion === 'EN_LOGISTICA') {
          _actualizarT(t, { 'Estatus': 'EN_LOGISTICA', 'Ruta': 'VIA_LOGISTICA_OK', 'Ubicación actual': '' });
          movs.push(_movObj(t, 'RECIBIDO EN LOGÍSTICA', antes, 'EN_LOGISTICA',
            { donde: me, medio: 'ESCÁNER', equipo: me, persona: receptor.nombre, cred: receptor.via,
              detalle: nota + (R.esMor(A, t.destino) ? 'Por enviar a Morelia por paquetería' : 'Por distribuir') }));
          avisos.push(_avisoObj(t.destino, t.folio, 'Llegó a Logística (Oficinas) · ' +
            (R.esMor(A, t.destino) ? 'se enviará por paquetería' : 'en camino a ti')));
          resultados.push({ folio: t.folio, ok: true, msg: 'Recibido en Logística' });
          return;
        }

        // Si el gestor se llevó solo una parte, aquí llegan los que vienen en camino; el resto sigue en el origen.
        const vienen = (t.pend || t.recib) ? R.enCamino(t) : t.bultos;
        const parcial = !it.faltan && (t.pend > 0);
        const nuevo = it.faltan ? 'INCIDENCIA' : (parcial ? 'ENTREGADO_PARCIAL' : 'ENTREGADO');
        let recibidos = ((t.recib || 0) + vienen) + ' de ' + t.bultos, incTxt = '';
        if (it.faltan) {
          const inc = it.inc || {};
          if (inc.tipo !== 'DANADO') {
            const n = Math.floor(Number(inc.llegaron));
            if (!(n >= 0 && n < vienen)) { resultados.push({ folio: t.folio, ok: false, msg: 'Llegaron ' + inc.llegaron + ' bultos, pero venían ' + vienen + '. Revisa el número.' }); return; }
            recibidos = ((t.recib || 0) + n) + ' de ' + t.bultos;
          }
          incTxt = R.INCIDENCIAS[inc.tipo] + (inc.tipo !== 'DANADO' ? ' · llegaron ' + recibidos : '') + ' · ' + String(inc.detalle).trim();
        }
        _actualizarT(t, {
          'Estatus': nuevo, 'Fecha entrega': _ahoraTxt(), 'Recibido por': receptor.nombre + ' (' + R.nom(A, me) + ')',
          'Bultos recibidos': recibidos, 'Incidencia': incTxt, 'Ubicación actual': ''
        });
        movs.push(_movObj(t, it.faltan ? 'RECIBIDO CON INCIDENCIA' : (parcial ? 'ENTREGADO PARCIAL' : 'ENTREGADO'), antes, nuevo,
          { donde: me, medio: 'ESCÁNER', equipo: me, persona: receptor.nombre, cred: receptor.via,
            detalle: nota + (it.faltan ? incTxt : (parcial ? 'Llegaron ' + recibidos + ' · ' + R.txtPend(t, A) : (vienen < t.bultos ? 'Llegaron los ' + vienen + ' que faltaban · completo (' + t.bultos + ' de ' + t.bultos + ')' : t.bultos + ' bulto(s)'))) }));
        avisos.push(_avisoObj(t.origen, t.folio, (it.faltan ? 'Recibido CON INCIDENCIA en ' + R.nom(A, me) + ' · ' + incTxt : 'Entregado en ' + R.nom(A, me)) + ' · recibió ' + receptor.nombre));
        if (it.faltan) avisos.push(_avisoObj(TR.AREA_ADMIN, t.folio, 'Incidencia al recibir en ' + R.nom(A, me) + ' · ' + incTxt));
        resultados.push({ folio: t.folio, ok: true, msg: it.faltan ? 'Recibido con incidencia' : 'Entregado' });
      });

      _tb(TR.H.MOV).agregarVarias(movs);
      _tb(TR.H.AVISOS).agregarVarias(avisos);
      if (modo === 'RECIBIR') _cerrarCajasRecibidas(Object.keys(cajasTocadas));
      return resultados;
    });

    // Bitácora de escaneos (incluye los errores, para detectar fallas humanas)
    const esc = (d.escaneos || []).slice(0, 300).map(function (e) {
      return { 'Fecha': _hoy(), 'Hora': String(e.hora || _hora()), 'Área': R.nom(A, me), 'Equipo': me,
               'Modo': modo === 'RECIBIR' ? 'RECIBIR' : 'ENTREGAR_A_GESTOR', 'Texto escaneado': String(e.texto || ''),
               'Resultado': String(e.resultado || ''), 'Mensaje mostrado': String(e.mensaje || '') };
    });
    try { _tb(TR.H.ESCANEOS).agregarVarias(esc); } catch (e) { }

    return { resultados: res, receptor: receptor ? receptor.nombre : '' };
  });
}

/** "Está aquí": lo escanearon en un lugar que no es su destino. */
function apiUbicar(token, folio) {
  return _api(function () {
    const c = _ctx(token);
    const me = c.area;
    const A = _areas();
    return _conCandado(function () {
      const t = _buscarT(folio);
      if (!t || t.estatus === 'ELIMINADO') throw new Error('No encontré el folio ' + folio + '.');
      if (t.estatus === 'ENTREGADO') throw new Error(t.folio + ' ya fue entregado.');
      const antes = t.estatus;
      _actualizarT(t, { 'Estatus': 'UBICADO', 'Ubicación actual': me });
      _mov(t, 'EL TRASPASO ESTÁ EN: ' + R.nom(A, me), antes, 'UBICADO',
        { donde: me, medio: 'ESCÁNER', equipo: me, detalle: 'Se escaneó aquí y no es su destino' });
      _tb(TR.H.AVISOS).agregarVarias([
        _avisoObj(t.destino, t.folio, 'Atención: tu traspaso está en ' + R.nom(A, me) + ', no en su destino'),
        _avisoObj(t.origen, t.folio, 'Atención: tu traspaso quedó en ' + R.nom(A, me)),
        _avisoObj(TR.AREA_ADMIN, t.folio, 'Traspaso fuera de lugar: está en ' + R.nom(A, me))
      ]);
      return true;
    });
  });
}


/* ======================= REIMPRESIÓN, ELIMINACIÓN, PAQUETERÍA ======================= */

/** d = {folio, bulto (0 = todas), motivo, codigo} */
function apiReimprimir(token, d) {
  return _api(function () {
    const c = _ctx(token);
    d = d || {};
    const t = _buscarT(d.folio);
    if (!t || t.estatus === 'ELIMINADO') throw new Error('No encontré el folio.');
    if (!c.admin && t.origen !== c.area) throw new Error('Solo el área que creó el traspaso puede reimprimir.');
    // Reimprimir NUNCA pide credencial: queda registrado con la cuenta y el área de esta computadora.
    const quien = c.email + (c.area === TR.AREA_ADMIN ? ' (administrador)' : ' · ' + _nom(c.area));
    const b = parseInt(d.bulto, 10) || 0;
    const lista = [];
    if (b) lista.push(Math.min(b, t.bultos)); else for (let i = 1; i <= t.bultos; i++) lista.push(i);
    const n = t.reimp + 1;
    _actualizarT(t, { 'Reimpresiones': n });
    _tb(TR.H.ETIQUETAS).agregarVarias(_etiquetasObj(t, lista, 'R' + n, quien, d.motivo));
    _mov(t, b ? ('REIMPRESIÓN BULTO ' + b + ' DE ' + t.bultos) : 'REIMPRESIÓN DE TODAS LAS ETIQUETAS', '', '',
      { donde: c.area === TR.AREA_ADMIN ? '' : c.area, persona: quien, cred: '', medio: 'CUENTA',
        detalle: 'Motivo: ' + (d.motivo || '—') });
    const tt = _tObj(_buscarFila(t.folio));
    delete tt.cred; delete tt._fila;
    tt.por = String(tt.por || '').split(' · ')[0];
    return { traspaso: tt, bultos: lista, rp: n };
  });
}

/**
 * EDITAR CONTENIDO: qué se envía y (solo en "Nuevo traspaso") cuántos bultos.
 * Lo puede hacer cualquier área que vea el traspaso, UNA sola vez. En sucursales con credencial;
 * en Oficinas con la cuenta abierta. d = { folio, desc, bultos, quien }
 * El destino solo lo cambia un administrador (apiAdminEditar).
 */
function apiEditarContenido(token, d) {
  return _api(function () {
    const c = _ctx(token);
    d = d || {};
    if (c.area === TR.AREA_ADMIN) throw new Error('En modo administrador usa las acciones de administrador.');
    const desc = String(d.desc || '').trim();
    if (!desc) throw new Error('Escribe qué se envía.');
    let p;
    if (_sinCredencial(c.area)) p = _personaDeCuenta(c);
    else {
      p = _personaPorCodigo(d.quien);
      if (!p) throw new Error(d.quien && (d.quien.codigo || d.quien.usuario) ? _noReconocido(d.quien) : 'Escanea tu credencial: queda registrado quién editó.');
    }
    return _conCandado(function () {
      const t = _buscarT(d.folio);
      if (!t) throw new Error('No encontré el folio.');
      if (t.editado) throw new Error('Este traspaso ya se editó una vez (' + t.editado + '). Para otro cambio pide ayuda a un administrador.');
      if (!R.editable(t)) throw new Error('Ya no se puede editar: está terminado o tiene una solicitud de cancelación.');
      let bultos = t.bultos;
      if (d.bultos != null && String(d.bultos) !== '' && Number(d.bultos) !== t.bultos) {
        if (!R.bultosEditables(t)) throw new Error('Los bultos solo se cambian antes de que se lo lleve el gestor.');
        bultos = Math.floor(Number(d.bultos));
        if (!(bultos >= 1 && bultos <= 99)) throw new Error('Los bultos deben ser de 1 a 99.');
      }
      if (desc === t.desc && bultos === t.bultos) throw new Error('No cambiaste nada.');
      const firma = p.nombre + ' · ' + _nom(c.area) + ' · ' + _ahoraTxt();
      _actualizarT(t, { 'Descripción': desc, 'Bultos': bultos, 'Editado': firma });
      const det = [];
      if (desc !== t.desc) det.push('Contenido: "' + t.desc + '" → "' + desc + '"');
      if (bultos !== t.bultos) det.push('Bultos: ' + t.bultos + ' → ' + bultos + ' (hay que reimprimir las etiquetas)');
      _mov(t, 'CONTENIDO EDITADO', t.estatus, t.estatus, { donde: c.area, persona: p.nombre, cred: p.via, detalle: det.join(' · ') });
      [t.origen, t.destino].filter(function (a) { return a !== c.area; }).forEach(function (a) {
        _aviso(a, t.folio, _nom(c.area) + ' editó el traspaso · ' + det.join(' · '));
      });
      return { folio: t.folio, bultosCambio: bultos !== t.bultos, origen: t.origen };
    });
  });
}

/**
 * Solicitud de CAMBIO DE DESTINO: el traspaso NO cambia hasta que un administrador la aprueba.
 * La pide el área que lo creó o la que lo iba a recibir. En sucursales con credencial.
 */
function apiSolicitarCambioDestino(token, folio, destino, motivo, quien) {
  return _api(function () {
    const c = _ctx(token);
    const A = _areas();
    motivo = String(motivo || '').trim();
    destino = String(destino || '').trim().toUpperCase();
    if (!motivo) throw new Error('Escribe por qué se debe cambiar el destino.');
    const t = _buscarT(folio);
    if (!t) throw new Error('No encontré el folio.');
    if (!A[destino] || R.esPausa(destino)) throw new Error('Elige un destino válido.');
    if (destino === t.destino) throw new Error('Ese ya es el destino del traspaso.');
    if (!R.destinoSolicitable(t, c.area, A)) throw new Error('Solo lo puede pedir el área que lo creó o la que lo va a recibir, y antes de que se entregue.');
    const ts = _tb(TR.H.SOLICITUDES);
    if (ts.filas().some(function (f) { return String(f['Folio']) === t.folio && _norm(f['Estado']) === 'pendiente' && _norm(f['Tipo']) === 'cambio de destino'; }))
      throw new Error('Ya hay una solicitud de cambio de destino pendiente para ' + t.folio + '.');
    let p;
    if (_sinCredencial(c.area)) p = _personaDeCuenta(c);
    else {
      p = _personaPorCodigo(quien);
      if (!p) throw new Error(quien && (quien.codigo || quien.usuario) ? _noReconocido(quien) : 'Escanea tu credencial: queda registrado quién solicita el cambio.');
    }
    ts.agregar({
      'ID': _id('S'), 'Fecha': _ahoraTxt(), 'Folio': t.folio, 'Solicitó': p.nombre, 'Área': _nom(c.area),
      'Motivo': motivo, 'Estado': 'PENDIENTE', 'Tipo': 'CAMBIO DE DESTINO', 'Destino nuevo': destino,
      'Lado': t.origen === c.area ? 'ORIGEN (lo creó)' : 'DESTINO (lo pidió)', 'Responsable (área)': c.area, 'Cuenta': c.email
    });
    _mov(t, 'SOLICITUD DE CAMBIO DE DESTINO', t.estatus, t.estatus,
      { donde: c.area, persona: p.nombre, cred: p.via, detalle: R.nom(A, t.destino) + ' → ' + R.nom(A, destino) + ' · ' + motivo });
    _aviso(TR.AREA_ADMIN, t.folio, 'Solicitud de cambio de destino de ' + _nom(c.area) + ' · ' + p.nombre + ': ' + R.nom(A, t.destino) + ' → ' + R.nom(A, destino) + ' · ' + motivo);
    [t.origen, t.destino].filter(function (a) { return a !== c.area; }).forEach(function (a) {
      _aviso(a, t.folio, _nom(c.area) + ' solicitó cambiar el destino a ' + R.nom(A, destino) + ': ' + motivo);
    });
    return true;
  });
}

/**
 * Solicitud de CANCELACIÓN (la aprueba un administrador). La puede pedir:
 *  - el ORIGEN (quien lo creó), o
 *  - el DESTINO (quien lo pidió y ya no lo quiere).
 * La responsabilidad queda en el área que la solicita. En sucursales se escanea la credencial
 * de quien la pide; en Oficinas queda la cuenta abierta.
 */
function apiSolicitarEliminacion(token, folio, motivo, quien) {
  return _api(function () {
    const c = _ctx(token);
    const A = _areas();
    motivo = String(motivo || '').trim();
    if (!motivo) throw new Error('Escribe por qué se debe cancelar.');
    const t = _buscarT(folio);
    if (!t) throw new Error('No encontré el folio.');
    const lado = R.eliminable(t, c.area) ? 'ORIGEN' : R.cancelableDestino(t, c.area, A) ? 'DESTINO' : '';
    if (!lado) throw new Error('Solo la puede solicitar el área que lo creó o la que lo va a recibir, y solo mientras siga en "Nuevo traspaso" (antes de que se lo lleve el gestor).');
    let p;
    if (_sinCredencial(c.area)) p = _personaDeCuenta(c);
    else {
      p = _personaPorCodigo(quien);
      if (!p) throw new Error(quien && (quien.codigo || quien.usuario) ? _noReconocido(quien) : 'Escanea tu credencial: queda registrado quién solicita la cancelación.');
    }
    _actualizarT(t, { 'Eliminación solicitada': 'SI' });
    _tb(TR.H.SOLICITUDES).agregar({
      'ID': _id('S'), 'Fecha': _ahoraTxt(), 'Folio': t.folio, 'Solicitó': p.nombre, 'Área': _nom(c.area),
      'Motivo': motivo, 'Estado': 'PENDIENTE', 'Tipo': 'CANCELACIÓN',
      'Lado': lado === 'ORIGEN' ? 'ORIGEN (lo creó)' : 'DESTINO (lo pidió)', 'Responsable (área)': c.area, 'Cuenta': c.email
    });
    _mov(t, 'SOLICITUD DE CANCELACIÓN · ' + (lado === 'ORIGEN' ? 'LA PIDE QUIEN LO CREÓ' : 'LA PIDE EL DESTINO'), t.estatus, t.estatus,
      { donde: c.area, persona: p.nombre, cred: p.via, detalle: motivo });
    const otro = lado === 'ORIGEN' ? t.destino : t.origen;
    _aviso(TR.AREA_ADMIN, t.folio, 'Solicitud de cancelación de ' + _nom(c.area) + ' (' + (lado === 'ORIGEN' ? 'lo creó' : 'lo pidió') + ') · ' + p.nombre + ': ' + motivo);
    _aviso(otro, t.folio, _nom(c.area) + ' solicitó cancelar este traspaso: ' + motivo);
    return true;
  });
}

function apiPaqueteria(token, folio, paqueteria, guia) {
  return _api(function () {
    const c = _ctx(token);
    const A = _areas();
    guia = String(guia || '').trim();
    if (!guia) throw new Error('Captura el número de guía.');
    const t = _buscarT(folio);
    if (!t) throw new Error('No encontré el folio.');
    if (!R.paqueteria(t, c.area, A)) throw new Error(t.folio + ' no está listo para enviarse por paquetería desde aquí.');
    const antes = t.estatus;
    _actualizarT(t, { 'Estatus': 'PAQUETERIA', 'Paquetería': String(paqueteria || ''), 'Guía': guia });
    _mov(t, 'ENVIADO POR PAQUETERÍA', antes, 'PAQUETERIA', { donde: c.area, persona: c.email, detalle: paqueteria + ' · guía ' + guia });
    const para = R.esMor(A, c.area) ? 'LOG' : t.destino;
    _aviso(para, t.folio, 'Va en camino por paquetería · ' + paqueteria + ' · guía ' + guia);
    return true;
  });
}

function apiAvisosVistos(token) {
  return _api(function () {
    const c = _ctx(token);
    const A = _areas();
    const para = {};
    para[c.area] = true;
    if (A[c.area] && (A[c.area].tipo === 'SUCURSAL' || A[c.area].tipo === 'FORANEA')) {
      Object.keys(A).forEach(function (id) { if (A[id].suc === A[c.area].suc) para[id] = true; });
    }
    if (c.admin) para[TR.AREA_ADMIN] = true;
    const ta = _tb(TR.H.AVISOS);
    const col = ta.col('Visto') + 1;
    let n = 0;
    ta.ultimas(800).forEach(function (f) {      // en pantalla solo salen los recientes
      if (para[String(f['Para (área)']).trim().toUpperCase()] && !_si(f['Visto'])) { ta.sh.getRange(f._fila, col).setValue('SI'); n++; }
    });
    if (n) _datosCambiaron();
    return true;
  });
}


/* ======================= ADMINISTRADORES ======================= */

/** cambios = {estatus, destino, ubic}; motivo opcional */
function apiAdminEditar(token, folio, cambios, motivo) {
  return _api(function () {
    const c = _ctx(token);
    _exigirAdmin(c);
    const A = _areas();
    const E = _mapaEstatus();
    cambios = cambios || {};
    const t = _buscarT(folio);
    if (!t) throw new Error('No encontré el folio.');
    const set = {}, antes = [], despues = [];
    const est = String(cambios.estatus || '').toUpperCase();
    if (est && est !== t.estatus) {
      if (!E[est]) throw new Error('Estatus no válido: ' + est);
      set['Estatus'] = est; antes.push(E[t.estatus] || t.estatus); despues.push(E[est]);
    }
    const dest = String(cambios.destino || '').toUpperCase();
    if (dest && dest !== t.destino) {
      if (!A[dest]) throw new Error('Destino no válido.');
      set['Destino (prefijo)'] = dest; set['Destino'] = R.nom(A, dest);
      antes.push('destino ' + R.nom(A, t.destino)); despues.push('destino ' + R.nom(A, dest));
    }
    if ((est || t.estatus) === 'UBICADO') {
      const ub = String(cambios.ubic || '').toUpperCase();
      if (ub && ub !== t.ubic && A[ub]) { set['Ubicación actual'] = ub; despues.push('está en ' + R.nom(A, ub)); }
    } else if (t.ubic && est && est !== 'UBICADO') {
      set['Ubicación actual'] = '';
    }
    if (est && t.solicitud && est !== t.estatus) { /* la solicitud sigue viva hasta resolverla */ }
    if (!Object.keys(set).length) throw new Error('No hay cambios.');
    _actualizarT(t, set);
    _mov(t, 'EDITADO POR ADMINISTRADOR', t.estatus, set['Estatus'] || t.estatus,
      { persona: c.email, medio: 'ADMINISTRADOR', detalle: despues.join(' · ') + (motivo ? ' · motivo: ' + motivo : '') });
    _adminLog(c.email, 'EDITAR', t.folio, antes.join(' · '), despues.join(' · '), motivo);
    return true;
  });
}

function apiAdminEliminar(token, folio, motivo) {
  return _api(function () {
    const c = _ctx(token);
    _exigirAdmin(c);
    const t = _buscarT(folio);
    if (!t) throw new Error('No encontré el folio.');
    _actualizarT(t, { 'Estatus': 'ELIMINADO', 'Eliminación solicitada': 'NO' });
    _mov(t, 'ELIMINADO POR ADMINISTRADOR', t.estatus, 'ELIMINADO', { persona: c.email, medio: 'ADMINISTRADOR', detalle: motivo || '' });
    _adminLog(c.email, 'ELIMINAR', t.folio, t.estatus, 'ELIMINADO', motivo);
    _aviso(t.origen, t.folio, 'Un administrador eliminó este traspaso');
    return true;
  });
}

function apiAdminResolver(token, idSolicitud, aprobar, comentario) {
  return _api(function () {
    const c = _ctx(token);
    _exigirAdmin(c);
    const ts = _tb(TR.H.SOLICITUDES);
    const s = ts.filas().filter(function (f) { return String(f['ID']) === String(idSolicitud); })[0];
    if (!s) throw new Error('No encontré la solicitud.');
    if (_norm(s['Estado']) !== 'pendiente') throw new Error('Esa solicitud ya fue resuelta.');
    if (aprobar && _norm(s['Tipo']) === 'cambio de destino') {             // validar ANTES de marcarla resuelta
      const t0 = _buscarT(s['Folio']);
      if (t0 && R.FINALES.indexOf(t0.estatus) >= 0) throw new Error(t0.folio + ' ya se entregó o se canceló: ya no se puede cambiar el destino. Rechaza la solicitud.');
      if (!_areas()[String(s['Destino nuevo'] || '').toUpperCase()]) throw new Error('El destino solicitado ya no existe. Rechaza la solicitud.');
    }
    ts.actualizar(s._fila, { 'Estado': aprobar ? 'APROBADA' : 'RECHAZADA', 'Administrador': c.email,
                             'Fecha respuesta': _ahoraTxt(), 'Comentario': String(comentario || '') });
    const t = _buscarT(s['Folio']);
    if (t) {
      const resp = String(s['Responsable (área)'] || '').trim() || t.origen;     // quien la pidió
      const quien = 'la solicitó ' + _nom(resp) + (s['Solicitó'] ? ' · ' + s['Solicitó'] : '');
      if (_norm(s['Tipo']) === 'cambio de destino') {
        const A = _areas(), nuevo = String(s['Destino nuevo'] || '').toUpperCase(), viejo = t.destino;
        if (aprobar) {
          if (!A[nuevo]) throw new Error('El destino solicitado ya no existe.');
          if (R.FINALES.indexOf(t.estatus) >= 0) throw new Error(t.folio + ' ya está "' + t.estatus + '": ya no se puede cambiar el destino. Rechaza la solicitud.');
          _actualizarT(t, { 'Destino (prefijo)': nuevo, 'Destino': R.nom(A, nuevo) });
          _mov(t, 'DESTINO CAMBIADO (SOLICITUD APROBADA)', t.estatus, t.estatus, { persona: c.email, medio: 'ADMINISTRADOR',
            detalle: R.nom(A, viejo) + ' → ' + R.nom(A, nuevo) + ' · ' + quien + (comentario ? ' · ' + comentario : '') });
          _aviso(t.origen, t.folio, 'Se cambió el destino a ' + R.nom(A, nuevo) + ' (' + quien + '). Reimprime las etiquetas: el destino viene impreso.');
          [viejo, nuevo].filter(function (a) { return a !== t.origen; }).forEach(function (a) { _aviso(a, t.folio, 'Cambio de destino: ' + R.nom(A, viejo) + ' → ' + R.nom(A, nuevo)); });
        } else {
          _mov(t, 'SOLICITUD DE CAMBIO DE DESTINO RECHAZADA', t.estatus, t.estatus, { persona: c.email, medio: 'ADMINISTRADOR', detalle: quien + (comentario ? ' · ' + comentario : '') });
          _aviso(resp, t.folio, 'Se rechazó tu solicitud de cambio de destino' + (comentario ? ': ' + comentario : ''));
        }
        _adminLog(c.email, aprobar ? 'APROBAR CAMBIO DE DESTINO' : 'RECHAZAR CAMBIO DE DESTINO', String(s['Folio']), viejo, nuevo, comentario);
        return true;
      }
      if (aprobar) {
        _actualizarT(t, { 'Estatus': 'ELIMINADO', 'Eliminación solicitada': 'NO' });
        _mov(t, 'CANCELADO (SOLICITUD APROBADA)', t.estatus, 'ELIMINADO', { persona: c.email, medio: 'ADMINISTRADOR', detalle: quien + (comentario ? ' · ' + comentario : '') });
        [t.origen, t.destino].forEach(function (a) { _aviso(a, t.folio, 'Traspaso cancelado (' + quien + ')'); });
      } else {
        _actualizarT(t, { 'Eliminación solicitada': 'NO' });
        _mov(t, 'SOLICITUD RECHAZADA', t.estatus, t.estatus, { persona: c.email, medio: 'ADMINISTRADOR', detalle: quien + (comentario ? ' · ' + comentario : '') });
        _aviso(resp, t.folio, 'Se rechazó tu solicitud de cancelación' + (comentario ? ': ' + comentario : ''));
      }
    }
    _adminLog(c.email, aprobar ? 'APROBAR SOLICITUD' : 'RECHAZAR SOLICITUD', String(s['Folio']), '', '', comentario);
    return true;
  });
}

/* Versión del paquete (detector de archivos desactualizados) */
var __V04 = '2026-12-04a';
