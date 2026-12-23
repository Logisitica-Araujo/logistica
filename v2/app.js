/***********************************************************************
 * APP GESTORES 2 — app.js (el celular)
 * ---------------------------------------------------------------------
 * Habla SOLO con "App Gestores · Datos" (config.js → APPG_API).
 * Reglas de la casa:
 *   • Abre al instante con lo guardado en el celular y actualiza por detrás.
 *   • La sesión no se cierra sola.
 *   • Nada se pierde: cierres y recolecciones van a una fila en el celular
 *     (IndexedDB) y se suben solos; lo que se está capturando se guarda a
 *     cada paso (borrador).
 *   • Cada error trae el código de ERRORES_Y_SOLUCIONES.md.
 ***********************************************************************/
var VERSION_APP = '2.16.2';
var API = window.APPG_API || '';
var ESPERA_MS = 30000;
var CADA_SEG = 45;          // cada cuánto revisa si hay tareas nuevas (con la app abierta)

var S = {
  token: null, datos: null, vista: '', hayRed: navigator.onLine, ultimaSync: 0, cola: [],
  cierre: null, escaner: null, modoScan: 'recolectar', leidos: [], vistos: null, timer: null, docs: null
};

/* ==================== Guardado en el celular ==================== */
var DB = (function () {
  var db = null;
  function abrir() {
    if (db) return Promise.resolve(db);
    return new Promise(function (res, rej) {
      // 2.15.0: si el almacén del celular (IndexedDB) no contesta en 4 s, se sigue sin él en vez de quedarse en "Abriendo…".
      var reloj = setTimeout(function () { rej(new Error('IndexedDB no contestó')); }, 4000);
      var r = indexedDB.open('gestores2', 1);
      r.onupgradeneeded = function (e) {
        var d = e.target.result;
        d.createObjectStore('kv', { keyPath: 'k' });
        d.createObjectStore('cola', { keyPath: 'idLocal' });
      };
      r.onsuccess = function () { clearTimeout(reloj); db = r.result; res(db); };
      r.onerror = function () { clearTimeout(reloj); rej(r.error); };
    });
  }
  function tx(st, modo, fn) {
    return abrir().then(function (d) { return new Promise(function (res, rej) {
      var t = d.transaction(st, modo), q = fn(t.objectStore(st));
      q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); };
    }); });
  }
  return {
    get: function (k) { return tx('kv', 'readonly', function (s) { return s.get(k); }).then(function (r) { return r ? r.v : null; }).catch(function () { return null; }); },
    set: function (k, v) { return tx('kv', 'readwrite', function (s) { return s.put({ k: k, v: v }); }).catch(function () {}); },
    del: function (k) { return tx('kv', 'readwrite', function (s) { return s.delete(k); }).catch(function () {}); },
    cola: function () { return tx('cola', 'readonly', function (s) { return s.getAll(); }).catch(function () { return []; }); },
    encolar: function (it) { return tx('cola', 'readwrite', function (s) { return s.put(it); }); },
    quitar: function (id) { return tx('cola', 'readwrite', function (s) { return s.delete(id); }).catch(function () {}); }
  };
})();
function guardar(k, v) { try { localStorage.setItem('g2_' + k, v); } catch (e) {} }
function leer(k) { try { return localStorage.getItem('g2_' + k); } catch (e) { return null; } }
function borrar(k) { try { localStorage.removeItem('g2_' + k); } catch (e) {} }

/* ==================== Utilidades ==================== */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function clave(v) { return String(v == null ? '' : v).replace(/[^0-9a-zA-Z]/g, '').toUpperCase(); }
function hoyTxt() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function horaTxt() { var d = new Date(); return hoyTxt() + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2); }
function idLocal() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
/* Dibuja una pantalla. Si es la MISMA pantalla (solo cambió algo que tocaste: gasolina, "Detalle", un filtro…),
   se queda en la misma altura; si es otra pantalla, empieza arriba. */
function pintar(html) {
  var t = /<b>([^<]{0,80})<\/b>/.exec(String(html)), clave = (S.vista || '') + '|' + (t ? t[1] : '');
  var y = window.scrollY || 0, misma = clave === S.pantalla, app = $('app');
  app.innerHTML = html;
  window.scrollTo(0, misma ? y : 0);
  /* 2.16.0 · TRANSICIÓN "pasar la página": solo cuando es OTRA pantalla (no al redibujar la misma).
     Adelante, la página entra desde la derecha como si la voltearas; con "Volver" entra desde la izquierda.
     Dura 0.22 s y usa solo movimiento y transparencia (lo más ligero para el celular); no frena los toques.
     Si el celular tiene "reducir movimiento", no se anima. */
  if (!misma && S.pantalla && app.classList) {
    var atras = Date.now() - (S.toqueAtras || 0) < 800;
    app.classList.remove('pasa', 'regresa'); void app.offsetWidth; app.classList.add(atras ? 'regresa' : 'pasa');
    clearTimeout(S.relojPasa); S.relojPasa = setTimeout(function () { app.classList.remove('pasa', 'regresa'); }, 400);
  }
  S.pantalla = clave;
}
var IC = {
  atras: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  refrescar: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  campana: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  scan: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/></svg>',
  casa: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  lista: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  libro: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M8 7h8M8 11h6"/></svg>',
  caja: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3l4 4-4 4"/><path d="M3 7h18"/><path d="M7 21l-4-4 4-4"/><path d="M21 17H3"/></svg>',
  palomita: '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  mapa: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  salir: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>',
  cam: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>'
};

/* 2.16.0 · RAPIDEZ: la foto (unos 200 KB de texto) se metía completa en la pantalla cada vez que se volvía a dibujar
   (al tocar un motivo, escribir quién recibió…). Ahora se convierte UNA vez en un enlace interno del celular (blob)
   y la pantalla solo lleva ese enlace corto. Lo que se guarda y se sube sigue siendo la misma foto. */
var fotosVistas = [];
function verFoto(f) {
  if (!f || String(f).indexOf('data:image/jpeg;base64,') !== 0 || !window.URL || !URL.createObjectURL || !window.Blob) return f;
  for (var i = 0; i < fotosVistas.length; i++) if (fotosVistas[i].f === f) return fotosVistas[i].u;
  try {
    var b = atob(f.slice(23)), a = new Uint8Array(b.length);
    for (var j = 0; j < b.length; j++) a[j] = b.charCodeAt(j);
    var u = URL.createObjectURL(new Blob([a], { type: 'image/jpeg' }));
    fotosVistas.unshift({ f: f, u: u });
    while (fotosVistas.length > 8) URL.revokeObjectURL(fotosVistas.pop().u);
    return u;
  } catch (e) { return f; }
}

/* ==================== Avisos ==================== */
function toast(msg, tipo) {
  var p = document.querySelector('.toast'); if (p) p.remove();
  var t = document.createElement('div'); t.className = 'toast ' + (tipo || ''); t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(function () { if (t.parentNode) t.remove(); }, tipo === 'err' ? 5000 : 2800);
}
function falla(e) { toast((e && e.message ? e.message : String(e)) + (e && e.codigo ? ' (' + e.codigo + ')' : ''), 'err'); sonido('error'); }
function cargando(t) { quitarCargando(); var d = document.createElement('div'); d.className = 'cargando'; d.id = 'cargando'; d.innerHTML = '<div class="spinner"></div><span>' + esc(t || 'Un momento…') + '</span>'; document.body.appendChild(d); }
function quitarCargando() { var d = $('cargando'); if (d) d.remove(); }
/* ---------- 2.16.0 · SONIDOS NUEVOS ----------
   Se generan en el celular con Web Audio (no hay archivos, no se paga nada, no pesan).
   Una "familia" fácil de aprender de oído:
     • lo que SALE BIEN sube (notas que van hacia arriba, brillantes)
     • lo que NO se pudo baja (notas que van hacia abajo, graves)
     • lo que AVISA (llegó algo) es una melodía corta y reconocible
   Timbres: cristal (claro, moderno), pulso (golpe corto tipo app), grave (para errores), aire (ruido filtrado, "fiu").
   Los nombres son los mismos de antes, así ninguna pantalla cambia; se agregan "cancelado" y "salida". */
var SONIDOS = {
  // ESCANEO
  leido:       { vibra: [18], notas: [{ tipo: 'aire', f: 4200, d: .025, v: .35 }, { tipo: 'pulso', f: 1760, hasta: 1480, d: .06, v: .8 }] },        // "tic" al leer la etiqueta
  registrado:  { vibra: [30, 40, 60], notas: [{ tipo: 'cristal', f: 1319, d: .16, v: .7 }, { tipo: 'cristal', f: 1976, t: .09, d: .32, v: .75 }] }, // confirmado por el servidor: dos notas que suben
  escaneo:     { vibra: [30, 40, 30], notas: [{ tipo: 'cristal', f: 1568, d: .12, v: .7 }, { tipo: 'cristal', f: 2093, t: .07, d: .22, v: .7 }] },
  escaneoMal:  { vibra: [70, 50, 70], notas: [{ tipo: 'grave', f: 196, d: .12, v: .9 }, { tipo: 'grave', f: 165, t: .13, d: .2, v: .9 }] },     // no se pudo leer / no existe: "bu-bum" grave
  // AVISOS (llegó algo)
  tarea:       { vibra: [120, 60, 120, 60, 220], notas: [{ tipo: 'pulso', f: 784, d: .14 }, { tipo: 'pulso', f: 988, t: .1, d: .14 }, { tipo: 'cristal', f: 1175, t: .2, d: .22 }, { tipo: 'cristal', f: 1568, t: .3, d: .55, v: .8 }] }, // pedido nuevo: 4 notas que suben
  traspaso:    { vibra: [200, 100, 200], notas: [{ tipo: 'cristal', f: 880, d: .35 }, { tipo: 'cristal', f: 1319, t: .18, d: .6, v: .8 }] },          // traspaso por recoger: "din-don" hacia arriba
  // RESULTADOS
  entregado:   { vibra: [60, 50, 160], notas: [{ tipo: 'pulso', f: 784, d: .1 }, { tipo: 'pulso', f: 1047, t: .07, d: .1 }, { tipo: 'cristal', f: 1319, t: .14, d: .25 }, { tipo: 'cristal', f: 1568, t: .21, d: .9, v: .85 }, { tipo: 'aire', f: 6000, t: .2, d: .35, v: .12 }] }, // éxito: arpegio brillante
  noEntregado: { vibra: [50, 50, 50], notas: [{ tipo: 'pulso', f: 659, d: .16, v: .7 }, { tipo: 'pulso', f: 523, t: .14, d: .26, v: .7 }] },     // retorno / no entregué: dos notas que bajan, suaves
  cancelado:   { vibra: [80, 60, 140], notas: [{ tipo: 'aire', f: 1800, hasta: 500, d: .28, v: .25 }, { tipo: 'pulso', f: 587, t: .05, d: .16, v: .7 }, { tipo: 'pulso', f: 440, t: .18, d: .34, v: .7 }] }, // cancelado: "fiu" hacia abajo
  error:       { vibra: [100, 60, 100, 60, 100], notas: [{ tipo: 'grave', f: 147, d: .14 }, { tipo: 'grave', f: 147, t: .17, d: .14 }, { tipo: 'grave', f: 110, t: .34, d: .3 }] }, // algo falló: tres golpes graves
  subido:      { vibra: [40], notas: [{ tipo: 'aire', f: 700, hasta: 3500, d: .3, v: .25 }, { tipo: 'cristal', f: 1760, t: .24, d: .4, v: .6 }] },     // volvió la señal y se subió todo: "fiu" hacia arriba + tin
  salida:      { vibra: [60, 40, 120], notas: [{ tipo: 'aire', f: 400, hasta: 2200, d: .35, v: .2 }, { tipo: 'pulso', f: 659, t: .12, d: .12 }, { tipo: 'cristal', f: 988, t: .22, d: .45, v: .8 }] }  // salir a ruta: arranque que sube
};
var AC = null, SALIDA_AUDIO = null;
function prepararAudio() {
  AC = new (window.AudioContext || window.webkitAudioContext)();
  var comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  SALIDA_AUDIO = AC.createGain(); SALIDA_AUDIO.gain.value = 0.9; SALIDA_AUDIO.connect(comp); comp.connect(AC.destination);
  // 2.16.0: un eco muy corto y bajito (da "espacio", suena más moderno)
  try { var eco = AC.createDelay(0.5), vuelta = AC.createGain(), mezcla = AC.createGain(); eco.delayTime.value = 0.11; vuelta.gain.value = 0.22; mezcla.gain.value = 0.18;
    SALIDA_AUDIO.connect(eco); eco.connect(vuelta); vuelta.connect(eco); eco.connect(mezcla); mezcla.connect(comp); } catch (e) {}
}
/* 2.15.0: el celular solo deja sonar después de un toque en la pantalla. Al tocar "Escanear" se despierta el audio
   (con un sonido mudo), así el PRIMER código leído ya suena. */
function desbloquearAudio() {
  try {
    if (!AC) prepararAudio();
    if (AC.state === 'suspended') AC.resume();
    var b = AC.createBuffer(1, 1, 22050), src = AC.createBufferSource(); src.buffer = b; src.connect(AC.destination); src.start(0);
  } catch (e) {}
}
function sonido(nombre) {
  var sn = SONIDOS[nombre] || SONIDOS.escaneo;
  try {
    if (!AC) prepararAudio();
    if (AC.state === 'suspended') AC.resume();
    var t0 = AC.currentTime + 0.03;
    sn.notas.forEach(function (n) { notaAudio(n, t0); });
  } catch (e) {}
  try { if (navigator.vibrate && sn.vibra) navigator.vibrate(sn.vibra); } catch (e) {}
}
var RUIDO = null;
function notaAudio(n, t0) {
  var t = t0 + (n.t || 0), d = n.d || 0.25, v = (n.v || 1) * 0.5;
  // 2.16.0 · timbres nuevos
  if (n.tipo === 'aire') {   // ruido filtrado: "tic" muy corto o "fiu" si cambia de tono
    if (!RUIDO) { RUIDO = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); var ch = RUIDO.getChannelData(0); for (var k = 0; k < ch.length; k++) ch[k] = Math.random() * 2 - 1; }
    var src = AC.createBufferSource(), bp = AC.createBiquadFilter(), ga = AC.createGain();
    src.buffer = RUIDO; bp.type = 'bandpass'; bp.Q.value = 1.4; bp.frequency.setValueAtTime(n.f, t);
    if (n.hasta) bp.frequency.exponentialRampToValueAtTime(n.hasta, t + d);
    ga.gain.setValueAtTime(0.0001, t); ga.gain.exponentialRampToValueAtTime(v, t + Math.min(0.02, d / 3)); ga.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(bp); bp.connect(ga); ga.connect(SALIDA_AUDIO); src.start(t); src.stop(t + d + 0.02); return;
  }
  if (n.tipo === 'pulso' || n.tipo === 'cristal' || n.tipo === 'grave') {
    var cfg = { pulso: [['sine', 1, 1], ['triangle', 2, 0.12]], cristal: [['sine', 1, 1], ['sine', 3, 0.22], ['sine', 4.2, 0.07]], grave: [['triangle', 1, 1], ['sine', 2, 0.25]] }[n.tipo];
    var lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = n.tipo === 'grave' ? 1400 : 10000; lp.connect(SALIDA_AUDIO);
    cfg.forEach(function (c) {
      var o = AC.createOscillator(), g = AC.createGain(); o.type = c[0];
      o.frequency.setValueAtTime(n.f * c[1], t);
      if (n.hasta) o.frequency.exponentialRampToValueAtTime(n.hasta * c[1], t + d * 0.8);
      else if (n.tipo === 'pulso') o.frequency.exponentialRampToValueAtTime(n.f * c[1] * 0.985, t + d);   // golpecito: baja un pelo
      var dec = n.tipo === 'cristal' ? d / Math.sqrt(c[1]) : d;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * c[2], t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.04, dec));
      o.connect(g); g.connect(lp); o.start(t); o.stop(t + d + 0.05);
    });
    return;
  }
  var parciales = { marimba: [[1, 1], [4, 0.18], [10, 0.05]], campana: [[1, 1], [2.76, 0.4], [5.4, 0.18], [8.9, 0.06]], suave: [[1, 1], [2, 0.12]] }[n.tipo] || [[1, 1]];
  var filtro = AC.createBiquadFilter(); filtro.type = 'lowpass'; filtro.frequency.value = 9000; filtro.connect(SALIDA_AUDIO);
  parciales.forEach(function (p) {
    var o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(n.f * p[0], t);
    if (n.hasta) o.frequency.exponentialRampToValueAtTime(n.hasta * p[0], t + d * 0.8);
    var dec = n.tipo === 'campana' ? d / Math.sqrt(p[0]) : n.tipo === 'marimba' ? d / p[0] : d;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v * p[1], t + (n.tipo === 'suave' ? 0.02 : 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.05, dec));
    o.connect(g); g.connect(filtro); o.start(t); o.stop(t + d + 0.05);
  });
}
/* Compatibilidad: beep() = escaneo correcto, beep('malo') = no se pudo, beep('aviso') = tarea nueva. */
function beep(tipo) { sonido(tipo === 'malo' ? 'escaneoMal' : tipo === 'aviso' ? 'tarea' : tipo || 'escaneo'); }

/* ==================== Servidor ==================== */
function srv(accion, datos) {
  if (!/\/exec$/.test(API)) return Promise.reject(errCod('APP-01', 'Falta configurar la dirección del servidor (config.js).'));
  var cuerpo = Object.assign({}, datos || {}, { accion: accion, token: S.token });
  var ctrl = window.AbortController ? new AbortController() : null;
  var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, ESPERA_MS);
  // 2.15.0: aunque el celular no sepa cancelar (AbortController), la espera nunca pasa de ESPERA_MS + 5 s.
  var limite = new Promise(function (ok, no) { setTimeout(function () { no({ name: 'AbortError' }); }, ESPERA_MS + 5000); });
  var pedido = fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(cuerpo), signal: ctrl ? ctrl.signal : undefined, redirect: 'follow' })
    .then(function (r) { return r.text(); });
  return Promise.race([pedido, limite])
    .then(function (txt) {
      clearTimeout(t);
      var d; try { d = JSON.parse(txt); } catch (e) { throw errCod('APP-01', 'El servidor contestó algo raro. Intenta en un momento.', true); }
      marcarRed(true);
      if (!d.ok) {
        if (d.codigo === 'CEL-06') { salir(d.mensaje); }
        throw errCod(d.codigo, d.mensaje);
      }
      return d;
    }, function (e) {
      clearTimeout(t);
      marcarRed(false);
      throw errCod('CEL-02', e && e.name === 'AbortError' ? 'El servidor tardó demasiado. Se guarda en tu celular.' : 'Sin señal. Se guarda en tu celular.', true);
    });
}
function errCod(codigo, msg, red) { var e = new Error(msg); e.codigo = codigo; e.red = !!red; return e; }
function marcarRed(hay) { var antes = S.hayRed; S.hayRed = hay; if (hay) S.ultimaSync = Date.now(); if (antes !== hay) pintarEstado(); }

/* ==================== Arranque ==================== */
function arrancar() {
  if ('serviceWorker' in navigator) {
    // Versión nueva de la app: se instala sola y la pantalla se recarga en un momento seguro (no a media captura).
    var habia = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      document.addEventListener('visibilitychange', function () { if (!document.hidden) reg.update().catch(function () {}); });
      setInterval(function () { reg.update().catch(function () {}); }, 30 * 60000);
    }).catch(function () {});
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!habia) return;
      var recargar = function () { if (['inicio', 'pedidos', 'lleva', 'login', 'manual', 'adm'].indexOf(S.vista) >= 0 && !S.cierre) location.reload(); else setTimeout(recargar, 5000); };
      recargar();
    });
  }
  // 2.16.0: se anota cuándo tocaste o moviste la pantalla, para no redibujarla en ese momento.
  var toque = function (ev) { S.ultToque = Date.now(); var b = ev && ev.target && ev.target.closest ? ev.target.closest('.volver,[aria-label="Volver"]') : null; if (b) S.toqueAtras = Date.now(); };
  document.addEventListener('pointerdown', toque, { passive: true, capture: true });
  window.addEventListener('scroll', toque, { passive: true });
  document.addEventListener('visibilitychange', function () { if (document.hidden) guardarBorrador(true); });
  S.token = leer('token');
  DB.cola().then(function (c) { S.cola = c || []; });
  window.addEventListener('online', function () { subirCola(); actualizar(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { subirCola(); actualizar(); } });
  setInterval(function () { subirCola(); actualizar(); }, CADA_SEG * 1000);
  setInterval(pintarEstado, 15000);
  /* 2.16.1 · LA SESIÓN NO SE CIERRA SOLA. El "pase" (token) se guarda en dos lugares del celular
     (localStorage y el almacén IndexedDB). Si uno se borró, se recupera del otro sin pedir usuario ni contraseña. */
  if (!S.token) {
    return DB.get('token').then(function (t) {
      if (t) { S.token = t; guardar('token', t); arrancarConSesion(); } else vistaLogin();
    });
  }
  arrancarConSesion();
}
function arrancarConSesion() {
  DB.set('token', S.token);
  almacenFijo();
  DB.get('inicio').then(function (d) {
    if (d) { S.datos = d; S.vistos = d._vistos || null; aplicarTema(); decidirPrimeraVista(); }
    else { cargando('Cargando tu día…'); avisoLento(); }
    actualizar(true);
  });
  setTimeout(ofrecerBorrador, 800);
}
/* 2.16.1 · Pide al celular que NO borre los datos de la app para hacer espacio ("almacenamiento persistente").
   Sin esto, Android o el navegador pueden limpiar lo guardado de una página que no se usa en unas horas o días. */
function almacenFijo() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(function (ya) { if (!ya) navigator.storage.persist(); }).catch(function () {}); } catch (e) {}
}

/* 2.15.0: si cargar tarda, se dice qué pasa (en vez de un círculo que gira sin explicación). */
function avisoLento() {
  setTimeout(function () {
    var c = $('cargando'); if (!c || S.datos) return;
    c.querySelector('span').innerHTML = 'El servidor está tardando.<br>Sigue intentando, no cierres la app…';
  }, 12000);
}
/* 2.15.0: "Reparar la app" borra SOLO la copia de la app guardada en el celular (archivos viejos) y la vuelve a bajar.
   NO borra tu sesión ni lo que tengas por subir (eso vive aparte, en el almacén del celular). */
function repararApp() {
  var tareas = [];
  if ('serviceWorker' in navigator) tareas.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }).catch(function () {}));
  if (window.caches) tareas.push(caches.keys().then(function (ns) { return Promise.all(ns.filter(function (n) { return n.indexOf('gestores2-') === 0; }).map(function (n) { return caches.delete(n); })); }).catch(function () {}));
  Promise.all(tareas).then(function () { location.reload(); });
}
function decidirPrimeraVista() {
  var d = S.datos;
  if (leer('debeCambiar') === '1') return vistaCambiarClave(true);
  if (!d.vehiculo || leer('dia') !== hoyTxt()) {
    // 2.16.0 · "Solo revisar": hoy entraste sin salir a ruta, no se vuelve a preguntar el vehículo
    if (leer('revisar') === hoyTxt()) { if (primeraPantalla()) vistaInicio(); return; }
    return vistaVehiculo(true);
  }
  if (primeraPantalla()) vistaInicio();
}
/* 2.16.2 · ARREGLO: si entrabas con usuario y contraseña el mismo día en que ya habías elegido vehículo,
   la app se quedaba en la pantalla de "Entrar" (no pasaba al inicio). La pantalla de entrar también cuenta
   como "primera pantalla". */
function primeraPantalla() { return !S.vista || S.vista === 'arranque' || S.vista === 'login'; }

/* ==================== 2.16.0 · Modo "Solo revisar" ====================
   Para entrar sin salir a ruta (sin vehículo ni "a pie"): ver pedidos, lo que llevas, avisos, el manual.
   No se avisa al servidor (no queda como que saliste). Lo que mueve cosas (escanear, recolectar, entregar,
   dejar varios, registrar entrega, apartar) pide primero elegir con qué sales. Dura solo el día de hoy. */
function modoRevisar() { return leer('revisar') === hoyTxt() && !(S.datos && S.datos.vehiculo && leer('dia') === hoyTxt()); }
function soloRevisar() {
  guardar('revisar', hoyTxt()); S.vehSel = ''; S.vehChk = {}; S.vehTab = { foto: null, destino: '' };
  toast('Entraste solo a revisar. Para escanear o entregar, toca "Salir a ruta".');
  vistaInicio();
}
function enRuta() {
  if (!modoRevisar()) return true;
  modal('<h2>Estás en "Solo revisar"</h2><p>Para escanear, recolectar o entregar primero elige con qué sales hoy. No necesitas cerrar sesión.</p>' +
    '<button class="btn" onclick="cerrarModal();vistaVehiculo(false)">Salir a ruta</button><button class="btn linea" onclick="cerrarModal()">Seguir revisando</button>');
  return false;
}

/** Pide el inicio al servidor; si llegó algo nuevo, suena. */
function actualizar(primera, forzar) {
  if (!S.token || S.actualizando) return Promise.resolve();
  S.actualizando = true;
  return srv('inicio', forzar ? { forzar: true } : {}).then(function (d) {
    quitarCargando();
    var nuevos = detectarNuevos(d);
    // lo que ya cerré y sigue en la fila del celular no se vuelve a mostrar
    var enCola = {}; S.cola.forEach(function (c) { if (c.accion === 'cerrar') enCola[clave(c.datos.id)] = true; });
    d.pedidos = d.pedidos.filter(function (p) { return !enCola[clave(p.id)]; });
    d.lleva = d.lleva.filter(function (p) { return !enCola[clave(p.codigo)]; });
    d._vistos = S.vistos;
    if (d.vehiculo) guardar('dia', hoyTxt());
    /* 2.16.0 · RAPIDEZ: cada 45 s la app pregunta si hay algo nuevo. Antes SIEMPRE volvía a dibujar la pantalla
       (aunque no hubiera nada nuevo) y a veces justo cuando estabas tocando un botón: el toque se perdía.
       Ahora, si no cambió nada, no se toca la pantalla; y si cambió, espera a que dejes de tocar o escribir. */
    var huella = JSON.stringify(Object.assign({}, d, { hora: '', robot: '', _vistos: null }));
    var igual = huella === S.huellaInicio;
    S.huellaInicio = huella;
    S.datos = d;
    if (!igual) DB.set('inicio', d);
    if (typeof aplicarTema === 'function') aplicarTema();
    if (primera || !S.vista) decidirPrimeraVista();
    else if (!igual) repintarCuandoPueda(0);
    if (nuevos.length && !primera) avisarNuevos(nuevos);
  }).catch(function (e) {
    quitarCargando();
    if (!S.datos && S.token) pantallaSinDatos(e);
    if (forzar) throw e;
  }).then(function () { S.actualizando = false; pintarEstado(); }, function (e) { S.actualizando = false; pintarEstado(); throw e; });
}
function ocupado() {
  var a = document.activeElement;
  return Date.now() - (S.ultToque || 0) < 2500 || !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
}
function repintarCuandoPueda(n) {
  if (ocupado() && n < 15) return setTimeout(function () { repintarCuandoPueda(n + 1); }, 1000);
  repintarVista();
}
function repintarVista() {
    if (S.vista === 'inicio') vistaInicio();
    else if (S.vista === 'pedidos') vistaPedidos();
    else if (S.vista === 'lleva') vistaLleva();
    else if (S.vista === 'parada' && S.parada) vistaParada(S.parada.k);
    else if (S.vista === 'botican') vistaBotican();
    else if (S.vista === 'pendientes') vistaPendientes();
    else if (S.vista === 'rutas') vistaRutas();
    else if (S.vista === 'avisos') vistaAvisos();
    else if (S.vista === 'mios') vistaMios();
}

/* ---------- Botón ↻ Refrescar: trae lo nuevo de Operaciones al momento ---------- */
function btnRefrescar() { return '<button class="btn-ic' + (S.refrescando ? ' gira' : '') + '" id="btnRefrescar" onclick="refrescarYa()" aria-label="Refrescar">' + IC.refrescar + '</button>'; }
function refrescarYa() {
  if (S.refrescando) return;
  if (!S.hayRed) { toast('Sin señal: se actualiza solo cuando vuelva.', 'err'); return; }
  var antes = S.datos ? S.datos.pedidos.map(function (p) { return clave(p.id); }) : [];
  S.refrescando = true;
  var b = $('btnRefrescar'); if (b) b.classList.add('gira');
  var e = $('estado'); if (e) e.innerHTML = '<i></i>Actualizando…';
  var espera = S.actualizando ? new Promise(function (ok) { var i = setInterval(function () { if (!S.actualizando) { clearInterval(i); ok(); } }, 200); }) : Promise.resolve();
  espera.then(function () { subirCola(); return actualizar(false, true); }).then(function () {
    var nuevos = S.datos ? S.datos.pedidos.filter(function (p) { return antes.indexOf(clave(p.id)) < 0; }).length : 0;
    toast(nuevos ? '✓ Listo · ' + nuevos + (nuevos === 1 ? ' pedido nuevo' : ' pedidos nuevos') : '✓ Listo · sin cambios');
  }).catch(falla).then(function () {
    S.refrescando = false;
    var b2 = $('btnRefrescar'); if (b2) b2.classList.remove('gira');
    pintarEstado();
  });
}

function detectarNuevos(d) {
  var rec = d.perfil && d.perfil.area === 'FACTURACION' ? (d.porRecoger || []) : [];
  var ids = d.pedidos.map(function (p) { return 'P' + p.id; }).concat(d.lleva.map(function (l) { return 'L' + l.codigo; }), rec.map(function (r) { return 'R' + r.folio; }));
  // Avisos de Logística nuevos (sin leer) también suenan.
  (d.avisos || []).forEach(function (a) { if (!a.leido && a.vigente) ids.push('A' + a.id); });
  var antes = S.vistos;
  S.vistos = ids;
  if (!antes) return [];
  var huboRec = antes.some(function (x) { return x.charAt(0) === 'R'; }) || !rec.length;   // la primera vez que llega la lista de "por recoger" no suena
  return (d.avisos || []).filter(function (x) { return !x.leido && x.vigente && antes.indexOf('A' + x.id) < 0; }).map(function (x) { return { tipo: 'tarea', texto: 'Aviso: ' + x.texto }; })
    .concat(d.pedidos.filter(function (p) { return antes.indexOf('P' + p.id) < 0; }).map(function (p) { return { tipo: 'tarea', texto: 'Pedido ' + p.id + ' · ' + p.cliente }; }))
    .concat(huboRec ? rec.filter(function (r) { return antes.indexOf('R' + r.folio) < 0; }).map(function (r) { return { tipo: 'traspaso', texto: 'Traspaso ' + r.folio + ' por recoger · va a ' + r.destino }; }) : []);
}

function avisarNuevos(lista) {
  var hayPedido = lista.some(function (x) { return x.tipo === 'tarea'; });
  S.aviso = { texto: lista.length === 1 ? lista[0].texto : lista.length + (hayPedido ? ' tareas nuevas' : ' traspasos por recoger'), hora: Date.now() };
  sonido(hayPedido ? 'tarea' : 'traspaso');
  if (document.hidden && window.Notification && Notification.permission === 'granted' && navigator.serviceWorker) {
    navigator.serviceWorker.ready.then(function (r) { r.showNotification('Nueva tarea', { body: S.aviso.texto, icon: 'iconos/icono-192.png', vibrate: [200, 100, 200], tag: 'tarea' }); }).catch(function () {});
  }
  if (S.vista === 'inicio') vistaInicio();
}

function pantallaSinDatos(e) {
  pintar('<div class="login"><div class="arriba"><img src="iconos/icono-192.png" alt=""><b>No pude cargar tu día</b><span>' + esc(e.message) + '</span></div>' +
    '<div class="abajo"><div class="aviso warn">Tu sesión sigue abierta. En cuanto haya señal se carga solo.</div><button class="btn" onclick="cargando(\'Cargando…\');avisoLento();actualizar(true)">Reintentar</button>' +
    '<button class="btn linea" onclick="repararApp()">Reparar la app</button><p class="nota">"Reparar" vuelve a bajar la app. No cierra tu sesión ni borra lo que tengas por subir.</p></div></div>');
}

/* ==================== Entrar ==================== */
function vistaLogin(msg) {
  S.vista = 'login';
  pintar('<div class="login"><div class="arriba"><img src="iconos/icono-192.png" alt="Logística FADERMEX">' +
    '<b>Logística<br>FADERMEX</b><span>Entras una sola vez. Después la app abre directo, aunque la cierres.</span></div>' +
    '<form class="abajo" onsubmit="entrar(event)">' +
    (msg ? '<div class="aviso warn">' + esc(msg) + '</div>' : '') +
    '<label class="et" for="inUsuario">Usuario</label><input class="campo" id="inUsuario" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" required>' +
    '<label class="et" for="inClave">Contraseña</label><input class="campo" id="inClave" type="password" autocomplete="current-password" required>' +
    '<button class="btn" type="submit">Entrar</button>' +
    '<div class="aviso">La sesión no se cierra sola. Aunque salgas a WhatsApp o al mapa, al volver sigues en la misma pantalla.</div>' +
    '<p class="nota">¿Olvidaste tu contraseña? Pide a tu administradora que la restablezca.</p></form></div>');
}
function entrar(ev) {
  ev.preventDefault();
  var u = $('inUsuario').value.trim(), c = $('inClave').value;
  cargando('Entrando…');
  srv('login', { usuario: u, clave: c, dispositivo: navigator.userAgent.slice(0, 160) }).then(function (d) {
    S.token = d.token; guardar('token', d.token); DB.set('token', d.token); almacenFijo(); guardar('nombre', d.nombre);
    guardar('debeCambiar', d.debeCambiar ? '1' : '0');
    S.actualizando = false;   // 2.15.0: si había una consulta vieja colgada, no deja la pantalla en "Entrando…"
    avisoLento();
    return actualizar(true);
  }).catch(function (e) {
    quitarCargando();
    // Sin sesión todavía, un "sin señal" casi siempre es que el servidor no está abierto a "Cualquier persona".
    if (e.red && navigator.onLine) e = errCod('APP-01', 'No pude hablar con el servidor. Si tienes señal, avisa a tu administradora: el servidor debe estar publicado para "Cualquier persona".');
    falla(e);
  });
}
function vistaCambiarClave(obligatorio) {
  S.vista = 'clave';
  pintar('<div class="barra">' + (obligatorio ? '' : '<button class="volver" onclick="vistaInicio()" aria-label="Volver">' + IC.atras + '</button>') +
    '<div class="titulo"><b>' + (obligatorio ? 'Crea tu contraseña' : 'Cambiar contraseña') + '</b><small>Mínimo 6 caracteres. Es personal: no la compartas.</small></div></div>' +
    '<form class="cuerpo" onsubmit="cambiarClave(event)">' +
    '<label class="et" for="inActual">' + (obligatorio ? 'Contraseña temporal que te dieron' : 'Contraseña actual') + '</label><input class="campo" id="inActual" type="password" required>' +
    '<label class="et" for="inNueva">Nueva contraseña</label><input class="campo" id="inNueva" type="password" minlength="6" required>' +
    '<label class="et" for="inNueva2">Repite la nueva</label><input class="campo" id="inNueva2" type="password" minlength="6" required>' +
    '<button class="btn" type="submit">Guardar</button></form>');
}
function cambiarClave(ev) {
  ev.preventDefault();
  if ($('inNueva').value !== $('inNueva2').value) return toast('Las dos contraseñas nuevas no son iguales.', 'err');
  cargando('Guardando…');
  srv('cambiarClave', { actual: $('inActual').value, nueva: $('inNueva').value }).then(function (d) {
    quitarCargando(); S.token = d.token; guardar('token', d.token); DB.set('token', d.token); guardar('debeCambiar', '0');
    toast('Contraseña guardada', 'ok'); S.vista = ''; decidirPrimeraVista();
  }).catch(function (e) { quitarCargando(); falla(e); });
}
function salir(motivo) {
  S.token = null; borrar('token'); DB.del('token'); borrar('dia'); DB.del('inicio'); S.datos = null; S.vistos = null; S.enAdmin = false; aplicarTema();
  vistaLogin(motivo || '');
}
function cerrarSesion() {
  if (S.cola.length) return toast('Tienes ' + S.cola.length + ' cosas por subir. Espera a tener señal antes de cerrar sesión.', 'err');
  modal('<h2>¿Cerrar sesión?</h2><p>Vas a salir de tu cuenta en este celular. Para volver a entrar necesitas tu usuario y contraseña. Para solo salir de la app no hace falta.</p>' +
    '<button class="btn rojo" onclick="cerrarModal();salir()">Cerrar sesión</button><button class="btn linea" onclick="cerrarModal()">Cancelar</button>');
}

/* ==================== Vehículo ==================== */
function vistaVehiculo(primera) {
  S.vista = 'vehiculo'; S.vehPrimera = !!primera;
  var d = S.datos; S.vehSel = S.vehSel || d.vehiculo || '';
  S.vehChk = S.vehChk || {}; S.vehTab = S.vehTab || { foto: null, destino: '' };
  var html = '<div class="cab">' + (primera ? '' : '<div class="cab-fila"><button class="btn-ic" onclick="vistaInicio()" aria-label="Volver">' + IC.atras + '</button></div>') +
    '<div class="cab-nombre"><small>Hola, ' + esc(d.gestor.nombre) + '</small><b>¿Con qué sales hoy?</b></div></div><div class="cuerpo">';
  d.vehiculos.forEach(function (v, i) {
    var sel = S.vehSel === v.nombre;
    html += '<button class="veh' + (sel ? ' sel' : '') + '" ' + (v.ocupadoPor || v.enTaller ? 'disabled' : '') + ' onclick="elegirVeh(' + i + ')">' +
      '<span class="ic">' + (v.tipo === 'MOTO' ? 'M' : v.tipo === 'NINGUNO' ? '—' : 'C') + '</span><span class="tx"><b>' + esc(v.nombre) + '</b><span>' +
      (v.enTaller ? 'En taller' : v.ocupadoPor ? 'Lo trae ' + esc(v.ocupadoPor) : v.tipo === 'MOTO' ? 'Moto' : v.tipo === 'NINGUNO' ? 'A pie o transporte público' : 'Auto') + '</span></span><span class="radio"></span></button>';
  });
  if (!(d.vehiculo && leer('dia') === hoyTxt())) {
    html += '<span class="etiqueta">¿No sales a ruta?</span><button class="veh revisar' + (modoRevisar() ? ' sel' : '') + '" onclick="soloRevisar()"><span class="ic">' + IC.lista + '</span>' +
      '<span class="tx"><b>Solo voy a revisar</b><span>Ver pedidos, lo que llevo y avisos, sin vehículo</span></span><span class="radio"></span></button>';
  }
  var v = d.vehiculos.filter(function (x) { return x.nombre === S.vehSel; })[0];
  if (v && v.tipo !== 'NINGUNO') {
    var lista = d.checklist[v.tipo] || d.checklist.AUTO || [];
    if (lista.length) {
      html += '<div class="bloque"><div class="cab-b"><b>Antes de salir</b></div>';
      lista.forEach(function (c, j) { html += '<label class="check"><input type="checkbox" id="chk' + j + '" data-t="' + esc(c) + '"' + (S.vehChk[j] ? ' checked' : '') + ' onchange="S.vehChk[' + j + ']=this.checked">' + esc(c) + '</label>'; });
      html += '<p class="opc">Si te falta algo, avisa a tu supervisor antes de salir.</p></div>';
    }
  }
  if (pideTableroNormal(v)) {   // camioneta sin "Salida especial": foto del tablero + a dónde va
    html += '<div class="bloque"><div class="cab-b"><b>Foto del tablero</b><span class="opc">que se vea km y gasolina</span></div>' +
      '<div class="slots"><button class="slot-foto' + (S.vehTab.foto ? ' con' : '') + '" onclick="tomarFoto()">' + (S.vehTab.foto ? '<img src=\"' + verFoto(S.vehTab.foto) + '\" alt="">' : '<b>+</b>') + '<span>Tablero' + (S.vehTab.foto ? ' ✓' : '') + '</span></button></div>' +
      '<label class="et" for="txtDestino">¿A dónde vas?</label><input class="campo" id="txtDestino" maxlength="150" placeholder="Destino o ruta (ej. Ruta Norte, Toluca…)" value="' + esc(S.vehTab.destino) + '" oninput="S.vehTab.destino=this.value"></div>';
  }
  if (v && v.especial && !(d.bitacora && d.bitacora.vehiculo === v.nombre)) {
    html += '<button class="esp-btn" onclick="salidaEspecial()"><span class="ic">🚐</span><span><b>Salida especial</b><small>Foráneo, carga, todo el día u otro: con fotos, km, gasolina y revisión</small></span></button>';
  }
  if (d.vehiculo && S.vehSel && S.vehSel !== d.vehiculo && leer('dia') === hoyTxt()) {
    var mot = (d.reglas && d.reglas.motivosCambioVehiculo) || [];
    html += '<div class="bloque"><div class="cab-b"><label class="et" for="selMotVeh" style="flex:1">¿Por qué cambias de vehículo?</label><span class="opc">opcional</span></div>' +
      '<select class="campo" id="selMotVeh" onchange="S.motVeh=this.value"><option value="">— Elige —</option>' + mot.map(function (m) { return '<option' + (S.motVeh === m ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join('') + '</select></div>';
  }
  html += '</div><div class="pie"><button class="btn" ' + (S.vehSel ? '' : 'disabled') + ' onclick="guardarVehiculo()">' + (d.vehiculo && leer('dia') === hoyTxt() ? 'Cambiar de vehículo' : 'Salir a ruta') + '</button></div>';
  pintar(html);
}
/** La camioneta (tipo AUTO) sin "Salida especial" pide foto del tablero y destino, salvo que ya sea la suya hoy. */
function pideTableroNormal(v) {
  var d = S.datos;
  if (!v || v.tipo !== 'AUTO') return false;
  if (d.bitacora && d.bitacora.vehiculo === v.nombre) return false;
  return !(d.vehiculo === v.nombre && leer('dia') === hoyTxt());
}
function elegirVeh(i) { var n = S.datos.vehiculos[i].nombre; if (n !== S.vehSel) { S.vehChk = {}; S.vehTab = { foto: null, destino: '' }; } S.vehSel = n; vistaVehiculo(S.vista === 'vehiculo' && !S.datos.vehiculo); }
function guardarVehiculo() {
  var checklist = Array.prototype.map.call(document.querySelectorAll('.check input'), function (c) { return { texto: c.dataset.t, ok: c.checked }; });
  var motivo = $('selMotVeh') ? $('selMotVeh').value : '';
  var veh = S.datos.vehiculos.filter(function (x) { return x.nombre === S.vehSel; })[0];
  var yaLaTrae = S.datos.bitacora && S.datos.bitacora.vehiculo === S.vehSel;
  if (S.datos.bitacora && !S.datos.bitacora.normal && !yaLaTrae) return falla(errCod('VEH-02', 'Primero entrega ' + S.datos.bitacora.vehiculo + ' (botón "Entregar" en tu inicio).'));
  if (!pideTableroNormal(veh)) { S.motVeh = ''; return mandarVehiculo(checklist, motivo, null, null); }
  var tab = S.vehTab || {}, destino = String(tab.destino || '').trim();
  if (!tab.foto) return falla(errCod('CAP-04', 'Falta la foto del tablero (que se vea el kilometraje y la gasolina).'));
  if (!destino) { var c = $('txtDestino'); if (c) c.focus(); return falla(errCod('CAP-01', 'Escribe a dónde vas (destino o ruta).')); }
  cargando('Ubicando…');
  obtenerGPS().then(function (g) {
    quitarCargando();
    var hora = new Date(), foto = tab.foto;
    S.despuesVeh = function () {
      S.datos.bitacora = { normal: true, vehiculo: veh.nombre, salida: hoyTxt() + ' ' + new Date().toTimeString().slice(0, 5), destino: destino }; DB.set('inicio', S.datos);
      vistaWAVehiculo({ modo: 'NORMAL', vehiculo: veh.nombre, destino: destino, hora: hora, foto: foto, lat: g.lat, lng: g.lng,
        falta: checklist.filter(function (c) { return !c.ok; }).map(function (c) { return c.texto; }), detalles: [] });
    };
    S.vehTab = { foto: null, destino: '' }; S.vehChk = {};
    mandarVehiculo(checklist, motivo, { foto: foto, lat: g.lat, lng: g.lng }, null, destino);
  });
}
function salidaEspecial() {
  var checklist = Array.prototype.map.call(document.querySelectorAll('.check input'), function (c) { return { texto: c.dataset.t, ok: c.checked }; });
  var motivo = $('selMotVeh') ? $('selMotVeh').value : '';
  if (S.datos.bitacora && !S.datos.bitacora.normal) return falla(errCod('VEH-02', 'Primero entrega ' + S.datos.bitacora.vehiculo + ' (botón "Entregar" en tu inicio).'));
  S.tablero = nuevoTablero('SALIDA', S.vehSel, 'COMPLETA', { checklist: checklist, motivo: motivo, especial: { para: '', destino: '' } });
  vistaTablero();
}
function mandarVehiculo(checklist, motivo, tablero, especial, destino) {
  cargando('Guardando…'); S.motVeh = '';
  var datos = { vehiculo: S.vehSel, checklist: checklist, motivo: motivo, tablero: tablero, especial: especial };
  if (destino) datos.destino = destino;   // salida normal de la camioneta: no abre bitácora local (no se "entrega")
  srv('vehiculo', datos).then(function () {
    quitarCargando(); sonido('salida'); S.datos.vehiculo = S.vehSel; guardar('dia', hoyTxt()); guardar('revisar', ''); if (tablero && especial) bitacoraLocal(tablero); DB.set('inicio', S.datos);
    var luego = S.despuesVeh; S.despuesVeh = null; if (luego) luego(); else vistaInicio(); actualizar();
  }).catch(function (e) {
    quitarCargando();
    if (e.red && S.despuesVeh) { var l2 = S.despuesVeh; S.despuesVeh = null; setTimeout(l2, 0); }
    else S.despuesVeh = null;
    if (e.red) { S.datos.vehiculo = S.vehSel; guardar('dia', hoyTxt()); guardar('revisar', ''); encolar('vehiculo', datos, 'Vehículo ' + S.vehSel); if (tablero && especial) bitacoraLocal(tablero); vistaInicio(); }
    else falla(e);
  });
}

/* ==================== Bitácora de vehículo: revisión, tablero, km y gasolina (13_CAMIONETA) ====================
   Niveles (los decide la administradora por vehículo y por persona):
     COMPLETA  fotos (frente, atrás, lados, interior) + qué lleva + cómo está (Bien/Detalle con foto) + notas
     CONFIRMA  al tomarla: ve cómo la dejaron y confirma "Sí, está igual" / "Encontré algo nuevo"
     BASICA    "¿Lleva todo y está bien?" (Sí / Hay algo)
   En todos: foto del tablero, km, gasolina, día, hora y lugar (GPS), y WhatsApp al grupo. */
var GAS = ['Reserva', '¼', '½', '¾', 'Lleno'];
function revCfg() { return (S.datos && S.datos.revConfig) || { fotos: ['Frente', 'Atrás', 'Lado piloto', 'Lado copiloto', 'Interior'], lleva: [], estado: [] }; }
function nuevoTablero(modo, vehiculo, nivel, extra) {
  return Object.assign({ modo: modo, vehiculo: vehiculo, nivel: nivel || 'BASICA', km: '', gas: '', foto: null, fotos: {}, falta: {}, estado: {}, todoBien: true, algo: { nota: '', foto: null },
    confirma: '', nuevo: { nota: '', foto: null }, obs: '', donde: '', llaves: '', dest: 'tablero' }, extra || {});
}
function fotoTab(dest) { S.tablero.dest = dest; tomarFoto(); }
function ponerFotoTablero(f) {
  var t = S.tablero, d = t.dest || 'tablero';
  if (d === 'tablero') t.foto = f;
  else if (d.indexOf('f:') === 0) t.fotos[d.slice(2)] = f;
  else if (d.indexOf('d:') === 0) { var p = d.slice(2); t.estado[p] = t.estado[p] || { mal: true, nota: '' }; t.estado[p].foto = f; }
  else if (d === 'algo') t.algo.foto = f;
  else if (d === 'nuevo') t.nuevo.foto = f;
  t.dest = 'tablero'; beep(); vistaTablero();
}
function slotFoto(dest, titulo, f) {
  return '<button class="slot-foto' + (f ? ' con' : '') + '" onclick="fotoTab(\'' + esc(dest).replace(/'/g, "\\'") + '\')">' + (f ? '<img src="' + verFoto(f) + '" alt="">' : '<b>+</b>') + '<span>' + esc(titulo) + (f ? ' ✓' : '') + '</span></button>';
}
function campoTxt(id, campo, ph, sub) {
  var t = S.tablero, v = sub ? t[sub][campo] : t[campo];
  return '<textarea class="campo" id="' + id + '" rows="2" placeholder="' + esc(ph) + '" oninput="S.tablero' + (sub ? '.' + sub : '') + '.' + campo + '=this.value">' + esc(v || '') + '</textarea>';
}
function lugarHoy() { return new Date().toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
function bloqueAnterior(a, conFotos) {
  if (!a) return '';
  var h = '<div class="bloque anterior"><div class="cab-b"><b>Así la dejó ' + esc(a.gestor) + '</b><span class="opc">' + esc(fechaCortaTxt(a.cuando)) + '</span></div>';
  if (a.sinEntregar) h += '<div class="aviso warn">' + esc(a.gestor) + ' no la entregó en la app.</div>';
  var fs = Object.keys(a.fotos || {});
  if (conFotos && fs.length) h += '<div class="fotos-ant">' + fs.map(function (k) { return '<a href="' + esc(a.fotos[k]) + '" target="_blank" rel="noopener">' + esc(k) + ' ↗</a>'; }).join('') + '</div>';
  var lin = [];
  if (a.km) lin.push('Tablero: ' + a.km + ' km · ' + a.gas);
  (a.detalles || []).forEach(function (d) { lin.push('⚠ ' + d.punto + ': ' + d.nota); });
  (a.falta || []).forEach(function (f) { lin.push('✗ Falta: ' + f); });
  if (a.obs) lin.push('📝 ' + a.obs);
  if (a.donde) lin.push('📍 La dejó en: ' + a.donde);
  if (a.llaves) lin.push('🔑 Llaves: ' + a.llaves);
  return h + lin.map(function (l) { return '<small class="lin">' + esc(l) + '</small>'; }).join('') + '</div>';
}
function fechaCortaTxt(t) { var f = typeof fechaCorta === 'function' ? fechaCorta(t) : null; return f ? f.txt : String(t || ''); }
function vistaTablero() {
  gpsPrevio();   // 2.16.0
  var t = S.tablero; if (!t) return vistaInicio();
  S.vista = 'tablero'; pararEscaner();
  var sal = t.modo === 'SALIDA', cfg = revCfg();
  var veh = S.datos.vehiculos.filter(function (x) { return x.nombre === t.vehiculo; })[0] || {}, ant = sal ? veh.anterior : null;
  var nomNivel = { COMPLETA: 'Revisión completa', CONFIRMA: 'Revisa que esté igual', BASICA: 'Revisión básica' }[t.nivel];
  var volver = t.prestar || t.prestadoId ? 'admVehiculos()' : sal ? 'vistaVehiculo(false)' : 'vistaInicio()';
  var titulo = t.prestar ? 'Prestar ' + t.vehiculo : t.prestadoId ? 'Recibir de vuelta ' + t.vehiculo : (sal ? 'Salida especial · ' : 'Entregar ') + t.vehiculo;
  var html = '<div class="barra"><button class="volver" onclick="S.tablero=null;' + volver + '" aria-label="Volver">' + IC.atras + '</button><div class="titulo"><b>' + esc(titulo) + '</b><small>' +
    (t.prestadoId ? esc(t.ref.persona) + ' · ' : '') + esc(lugarHoy()) + '</small></div></div><div class="cuerpo">';
  if (t.prestar) {
    html += '<span class="etiqueta">¿Quién se la lleva? (no tiene la app)</span>' +
      '<input class="campo" id="inPNom" placeholder="Nombre (ej. Juan Pérez, chofer externo)" value="' + esc(t.prestar.nombre) + '" oninput="S.tablero.prestar.nombre=this.value">' +
      '<input class="campo" id="inPTel" inputmode="tel" placeholder="Teléfono" value="' + esc(t.prestar.telefono) + '" oninput="S.tablero.prestar.telefono=this.value">';
  }
  if (t.especial) {
    html += '<span class="etiqueta">¿Para qué?</span><div class="para">' + ['Foráneo', 'Carga', 'Todo el día', 'Otro'].map(function (x) {
      return '<button class="' + (t.especial.para === x ? 'on' : '') + '" onclick="S.tablero.especial.para=\'' + x + '\';vistaTablero()">' + ({ 'Foráneo': '🛣 ', 'Carga': '📦 ', 'Todo el día': '⏱ ', 'Otro': '✏️ ' })[x] + x + '</button>';
    }).join('') + '</div><input class="campo" id="inDestino" placeholder="Destino o para qué (ej. Querétaro · entrega IMSS)" value="' + esc(t.especial.destino) + '" oninput="S.tablero.especial.destino=this.value">';
  }
  if (t.nivel === 'CONFIRMA') {
    html += bloqueAnterior(ant, true) + '<span class="et">Revisa por fuera. ¿Está igual?</span><div class="gas dos">' +
      '<button class="' + (t.confirma === 'IGUAL' ? 'on' : '') + '" onclick="S.tablero.confirma=\'IGUAL\';vistaTablero()">Sí, está igual</button>' +
      '<button class="' + (t.confirma === 'NUEVO' ? 'on mal' : '') + '" onclick="S.tablero.confirma=\'NUEVO\';vistaTablero()">Encontré algo nuevo</button></div>';
    if (t.confirma === 'NUEVO') html += '<div class="bloque">' + campoTxt('inNuevo', 'nota', '¿Qué encontraste? (ej. espejo izquierdo roto)', 'nuevo') + '<div class="slots uno">' + slotFoto('nuevo', 'Foto de lo que encontraste', t.nuevo.foto) + '</div></div>';
  } else if (sal && ant) html += bloqueAnterior(ant, false);
  if (t.nivel === 'COMPLETA') {
    html += '<span class="etiqueta">Fotos de la camioneta</span><div class="slots">' + cfg.fotos.map(function (f) { return slotFoto('f:' + f, f, t.fotos[f]); }).join('') + '</div>';
    if (cfg.lleva.length) html += '<span class="etiqueta">Qué lleva · toca lo que falte</span><div class="lleva">' + cfg.lleva.map(function (x, i) {
      var falta = !!t.falta[x]; return '<button class="' + (falta ? 'falta' : '') + '" onclick="S.tablero.falta[S.revCfgLleva[' + i + ']]=!S.tablero.falta[S.revCfgLleva[' + i + ']];vistaTablero()"><i>' + (falta ? '✗' : '✓') + '</i>' + esc(x) + '</button>';
    }).join('') + '</div>';
    S.revCfgLleva = cfg.lleva; S.revCfgEstado = cfg.estado;
    if (cfg.estado.length) html += '<span class="etiqueta">Cómo está</span>' + cfg.estado.map(function (x, i) {
      var e = t.estado[x], mal = e && e.mal;
      return '<div class="punto"><span>' + esc(x) + '</span><span class="seg"><button class="' + (mal ? '' : 'ok') + '" onclick="delete S.tablero.estado[S.revCfgEstado[' + i + ']];vistaTablero()">Bien</button>' +
        '<button class="' + (mal ? 'mal' : '') + '" onclick="S.tablero.estado[S.revCfgEstado[' + i + ']]=S.tablero.estado[S.revCfgEstado[' + i + ']]||{mal:true,nota:\'\'};vistaTablero()">Detalle</button></span></div>' +
        (mal ? '<div class="detalle"><textarea class="campo" rows="2" placeholder="¿Qué tiene? (ej. rayón puerta copiloto)" oninput="S.tablero.estado[S.revCfgEstado[' + i + ']].nota=this.value">' + esc(e.nota || '') + '</textarea>' +
          '<div class="slots uno">' + slotFoto('d:' + x, 'Foto del detalle', e.foto) + '</div></div>' : '');
    }).join('');
  }
  if (t.nivel === 'BASICA') {
    html += '<span class="et">¿Lleva todo y está bien?</span><div class="gas dos"><button class="' + (t.todoBien ? 'on' : '') + '" onclick="S.tablero.todoBien=true;vistaTablero()">Sí, todo bien</button>' +
      '<button class="' + (!t.todoBien ? 'on mal' : '') + '" onclick="S.tablero.todoBien=false;vistaTablero()">Hay algo</button></div>';
    if (!t.todoBien) html += '<div class="bloque">' + campoTxt('inAlgo', 'nota', '¿Qué tiene o qué falta?', 'algo') + '<div class="slots uno">' + slotFoto('algo', 'Foto (opcional)', t.algo.foto) + '</div></div>';
  }
  html += '<span class="etiqueta">Tablero</span><div class="slots uno">' + slotFoto('tablero', 'Foto del tablero (km y gasolina)', t.foto) + '</div>' +
    '<label class="et" for="inKm">Kilometraje (odómetro)</label><input class="campo km" id="inKm" inputmode="numeric" placeholder="Ej. 84215" value="' + esc(t.km) + '" oninput="S.tablero.km=this.value.replace(/[^0-9]/g,\'\');if(this.value!==S.tablero.km)this.value=S.tablero.km;' + (sal ? '' : 'pintarRecorrido()') + '">' +
    '<span class="et">Gasolina</span><div class="gas">' + GAS.map(function (g) { return '<button class="' + (t.gas === g ? 'on' : '') + '" onclick="S.tablero.gas=\'' + g + '\';vistaTablero()">' + g + '</button>'; }).join('') + '</div>' +
    (sal ? '' : '<div id="recorrido">' + recorridoTablero() + '</div>') +
    '<span class="etiqueta">Notas</span>' + campoTxt('inObs', 'obs', 'Observaciones (ej. se prendió el testigo del aceite)') +
    (sal ? '' : campoTxt('inDonde', 'donde', t.prestadoId ? '¿Dónde quedó? (ej. Oficinas, cajón 3)' : '¿Dónde la dejaste? (ej. Oficinas, cajón 3)') + campoTxt('inLlaves', 'llaves', t.prestadoId ? '¿Quién tiene las llaves?' : '¿A quién le dejaste las llaves?')) +
    '<div class="fila-dato"><span>Día, hora y lugar</span><b>' + esc(lugarHoy()) + ' · GPS</b></div>' +
    '</div><div class="pie"><button class="btn" onclick="guardarTablero()">' + (t.prestar ? 'Prestar' : t.prestadoId ? 'Recibir de vuelta' : sal ? 'Salir' : 'Entregar') + ' ' + (/saveiro|saviero|camioneta/i.test(t.vehiculo) ? 'camioneta' : 'vehículo') + '</button></div>';
  pintar(html);
}
function recorridoTablero() {
  var t = S.tablero, b = t.ref || S.datos.bitacora; if (!b) return '';
  var km = Number(t.km) && b.km ? Number(t.km) - Number(b.km) : null;
  return '<div class="resumen-veh"><span>Recorrió<b>' + (km === null ? '—' : km < 0 ? '¿?' : km + ' km') + '</b></span><span>Salió<b>' + esc(String(b.salida).slice(11)) + ' · ' + esc(b.gas) + '</b></span>' +
    '<span>Km al salir<b>' + esc(String(b.km)) + '</b></span><span>Tiempo<b>' + duracion(b.salida) + '</b></span></div>' + (km !== null && km < 0 ? '<div class="aviso warn">El kilometraje es menor al de salida (' + esc(String(b.km)) + '). Revisa el tablero.</div>' : '');
}
function pintarRecorrido() { var r = $('recorrido'); if (r) r.innerHTML = recorridoTablero(); }
function duracion(desde) {
  var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(String(desde || '')); if (!m) return '—';
  var min = Math.max(0, Math.round((Date.now() - new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) / 60000));
  return min < 60 ? min + ' min' : Math.floor(min / 60) + ' h ' + (min % 60) + ' min';
}
function guardarTablero() {
  var t = S.tablero; if (!t) return;
  var cfg = revCfg(), err = function (c, m) { falla(errCod(c, m)); return false; };
  if (t.prestar && !String(t.prestar.nombre).trim()) return err('CAP-01', 'Escribe el nombre de quien se la lleva.');
  if (t.especial && !t.especial.para) return err('CAP-01', 'Elige para qué es la salida especial.');
  if (t.especial && t.especial.para === 'Otro' && !String(t.especial.destino).trim()) return err('CAP-01', 'Escribe a dónde o para qué.');
  if (t.nivel === 'CONFIRMA') {
    if (!t.confirma) return err('CAP-01', 'Revisa la camioneta y toca "Sí, está igual" o "Encontré algo nuevo".');
    if (t.confirma === 'NUEVO' && !String(t.nuevo.nota).trim()) return err('CAP-01', 'Escribe qué encontraste.');
    if (t.confirma === 'NUEVO' && !t.nuevo.foto) return err('CAP-04', 'Falta la foto de lo que encontraste.');
  }
  if (t.nivel === 'COMPLETA') {
    var sinFoto = cfg.fotos.filter(function (f) { return !t.fotos[f]; });
    if (sinFoto.length) return err('CAP-04', 'Faltan fotos: ' + sinFoto.join(', ') + '.');
    for (var p in t.estado) { if (!String(t.estado[p].nota || '').trim()) return err('CAP-01', 'Escribe qué tiene: ' + p + '.'); if (!t.estado[p].foto) return err('CAP-04', 'Falta la foto del detalle: ' + p + '.'); }
  }
  if (t.nivel === 'BASICA' && !t.todoBien && !String(t.algo.nota).trim()) return err('CAP-01', 'Escribe qué tiene o qué falta.');
  if (!t.foto) return err('CAP-04', 'Falta la foto del tablero.');
  if (!(Number(t.km) > 0)) return err('CAP-01', 'Escribe el kilometraje del tablero.');
  if (GAS.indexOf(t.gas) < 0) return err('CAP-01', 'Elige cuánta gasolina tiene.');
  var refKm = t.ref ? t.ref.km : S.datos.bitacora && S.datos.bitacora.km;
  if (t.modo === 'REGRESO' && Number(refKm) && Number(t.km) < Number(refKm)) return err('CAP-01', 'El kilometraje es menor al de salida. Revisa el tablero.');
  cargando('Guardando…');
  obtenerGPS().then(function (g) {
    var falta = Object.keys(t.falta).filter(function (k) { return t.falta[k]; });
    var detalles = Object.keys(t.estado).map(function (k) { return { punto: k, nota: t.estado[k].nota, foto: t.estado[k].foto }; });
    var tab = { foto: t.foto, km: t.km, gas: t.gas, lat: g.lat, lng: g.lng, obs: t.obs, donde: t.donde, llaves: t.llaves };
    if (t.nivel === 'COMPLETA') { tab.fotos = t.fotos; tab.falta = falta; tab.detalles = detalles; }
    if (t.nivel === 'CONFIRMA') { tab.confirma = t.confirma; if (t.confirma === 'NUEVO') tab.nuevo = t.nuevo; }
    if (t.nivel === 'BASICA') { tab.todoBien = t.todoBien; if (!t.todoBien) tab.algo = t.algo; }
    var wa = { modo: t.modo, vehiculo: t.vehiculo, km: t.km, gas: t.gas, foto: t.foto, hora: new Date(), lat: g.lat, lng: g.lng, nivel: t.nivel, falta: falta,
               detalles: detalles.map(function (d) { return d.punto + ': ' + d.nota; }).concat(t.confirma === 'NUEVO' ? ['Nuevo al recibir: ' + t.nuevo.nota] : [], t.nivel === 'BASICA' && !t.todoBien ? [t.algo.nota] : []),
               igual: t.confirma === 'IGUAL', obs: t.obs, donde: t.donde, llaves: t.llaves, especial: t.especial, persona: t.prestar ? t.prestar.nombre : t.ref ? t.ref.persona : '' };
    if (t.prestar || t.prestadoId) {   // alguien sin app: lo registra el administrador
      var datos = t.prestar ? { nombre: t.prestar.nombre, telefono: t.prestar.telefono, vehiculo: t.vehiculo, especial: t.especial, tablero: tab } : { id: t.prestadoId, tablero: tab };
      return adm(t.prestar ? 'prestar' : 'recibirPrestado', datos).then(function (r) {
        quitarCargando(); S.tablero = null;
        vistaWAVehiculo(Object.assign(wa, t.prestadoId ? { km: r.kmRegreso, recorrio: r.km, gasSalida: r.gasSalida, salida: r.salida, especial: { para: r.para, destino: r.destino } } : {}));
      }).catch(function (e) { quitarCargando(); falla(e); });
    }
    if (t.modo === 'SALIDA') {
      quitarCargando(); S.tablero = null;
      S.despuesVeh = function () { vistaWAVehiculo(wa); };
      return mandarVehiculo(t.checklist, t.motivo, tab, t.especial);
    }
    return srv('entregarVehiculo', tab).then(function (r) {
      quitarCargando(); S.tablero = null; S.datos.bitacora = null; S.datos.vehiculo = ''; DB.set('inicio', S.datos); sonido('entregado');
      vistaWAVehiculo(Object.assign(wa, { km: r.kmRegreso, recorrio: r.km, gasSalida: r.gasSalida, salida: r.salida }));
      actualizar();
    }, function (e) {
      quitarCargando();
      if (!e.red) return falla(e);
      encolar('entregarVehiculo', tab, 'Entrega de ' + t.vehiculo);
      var b = S.datos.bitacora || {};
      S.tablero = null; S.datos.bitacora = null; S.datos.vehiculo = ''; DB.set('inicio', S.datos);
      vistaWAVehiculo(Object.assign(wa, { recorrio: b.km ? Number(t.km) - Number(b.km) : '', gasSalida: b.gas, salida: b.salida }));
    });
  });
}
/** Sin señal al tomarla: el inicio igual muestra "Traes la camioneta" mientras sube. */
function bitacoraLocal(tab) { S.datos.bitacora = { vehiculo: S.vehSel, salida: new Date().toISOString().slice(0, 10) + ' ' + new Date().toTimeString().slice(0, 5), km: tab.km, gas: tab.gas, nivel: 'BASICA' }; DB.set('inicio', S.datos); }
function vistaWAVehiculo(w) {
  S.vista = 'listo';
  var hora = w.hora.toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  if (w.modo === 'NORMAL') return vistaWASaleCamioneta(w, hora);
  var sal = w.modo === 'SALIDA', esp = w.especial && w.especial.para ? ' · ' + w.especial.para + (w.especial.destino ? ' · ' + w.especial.destino : '') : '';
  var l = [(sal ? 'SALIDA ESPECIAL' : 'VEHÍCULO ENTREGADO') + esp, w.vehiculo];
  if (w.persona) l.push((sal ? 'Se la lleva: ' : 'La regresó: ') + w.persona + ' (sin app)');
  l.push('Km: ' + w.km + (!sal && w.recorrio !== '' && w.recorrio != null ? ' (recorrió ' + w.recorrio + ' km)' : ''));
  l.push('Gasolina: ' + w.gas + (!sal && w.gasSalida ? ' (salió con ' + w.gasSalida + ')' : ''));
  l.push(sal ? 'Recibió: ' + hora : (w.salida ? 'Tomó: ' + String(w.salida).slice(11) + ' · ' : '') + 'Entregó: ' + hora);
  if (w.nivel === 'COMPLETA') l.push('Revisión completa: ' + revCfg().fotos.length + ' fotos' + (w.falta.length ? '' : ' · lleva todo'));
  if (w.igual) l.push('Revisada: está igual que como la dejaron');
  if (w.nivel === 'BASICA' && !w.detalles.length) l.push('Lleva todo y está bien');
  w.falta.forEach(function (f) { l.push('✗ Falta: ' + f); });
  w.detalles.forEach(function (d) { l.push('⚠ ' + d); });
  if (w.obs) l.push('Obs: ' + w.obs);
  if (w.donde) l.push('La dejé en: ' + w.donde);
  if (w.llaves) l.push('Llaves: ' + w.llaves);
  if (w.lat && w.lng) l.push('Lugar: https://maps.google.com/?q=' + w.lat + ',' + w.lng);
  l.push((w.persona ? 'Registró: ' : 'Gestor: ') + S.datos.gestor.nombre);
  var msg = l.join('\n');
  S.wa = { msg: msg, foto: w.foto, id: 'tablero' };
  pintar('<div class="listo"><div class="verde-top"><span class="palomita">' + IC.palomita + '</span><b>' + (w.persona ? (sal ? esc(w.vehiculo) + ' prestada' : esc(w.vehiculo) + ' de vuelta') : sal ? 'Listo: traes ' + esc(w.vehiculo) : esc(w.vehiculo) + ' entregada') + '</b><span>' +
    (sal ? (w.persona ? 'Cuando la regrese: Vehículos → "Recibir de vuelta"' : 'Al regresar toca "Entregar" en tu inicio') : (w.recorrio !== '' && w.recorrio != null ? 'Recorrió ' + esc(String(w.recorrio)) + ' km' : 'Quedó registrada')) + '</span></div>' +
    '<div class="cuerpo"><b>¿Mandarlo al grupo?</b><div class="wa-burbuja"><div>' + (w.foto ? '<img src=\"' + verFoto(w.foto) + '\" alt="">' : '') + '<pre>' + esc(msg) + '</pre></div></div>' +
    (w.foto ? '<label class="check"><input type="checkbox" id="waFoto" checked> Incluir la foto del tablero</label>' : '') + '</div>' +
    '<div class="pie"><button class="btn wa" onclick="mandarWA()">Mandar al grupo por WhatsApp</button><button class="btn linea" onclick="' + (w.persona ? 'admVehiculos()' : sal ? 'vistaInicio()' : 'vistaVehiculo(true)') + '">' + (w.persona || sal ? 'Ahora no' : 'Ahora no · ¿en qué sigues?') + '</button></div></div>');
}
/* ---------- Dejar la camioneta (salida normal): foto del tablero + dónde la dejó + dónde quedaron las llaves ---------- */
function vistaDejar() {
  gpsPrevio();   // 2.16.0
  var b = S.datos.bitacora; if (!b) return vistaInicio();
  S.vista = 'dejar'; S.dejar = S.dejar || { foto: null, donde: '', llaves: '', obs: '' };
  var d = S.dejar, campo = function (id, k, ph) { return '<input class="campo" id="' + id + '" maxlength="150" placeholder="' + esc(ph) + '" value="' + esc(d[k]) + '" oninput="S.dejar.' + k + '=this.value">'; };
  pintar('<div class="barra"><button class="volver" onclick="vistaInicio()" aria-label="Volver">' + IC.atras + '</button><div class="titulo"><b>Dejar camioneta</b><small>' + esc(b.vehiculo) + ' · salió ' + esc(String(b.salida).slice(11)) + (b.destino ? ' a ' + esc(b.destino) : '') + '</small></div></div><div class="cuerpo">' +
    '<div class="bloque"><div class="cab-b"><span class="paso' + (d.foto ? ' ok' : '') + '">1</span><b>Foto del tablero</b><span class="req">obligatoria</span></div>' +
    (d.foto ? '<div class="previa"><img src=\"' + verFoto(d.foto) + '\" alt="Tablero"><button onclick="tomarFoto()">Repetir</button></div>' : '<button class="zona-foto" onclick="tomarFoto()">' + IC.cam + '<b>Tomar foto</b><small>Que se vea el km y la gasolina</small></button>') + '</div>' +
    '<div class="bloque"><div class="cab-b"><span class="paso' + (d.donde ? ' ok' : '') + '">2</span><label class="et" for="inDonde" style="flex:1">¿Dónde la dejaste?</label><span class="req">obligatorio</span></div>' + campo('inDonde', 'donde', 'Ej. Oficinas, cajón 3') + '</div>' +
    '<div class="bloque"><div class="cab-b"><span class="paso' + (d.llaves ? ' ok' : '') + '">3</span><label class="et" for="inLlaves" style="flex:1">¿Dónde dejaste las llaves?</label><span class="req">obligatorio</span></div>' + campo('inLlaves', 'llaves', 'Ej. Recepción, con Lalo') + '</div>' +
    '<div class="bloque"><div class="cab-b"><span class="paso">4</span><label class="et" for="inObsD" style="flex:1">¿Algo que reportar?</label><span class="opc">opcional</span></div>' +
    '<textarea class="campo" id="inObsD" rows="2" placeholder="Ej. se prendió el testigo de aceite" oninput="S.dejar.obs=this.value">' + esc(d.obs) + '</textarea></div>' +
    '</div><div class="pie"><button class="btn verde" onclick="guardarDejar()">Dejar camioneta</button></div>');
}
function guardarDejar() {
  var d = S.dejar, b = S.datos.bitacora;
  if (!d.foto) return falla(errCod('CAP-04', 'Falta la foto del tablero (que se vea el kilometraje y la gasolina).'));
  if (!String(d.donde).trim()) { $('inDonde').focus(); return falla(errCod('CAP-01', 'Escribe dónde dejaste la camioneta.')); }
  if (!String(d.llaves).trim()) { $('inLlaves').focus(); return falla(errCod('CAP-01', 'Escribe dónde o con quién dejaste las llaves.')); }
  cargando('Ubicando…');
  obtenerGPS().then(function (g) {
    var datos = { normal: true, foto: d.foto, donde: d.donde.trim(), llaves: d.llaves.trim(), obs: String(d.obs || '').trim(), lat: g.lat, lng: g.lng };
    var wa = { vehiculo: b.vehiculo, salida: b.salida, destino: b.destino, hora: new Date(), foto: d.foto, donde: datos.donde, llaves: datos.llaves, obs: datos.obs, lat: g.lat, lng: g.lng };
    var listo = function () { S.dejar = null; S.datos.bitacora = null; S.datos.vehiculo = ''; DB.set('inicio', S.datos); vistaWADeja(wa); };
    cargando('Guardando…');
    srv('entregarVehiculo', datos).then(function () { quitarCargando(); listo(); actualizar(); }).catch(function (e) {
      quitarCargando();
      if (e.red) { encolar('entregarVehiculo', datos, 'Deja ' + b.vehiculo); listo(); } else falla(e);
    });
  });
}
function vistaWADeja(w) {
  S.vista = 'listo';
  var hora = w.hora.toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  var l = ['DEJA CAMIONETA', w.vehiculo, 'Salió: ' + String(w.salida).slice(11) + (w.destino ? ' a ' + w.destino : ''), 'Dejó: ' + hora, 'La dejé en: ' + w.donde, 'Llaves: ' + w.llaves];
  if (w.obs) l.push('Obs: ' + w.obs);
  if (w.lat && w.lng) l.push('Lugar: https://maps.google.com/?q=' + w.lat + ',' + w.lng);
  l.push('Gestor: ' + S.datos.gestor.nombre);
  var msg = l.join('\n');
  S.wa = { msg: msg, foto: w.foto, id: 'tablero' };
  pintar('<div class="listo"><div class="verde-top"><span class="palomita">' + IC.palomita + '</span><b>' + esc(w.vehiculo) + ' entregada</b><span>' + esc(w.donde) + '</span></div>' +
    '<div class="cuerpo"><b>¿Mandarlo al grupo?</b><div class="wa-burbuja"><div><img src=\"' + verFoto(w.foto) + '\" alt=""><pre>' + esc(msg) + '</pre></div></div>' +
    '<label class="check"><input type="checkbox" id="waFoto" checked> Incluir la foto del tablero</label></div>' +
    '<div class="pie"><button class="btn wa" onclick="mandarWA()">Mandar al grupo por WhatsApp</button><button class="btn linea" onclick="vistaVehiculo(true)">Ahora no · ¿en qué sigues?</button></div></div>');
}
/** Salida normal de la camioneta: SALE CAMIONETA + foto del tablero, destino, faltantes, hora, lugar y gestor. */
function vistaWASaleCamioneta(w, hora) {
  var l = ['SALE CAMIONETA', w.vehiculo, 'Destino: ' + w.destino, 'Salió: ' + hora];
  w.falta.forEach(function (f) { l.push('✗ Falta: ' + f); });
  if (!w.falta.length) l.push('Lleva todo');
  if (w.lat && w.lng) l.push('Lugar: https://maps.google.com/?q=' + w.lat + ',' + w.lng);
  l.push('Gestor: ' + S.datos.gestor.nombre);
  var msg = l.join('\n');
  S.wa = { msg: msg, foto: w.foto, id: 'tablero' };
  pintar('<div class="listo"><div class="verde-top"><span class="palomita">' + IC.palomita + '</span><b>Listo: sales en ' + esc(w.vehiculo) + '</b><span>' + esc(w.destino) + '</span></div>' +
    '<div class="cuerpo"><b>¿Mandarlo al grupo?</b><div class="wa-burbuja"><div>' + (w.foto ? '<img src=\"' + verFoto(w.foto) + '\" alt="">' : '') + '<pre>' + esc(msg) + '</pre></div></div>' +
    (w.foto ? '<label class="check"><input type="checkbox" id="waFoto" checked> Incluir la foto del tablero</label>' : '') + '</div>' +
    '<div class="pie"><button class="btn wa" onclick="mandarWA()">Mandar al grupo por WhatsApp</button><button class="btn linea" onclick="vistaInicio()">Ahora no</button></div></div>');
}
function tarjetaBitacora() {
  var b = S.datos && S.datos.bitacora; if (!b) return '';
  if (b.normal) return '<div class="tile-veh"><span><b>🚐 Traes ' + esc(b.vehiculo) + ' desde ' + esc(String(b.salida).slice(11)) + '</b><small>Salida normal' + (b.destino ? ' · ' + esc(b.destino) : '') + '</small></span>' +
    '<button onclick="vistaDejar()">Dejar camioneta</button></div>';
  return '<div class="tile-veh"><span><b>🚐 Traes ' + esc(b.vehiculo) + ' desde ' + esc(String(b.salida).slice(11)) + '</b><small>Salió con ' + esc(String(b.km)) + ' km · ' + esc(b.gas) + '</small></span>' +
    '<button onclick="S.tablero=nuevoTablero(\'REGRESO\',S.datos.bitacora.vehiculo,\'COMPLETA\');vistaTablero()">Entregar</button></div>';
}

/* ==================== Inicio ==================== */
function estadoTexto() {
  if (S.cola.length) return { amb: true, t: (S.hayRed ? 'Subiendo ' : 'Sin señal · ') + S.cola.length + ' por subir' };
  if (!S.hayRed) return { amb: true, t: 'Sin señal · todo se guarda en tu celular' };
  if (!S.ultimaSync) return { amb: false, t: 'Al día' };
  var s = Math.round((Date.now() - S.ultimaSync) / 1000);
  return { amb: false, t: 'Al día · hace ' + (s < 60 ? s + ' s' : Math.round(s / 60) + ' min') };
}
function pintarEstado() { var e = $('estado'); if (!e) return; var x = estadoTexto(); e.innerHTML = '<i class="' + (x.amb ? 'amb' : '') + '"></i>' + esc(x.t); }

function vistaInicio() {
  S.enAdmin = false;
  if (S.datos && esFac()) return vistaRuta();
  S.vista = 'inicio'; pararEscaner(); aplicarTema();
  var d = S.datos; if (!d) return;
  var x = estadoTexto();
  var aviso = S.aviso && Date.now() - S.aviso.hora < 30 * 60000 ? S.aviso : null;
  var conTarjeta = !!aviso || (window.Notification && Notification.permission === 'default');
  var html = '<div class="cab' + (conTarjeta ? ' con-tarjeta' : '') + '"><div class="cab-fila"><img src="iconos/icono-192.png" alt="">' +
    '<div class="cab-nombre"><small>' + saludo() + ' · Gestoría</small><b>' + esc(d.gestor.nombre) + '</b></div>' +
    btnRefrescar() +
    (perfil().admin ? '<button class="btn-ic" onclick="entrarAdmin()" aria-label="Administración">' + ICP.escudo + '</button>' : '') +
    '<button class="btn-ic" onclick="vistaAvisos()" aria-label="Avisos">' + IC.campana + (avisosSinLeer().length ? '<span class="cuenta-av">' + avisosSinLeer().length + '</span>' : aviso ? '<span class="punto"></span>' : '') + '</button>' +
    '<button class="btn-ic" onclick="cerrarSesion()" aria-label="Cerrar sesión">' + IC.salir + '</button></div>' +   // 2.16.1
    '<div class="chips"><button class="chip' + (modoRevisar() ? ' revisando' : '') + '" onclick="vistaVehiculo(false)">' + (modoRevisar() ? 'Solo revisando · salir a ruta' : esc(d.vehiculo || 'Sin vehículo') + ' · cambiar') + '</button>' +
    '<span class="chip" id="estado" onclick="verCola()"><i class="' + (x.amb ? 'amb' : '') + '"></i>' + esc(x.t) + '</span></div></div>';
  if (aviso) html += '<div class="tarjeta-aviso"><span class="ic">' + IC.campana + '</span><span class="tx"><small>Nueva tarea · ' + haceTxt(aviso.hora) + '</small><b>' + esc(aviso.texto) + '</b></span><button class="b" onclick="S.aviso=null;vistaPedidos()">Ver</button></div>';
  else if (window.Notification && Notification.permission === 'default') html += '<div class="tarjeta-aviso bien"><span class="ic">' + IC.campana + '</span><span class="tx"><small>Avisos</small><b>Activa el sonido de tareas nuevas</b></span><button class="b" onclick="pedirAvisos()">Activar</button></div>';

  html += '<div class="cuerpo con-nav">' + (modoRevisar() ? '<div class="aviso revisar"><b>Solo revisando.</b> Puedes ver pedidos, lo que llevas y avisos. Para escanear o entregar: <button class="b" onclick="vistaVehiculo(false)">Salir a ruta</button></div>' : '') + bloqueAvisos() + tarjetaBitacora() + tarjetaRutaBotican() + '<div class="rejilla">' +
    '<button class="grande" onclick="vistaEscaner(\'recolectar\')"><span class="ic">' + IC.scan + '</span><span><b>Escanear</b><small>Recolecta o entrega con la cámara</small></span></button>' +
    '<button class="mosaico" onclick="vistaPedidos()"><span class="fila"><span style="color:var(--azul)">' + IC.casa + '</span><span class="num">' + d.pedidos.length + '</span></span><b>Pedidos a domicilio</b></button>' +
    '<button class="mosaico" onclick="vistaLleva()"><span class="fila"><span style="color:var(--verde)">' + IC.caja + '</span><span class="num">' + d.lleva.length + '</span></span><b>Lo que llevo</b></button>' +
    '<button class="grande linea registrar" onclick="vistaLibre()"><span><b>+ Registrar entrega</b><small>Algo que no estaba en tu lista: documentos, medicamento, efectivo…</small></span></button>' +
    '</div>' + bloqueLibresHoy() + '<span class="etiqueta">Hoy</span><div class="hoy"><div><b style="color:var(--verde)">' + d.hoy.entregados + '</b><span>Entregados</span></div>' +
    '<div><b style="color:var(--azul)">' + d.hoy.recolectados + '</b><span>Recolectados</span></div><div><b style="color:var(--rojo)">' + d.hoy.noEntregados + '</b><span>No entregados</span></div></div></div>' + nav('inicio');
  pintar(html);
}
function saludo() { var h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; }
function haceTxt(t) { var m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'ahora' : 'hace ' + m + ' min'; }
function nav(act) {
  if (S.datos && esFac()) return navFac(act === 'pedidos' ? 'lleva' : act);
  var b = function (id, ic, t, fn) { return '<button class="' + (act === id ? 'act' : '') + '" onclick="' + fn + '">' + ic + t + '</button>'; };
  return '<nav class="nav" aria-label="Secciones">' + b('inicio', IC.casa, 'Inicio', 'vistaInicio()') + b('escaner', IC.scan.replace(/30/g, '22'), 'Escanear', "vistaEscaner('recolectar')") +
    b('pedidos', IC.lista, 'Pendientes', 'vistaPedidos()') + b('manual', IC.libro, 'Manual', 'vistaManual()') + '</nav>';
}
function pedirAvisos() {
  sonido('tarea');
  if (!window.Notification) return toast('Este celular no permite avisos; sonará con la app abierta.');
  Notification.requestPermission().then(function () { vistaInicio(); });
}
function vistaYo() {
  modal('<h2>' + esc(S.datos.gestor.nombre) + ' · ' + esc(S.datos.gestor.numero) + '</h2><p>App ' + VERSION_APP + ' · servidor ' + esc(S.datos.version) + '</p>' +
    (perfil().admin ? '<button class="btn" onclick="cerrarModal();entrarAdmin()">Administración</button>' : '') +
    '<button class="btn linea" onclick="cerrarModal();verCola()">Lo que falta subir (' + S.cola.length + ')</button>' +
    '<button class="btn linea" onclick="cerrarModal();vistaCambiarClave(false)">Cambiar contraseña</button>' +
    '<button class="btn linea" onclick="cerrarModal();reportar()">Reportar un problema</button>' +
    '<button class="btn linea" style="color:var(--rojo)" onclick="cerrarModal();cerrarSesion()">Cerrar sesión</button>');
}
function modal(html) { cerrarModal(); var m = document.createElement('div'); m.className = 'modal'; m.id = 'modal'; m.innerHTML = '<div class="hoja">' + html + '</div>'; m.onclick = function (e) { if (e.target === m) cerrarModal(); }; document.body.appendChild(m); }
function cerrarModal() { var m = $('modal'); if (m) m.remove(); }

/* ==================== Pedidos ==================== */
function vistaPedidos() {
  S.vista = 'pedidos'; pararEscaner();
  var d = S.datos, q = clave(S.busca || '');
  var lista = d.pedidos.filter(function (p) { return !q || clave(p.id + p.cliente + p.direccion).indexOf(q) >= 0; });
  var html = '<div class="barra"><button class="volver" onclick="vistaInicio()" aria-label="Volver">' + IC.atras + '</button><div class="titulo"><b>Pedidos a domicilio</b><small>' + d.pedidos.length + ' por entregar</small></div></div>' +
    '<div class="cuerpo con-nav"><label class="busca" for="inBusca"><input id="inBusca" placeholder="Buscar pedido, cliente o calle" value="' + esc(S.busca || '') + '" oninput="S.busca=this.value;filtrarPedidos()"></label><div id="listaPed">';
  html += tarjetasPedidos(lista) + '</div></div>' + nav('pedidos');
  pintar(html);
}
function filtrarPedidos() { var q = clave(S.busca || ''); $('listaPed').innerHTML = tarjetasPedidos(S.datos.pedidos.filter(function (p) { return !q || clave(p.id + p.cliente + p.direccion).indexOf(q) >= 0; })); }
function tarjetasPedidos(lista) {
  if (!lista.length) return '<div class="vacio"><b>Sin pedidos pendientes</b><span>Cuando te asignen uno, suena y aparece aquí.</span></div>';
  return lista.map(function (p) {
    var i = S.datos.pedidos.indexOf(p);
    return '<div class="card"><div class="linea"><span class="id">' + esc(p.id) + '</span>' + (/RECOLECT/i.test(p.estatus) ? '<span class="tag a">RECOLECTADO</span>' : '') +
      '<span class="espacio"></span><span class="hora">' + esc(p.area) + '</span></div>' +
      '<div><div class="t1">' + esc(p.cliente) + '</div><div class="t2">' + esc(p.direccion) + '</div>' + (p.notas ? '<div class="t2" style="color:var(--ambar)">' + esc(p.notas) + '</div>' : '') + '</div>' +
      '<div class="botones"><button class="b verde" onclick="abrirCierre(\'PEDIDO\',' + i + ',\'ENTREGADO\')">Entregar</button>' +
      '<button class="b" onclick="abrirCierre(\'PEDIDO\',' + i + ',\'RETORNO\')">No entregué</button>' +
      '<a class="b" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.direccion) + '" target="_blank" rel="noopener">' + IC.mapa + 'Mapa</a></div>' +
      (p.telefono ? '<a class="b" href="tel:' + esc(p.telefono) + '">Llamar · ' + esc(p.telefono) + '</a>' : '') + '</div>';
  }).join('');
}

/* ==================== Lo que llevo ==================== */
function vistaLleva() {
  S.vista = 'lleva'; pararEscaner();
  var d = S.datos;
  var html = '<div class="barra"><button class="volver" onclick="vistaInicio()" aria-label="Volver">' + IC.atras + '</button><div class="titulo"><b>Lo que llevo</b><small>Traspasos y recolecciones por entregar</small></div></div><div class="cuerpo con-nav">';
  // 2.15.0 · Dejar varios juntos (mismo lugar, una foto)
  if (d.lleva.length > 1) html += '<button class="esp-btn" onclick="S.lote=null;vistaEntregaLote()"><span class="ic">📦</span><span><b>Dejar varios en un mismo lugar</b><small>Marca los que dejas juntos: un solo lugar y una sola foto</small></span></button>' +
    '<button class="b" style="width:100%;margin-bottom:12px" onclick="S.lote=null;vistaEscaner(\'varios\')">O escanéalos uno tras otro</button>';
  if (!d.lleva.length) html += '<div class="vacio"><b>No llevas nada pendiente</b><span>Lo que recolectes con el escáner aparece aquí. Cuando el destino le da entrada, se quita solo.</span></div>';
  d.lleva.forEach(function (l, i) {
    var tras = l.tipo === 'TRASPASO';
    html += '<div class="card"><div class="linea"><span class="id">' + esc(l.codigo) + '</span><span class="tag ' + (tras ? 'a' : 'n') + '">' + (tras ? 'TRASPASO' : l.tipo === 'PEDIDO' ? 'PEDIDO' : 'OTRO') + '</span>' +
      '<span class="espacio"></span><span class="hora">' + esc(String(l.fecha).slice(5)) + '</span></div>' +
      (l.tipo === 'PEDIDO' && l.info ? bloquePedidoLleva(l.info) : '') +
      '<div>' + (l.destino ? '<div class="t2">Va a</div><div class="t1">' + esc(l.destino) + '</div>' : '') + (l.destinoDireccion ? '<div class="t2">' + esc(l.destinoDireccion) + '</div>' : '') +
      '<div class="t2">' + esc(l.contenido) + (l.origen ? ' · viene de ' + esc(l.origen) : '') + '</div>' +
      (l.estado ? '<div class="t2" style="color:var(--azul);font-weight:600">' + esc(l.estado) + '</div>' : '') + '</div>' +
      '<div class="botones"><button class="b verde" onclick="abrirCierre(\'' + (tras ? 'TRASPASO' : 'RECOLECCION') + '\',' + i + ',\'ENTREGADO\')">' + (l.tipo === 'PEDIDO' ? 'Lo dejé en sucursal' : 'Entregar') + '</button>' +
      '<button class="b" onclick="abrirCierre(\'' + (tras ? 'TRASPASO' : 'RECOLECCION') + '\',' + i + ',\'NO_ENTREGADO\')">No entregué</button>' +
      (l.destinoMaps || l.destinoDireccion ? '<a class="b" href="' + esc(l.destinoMaps || ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(l.destinoDireccion))) + '" target="_blank" rel="noopener">' + IC.mapa + 'Mapa</a>' : '<span></span>') + '</div>' +
      '<button class="b wa-b" onclick="waLleva(' + i + ')">Enviar por WhatsApp</button>' +
      '<button class="b rojo" style="border:1px solid var(--borde)" onclick="confirmarQuitar(S.datos.lleva[' + i + '].codigo)">Quitar · lo escaneé por error</button>' +
      (l.tipo === 'PEDIDO' && !(l.info && l.info.mio) ? '<button class="sos-btn" onclick="abrirSOS(' + i + ')"><span class="ic">🆘</span><span><b>Entrega a domicilio</b><small>Lo entrego yo: se registra en Operaciones a mi nombre</small></span></button>' : '') + '</div>';
  });
  pintar(html + '</div>' + nav(''));
}
/* Datos del pedido que lleva (de Operaciones, o de la bitácora BOTICAN / FADERMEX si aún no está capturado). */
function bloquePedidoLleva(f) {
  if (!f.fuente) return '<div class="t2" style="color:var(--gris)">Sin datos del cliente todavía (no está en Operaciones ni en las bitácoras).</div>';
  return '<div class="pedido-lleva"><div class="t1">' + esc(f.cliente || 'Cliente') + '</div>' + (f.direccion ? '<div class="t2">' + esc(f.direccion) + '</div>' : '') +
    '<div class="t2">' + (f.mio ? '<b style="color:var(--verde)">Ya te lo asignaron: está en "Pedidos a domicilio"</b>' : f.gestor ? 'Asignado a <b>' + esc(f.gestor) + '</b> en Operaciones' :
      f.fuente === 'OPS' ? '<b style="color:var(--rojo)">Nadie te lo asignó en Operaciones</b>' : '<b style="color:var(--rojo)">Aún no está capturado en Operaciones</b>') + '</div></div>';
}
/* "Entrega a domicilio" SOS: entregar un pedido que recolectó y nadie le asignó. */
function abrirSOS(i) {
  var x = S.datos.lleva[i]; if (!x) return;
  var f = x.info || {};
  if (f.gestor && !f.mio && !window.confirm(x.codigo + ' está asignado a ' + f.gestor + ' en Operaciones.\n¿Lo entregas tú? Quedará a tu nombre y se avisa a Administración.')) return;
  S.volverA = 'lleva'; S.volverParada = null;
  S.cierre = { tipo: 'PEDIDO', sos: true, resultado: 'ENTREGADO', id: x.codigo, fila: f.fila || '', cliente: f.cliente || '', direccion: f.direccion || '', telefono: f.telefono || '',
               dirEscrita: !f.direccion, exigeFirma: false, foto: null, firma: null, recibio: '', motivo: '', comentario: '', sucursal: '', clase: '', esperado: 0, areaImss: '', matricula: '', monto: '' };
  pintarCierre();
}

/* ==================== Cierre (entregar / no entregué / paquetería) ==================== */
function abrirCierre(tipo, i, resultado) {
  if (!enRuta()) return;   // 2.16.0 · Solo revisar
  var x = tipo === 'PEDIDO' ? S.datos.pedidos[i] : S.datos.lleva[i];
  if (!x) return;
  S.volverA = tipo === 'PEDIDO' ? 'pedidos' : 'lleva';
  if (S.vista !== 'parada') S.volverParada = null;
  S.cierre = { tipo: tipo, resultado: resultado, id: tipo === 'PEDIDO' ? x.id : x.codigo, fila: x.fila || '', cliente: x.cliente || x.destino || '',
               direccion: x.direccion || x.contenido || '', exigeFirma: false, foto: null, firma: null, recibio: '', motivo: '', comentario: '',
               sucursal: x.destinoSucursal || '', clase: x.clase || '', esperado: x.esperado || 0, areaImss: '', matricula: '', monto: '' };
  /* Pedido BOTICAN que va a una sucursal (el cliente pasa por él): "Gestor entregó a sucursal" en la hoja de BOTICAN. */
  var inf = tipo === 'RECOLECCION' && x.tipo === 'PEDIDO' ? x.info : null;
  // Pedido asignado en la ruta cuya dirección es "Sucursal …": mismo formulario de entrega en sucursal.
  if (tipo === 'PEDIDO' && resultado === 'ENTREGADO' && /^\s*sucursal/i.test(x.direccion || '') && x.clase !== 'IMSS') inf = { direccion: x.direccion, fuente: 'BOTICAN', cliente: x.cliente };
  if (resultado === 'ENTREGADO' && inf && /^\s*sucursal/i.test(inf.direccion || '') && (inf.fuente === 'BOTICAN' || /botican/i.test(inf.area || '') || /^#/.test(x.codigo))) {
    var suc = clave(String(inf.direccion).replace(/^\s*sucursal\s*/i, ''));
    var lista = S.datos.sucursales || [];
    var m = lista.filter(function (s) { return clave(s.nombre) === suc; })[0] || lista.filter(function (s) { return suc && clave(s.nombre).indexOf(suc) >= 0; })[0];
    S.cierre.botSuc = true; S.cierre.cliente = inf.cliente || S.cierre.cliente; S.cierre.destinoSuc = String(inf.direccion).trim();
    S.cierre.sucursal = m ? m.nombre : '';
  }
  gpsPrevio();   // 2.16.0: la ubicación se va pidiendo desde ya
  pintarCierre();
}
function reglaFoto(c) {
  var r = S.datos.reglas;
  if (c.resultado === 'PAQUETERIA') return true;
  if (c.botSuc) return true;   // entrega de un pedido BOTICAN en sucursal: foto obligatoria
  if (c.tipo !== 'PEDIDO') return false;
  return c.resultado === 'ENTREGADO' ? r.exigirFotoEntrega : r.exigirFotoNoEntrega;
}
function pintarCierre() {
  S.vista = 'cierre';
  var c = S.cierre, entrega = c.resultado === 'ENTREGADO', paq = c.resultado === 'PAQUETERIA';
  var titulo = c.botSuc && entrega ? 'Entregar en sucursal' : entrega ? 'Entregar' : paq ? 'Entregado a paquetería' : 'No entregué';
  var pideFoto = reglaFoto(c), firmaObl = entrega && c.exigeFirma, recObl = entrega && (c.exigeFirma || S.datos.reglas.exigirQuienRecibio);
  var fac = esFac() && !c.comoNumero ? bloqueCierreFac(c, 1) : null;
  if (fac) titulo = fac.titulo;
  var html = '<div class="barra"><button class="volver" onclick="cancelarCierre()" aria-label="Volver">' + IC.atras + '</button><div class="titulo"><b>' + titulo + '</b>' +
    '<small><span class="mono" style="color:var(--azul);font-weight:600">' + esc(c.id) + '</span> · ' + esc(c.cliente) + '</small></div></div><div class="cuerpo">';
  if (c.comoNumero) html += '<div class="aviso warn">Lo estás cerrando a nombre de <b>' + esc(c.comoNombre) + '</b>. Queda anotado que fuiste tú.</div>';
  if (c.sos) {
    var tel = String(c.telefono || '').replace(/\D/g, '');
    html += '<div class="aviso warn">🆘 <b>Entrega a domicilio</b> · no estaba asignado. Al finalizar queda en Operaciones como <b>Logística Interna · ' + esc(S.datos.gestor.nombre) + (S.datos.vehiculo ? ' · ' + esc(S.datos.vehiculo) : '') + '</b> y entregado.</div>' +
      '<div class="bloque"><div class="cab-b"><b>¿A dónde va?</b></div>' + (c.cliente ? '<div class="t1">' + esc(c.cliente) + '</div>' : '') +
      (c.dirEscrita ? '<label class="et" for="inDirSOS">Dirección <span class="req">obligatoria</span></label><textarea class="campo" id="inDirSOS" rows="2" placeholder="Escríbela (ej. la de la etiqueta)" oninput="S.cierre.direccion=this.value;guardarBorrador()">' + esc(c.direccion) + '</textarea>'
                    : '<div class="t2">' + esc(c.direccion) + '</div>') +
      '<div class="botones">' + (c.direccion ? '<a class="b" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(c.direccion) + '" target="_blank" rel="noopener">' + IC.mapa + 'Abrir en Maps</a>' : '<span></span>') +
      (tel ? '<a class="b" href="tel:' + tel + '">Llamar</a><a class="b" href="https://wa.me/52' + tel.slice(-10) + '" target="_blank" rel="noopener">WhatsApp</a>' : '<span></span><span></span>') + '</div></div>';
  }
  if (fac) {
    html += fac.html + '<p class="nota">Se guarda en tu celular a cada paso.</p></div><div class="pie"><button class="btn verde" onclick="enviarCierre()">' + fac.boton + '</button></div>';
    pintar(html); guardarBorrador(); return;
  }
  var n = 1;
  if (!entrega && !paq) {
    var esPedido = c.tipo === 'PEDIDO';
    if (esPedido) html += '<div class="dosop"><button class="' + (c.resultado === 'RETORNO' ? 'sel-ret' : '') + '" onclick="tipoNoEntrega(\'RETORNO\')"><b>Retorno</b><small>Regresa a Logística</small></button>' +
      '<button class="' + (c.resultado === 'CANCELADO' ? 'sel-can' : '') + '" onclick="tipoNoEntrega(\'CANCELADO\')"><b>Cancelado</b><small>Ya no se entrega</small></button></div>';
    var motivos = S.datos.motivos[esPedido ? c.resultado : 'TRASPASO'] || [];
    html += '<div class="bloque"><div class="cab-b"><span class="paso' + (c.motivo ? ' ok' : '') + '">' + (n++) + '</span><b>¿Por qué no se entregó?</b>' + (esPedido ? '<span class="req">obligatorio</span>' : '<span class="opc">opcional</span>') + '</div><div class="opciones">';
    motivos.forEach(function (m, j) { html += '<button class="opcion' + (c.motivo === m.motivo ? ' sel' : '') + '" onclick="elegirMotivo(' + j + ')"><span class="radio"></span><span>' + esc(m.motivo) + '</span></button>'; });
    html += '</div><label class="et" for="inComent">Comentario <span class="opc">(opcional)</span></label><textarea class="campo" id="inComent" rows="2" placeholder="Ej. se llamó 3 veces sin respuesta">' + esc(c.comentario) + '</textarea></div>';
  }
  if (entrega && (c.tipo !== 'PEDIDO' || c.botSuc)) {
    var sucs = S.datos.sucursales || [];
    if (c.botSuc) html += '<div class="aviso">Pedido BOTICAN que va a <b>' + esc(c.destinoSuc) + '</b> (el cliente pasa por él). En la hoja de BOTICAN queda <b>🏪 Gestor entregó a sucursal</b> con fecha, hora y tu foto.</div>';
    html += '<div class="bloque"><div class="cab-b"><span class="paso' + (c.sucursal ? ' ok' : '') + '">' + (n++) + '</span><label class="et" for="selSuc" style="flex:1">' + (c.botSuc ? '¿En qué sucursal lo dejaste?' : '¿Dónde lo entregaste?') + '</label>' + (c.botSuc ? '<span class="req">obligatorio</span>' : '<span class="opc">opcional</span>') + '</div>' +
      '<select class="campo" id="selSuc" onchange="S.cierre.sucursal=this.value;guardarBorrador()"><option value="">— Elige la sucursal —</option>' +
      sucs.map(function (x) { return '<option' + (x.nombre === c.sucursal ? ' selected' : '') + '>' + esc(x.nombre) + '</option>'; }).join('') +
      '<option' + (c.sucursal === 'Otro lugar' ? ' selected' : '') + '>Otro lugar</option></select>' +
      (c.botSuc ? '<label class="et" for="inRecibio">¿Quién lo recibió en la sucursal? <span class="opc">(opcional)</span></label><input class="campo" id="inRecibio" autocomplete="off" placeholder="Ej. Lalo, mostrador" value="' + esc(c.recibio) + '" oninput="S.cierre.recibio=this.value;guardarBorrador()">' : '') +
      '<label class="et" for="inComent">Nota <span class="opc">(opcional)</span></label><textarea class="campo" id="inComent" rows="2" placeholder="Ej. se lo dejé a Lalo en mostrador">' + esc(c.comentario) + '</textarea></div>';
  }
  html += '<div class="bloque"><div class="cab-b"><span class="paso' + (c.foto ? ' ok' : '') + '">' + (n++) + '</span><b>' + (entrega ? (c.botSuc ? 'Foto de la entrega en sucursal' : c.tipo === 'PEDIDO' ? 'Foto de la fachada' : 'Foto de la entrega') : paq ? 'Foto de la guía o comprobante' : 'Foto de evidencia') + '</b>' +
    (pideFoto ? '<span class="req">obligatoria</span>' : '<span class="opc">opcional</span>') + '</div>' +
    (c.foto ? '<div class="previa"><img src=\"' + verFoto(c.foto) + '\" alt="Foto tomada"><button onclick="tomarFoto()">Repetir</button></div>'
            : '<button class="zona-foto" onclick="tomarFoto()">' + IC.cam + '<b>Tomar foto</b><small>' + (entrega ? (c.tipo === 'PEDIDO' && !c.botSuc ? 'Que se vea el número de la casa o el negocio' : 'Dónde y a quién lo entregaste') : 'Dónde y qué pasó') + '</small></button>') + '</div>';
  if (entrega && c.tipo === 'PEDIDO' && !c.botSuc) {
    html += '<div class="bloque"><div class="cab-b"><span class="paso' + (c.recibio ? ' ok' : '') + '">' + (n++) + '</span><label class="et" for="inRecibio" style="flex:1">¿Quién recibió?</label>' +
      (recObl ? '<span class="req">obligatorio</span>' : '<span class="opc">opcional</span>') + '</div>' +
      '<input class="campo" id="inRecibio" autocomplete="off" placeholder="Nombre de quien recibió" value="' + esc(c.recibio) + '" oninput="S.cierre.recibio=this.value;guardarBorrador()"></div>' +
      '<div class="bloque"><div class="cab-b"><span class="paso">' + (n++) + '</span><b>Firma' + (firmaObl ? '' : ' del cliente') + '</b>' + (firmaObl ? '<span class="req">obligatoria</span>' : '<span class="opc">opcional</span>') +
      '<button class="b rojo" style="height:34px;border:0" onclick="limpiarFirma()">Borrar</button></div><canvas id="firmaCanvas"></canvas>' +
      (firmaObl ? '<p class="opc" style="color:var(--rojo)">Lleva efectivo o documentos: nombre y firma son obligatorios.</p>' : '') + '</div>';
  }
  html += '<p class="nota">Se guarda en tu celular a cada paso. Si se cierra la app, sigues donde te quedaste.</p></div>' +
    '<div class="pie"><button class="btn ' + (entrega ? 'verde' : paq ? '' : c.resultado === 'CANCELADO' ? 'rojo' : 'ambar') + '" onclick="enviarCierre()">' +
    (entrega ? 'Finalizar entrega' : paq ? 'Registrar entrega a paquetería' : c.resultado === 'CANCELADO' ? 'Registrar cancelación' : c.resultado === 'RETORNO' ? 'Registrar retorno' : 'Registrar') + '</button></div>';
  pintar(html);
  if (entrega && c.tipo === 'PEDIDO' && !c.botSuc) prepararFirma();
  guardarBorrador();
}
function preservar() {
  var c = S.cierre; if (!c) return;
  if ($('inComent')) c.comentario = $('inComent').value;
  if ($('inRecibio')) c.recibio = $('inRecibio').value;
  if ($('selSuc')) c.sucursal = $('selSuc').value;
  if ($('selArea')) c.areaImss = $('selArea').value;
  if ($('inMatricula')) c.matricula = $('inMatricula').value;
  if ($('inMonto')) c.monto = $('inMonto').value.trim();
  var f = leerFirma(); if (f) c.firma = f;
}
function tipoNoEntrega(t) { preservar(); S.cierre.resultado = t; S.cierre.motivo = ''; pintarCierre(); }
function elegirMotivo(j) {
  preservar();
  var c = S.cierre, lista = S.datos.motivos[c.tipo === 'PEDIDO' ? c.resultado : 'TRASPASO'] || [];
  c.motivo = lista[j] ? lista[j].motivo : ''; pintarCierre();
}
function cancelarCierre() {
  var c = S.cierre; S.cierre = null; DB.del('borrador');
  if (c && c.comoNumero) return admGestor(c.comoNumero);
  if (S.volverParada) return vistaParada(S.volverParada);
  if (S.volverA === 'lleva') vistaLleva(); else vistaPedidos();
}

function enviarCierre() {
  preservar();
  var c = S.cierre, entrega = c.resultado === 'ENTREGADO';
  if (c.tipo === 'PEDIDO' && !entrega && c.resultado !== 'PAQUETERIA' && !c.motivo) return falla(errCod('CAP-05', 'Elige el motivo.'));
  if (reglaFoto(c) && !c.foto) return falla(errCod('CAP-04', 'Falta la foto.'));
  if (c.tipo === 'PEDIDO' && entrega && c.clase !== 'IMSS' && !c.botSuc && S.datos.reglas.exigirQuienRecibio && !String(c.recibio).trim()) return falla(errCod('CAP-08', 'Anota quién recibió.'));
  if (c.sos && !String(c.direccion || '').trim()) return falla(errCod('CAP-01', 'Escribe la dirección donde lo entregaste.'));
  if (c.botSuc && entrega && !c.sucursal) return falla(errCod('CAP-01', 'Elige en qué sucursal lo dejaste.'));
  var fac = esFac() && !c.comoNumero;
  if (fac) { var ef = revisarCierreFac(c); if (ef) return falla(ef); }
  cargando('Guardando…');
  obtenerGPS().then(function (g) {
    var datos = { idLocal: idLocal(), tipo: c.tipo, id: c.id, fila: c.fila, resultado: c.resultado, motivo: c.motivo, comentario: c.comentario,
                  recibio: c.recibio, foto: c.foto, firma: c.firma, sucursal: c.sucursal || '', lat: g.lat, lng: g.lng, horaCelular: horaTxt() };
    if (fac) { datos.clase = c.clase || ''; datos.areaImss = c.areaImss || ''; datos.matricula = c.matricula || ''; datos.monto = c.monto || ''; datos.esperado = c.esperado || 0; }
    if (c.comoNumero) datos.comoNumero = c.comoNumero;
    if (c.sos) { datos.sos = true; datos.cliente = c.cliente; datos.direccion = c.direccion; }
    var etiqueta = c.id + ' · ' + ({ ENTREGADO: 'Entregado', RETORNO: 'Retorno', CANCELADO: 'Cancelado', PAQUETERIA: 'Paquetería', NO_ENTREGADO: 'No entregado' })[c.resultado];
    if (c.comoNumero) {
      return srv('cerrar', datos).then(function () { quitarCargando(); sonido(entrega ? 'entregado' : 'noEntregado'); S.cierre = null; DB.del('borrador'); toast(etiqueta + ' · a nombre de ' + c.comoNombre, 'ok'); admGestor(c.comoNumero); });
    }
    return encolar('cerrar', datos, etiqueta).then(function () {
      // fuera de la lista al instante, aunque no haya señal
      S.datos.pedidos = S.datos.pedidos.filter(function (p) { return clave(p.id) !== clave(c.id); });
      S.datos.lleva = S.datos.lleva.filter(function (p) { return clave(p.codigo) !== clave(c.id); });
      if (entrega) S.datos.hoy.entregados++; else if (c.resultado !== 'PAQUETERIA') S.datos.hoy.noEntregados++;
      DB.set('inicio', S.datos); DB.del('borrador');
      quitarCargando(); sonido(entrega ? 'entregado' : c.resultado === 'CANCELADO' ? 'cancelado' : 'noEntregado');
      var hecho = c; S.cierre = null;
      var parada = S.volverParada && armarParadas().porK[S.volverParada];
      if (entrega && c.tipo === 'PEDIDO' && !fac) vistaListo(hecho);
      else {
        var volver = parada && (parada.items.length || parada.recoger.length) ? "vistaParada('" + esc(S.volverParada) + "')" : 'vistaInicio()';
        if (!parada && !S.volverParada && !fac) volver = c.tipo === 'PEDIDO' ? 'vistaPedidos()' : 'vistaLleva()';
        waDespuesDeCierre(hecho, volver);   // todos: entrega, retorno, cancelado o no entregué → opción de WhatsApp
      }
      subirCola();
    });
  }).catch(function (e) { quitarCargando(); falla(e); });
}

function vistaListo(c) {
  S.vista = 'listo';
  var tpl = (S.datos.whatsapp && S.datos.whatsapp.ENTREGADO) || 'Entrega realizada\n{id} · {cliente}\nRecibió: {recibio}\nGestor: {gestor}\n{fecha} {hora}';
  var ahora = new Date();
  var msg = tpl.replace(/\{(\w+)\}/g, function (_, k) {
    return ({ id: c.id, cliente: c.cliente, direccion: c.direccion, recibio: c.recibio || '—', gestor: S.datos.gestor.nombre, vehiculo: S.datos.vehiculo,
              fecha: ahora.toLocaleDateString('es-MX'), hora: ahora.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) })[k] || '';
  });
  S.wa = { msg: msg, foto: c.foto, id: c.id };
  pintar('<div class="listo"><div class="verde-top"><span class="palomita">' + IC.palomita + '</span><b>Entrega registrada</b><span><span class="mono">' + esc(c.id) + '</span> · ya salió de tus pendientes</span></div>' +
    '<div class="cuerpo"><b>¿Avisar por WhatsApp?</b><p class="nota" style="text-align:left;margin:0">Tú eliges a quién se lo mandas: al cliente, al vendedor o al grupo.</p>' +
    '<div class="wa-burbuja"><div>' + (c.foto ? '<img src=\"' + verFoto(c.foto) + '\" alt="">' : '') + '<pre>' + esc(msg) + '</pre></div></div>' +
    (c.foto ? '<label class="check"><input type="checkbox" id="waFoto" checked> Incluir la foto de la fachada</label>' : '') + '</div>' +
    '<div class="pie"><button class="btn wa" onclick="mandarWA()">Enviar por WhatsApp</button><button class="btn linea" onclick="vistaPedidos()">Ahora no · siguiente pedido</button></div></div>');
}
function mandarWA() {
  var w = S.wa, conFoto = w.foto && $('waFoto') && $('waFoto').checked;
  if (conFoto && navigator.canShare) {
    fetch(w.foto).then(function (r) { return r.blob(); }).then(function (b) {
      var f = new File([b], w.id.replace(/[^\w-]/g, '') + '.jpg', { type: 'image/jpeg' });
      if (!navigator.canShare({ files: [f] })) throw new Error('no');
      return navigator.share({ files: [f], text: w.msg });
    }).catch(function (e) { if (!e || e.name !== 'AbortError') location.href = 'https://wa.me/?text=' + encodeURIComponent(w.msg); });
  } else location.href = 'https://wa.me/?text=' + encodeURIComponent(w.msg);
}

/* ---------- borrador: lo que se está capturando sobrevive si Android cierra la app ---------- */
/* 2.16.0 · RAPIDEZ: antes se guardaba el borrador (foto + firma) en CADA letra que se escribía, y cada vez se volvía a
   convertir la firma en imagen. Ahora se guarda 0.7 s después de la última letra, o al momento (ya=true) antes de
   abrir la cámara o si la app se va al fondo. Nada se pierde. */
var relojBorrador = null;
function guardarBorrador(ya) {
  clearTimeout(relojBorrador);
  var hazlo = function () { if (S.cierre) { preservar(); DB.set('borrador', { c: S.cierre, t: Date.now() }); } };
  if (ya === true) hazlo(); else relojBorrador = setTimeout(hazlo, 700);
}
function ofrecerBorrador() {
  if (!S.token) return;
  DB.get('borrador').then(function (b) {
    if (!b || !b.c || Date.now() - b.t > 72 * 3600000) return;   // 2.16.1: la captura a medias se guarda 3 días (antes 12 h)
    if (S.vista === 'cierre') return;
    var c = b.c, hecho = [c.foto ? 'foto' : '', c.firma ? 'firma' : '', c.recibio ? 'recibió: ' + c.recibio : '', c.motivo].filter(String);
    modal('<h2>Tienes una captura a medias</h2><p><b class="mono">' + esc(c.id) + '</b> · ' + esc(c.cliente) + '</p>' +
      '<div class="aviso">El celular cerró la app antes de terminar. Lo que llevabas quedó guardado' + (hecho.length ? ': <b>' + esc(hecho.join(' · ')) + '</b>' : '') + '.</div>' +
      '<button class="btn verde" onclick="cerrarModal();retomarBorrador()">Continuar</button><button class="btn linea" onclick="cerrarModal();DB.del(\'borrador\')">Descartar</button>');
  });
}
function retomarBorrador() { DB.get('borrador').then(function (b) { if (b) { S.cierre = b.c; pintarCierre(); } }); }

/* ==================== Fila del celular (nada se pierde) ==================== */
function encolar(accion, datos, etiqueta) {
  var it = { idLocal: datos.idLocal || idLocal(), accion: accion, datos: datos, etiqueta: etiqueta, creado: horaTxt(), intentos: 0 };
  S.cola.push(it);
  return DB.encolar(it).then(pintarEstado);
}
function subirCola() {
  if (S.subiendo || !S.cola.length || !S.token) return Promise.resolve();
  S.subiendo = true;
  var lista = S.cola.slice();
  function siguiente() {
    var it = lista.shift();
    if (!it) return Promise.resolve();
    return srv(it.accion, it.datos).then(function (d) {
      S.cola = S.cola.filter(function (x) { return x.idLocal !== it.idLocal; });
      DB.quitar(it.idLocal);
      if (it.accion === 'recolectar') avisarRecoleccionesSubidas(d);
      return siguiente();
    }, function (e) {
      if (e.red) { S.huboSinRed = true; throw e; }        // sin señal: se intenta luego, en orden
      it.error = '[' + e.codigo + '] ' + e.message; it.intentos++;
      DB.encolar(it);
      toast(it.etiqueta + ': ' + e.message + ' (' + e.codigo + ')', 'err');
      return siguiente();
    });
  }
  return siguiente().catch(function () {}).then(function () {
    S.subiendo = false; pintarEstado();
    if (S.huboSinRed && !S.cola.length) { S.huboSinRed = false; sonido('subido'); toast('Volvió la señal: ya se subió todo', 'ok'); }
  });
}
function verCola() {
  if (!S.cola.length) return toast('Todo está subido.', 'ok');
  modal('<h2>Por subir (' + S.cola.length + ')</h2><p>Se suben solos cuando hay señal. No borres los datos del navegador mientras haya algo aquí.</p>' +
    S.cola.map(function (c) { return '<div class="leido ' + (c.error ? 'mal' : 'esp') + '"><span class="ic">' + (c.error ? '!' : '…') + '</span><span class="tx"><b>' + esc(c.etiqueta) + '</b><span>' + esc(c.error || 'Guardado ' + c.creado) + '</span></span></div>'; }).join('') +
    '<button class="btn" onclick="cerrarModal();subirCola()">Subir ahora</button>');
}

/* ==================== Escáner ==================== */
/* 2.15.0 · Tres modos del escáner:
     recolectar = lo recojo (bip al leer · ding-ding cuando el servidor lo confirma) · se pueden leer varios seguidos
     entregar   = leo UNO y se abre su pantalla de entrega
     varios     = leo VARIOS de "Lo que llevo" y después los dejo todos juntos en un mismo lugar (una foto) */
function vistaEscaner(modo) {
  if (!enRuta()) return;   // 2.16.0 · Solo revisar
  desbloquearAudio();
  S.vista = 'escaner'; S.modoScan = modo || S.modoScan; pararEscaner();
  if (S.modoScan === 'recolectar') S.leidos = S.leidos || [];
  if (S.modoScan === 'varios') S.lote = S.lote || { sel: {}, orden: [], lugar: '', otro: '', foto: null, recibio: '', nota: '' };
  var m = S.modoScan, tit = { recolectar: 'Leídos', entregar: 'Lee el folio que vas a entregar', varios: 'Para dejar juntos' }[m],
      sub = { recolectar: 'Bip = leído · ding-ding = registrado', entregar: 'Se abre su pantalla de entrega', varios: 'Lee todo lo que dejas en el mismo lugar' }[m];
  pintar('<div class="escaner"><div class="top"><button class="volver" onclick="salirEscaner()" aria-label="Volver">' + IC.atras + '</button>' +
    '<div class="modo modo3"><button class="' + (m === 'recolectar' ? 'act' : '') + '" onclick="vistaEscaner(\'recolectar\')">Recolectar</button>' +
    '<button class="' + (m === 'entregar' ? 'act' : '') + '" onclick="vistaEscaner(\'entregar\')">Entregar</button>' +
    '<button class="' + (m === 'varios' ? 'act' : '') + '" onclick="vistaEscaner(\'varios\')">Dejar varios</button></div></div>' +
    '<div class="visor" id="visor"></div><div class="ctrl-cam" id="ctrlCam"></div>' +
    '<div class="leidos"><div class="titulo"><b id="titLeidos">' + tit + '</b><span>' + sub + '</span></div><div id="listaLeidos"></div>' +
    '<form class="teclear" onsubmit="teclear(event)"><input class="campo" id="inCodigo" placeholder="O teclea el folio" autocapitalize="characters" autocomplete="off"><button class="b" style="height:50px">OK</button></form>' +
    '<button class="b" onclick="codigoDeFoto()">No lo lee: tomar foto del código</button>' +
    (m === 'recolectar' ? '<button class="btn" onclick="salirEscaner()">Listo</button>' : '') +
    (m === 'varios' ? '<button class="btn verde" id="btnLote" onclick="pararEscaner();vistaEntregaLote()">Siguiente: dónde los dejas</button>' : '') + '</div></div>');
  pintarLeidos();
  S.escaner = abrirCamara('visor', 'ctrlCam', alLeer, function (m) { var v = $('visor'); if (v) v.innerHTML = '<div class="visor-err">' + esc(m) + '</div>'; });
}
function salirEscaner() {
  pararEscaner();
  if (S.porMandar && S.porMandar.codigos.length) { clearTimeout(S.porMandar.reloj); mandarLote(); }   // lo leído al último no se queda sin mandar
  var ok = (S.leidos || []).filter(function (l) { return l.estado === 'ok'; });
  S.leidos = [];
  if (S.modoScan === 'recolectar' && ok.length) return waRecoleccion(ok.slice().reverse(), 'vistaInicio()');   // lo recolectado: opción de mandarlo por WhatsApp
  vistaInicio();
}
function pararEscaner() { if (S.escaner) { S.escaner.parar(); S.escaner = null; } }
function teclear(ev) { ev.preventDefault(); var v = $('inCodigo').value.trim(); if (v) { $('inCodigo').value = ''; alLeer(v, true); } }

function alLeer(texto, tecleado) {
  var codigo = String(texto || '').trim().toUpperCase();
  if (!codigo) return;
  if (S.modoScan === 'entregar') return entregarLeido(codigo);
  if (S.modoScan === 'varios') return marcarParaLote(codigo);
  // Tecleado a mano: primero "¿Es este?" (evita el error de dedo). Escaneado: la etiqueta manda.
  if (tecleado && S.modoScan === 'recolectar' && typeof confirmarTecleado === 'function' && confirmarTecleado(codigo)) return;
  if (S.leidos.some(function (l) { return clave(l.codigo) === clave(codigo); }) || S.datos.lleva.some(function (l) { return clave(l.codigo) === clave(codigo); })) {
    sonido('escaneoMal'); return toast('Ya leíste ' + codigo);
  }
  var l = { codigo: codigo, estado: 'esp', texto: 'Leído · registrando…' };
  S.leidos.unshift(l); pintarLeidos();
  sonido('leido');            // 1er sonido: AL INSTANTE. Ya puedes leer el siguiente.
  ponerEnLote(codigo, l);     // se juntan y van al servidor en un solo envío
}
/* 2.15.0 · Envío en lote ("batch"): los códigos leídos en el mismo momento se mandan JUNTOS en una sola consulta
   (el servidor ya acepta varios: hasta 60). Antes iba una consulta por código y, con el servidor lento, se hacía fila. */
var LOTE_ESPERA_MS = 700;
function ponerEnLote(codigo, item) {
  S.porMandar = S.porMandar || { codigos: [], items: [], reloj: null };
  S.porMandar.codigos.push(codigo); S.porMandar.items.push(item);
  clearTimeout(S.porMandar.reloj);
  S.porMandar.reloj = setTimeout(mandarLote, LOTE_ESPERA_MS);
}
function mandarLote() {
  var p = S.porMandar; if (!p || !p.codigos.length) return;
  if (S.mandandoLote) { p.reloj = setTimeout(mandarLote, 400); return; }   // espera a que conteste el envío anterior
  S.porMandar = null; S.mandandoLote = true;
  mandarRecoleccion(p.codigos, p.items, function () { S.mandandoLote = false; });
}
function mandarRecoleccion(codigos, items, alTerminar) {
  var fin = function () { if (alTerminar) alTerminar(); };
  srv('recolectar', { codigos: codigos }).then(function (d) { fin(); aplicarResultados(d.resultados, items); actualizar(); })
    .catch(function (e) {
      fin();
      if (!e.red) { items.forEach(function (l) { l.estado = 'mal'; l.texto = e.message; }); return pintarLeidos(); }
      // Sin señal no se puede revisar si ya lo recolectó alguien: se registra y el servidor avisa a Administración si era repetido.
      var forz = codigos.map(function (c) { return Object.assign(typeof c === 'object' ? c : { codigo: c }, { forzar: true, sinSenal: true }); });
      encolar('recolectar', { codigos: forz }, 'Recolección ' + forz.map(function (c) { return c.codigo; }).join(', '));
      items.forEach(function (l) { l.estado = 'esp'; l.texto = 'Sin señal · se registra solo al tener señal'; });
      pintarLeidos();
    });
}
function aplicarResultados(res, items) {
  var buenos = 0;
  res.forEach(function (r, i) {
    var l = items[i] || {};
    l.codigo = r.codigo;
    if (r.apartadoPor) { l.estado = 'mal'; l.texto = r.mensaje; l.aviso = r; sonido('escaneoMal'); avisoRecoleccion(l); return; }
    if (r.duplicado || r.noExiste) { l.estado = 'mal'; l.texto = r.mensaje; l.aviso = r; sonido('escaneoMal'); avisoRecoleccion(l); return; }
    if (r.ok) { buenos++; l.aviso = null; l.origen = r.origen; l.destino = r.destino + (r.direccion ? ' (' + r.direccion + ')' : ''); l.contenido = r.contenido; l.estado = 'ok'; l.texto = 'Registrado · va a ' + (r.destino || '—') + (r.direccion ? ' · ' + r.direccion : '') + (r.enPedidos ? ' · ya está en tus pedidos' : ''); }
    else if (r.pideDestino) { l.estado = 'esp'; l.texto = r.mensaje; l.pideDestino = true; }
    else { l.estado = 'mal'; l.texto = r.mensaje; if (!r.repetido) sonido('escaneoMal'); }
  });
  // 2do sonido: CONFIRMADO por el servidor. Un "ding-ding" por cada uno (máximo 3 seguidos para no encimarse).
  for (var k = 0; k < Math.min(buenos, 3); k++) setTimeout(function () { sonido('registrado'); }, k * 450);
  pintarLeidos();
}
function avisarRecoleccionesSubidas(d) { if (d && d.resultados) toast('Recolecciones registradas: ' + d.resultados.filter(function (r) { return r.ok; }).length, 'ok'); }
function pintarLeidos() {
  var c = $('listaLeidos'); if (!c) return;
  if (S.modoScan === 'varios') return pintarLoteEscaner();
  if (S.modoScan !== 'recolectar') { c.innerHTML = ''; return; }
  var tl = $('titLeidos'), L = S.leidos || [];
  if (tl) { var ok = L.filter(function (x) { return x.estado === 'ok'; }).length, esp = L.filter(function (x) { return x.estado === 'esp'; }).length;
    tl.textContent = 'Leídos ' + L.length + (L.length ? ' · ✓ ' + ok + (esp ? ' · registrando ' + esp : '') : ''); }
  c.innerHTML = (S.leidos || []).slice(0, 12).map(function (l, i) {
    return '<div class="leido ' + l.estado + '"><span class="ic">' + (l.estado === 'ok' ? '✓' : l.estado === 'mal' ? '!' : '…') + '</span><span class="tx"><b>' + esc(l.codigo) + '</b><span>' + esc(l.texto) + '</span></span>' +
      (l.pideDestino ? '<button class="b" onclick="pedirDestino(' + i + ')">Destino</button>' : '') +
      (l.estado === 'ok' ? '<button class="b wa-b" onclick="waLeido(' + i + ')">WhatsApp</button><button class="b rojo" onclick="confirmarQuitar(S.leidos[' + i + '].codigo)">Quitar</button>' : '') +
      (l.aviso ? '<button class="b" onclick="avisoRecoleccion(S.leidos[' + i + '])">Revisar</button>' : '') + '</div>';
  }).join('');
}
/* ---------- "Quitar": lo escaneó por error (sin empezar de nuevo) ---------- */
function confirmarQuitar(codigo) {
  modal('<h2>¿Quitar ' + esc(codigo) + '?</h2><p>Úsalo si lo escaneaste por error. Sale de tu lista y se deshace la recolección: en Traspasos y en BOTICAN se borra solo lo que puso la app. Los demás siguen igual.</p>' +
    '<p class="opc">Queda en el historial.</p><button class="btn rojo" onclick="hacerQuitar(\'' + esc(codigo).replace(/'/g, "\\'") + '\')">Sí, quitar ' + esc(codigo) + '</button><button class="btn linea" onclick="cerrarModal()">Cancelar</button>');
}
function hacerQuitar(codigo) {
  cerrarModal();
  var k = clave(codigo), local = function () {
    S.datos.lleva = S.datos.lleva.filter(function (l) { return clave(l.codigo) !== k; });
    S.leidos = (S.leidos || []).filter(function (l) { return clave(l.codigo) !== k; });
    DB.set('inicio', S.datos); toast(codigo + ' quitado de tu lista', 'ok');
    if (S.vista === 'lleva') vistaLleva(); else if (S.vista === 'escaner') pintarLeidos(); else if (S.vista === 'inicio') vistaInicio();
  };
  cargando('Quitando…');
  srv('quitarRecoleccion', { codigo: codigo }).then(function () { quitarCargando(); local(); actualizar(); }).catch(function (e) {
    quitarCargando();
    if (e.red) { encolar('quitarRecoleccion', { codigo: codigo }, 'Quitar ' + codigo); local(); } else falla(e);
  });
}
function pedirDestino(i) {
  var l = S.leidos[i];
  modal('<h2>' + esc(l.codigo) + '</h2><p>No está en el Sistema de Traspasos. Escribe a dónde va para registrarlo.</p>' +
    '<label class="et" for="inDestino">¿A dónde va?</label><input class="campo" id="inDestino" placeholder="Ej. Oficinas · Logística">' +
    '<label class="et" for="inCont">¿Qué es? <span class="opc">(opcional)</span></label><input class="campo" id="inCont">' +
    '<button class="btn" onclick="confirmarDestino(' + i + ')">Registrar</button>');
}
function confirmarDestino(i) {
  var l = S.leidos[i], dest = $('inDestino').value.trim();
  if (!dest) return toast('Escribe el destino.', 'err');
  var o = { codigo: l.codigo, destino: dest, contenido: $('inCont').value.trim() };
  cerrarModal(); l.pideDestino = false; l.texto = 'Registrando…'; pintarLeidos();
  mandarRecoleccion([o], [l]);
}
function entregarLeido(codigo) {
  var k = clave(codigo);
  var i = S.datos.lleva.findIndex(function (l) { return clave(l.codigo) === k; });
  if (i >= 0) { beep(); pararEscaner(); S.volverA = 'lleva'; return abrirCierre(S.datos.lleva[i].tipo === 'TRASPASO' ? 'TRASPASO' : 'RECOLECCION', i, 'ENTREGADO'); }
  var j = S.datos.pedidos.findIndex(function (p) { return clave(p.id) === k; });
  if (j >= 0) { beep(); pararEscaner(); S.volverA = 'pedidos'; return abrirCierre('PEDIDO', j, 'ENTREGADO'); }
  sonido('escaneoMal'); toast(codigo + ' no está en lo que llevas. Recolecta primero.', 'err');
}

/* ==================== 2.15.0 · Dejar varios en un mismo lugar ====================
   Usa la acción "cerrarVarios" que el servidor YA tiene (la usa Facturación desde la 0.4.0): no hay que cambiar el servidor.
   Cada uno queda como su propio cierre (mismo lugar, misma foto, misma hora), igual que si los entregaras uno por uno. */
function loteNuevo() { return { sel: {}, orden: [], lugar: '', otro: '', foto: null, recibio: '', nota: '' }; }
function marcarParaLote(codigo) {
  if (!enRuta()) return;   // 2.16.0 · Solo revisar
  S.lote = S.lote || loteNuevo();
  var k = clave(codigo), x = S.datos.lleva.filter(function (l) { return clave(l.codigo) === k; })[0];
  if (!x) { sonido('escaneoMal'); return toast(codigo + ' no está en lo que llevas. Recolecta primero.', 'err'); }
  if (S.lote.sel[x.codigo]) { sonido('escaneoMal'); return toast('Ya leíste ' + x.codigo); }
  sonido('leido');
  S.lote.sel[x.codigo] = true; S.lote.orden.unshift(x.codigo);
  if (!S.lote.lugar && x.destinoSucursal) S.lote.lugar = x.destinoSucursal;   // sugiere el destino del primero
  setTimeout(function () { sonido('registrado'); }, 160);   // aquí no hay que esperar al servidor: ya está en tu lista
  pintarLeidos();
}
function pintarLoteEscaner() {
  var c = $('listaLeidos'); if (!c) return;
  var L = S.lote || loteNuevo(), tl = $('titLeidos'), b = $('btnLote');
  // la lista sigue lo que está marcado (también lo que marcaste o quitaste en la pantalla de "Dejar varios")
  L.orden = L.orden.filter(function (c) { return L.sel[c]; });
  Object.keys(L.sel).forEach(function (c) { if (L.sel[c] && L.orden.indexOf(c) < 0) L.orden.push(c); });
  var n = L.orden.length;
  if (tl) tl.textContent = 'Para dejar juntos · ' + n;
  if (b) { b.disabled = !n; b.textContent = n ? 'Siguiente: dónde dejas los ' + n : 'Lee lo que vas a dejar'; }
  c.innerHTML = L.orden.slice(0, 12).map(function (cod) {
    var x = S.datos.lleva.filter(function (l) { return l.codigo === cod; })[0] || {};
    return '<div class="leido ok"><span class="ic">✓</span><span class="tx"><b>' + esc(cod) + '</b><span>' + esc((x.tipo === 'PEDIDO' ? 'Pedido' : 'Traspaso') + (x.destino ? ' · va a ' + x.destino : '')) + '</span></span>' +
      '<button class="b rojo" onclick="quitarDeLote(\'' + esc(cod).replace(/'/g, "\\'") + '\')">Quitar</button></div>';
  }).join('');
}
function quitarDeLote(cod) {
  if (!S.lote) return;
  delete S.lote.sel[cod]; S.lote.orden = S.lote.orden.filter(function (c) { return c !== cod; });
  if (S.vista === 'escaner') pintarLeidos(); else vistaEntregaLote();
}
function lotePres() {
  var L = S.lote; if (!L) return;
  if ($('selLugarLote')) L.lugar = $('selLugarLote').value;
  if ($('inOtroLote')) L.otro = $('inOtroLote').value;
  if ($('inRecLote')) L.recibio = $('inRecLote').value;
  if ($('inNotaLote')) L.nota = $('inNotaLote').value;
}
function loteMarcados() { var L = S.lote || {}; return S.datos.lleva.filter(function (l) { return L.sel && L.sel[l.codigo]; }); }
function loteFotoObligatoria(marc) { return marc.some(function (x) { return x.tipo === 'PEDIDO'; }); }   // un pedido BOTICAN que se deja en sucursal siempre lleva foto
function vistaEntregaLote() {
  if (!enRuta()) return;   // 2.16.0 · Solo revisar
  gpsPrevio();   // 2.16.0
  S.lote = S.lote || loteNuevo();
  S.vista = 'lote'; pararEscaner();
  var L = S.lote, marc = loteMarcados(), fotoObl = loteFotoObligatoria(marc), sucs = S.datos.sucursales || [];
  var html = '<div class="barra"><button class="volver" onclick="lotePres();vistaLleva()" aria-label="Volver">' + IC.atras + '</button><div class="titulo"><b>Dejar varios en un mismo lugar</b>' +
    '<small>' + marc.length + ' marcado' + (marc.length === 1 ? '' : 's') + ' · un solo lugar y una sola foto</small></div></div><div class="cuerpo">';
  html += '<div class="bloque"><div class="cab-b"><span class="paso' + (marc.length ? ' ok' : '') + '">1</span><b>¿Qué dejas?</b><span class="opc">marca o quita</span></div>';
  S.datos.lleva.forEach(function (x, i) {
    html += '<label class="marca"><input type="checkbox" ' + (L.sel[x.codigo] ? 'checked' : '') + ' onchange="lotePres();S.lote.sel[S.datos.lleva[' + i + '].codigo]=this.checked;vistaEntregaLote()">' +
      '<span class="tx"><b class="mono">' + esc(x.codigo) + ' · ' + (x.tipo === 'PEDIDO' ? 'PEDIDO' : 'TRASPASO') + '</b><span>' + esc((x.destino ? 'Va a ' + x.destino : '') + (x.contenido ? ' · ' + x.contenido : '')) + '</span></span></label>';
  });
  html += '<button class="b" style="width:100%" onclick="lotePres();vistaEscaner(\'varios\')">Escanear para marcar</button></div>';
  var lugarOk = L.lugar && (L.lugar !== 'Otro lugar' || String(L.otro).trim());
  html += '<div class="bloque"><div class="cab-b"><span class="paso' + (lugarOk ? ' ok' : '') + '">2</span><label class="et" for="selLugarLote" style="flex:1">¿Dónde los dejas?</label><span class="req">obligatorio</span></div>' +
    '<select class="campo" id="selLugarLote" onchange="lotePres();vistaEntregaLote()"><option value="">— Elige la sucursal o lugar —</option>' +
    sucs.map(function (x) { return '<option' + (x.nombre === L.lugar ? ' selected' : '') + '>' + esc(x.nombre) + '</option>'; }).join('') +
    '<option' + (L.lugar === 'Otro lugar' ? ' selected' : '') + '>Otro lugar</option></select>' +
    (L.lugar === 'Otro lugar' ? '<input class="campo" id="inOtroLote" placeholder="Escribe el lugar (ej. Oficinas · Logística)" value="' + esc(L.otro) + '" oninput="S.lote.otro=this.value">' : '');
  var distintos = marc.filter(function (x) { return x.destinoSucursal && L.lugar && L.lugar !== 'Otro lugar' && x.destinoSucursal !== L.lugar; });
  if (distintos.length) html += '<div class="aviso warn">' + distintos.length + ' de los marcados iba' + (distintos.length > 1 ? 'n' : '') + ' a otro lugar (' + esc(distintos.map(function (x) { return x.codigo + ' → ' + x.destinoSucursal; }).join(', ')) + '). Si es correcto, sigue; si no, quítalo de la lista.</div>';
  html += '</div>';
  html += '<div class="bloque"><div class="cab-b"><span class="paso' + (L.foto ? ' ok' : '') + '">3</span><b>Foto de la entrega</b>' + (fotoObl ? '<span class="req">obligatoria</span>' : '<span class="opc">opcional</span>') + '</div>' +
    (L.foto ? '<div class="previa"><img src=\"' + verFoto(L.foto) + '\" alt="Foto tomada"><button onclick="lotePres();tomarFoto()">Repetir</button></div>'
            : '<button class="zona-foto" onclick="lotePres();tomarFoto()">' + IC.cam + '<b>Tomar foto</b><small>Una foto para ' + (marc.length === 1 ? 'el marcado' : 'los ' + marc.length) + ': que se vean los paquetes</small></button>') +
    '<label class="et" for="inRecLote">¿Quién recibió? <span class="opc">(opcional)</span></label><input class="campo" id="inRecLote" autocomplete="off" value="' + esc(L.recibio) + '" oninput="S.lote.recibio=this.value">' +
    '<label class="et" for="inNotaLote">Nota <span class="opc">(opcional)</span></label><input class="campo" id="inNotaLote" autocomplete="off" value="' + esc(L.nota) + '" oninput="S.lote.nota=this.value"></div>';
  html += '<p class="nota">Revisa todo antes de guardar: aquí puedes cambiar cualquier dato. Cada uno queda registrado por separado, con este lugar y esta foto.</p></div>' +
    '<div class="pie"><button class="btn verde" ' + (marc.length ? '' : 'disabled') + ' onclick="guardarLote()">' + (marc.length ? 'Guardar · dejé ' + (marc.length === 1 ? 'el marcado' : 'los ' + marc.length) : 'Marca lo que dejas') + '</button></div>';
  pintar(html);
}
function guardarLote() {
  lotePres();
  var L = S.lote, marc = loteMarcados();
  if (!marc.length) return;
  var lugar = L.lugar === 'Otro lugar' ? String(L.otro || '').trim() : L.lugar;
  if (!lugar) return falla(errCod('CAP-01', 'Elige dónde los dejas.'));
  if (loteFotoObligatoria(marc) && !L.foto) return falla(errCod('CAP-04', 'Falta la foto (llevas un pedido).'));
  cargando('Guardando…');
  obtenerGPS().then(function (g) {
    var items = marc.map(function (x) { return { idLocal: idLocal(), tipo: x.tipo === 'TRASPASO' ? 'TRASPASO' : 'RECOLECCION', id: x.codigo, fila: '', clase: x.clase || '' }; });
    var datos = { idLocal: idLocal(), items: items, resultado: 'ENTREGADO', foto: L.foto, sucursal: lugar, recibio: L.recibio, comentario: L.nota,
                  lat: g.lat, lng: g.lng, horaCelular: horaTxt() };
    var etiqueta = lugar + ' · ' + items.length + ' entregado' + (items.length > 1 ? 's' : '');
    return encolar('cerrarVarios', datos, etiqueta).then(function () {
      var ids = {}; items.forEach(function (x) { ids[clave(x.id)] = true; });
      S.datos.lleva = S.datos.lleva.filter(function (x) { return !ids[clave(x.codigo)]; });
      S.datos.hoy.entregados += items.length; DB.set('inicio', S.datos);
      quitarCargando(); sonido('entregado');
      var foto = L.foto, lista = marc.map(function (x) { return x.codigo + (x.contenido ? ' · ' + x.contenido : ''); });
      S.lote = null;
      vistaWA({ titulo: 'Dejaste ' + items.length + ' en ' + lugar, sub: 'Ya salieron de "Lo que llevo"', foto: foto, id: lugar, volver: 'vistaLleva()',
                msg: msgEntrega({ id: lugar, detalle: '\n• ' + lista.join('\n• '), donde: lugar, recibio: L.recibio, nota: L.nota }) });
      subirCola();
    });
  }).catch(function (e) { quitarCargando(); falla(e); });
}

/* ---------- lector de códigos (motor del celular o zxing-cpp) ---------- */
var LECTOR_FORMATOS = ['code_128', 'code_39', 'code_93', 'ean_13', 'ean_8', 'itf', 'codabar', 'upc_a', 'upc_e', 'qr_code'];
var _detector = null;
function obtenerDetector() {
  if (_detector) return Promise.resolve(_detector);
  var nativo = Promise.resolve(null);
  if (window.BarcodeDetector && window.BarcodeDetector.getSupportedFormats) {
    nativo = window.BarcodeDetector.getSupportedFormats().then(function (sop) {
      var f = LECTOR_FORMATOS.filter(function (x) { return sop.indexOf(x) >= 0; });
      return f.indexOf('code_128') >= 0 ? new window.BarcodeDetector({ formats: f }) : null;
    }).catch(function () { return null; });
  }
  return nativo.then(function (det) {
    if (det) { _detector = det; return det; }
    var api = window.BarcodeDetectionAPI;
    if (!api) throw new Error('El lector no cargó. Conéctate una vez para descargarlo.');
    api.prepareZXingModule({ overrides: { locateFile: function (ruta, prefijo) { return /\.wasm$/.test(ruta) ? '../lib/' + ruta : prefijo + ruta; } } });
    _detector = new api.BarcodeDetector({ formats: LECTOR_FORMATOS });
    return _detector;
  });
}
function codigoDelCentro(cods, w, h) {
  if (!cods || !cods.length) return null;
  var cx = w / 2, cy = h / 2, mejor = null, dist = Infinity;
  cods.forEach(function (c) {
    var b = c.boundingBox || { x: 0, y: 0, width: 0, height: 0 };
    var dx = Math.max(b.x - cx, 0, cx - (b.x + b.width)), dy = Math.max(b.y - cy, 0, cy - (b.y + b.height)), d = dx * dx + dy * dy;
    if (d < dist) { dist = d; mejor = c; }
  });
  return mejor;
}
/* Un código borroso a veces se lee con un dígito mal: se pide leer lo mismo 2 veces seguidas (QR a la primera). */
function conConfirmacion(fn) {
  var ult = '', veces = 0, cuando = 0, ultAceptado = '', cuandoAceptado = 0;
  return function (t, formato) {
    t = String(t || '').trim(); if (!t) return;
    var ahora = Date.now();
    if (t === ultAceptado && ahora - cuandoAceptado < 3000) return;      // sigue frente a la cámara: no lo cuenta otra vez
    if (t === ult && ahora - cuando < 1500) veces++; else { ult = t; veces = 1; }
    cuando = ahora;
    if (formato === 'qr_code' || veces >= 2) { ult = ''; veces = 0; ultAceptado = t; cuandoAceptado = ahora; fn(t); }
  };
}
function abrirCamara(idVisor, idCtrl, alLeerFn, alError) {
  var ctrl = { parado: false, stream: null };
  var visor = $(idVisor);
  visor.innerHTML = '<video playsinline muted autoplay></video><div class="visor-marco"></div><div class="visor-linea"></div><div class="visor-txt">Pon el código sobre la línea roja</div>';
  var video = visor.querySelector('video'), aceptar = conConfirmacion(alLeerFn);
  ctrl.parar = function () { ctrl.parado = true; if (ctrl.stream) ctrl.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); try { video.srcObject = null; } catch (e) {} };
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setTimeout(function () { alError('Este navegador no deja usar la cámara. Teclea el folio.'); }, 0); return ctrl; }
  obtenerDetector().then(function (det) {
    return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }).then(function (st) {
      if (ctrl.parado) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
      ctrl.stream = st; var track = st.getVideoTracks()[0];
      try { track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(function () {}); } catch (e) {}
      video.srcObject = st;
      return Promise.resolve(video.play()).catch(function () {}).then(function () { controlesCamara(track, idCtrl); leerCuadro(det); });
    });
  }).catch(function (e) {
    if (ctrl.parado) return;
    var m = String((e && (e.name || e.message)) || e);
    alError(/NotAllowed|Permission/i.test(m) ? 'Sin permiso para usar la cámara. Actívalo en los ajustes del navegador o teclea el folio. (CEL-03)' : 'No pude abrir la cámara (CEL-03). Teclea el folio o usa "tomar foto del código".');
  });
  var fase = 0, lienzo = null;
  function cuadro() {
    if (fase === 0) return video;
    var w = video.videoWidth, h = video.videoHeight;
    if (!lienzo) lienzo = document.createElement('canvas');
    if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
    var g = lienzo.getContext('2d'); g.save(); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2); g.rotate((fase === 1 ? 10 : -10) * Math.PI / 180); g.drawImage(video, -w / 2, -h / 2, w, h); g.restore();
    return lienzo;
  }
  function leerCuadro(det) {
    if (ctrl.parado) return;
    if (video.readyState < 2 || !video.videoWidth) { setTimeout(function () { leerCuadro(det); }, 80); return; }
    det.detect(cuadro()).then(function (cods) {
      if (ctrl.parado) return;
      var c = codigoDelCentro(cods, video.videoWidth, video.videoHeight);
      if (c) aceptar(c.rawValue, c.format); else fase = (fase + 1) % 3;
    }).catch(function () { fase = 0; }).then(function () { if (!ctrl.parado) setTimeout(function () { leerCuadro(det); }, 30); });
  }
  return ctrl;
}
function controlesCamara(track, id) {
  var c = $(id); if (!c || !track || !track.getCapabilities) return;
  var caps; try { caps = track.getCapabilities() || {}; } catch (e) { return; }
  var html = '', zoom = caps.zoom && caps.zoom.max > caps.zoom.min;
  if (zoom) html += '<label>Acercar<input type="range" id="zoomCam" min="' + caps.zoom.min + '" max="' + caps.zoom.max + '" step="' + (caps.zoom.step || 0.1) + '"></label>';
  if (caps.torch) html += '<button id="luzCam">Luz</button>';
  c.innerHTML = html;
  if (zoom) {
    var ini = Math.min(caps.zoom.max, Math.max(caps.zoom.min, 1.5)); $('zoomCam').value = ini;
    track.applyConstraints({ advanced: [{ zoom: ini }] }).catch(function () {});
    $('zoomCam').oninput = function () { track.applyConstraints({ advanced: [{ zoom: parseFloat(this.value) }] }).catch(function () {}); };
  }
  if (caps.torch) { var on = false; $('luzCam').onclick = function () { var b = this; track.applyConstraints({ advanced: [{ torch: !on }] }).then(function () { on = !on; b.textContent = on ? 'Apagar luz' : 'Luz'; }).catch(function () {}); }; }
}
function codigoDeFoto() {
  pararEscaner();
  elegirArchivo(function (f) {
    cargando('Buscando el código en la foto…');
    Promise.all([obtenerDetector(), reducirFoto(f, 2000)]).then(function (r) {
      return r[0].detect(r[1]).then(function (cods) { var c = codigoDelCentro(cods, r[1].width, r[1].height); if (!c) throw new Error('sin código'); return c.rawValue; });
    }).then(function (t) { quitarCargando(); vistaEscaner(S.modoScan); alLeer(t); })
      .catch(function () { quitarCargando(); vistaEscaner(S.modoScan); falla(errCod('CEL-08', 'No encontré el código en la foto. Que salga enfocado y llenando la foto.')); });
  });
}

/* ==================== Cámara para fotos (dentro de la app) ==================== */
/* La cámara normal del celular hacía que Android cerrara el navegador en celulares con poca memoria. */
var camFoto = null;
function tomarFoto() {
  preservar(); guardarBorrador(true); if (S.vista === 'libre') libPres();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return fotoDeArchivo();
  cerrarCamFoto();
  document.body.insertAdjacentHTML('beforeend', '<div class="cam-foto" id="camFoto"><video playsinline muted autoplay></video><div class="cam-aviso" id="camAviso">Abriendo cámara…</div>' +
    '<div class="cam-barra"><button class="cam-lado" onclick="cerrarCamFoto()">Cancelar</button><button class="cam-disparo" id="camDisparo" onclick="dispararFoto()" aria-label="Tomar foto" disabled></button>' +
    '<button class="cam-lado" id="camLuz" onclick="luzFoto()" style="visibility:hidden">Luz</button></div>' +
    '<button class="cam-alterna" onclick="cerrarCamFoto();fotoDeArchivo()">Usar la cámara del celular o la galería</button></div>');
  var cam = camFoto = { stream: null, track: null, luz: false }, video = $('camFoto').querySelector('video');
  navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } }).then(function (st) {
    if (camFoto !== cam) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
    cam.stream = st; cam.track = st.getVideoTracks()[0]; video.srcObject = st;
    return Promise.resolve(video.play()).catch(function () {}).then(function () {
      if (camFoto !== cam) return;
      $('camAviso').style.display = 'none'; $('camDisparo').disabled = false;
      var caps = cam.track.getCapabilities ? cam.track.getCapabilities() : {};
      if (caps && caps.torch) $('camLuz').style.visibility = 'visible';
    });
  }).catch(function (e) {
    if (camFoto !== cam) return;
    $('camAviso').innerHTML = (/NotAllowed|Permission/i.test(String(e && (e.name || e.message))) ? 'Sin permiso para usar la cámara (CEL-03).<br>Actívalo en los ajustes del navegador' : 'No pude abrir la cámara (CEL-03)') + ' o usa el botón de abajo.';
  });
}
function dispararFoto() {
  var cf = $('camFoto'); if (!cf || !camFoto) return;
  var v = cf.querySelector('video'), w = v.videoWidth, h = v.videoHeight; if (!w || !h) return;
  var k = Math.min(1, 1280 / Math.max(w, h)), cv = document.createElement('canvas');
  cv.width = Math.round(w * k); cv.height = Math.round(h * k); cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
  var foto = cv.toDataURL('image/jpeg', 0.72); cv.width = cv.height = 0;
  cerrarCamFoto(); ponerFoto(foto);
}
function luzFoto() { if (!camFoto || !camFoto.track) return; var p = !camFoto.luz; camFoto.track.applyConstraints({ advanced: [{ torch: p }] }).then(function () { camFoto.luz = p; $('camLuz').textContent = p ? 'Apagar' : 'Luz'; }).catch(function () {}); }
function cerrarCamFoto() { if (camFoto && camFoto.stream) camFoto.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); camFoto = null; var c = $('camFoto'); if (c) c.remove(); }
function ponerFoto(f) {
  if (!S.cierre && S.vista === 'listo' && S.waOpts) { S.waOpts.foto = f; beep(); return vistaWA(S.waOpts); }
  if (!S.cierre && S.vista === 'libre' && S.libre) { S.libre.foto = f; beep(); return vistaLibre(); }
  if (!S.cierre && S.vista === 'tablero' && S.tablero) return ponerFotoTablero(f);
  if (!S.cierre && S.vista === 'dejar' && S.dejar) { S.dejar.foto = f; beep(); return vistaDejar(); }
  if (!S.cierre && S.vista === 'vehiculo' && S.vehTab) { S.vehTab.foto = f; beep(); return vistaVehiculo(S.vehPrimera); }
  if (!S.cierre && S.vista === 'parada' && S.parada) { S.parada.foto = f; beep(); return vistaParada(S.parada.k); }
  if (!S.cierre && S.vista === 'lote' && S.lote) { S.lote.foto = f; beep(); return vistaEntregaLote(); }
  if (!S.cierre) return; S.cierre.foto = f; beep(); pintarCierre();
}
function fotoDeArchivo() {
  preservar(); guardarBorrador(true); if (S.vista === 'libre') libPres();
  elegirArchivo(function (f) {
    cargando('Procesando foto…');
    reducirFoto(f, 1280).then(function (cv) { var u = cv.toDataURL('image/jpeg', 0.72); cv.width = cv.height = 0; quitarCargando(); ponerFoto(u); })
      .catch(function () { quitarCargando(); falla(errCod('CEL-03', 'No pude leer la imagen.')); });
  });
}
function elegirArchivo(fn) { var i = $('inputCamara'); i.value = ''; i.onchange = function () { var f = i.files && i.files[0]; if (f) fn(f); }; i.click(); }
function reducirFoto(file, max) {
  return new Promise(function (res, rej) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () { var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h)), cv = document.createElement('canvas');
      cv.width = Math.round(w * k); cv.height = Math.round(h * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); res(cv); };
    img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('foto')); };
    img.src = url;
  });
}

/* ==================== Firma ==================== */
var firmaCtx = null, firmando = false, hayFirma = false, firmaCache = null, firmaSucia = false;
function prepararFirma() {
  var cv = $('firmaCanvas'); if (!cv) return;
  var r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);   // 2.16.0: máximo 2x (la firma pesa 2 veces menos y se ve igual)
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  firmaCtx = cv.getContext('2d'); firmaCtx.scale(dpr, dpr);
  firmaCtx.fillStyle = '#fff'; firmaCtx.fillRect(0, 0, r.width, r.height);
  firmaCtx.strokeStyle = '#111'; firmaCtx.lineWidth = 2.6; firmaCtx.lineCap = 'round'; firmaCtx.lineJoin = 'round';
  hayFirma = false; firmaCache = S.cierre && S.cierre.firma || null; firmaSucia = false;
  if (S.cierre && S.cierre.firma) { var im = new Image(); im.onload = function () { firmaCtx.drawImage(im, 0, 0, r.width, r.height); hayFirma = true; }; im.src = S.cierre.firma; }
  function xy(e) { var b = cv.getBoundingClientRect(), t = e.touches ? e.touches[0] : e; return { x: t.clientX - b.left, y: t.clientY - b.top }; }
  function ini(e) { e.preventDefault(); firmando = true; hayFirma = true; var p = xy(e); firmaCtx.beginPath(); firmaCtx.moveTo(p.x, p.y); }
  function mov(e) { if (!firmando) return; e.preventDefault(); var p = xy(e); firmaCtx.lineTo(p.x, p.y); firmaCtx.stroke(); firmaSucia = true; }
  function fin(e) { if (e) e.preventDefault(); if (firmando) { firmando = false; guardarBorrador(); } }
  cv.addEventListener('touchstart', ini, { passive: false }); cv.addEventListener('touchmove', mov, { passive: false }); cv.addEventListener('touchend', fin, { passive: false });
  cv.addEventListener('mousedown', ini); cv.addEventListener('mousemove', mov); cv.addEventListener('mouseup', fin); cv.addEventListener('mouseleave', fin);
}
function limpiarFirma() { var cv = $('firmaCanvas'); if (!cv || !firmaCtx) return; var r = cv.getBoundingClientRect(); firmaCtx.fillStyle = '#fff'; firmaCtx.fillRect(0, 0, r.width, r.height); hayFirma = false; firmaCache = null; firmaSucia = false; if (S.cierre) { S.cierre.firma = null; guardarBorrador(); } }
// 2.16.0: la firma se convierte en imagen solo si cambió desde la última vez (antes: en cada letra y en cada toque).
function leerFirma() {
  var cv = $('firmaCanvas'); if (!cv || !hayFirma) return null;
  if (firmaSucia || !firmaCache) { firmaCache = cv.toDataURL('image/png'); firmaSucia = false; }
  return firmaCache;
}

/* ==================== GPS ==================== */
/* 2.16.0 · RAPIDEZ: antes, al tocar "Finalizar entrega", la app esperaba hasta 6 s a que el GPS contestara.
   Ahora la ubicación se pide en cuanto se abre la pantalla de entrega (mientras tomas la foto) y al guardar
   se usa la que ya llegó. Si todavía no llega, se espera máximo 2 s. */
var GPS_VIGENTE_MS = 3 * 60000, GPS_ESPERA_MS = 2000;
function gpsPrevio() {
  if (!navigator.geolocation || S.gpsPidiendo) return;
  if (S.gps && Date.now() - S.gps.t < 60000) return;
  S.gpsPidiendo = true;
  try {
    navigator.geolocation.getCurrentPosition(function (p) { S.gpsPidiendo = false; S.gps = { lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6), t: Date.now() }; },
      function () { S.gpsPidiendo = false; }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  } catch (e) { S.gpsPidiendo = false; }
}
function obtenerGPS() {
  return new Promise(function (res) {
    var sirve = function () { return S.gps && Date.now() - S.gps.t < GPS_VIGENTE_MS ? { lat: S.gps.lat, lng: S.gps.lng } : null; };
    var ya = sirve(); if (ya) return res(ya);
    if (!navigator.geolocation) return res({ lat: '', lng: '' });
    gpsPrevio();
    var n = 0, i = setInterval(function () { var g = sirve(); n += 100; if (g || n >= GPS_ESPERA_MS) { clearInterval(i); res(g || { lat: '', lng: '' }); } }, 100);
  });
}

/* ==================== Manual y problemas ==================== */
function vistaManual() {
  S.vista = 'manual'; pararEscaner();
  var pinta = function (docs) {
    var html = '<div class="barra"><button class="volver" onclick="vistaInicio()" aria-label="Volver">' + IC.atras + '</button><div class="titulo"><b>Manual y documentos</b><small>Se abren aunque no haya señal</small></div></div><div class="cuerpo con-nav">';
    if (!docs) html += '<div class="vacio"><b>Cargando…</b></div>';
    else if (!docs.length) html += '<div class="vacio"><b>Sin documentos</b></div>';
    else docs.forEach(function (d) {
      html += d.tipo === 'enlace' ? '<a class="doc" href="' + esc(d.contenido) + '" target="_blank" rel="noopener" style="text-decoration:none;color:inherit"><div style="padding:14px;font-weight:700">' + esc(d.titulo) + ' <span class="tag r">PDF</span><div class="opc" style="font-weight:500">' + esc(d.categoria) + '</div></div></a>'
        : '<details class="doc"><summary><span class="tag a">' + esc(d.categoria.toUpperCase()) + '</span>' + esc(d.titulo) + '</summary><div class="cuerpo-doc">' + esc(d.contenido) + '</div></details>';
    });
    pintar(html + '</div>' + nav('manual'));
  };
  DB.get('docs').then(function (d) { if (S.vista === 'manual') pinta(d); });
  srv('documentos').then(function (r) { DB.set('docs', r.documentos); if (S.vista === 'manual') pinta(r.documentos); }).catch(function () {});
}
function reportar() {
  modal('<h2>Reportar un problema</h2><p>Llega a tu administradora con un número para darle seguimiento.</p>' +
    '<label class="et" for="inProbId">Pedido o folio <span class="opc">(opcional)</span></label><input class="campo" id="inProbId">' +
    '<label class="et" for="inProb">¿Qué pasó?</label><textarea class="campo" id="inProb" rows="3"></textarea>' +
    '<button class="btn" onclick="mandarReporte()">Enviar</button>');
}
function mandarReporte() {
  var det = $('inProb').value.trim(); if (!det) return toast('Escribe qué pasó.', 'err');
  var d = { codigo: 'CEL', id: $('inProbId').value.trim(), detalle: det + ' · App ' + VERSION_APP + ' · ' + navigator.userAgent.slice(0, 80) };
  cerrarModal();
  srv('problema', d).then(function (r) { toast('Reporte ' + r.numero + ' enviado', 'ok'); })
    .catch(function (e) { if (e.red) { encolar('problema', d, 'Reporte de problema'); toast('Se envía al tener señal'); } else falla(e); });
}

if (!window.__PRUEBA__) document.addEventListener('DOMContentLoaded', arrancar);
