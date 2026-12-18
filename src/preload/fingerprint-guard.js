// Sorgente del preambolo che il page-preload inietta nel main world prima degli script della pagina: oggi la guardia
// anti-fingerprint, una parte fra quelle che il preambolo porta in ogni finestra della stessa origine (#798; GPC sta in
// preload/gpc.js). Non legge mai il master secret: riceve solo il seed per sito (HMAC in main).

// La guardia: rumore legato alla posizione del pixel nell'immagine, stesso pixel stesso rumore da ogni porta.
// La parte che aggiunge a `parti` la monta nella finestra che riceve, sulle copie native di quella finestra.
function parteFingerprint(seed) {
  return `
  var SEED = ${seed >>> 0} >>> 0;

  // Dimensioni, pixel e canali si leggono coi getter nativi presi all'avvio: una proprietà riscritta dalla pagina
  // per un istante (larghezza 0, canali 0) farebbe saltare il rumore. I getter valgono anche sugli oggetti dei riquadri.
  function gget(P, n) { var d = P && gOPD(P, n); return d && d.get; }
  var idP = typeof ImageData === 'function' && ImageData.prototype;
  var idData = gget(idP, 'data'), idW = gget(idP, 'width'), idH = gget(idP, 'height'), idCS = gget(idP, 'colorSpace');
  var taLen = gget(getProto(Uint8Array.prototype), 'length'), pThen = Promise.prototype.then;
  var abP = typeof AudioBuffer === 'function' && AudioBuffer.prototype;
  var abCh = gget(abP, 'numberOfChannels'), abData = abP && abP.getChannelData;
  // Il rifiuto di un nativo chiamato da un sostituto porta i passi di Filo nella pila (#1883): si toglie prima dei
  // gestori della pagina, coi passi di chi ha chiamato presi durante la chiamata.
  function promessa(p, presi, prima) {
    try { return R(pThen, p, [prima, function (e) { throw pulisci(e, presi); }]); } catch (e) { return p; }
  }

  // Gli argomenti numerici si convertono una volta sola, prima del nativo: un valueOf che risponde diverso alla
  // seconda lettura darebbe alla guardia un'altra regione. Senza prototipo: nessun setter della pagina sugli indici.
  function numeri(args, quali) {
    var a = { __proto__: null, length: args.length };
    for (var i = 0; i < args.length; i++) a[i] = quali[i] ? +args[i] : args[i];
    return a;
  }

  function ph(x, y) {
    var h = (SEED ^ imul(x | 0, 374761393) ^ imul(y | 0, 668265263)) >>> 0;
    h = imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = imul(h ^ (h >>> 13), 3266489917) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  }
  function hv(h, v) {
    h = imul((h ^ imul(v | 0, 2654435761)) >>> 0 ^ (h >>> 16), 2246822519) >>> 0;
    h = imul(h ^ (h >>> 13), 3266489917) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  }

  // Il rumore dipende da seme, posizione e valore, ed è un punto fisso: i valori si raggruppano a coppie (scalate di
  // uno a seconda del seme) e ognuno va al rappresentante della sua coppia. Un colore noto non rivela il rumore degli
  // altri, e rileggere ciò che si è riscritto lo lascia com'è invece di annullarlo (#1280).
  function canale(v, h) {
    var o = h & 1, b = (v + o) >> 1, r = 2 * b - o + (hv(h, b) & 1);
    return r < 0 ? 0 : r > 255 ? 255 : r;
  }

  // ~10% dei pixel, al più 1 su R/G/B, mai alpha. (ox, oy) è la posizione nell'immagine della prima
  // riga del buffer, dy il verso delle righe (-1 per readPixels, che parte dal basso). Un pixel con
  // alpha 0 non si tocca: un canvas vero lo restituisce sempre nero, il rumore tradirebbe la guardia.
  function perturb(data, w, h, ox, oy, base, stride, dy) {
    if (!data || w <= 0 || h <= 0) return;
    base = base | 0; stride = stride || w * 4; dy = dy || 1;
    if (R(taLen, data, []) < base + (h - 1) * stride + w * 4) return;
    for (var row = 0; row < h; row++) {
      var py = oy + row * dy, i0 = base + row * stride;
      for (var col = 0; col < w; col++) {
        var i = i0 + col * 4;
        if (!data[i + 3]) continue;
        var r = ph(ox + col, py);
        if ((r % 100) < 10) {
          data[i]     = canale(data[i], hv(r, 1));
          data[i + 1] = canale(data[i + 1], hv(r, 2));
          data[i + 2] = canale(data[i + 2], hv(r, 3));
        }
      }
    }
  }

  // ---- Canvas (elemento e OffscreenCanvas) ----
  // Il contesto di un canvas si annota quando la pagina lo crea: chiederlo alla guardia con
  // getContext('2d') ne creerebbe uno, e il canvas non potrebbe più diventare WebGL. L'annotazione è
  // di tutte le finestre: un canvas della pagina si legge anche con le funzioni di un suo riquadro.
  var ctxOf = new WeakMap();
  // La copia si fa a fasce di circa un milione di pixel: un canvas enorme esce col rumore senza una lettura enorme.
  var FASCIA = 1048576;

  function track(proto) {
    var o = proto && proto.getContext;
    if (!o) return null;
    proto.getContext = mask(function getContext() {
      var ctx = R(o, this, arguments);
      if (ctx && !R(wmHas, ctxOf, [this])) R(wmSet, ctxOf, [this, ctx]);
      return ctx;
    }, o, 'getContext');
    return o;
  }

  function patchGet(proto) {
    var o = proto && proto.getImageData;
    if (!o) return null;
    var Q = [1, 1, 1, 1];
    proto.getImageData = mask(function getImageData(sx, sy, sw, sh) {
      var a = numeri(arguments, Q);
      var img = R(o, this, a);
      try {
        var x0 = (a[0] | 0) + ((a[2] | 0) < 0 ? (a[2] | 0) : 0);
        var y0 = (a[1] | 0) + ((a[3] | 0) < 0 ? (a[3] | 0) : 0);
        perturb(R(idData, img, []), R(idW, img, []), R(idH, img, []), x0, y0);
      } catch (e) {}
      return img;
    }, o, 'getImageData');
    return o;
  }

  function family(CanvasCtor, CtxCtor, make, tipo) {
    var cp = CanvasCtor && CanvasCtor.prototype, xp = CtxCtor && CtxCtor.prototype;
    if (!cp || !xp || !xp.getImageData) return null;
    var F = { __proto__: null, put: xp.putImageData, draw: xp.drawImage, make: make, getCtx: track(cp), get: patchGet(xp),
      w: gget(cp, 'width'), h: gget(cp, 'height'), tipo: tipo };
    return F.getCtx && F.w && F.h ? F : null;
  }
  // Le famiglie della finestra in cui gira la guardia: lei non cambia documento mentre la guardia vive.
  var casa = { __proto__: null };

  // Si esporta una copia rumorosa, mai il canvas della pagina: i suoi pixel non cambiano nemmeno per
  // un istante, e toBlob/convertToBlob, che finiscono dopo, non ripristinano sopra un disegno nuovo.
  // Senza contesto il canvas è vuoto, uguale per tutti: null, e si esporta com'è.
  function noisyCopy(src, F) {
    var ctx = R(wmGet, ctxOf, [src]);
    if (!ctx || !F) return null;
    var W = R(F.w, src, []) | 0, H = R(F.h, src, []) | 0;
    if (W <= 0 || H <= 0) return null;
    // Un contesto 2d si legge da sé; uno WebGL (o bitmaprenderer) si ricopia prima su un 2d.
    var da = ctx, cs;
    try { var uno = R(F.get, ctx, [0, 0, 1, 1]); cs = idCS ? R(idCS, uno, []) : undefined; }
    catch (e) { da = null; try { cs = ctx.drawingBufferColorSpace; } catch (e2) {} }
    var tmp = F.make(W, H);
    var t = R(F.getCtx, tmp, ['2d', { __proto__: null, colorSpace: cs || 'srgb', willReadFrequently: true }]);
    if (!da) { R(F.draw, t, [src, 0, 0]); da = t; }
    var righe = floor(FASCIA / W) || 1;
    for (var y = 0; y < H; y += righe) {
      var h = H - y < righe ? H - y : righe, img = R(F.get, da, [0, y, W, h]);
      perturb(R(idData, img, []), W, h, 0, y);
      R(F.put, t, [img, 0, y]);
    }
    return tmp;
  }
  // Una funzione presa da un riquadro poi passato a un'altra origine (o a un data:) non raggiunge più il suo documento:
  // la copia la fa la finestra della guardia, mai l'immagine pulita (#798.5).
  function copyOrNull(src, F) {
    try { var c = noisyCopy(src, F); if (c) return c; } catch (e) {}
    var G = F && casa[F.tipo];
    if (!G || G === F) return null;
    try { return noisyCopy(src, G); } catch (e) { return null; }
  }

  // La copia nasce nel documento della finestra a cui appartiene la funzione: il Blob che ne esce è suo. Col namespace
  // esplicito: in un documento XML o SVG createElement('canvas') non dà un canvas, e la copia fallirebbe in silenzio.
  function canvasHtml(w) {
    var oCreate = w.Document.prototype.createElementNS, CP = w.HTMLCanvasElement && w.HTMLCanvasElement.prototype;
    var dw = CP && gOPD(CP, 'width'), dh = CP && gOPD(CP, 'height');
    var F = dw && dh && family(w.HTMLCanvasElement, w.CanvasRenderingContext2D, function (W, H) {
      var c = R(oCreate, w.document, ['http://www.w3.org/1999/xhtml', 'canvas']);
      R(dw.set, c, [W]); R(dh.set, c, [H]); return c;
    }, 'h');
    var P = F && w.HTMLCanvasElement.prototype;
    if (P && P.toDataURL) {
      var oToData = P.toDataURL;
      P.toDataURL = mask(function toDataURL() {
        return R(oToData, copyOrNull(this, F) || this, arguments);
      }, oToData, 'toDataURL');
    }
    if (P && P.toBlob) {
      var oToBlob = P.toBlob;
      P.toBlob = mask(function toBlob(cb) {
        var tmp = typeof cb === 'function' ? copyOrNull(this, F) : null;
        return R(oToBlob, tmp || this, arguments);
      }, oToBlob, 'toBlob');
    }
    if (P && P.captureStream) {
      var oCattura = P.captureStream;
      P.captureStream = mask(function captureStream() {
        var s = R(oCattura, this, arguments);
        try { if (s) R(waAdd, flussiDaCanvas, [s]); } catch (e) {}
        return s;
      }, oCattura, 'captureStream');
    }
    return F;
  }

  function canvasOffscreen(w) {
    var OC = w.OffscreenCanvas;
    var F = family(OC, w.OffscreenCanvasRenderingContext2D, function (W, H) { return new OC(W, H); }, 'o');
    var P = F && OC.prototype;
    if (P && P.convertToBlob) {
      var oConvert = P.convertToBlob;
      P.convertToBlob = mask(function convertToBlob() {
        var presi = pulisci.scatta();
        return promessa(R(oConvert, copyOrNull(this, F) || this, arguments), presi);
      }, oConvert, 'convertToBlob');
    }
    return F;
  }

  // ---- Strade che fanno di un canvas dei pixel leggibili senza passare da qui (#798.3) ----
  // VideoFrame e createImageBitmap ricevono la copia rumorosa al posto del canvas: copyTo, o il disegno su un canvas
  // pulito, danno lo stesso rumore della lettura diretta (il rumore è un punto fisso, riletto non cambia). Un video che
  // mostra il flusso di un canvas si legge col rumore da un canvas; un VideoFrame preso da lui si rifà dalla copia.
  var flussiDaCanvas = new WeakSet();
  function copiaDi(src, Fh, Fo) {
    if (src === null || typeof src !== 'object') return null;
    var fam = [Fh, Fo];
    for (var i = 0; i < 2; i++) {
      var F = fam[i];
      if (!F) continue;
      try { R(F.w, src, []); } catch (e) { continue; }
      return copyOrNull(src, F);
    }
    return null;
  }
  function conSorgente(args, src) {
    var a = { __proto__: null, length: args.length };
    for (var i = 0; i < args.length; i++) a[i] = args[i];
    a[0] = src;
    return a;
  }
  // Il costruttore nativo mette «Failed to construct '…': » nel messaggio ma non nella prima riga della pila (#798.2):
  // la pila si rifà col messaggio senza premessa, poi il messaggio torna com'era.
  var sIndice = String.prototype.indexOf, sTaglia = String.prototype.slice;
  function pulisciCostruito(e, name) {
    var d = null, p = "Failed to construct '" + name + "': ";
    try {
      d = gOPD(e, 'message');
      if (d && R(proprio0, d, ['value']) && typeof d.value === 'string' && R(sIndice, d.value, [p]) === 0) {
        defP(e, 'message', { __proto__: null, value: R(sTaglia, d.value, [p.length]), writable: true, enumerable: false, configurable: true });
      } else d = null;
    } catch (x) { d = null; }
    pulisci(e);
    if (d) { try { defP(e, 'message', { __proto__: null, value: d.value, writable: d.writable, enumerable: d.enumerable, configurable: d.configurable }); } catch (x) {} }
    return e;
  }
  function costruttore(fn, orig, name) {
    var m = fn;
    try {
      m = ({ [name]: function () {
        try { return R(fn, this, [arguments, new.target]); } catch (e) { throw pulisciCostruito(e, name); }
      } })[name];
      defP(m, 'prototype', { __proto__: null, value: orig.prototype, writable: false, enumerable: false, configurable: false });
      defP(orig.prototype, 'constructor', { __proto__: null, value: m, writable: true, enumerable: false, configurable: true });
      travesti(m, orig);
      R(wmSet, masked, [m, 'function ' + name + '() { [native code] }']);
    } catch (e) {}
    return m;
  }
  function sostituisci(w, nome, nuovo) {
    var d = gOPD(w, nome);
    if (!d || !R(proprio0, d, ['value'])) return;
    defP(w, nome, { __proto__: null, value: nuovo, writable: d.writable, enumerable: d.enumerable, configurable: d.configurable });
  }
  function fotogrammi(w, Fh, Fo) {
    var VF = w.VideoFrame, VE = w.HTMLVideoElement && w.HTMLVideoElement.prototype;
    var srcObj = VE && gget(getProto(VE), 'srcObject') || gget(VE, 'srcObject');
    var vw = gget(VE, 'videoWidth'), vh = gget(VE, 'videoHeight');
    if (typeof VF === 'function' && VF.prototype) {
      var VP = VF.prototype, vfClose = VP.close, vfTs = gget(VP, 'timestamp'), vfDur = gget(VP, 'duration');
      var vfFmt = gget(VP, 'format');
      // Il fotogramma del video si fa prima col nativo (le opzioni della pagina si leggono una volta), poi si rifà
      // dalla sua copia col rumore.
      sostituisci(w, 'VideoFrame', costruttore(function (args, nt) {
        if (!nt) return R(VF, this, args);
        var src = args[0], c = copiaDi(src, Fh, Fo);
        if (c) return nuovo0(VF, conSorgente(args, c), nt);
        var vf = nuovo0(VF, args, nt);
        var stream = null;
        try { if (srcObj && vw && Fh) stream = R(srcObj, src, []); } catch (e) { stream = null; }
        if (!stream || !R(waHas, flussiDaCanvas, [stream])) return vf;
        try {
          var W = R(vw, src, []) | 0, H = R(vh, src, []) | 0;
          var tmp = Fh.make(W, H), t = R(Fh.getCtx, tmp, ['2d', { __proto__: null, willReadFrequently: true }]);
          R(Fh.draw, t, [vf, 0, 0]);
          var img = R(Fh.get, t, [0, 0, W, H]);
          perturb(R(idData, img, []), W, H, 0, 0);
          R(Fh.put, t, [img, 0, 0]);
          var init = { __proto__: null, timestamp: R(vfTs, vf, []) };
          var dur = R(vfDur, vf, []);
          if (dur !== null) init.duration = dur;
          var f = '' + R(vfFmt, vf, []);
          if (f[f.length - 1] === 'X') init.alpha = 'discard';
          var nuovoVf = nuovo0(VF, [tmp, init], nt);
          R(vfClose, vf, []);
          return nuovoVf;
        } catch (e) { return vf; }
      }, VF, 'VideoFrame'));
    }
    var cib = gOPD(w, 'createImageBitmap');
    if (cib && R(proprio0, cib, ['value']) && typeof cib.value === 'function') {
      var oCib = cib.value;
      sostituisci(w, 'createImageBitmap', mask(function createImageBitmap(src) {
        var c = arguments.length ? copiaDi(src, Fh, Fo) : null, presi = pulisci.scatta();
        return promessa(R(oCib, this, c ? conSorgente(arguments, c) : arguments), presi);
      }, oCib, 'createImageBitmap'));
    }
  }

  // ---- WebGL readPixels ----
  // Righe e posizioni come le vede toDataURL dello stesso canvas: le due letture devono coincidere.
  // Il buffer si riconosce dal tipo e non con instanceof: può venire da un'altra finestra.
  var tagTA = gOPD(getProto(Uint8Array.prototype), Symbol.toStringTag).get, isView = ArrayBuffer.isView, U8 = Uint8Array;
  function patchGL(proto, gl2) {
    if (!proto || !proto.readPixels) return;
    var oRead = proto.readPixels, oParam = proto.getParameter;
    var dbh = gOPD(proto, 'drawingBufferHeight');
    var dbhGet = dbh && dbh.get;
    var Q = [1, 1, 1, 1, 1, 1, 0, gl2 ? 1 : 0];
    var pbo = gl2 ? bufferiDiLettura(proto) : null;
    var nf = function readPixels(x, y, width, height, format, type, pixels, dstOffset) {
      var a = numeri(arguments, Q);
      var p = a[6], t = typeof p;
      // Senza un array è l'offset in un buffer della scheda grafica: si converte una volta sola, qui.
      if (pbo && (t === 'string' || t === 'boolean' || (t === 'object' && p !== null && !isView(p)))) a[6] = +p;
      if (pbo) pbo.prima(this, 0x88EB);
      R(oRead, this, a);
      try {
        x = a[0]; y = a[1]; format = a[4]; type = a[5]; pixels = a[6]; dstOffset = a[7];
        if (format !== 0x1908 || type !== 0x1401) return;
        var w = a[2] | 0, h = a[3] | 0;
        var align = (R(oParam, this, [0x0D05]) | 0) || 4;
        var rowLen = 0, skipR = 0, skipP = 0;
        if (gl2) {
          rowLen = R(oParam, this, [0x0D02]) | 0;
          skipR = R(oParam, this, [0x0D03]) | 0;
          skipP = R(oParam, this, [0x0D04]) | 0;
        }
        var stride = ceil((rowLen > 0 ? rowLen : w) * 4 / align) * align;
        var H = dbhGet ? (R(dbhGet, this, []) | 0) : 0;
        if (pbo && typeof pixels === 'number') {
          pbo.dopo(this, pixels, w, h, x | 0, H - 1 - (y | 0), stride, skipR * stride + skipP * 4, rowLen, skipP);
          return;
        }
        var tipo = R(tagTA, pixels, []);
        if (tipo !== 'Uint8Array' && tipo !== 'Uint8ClampedArray') return;
        var base = (gl2 ? (dstOffset | 0) : 0) + skipR * stride + skipP * 4;
        perturb(pixels, w, h, x | 0, H - 1 - (y | 0), base, stride, -1);
      } catch (e) {}
    };
    proto.readPixels = mask(nf, oRead, 'readPixels');
  }

  // ---- WebGL2: readPixels verso un buffer della scheda grafica (PIXEL_PACK_BUFFER) ----
  // I pixel restano nel buffer finché qualcuno non lo tocca: prima di ogni lettura, copia o scrittura di quel buffer il
  // rumore ci entra, con le posizioni della lettura diretta (#798.5). Prima no: rileggerli subito fermerebbe la scheda.
  var sospesi = new WeakMap(), nSospesi = 0;
  var LEGAME = { __proto__: null, 34962: 0x8894, 34963: 0x8895, 35051: 0x88ED, 35052: 0x88EF, 36662: 0x8F36,
    36663: 0x8F37, 35982: 0x8C8F, 35345: 0x8A28 };
  function bufferiDiLettura(proto) {
    var oParam = proto.getParameter, oGetSub = proto.getBufferSubData, oSub = proto.bufferSubData;
    var oBufP = proto.getBufferParameter, oStato = proto.checkFramebufferStatus, oAtt = proto.getFramebufferAttachmentParameter;
    if (!oGetSub || !oSub || !oBufP || !oStato || !oAtt) return null;
    function legato(gl, target) { var b = LEGAME[target]; return b ? R(oParam, gl, [b]) : null; }
    function concretizza(gl, target, buf) {
      var l = buf && R(wmGet, sospesi, [buf]);
      if (!l) return;
      R(wmDel, sospesi, [buf]); nSospesi--;
      for (var i = 0; i < l.n; i++) {
        var r = l[i], riga = r.w * 4, n = (r.h - 1) * r.stride + riga, tmp = new U8(n);
        R(oGetSub, gl, [target, r.base, tmp]);
        perturb(tmp, r.w, r.h, r.x, r.y, 0, r.stride, -1);
        if (r.stride === riga) R(oSub, gl, [target, r.base, tmp]);
        else for (var k = 0; k < r.h; k++) R(oSub, gl, [target, r.base + k * r.stride, tmp, k * r.stride, riga]);
      }
    }
    // Solo quando la lettura nativa è riuscita di sicuro: un buffer che non ha ricevuto pixel tiene i dati della pagina.
    function riuscita(gl, w, h, off, fine, rowLen, skipP) {
      if (w <= 0 || h <= 0 || off < 0 || off !== floor(off) || (rowLen > 0 && skipP + w > rowLen)) return false;
      if (fine > R(oBufP, gl, [0x88EB, 0x8764])) return false;
      if (R(oStato, gl, [0x8CA8]) !== 0x8CD5) return false;
      var att = R(oParam, gl, [0x0C02]);
      if (!att || !R(oAtt, gl, [0x8CA8, att, 0x8CD0])) return false;
      return R(oAtt, gl, [0x8CA8, att, 0x8211]) === 0x8C17;
    }
    var api = {
      __proto__: null,
      prima: function (gl, target) { if (nSospesi > 0) { try { concretizza(gl, target, legato(gl, target)); } catch (e) {} } },
      dopo: function (gl, off, w, h, x, y, stride, salto, rowLen, skipP) {
        var buf = R(oParam, gl, [0x88ED]);
        if (!buf) return;
        var base = off + salto;
        if (!riuscita(gl, w, h, off, base + (h - 1) * stride + w * 4, rowLen, skipP)) return;
        var l = R(wmGet, sospesi, [buf]);
        if (!l) { l = { __proto__: null, n: 0 }; R(wmSet, sospesi, [buf, l]); nSospesi++; }
        l[l.n++] = { __proto__: null, base: base, w: w, h: h, x: x, y: y, stride: stride };
      },
    };
    var T1 = [1], T2 = [1, 1];
    function davanti(nome, Q, due) {
      var o = proto[nome];
      if (typeof o !== 'function') return;
      proto[nome] = mask(function () {
        if (nSospesi <= 0) return R(o, this, arguments);
        var a = numeri(arguments, Q);
        api.prima(this, a[0]);
        if (due) api.prima(this, a[1]);
        return R(o, this, a);
      }, o, nome);
    }
    davanti('getBufferSubData', T1);
    davanti('bufferSubData', T1);
    davanti('bufferData', T1);
    davanti('copyBufferSubData', T2, true);
    return api;
  }

  // ---- AudioContext (OfflineAudioContext.startRendering) ----
  // Lo stesso buffer arriva dall'evento complete, i cui gestori girano prima di ogni .then della
  // promessa: il rumore lo mette chi lo tocca per primo, una volta sola (sommato due volte, evento
  // e promessa darebbero impronte diverse). Solo da un evento vero: un buffer della pagina non si tocca.
  // Un insieme per tutte le finestre: lo stesso buffer può passare da quelle di due riquadri.
  var WSA = WeakSet.prototype, waHas = WSA.has, waAdd = WSA.add, rumoreAudio = new WeakSet();
  // Come i pixel: un campione va al rappresentante del suo blocco di 16 valori float32 vicini, blocchi scalati dal
  // seme. Lo zero resta zero (un rendering muto è muto anche qui), lo scarto è al più qualche milionesimo relativo.
  var f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  function campione(v, h) {
    if (v === 0 || v !== v) return v;
    f32[0] = v;
    var u = u32[0], m = u & 0x7fffffff;
    if (m >= 0x7f800000) return v;
    var o = h & 15, b = (m + o) >>> 4, r = b * 16 - o + (hv(h, b) & 15);
    if (r <= 0 || r >= 0x7f800000) return v;
    u32[0] = ((u & 0x80000000) | r) >>> 0;
    return f32[0];
  }
  function noiseAudio(buf) {
    if (!buf || R(waHas, rumoreAudio, [buf])) return;
    R(waAdd, rumoreAudio, [buf]);
    try {
      for (var ch = 0, n = R(abCh, buf, []); ch < n; ch++) {
        var d = R(abData, buf, [ch]);
        for (var i = 0, L = R(taLen, d, []); i < L; i++) {
          if (d[i] !== 0) d[i] = campione(d[i], ph(i, ch));
        }
      }
    } catch (e) {}
  }
  function audio(w) {
    var OAC = w.OfflineAudioContext || w.webkitOfflineAudioContext;
    if (OAC && OAC.prototype && OAC.prototype.startRendering) {
      var oStart = OAC.prototype.startRendering;
      var nf = function startRendering() {
        // Il then preso all'avvio: uno riscritto dalla pagina per un istante restituirebbe il buffer pulito.
        var presi = pulisci.scatta(), p = R(oStart, this, arguments);
        return p ? promessa(p, presi, function (buf) { noiseAudio(buf); return buf; }) : p;
      };
      OAC.prototype.startRendering = mask(nf, oStart, 'startRendering');
    }
    var OACE = w.OfflineAudioCompletionEvent && w.OfflineAudioCompletionEvent.prototype;
    var dRB = OACE && gOPD(OACE, 'renderedBuffer');
    if (dRB && dRB.get && dRB.configurable) {
      var oRB = dRB.get;
      defP(OACE, 'renderedBuffer', {
        __proto__: null,
        get: mask(function () {
          var buf = R(oRB, this, []);
          if (this.isTrusted === true) noiseAudio(buf);
          return buf;
        }, oRB, 'get renderedBuffer'),
        set: dRB.set, enumerable: dRB.enumerable, configurable: true,
      });
    }
  }

  parti.push(function (w) {
    var Fh = null, Fo = null;
    try { Fh = canvasHtml(w); } catch (e) {}
    try { Fo = canvasOffscreen(w); } catch (e) {}
    if (!casa.pronta) { casa.pronta = true; casa.h = Fh; casa.o = Fo; }
    try { fotogrammi(w, Fh, Fo); } catch (e) {}
    try { patchGL((w.WebGLRenderingContext || {}).prototype, false); } catch (e) {}
    try { patchGL((w.WebGL2RenderingContext || {}).prototype, true); } catch (e) {}
    try { audio(w); } catch (e) {}
  });`;
}

// Ogni finestra ha le sue copie native: una pagina che crea un riquadro vuoto (o della sua origine) e ne usa le
// funzioni le troverebbe intatte. Il preambolo si monta in ogni finestra vuota della pagina prima che la pagina la
// raggiunga: dall'elemento sempre, per indice o per nome appena il riquadro entra nel documento (anche da uno script)
// o vi carica una pagina vuota.
// Un riquadro che carica un documento della stessa origine non si tocca prima: il documento erediterebbe la finestra
// senza il preload. Nessun segno sulla finestra: un sito vedrebbe chi usa Filo (regole e porte rimaste:
// patterns/riquadri-incorporati-iframe-filo-gira-anche-li.md).
const V = require('./vie-dei-riquadri.js');
const { PULISCI, TRAVESTI } = require('./sembraNativa.js');
const PROPAGAZIONE = `
  var CORNICI = ${JSON.stringify(V.CORNICI)}, GETTER_FINESTRA = ${JSON.stringify(V.GETTER_FINESTRA)};
  var VIE_NODI = ${JSON.stringify(V.VIE_NODI)}, VIE_TESTO = ${JSON.stringify(V.VIE_TESTO)};
  var CONTANO = ${JSON.stringify(V.CONTANO_FINESTRE)}, foto = ${V.sorgenteFoto()};
  var RISCRIVONO = ${JSON.stringify(Object.fromEntries(V.RISCRIVONO.map((n) => [n, 1])))};
  var inArrivo = ${V.sorgenteInArrivo()}, senzaPreload = ${V.sorgenteSenzaPreload()};
  var TAG = { __proto__: null, IFRAME: 1, FRAME: 1, OBJECT: 1, EMBED: 1 };
  var NP = Node.prototype, EP = Element.prototype;
  var qsaE = EP.querySelectorAll, qsaF = DocumentFragment.prototype.querySelectorAll, qsaD = Document.prototype.querySelectorAll;
  var localName = gOPD(EP, 'localName').get, nodeType = gOPD(NP, 'nodeType').get, genitore = gOPD(NP, 'parentNode').get;
  var docDi = gOPD(NP, 'ownerDocument').get, quanti = gOPD(NodeList.prototype, 'length').get;
  var primoFiglio = gOPD(EP, 'firstElementChild').get;
  var SP = String.prototype, lower = SP.toLowerCase, upper = SP.toUpperCase, cerca = SP.indexOf;
  var MO = MutationObserver, moObserve = MO.prototype.observe;
  var addEL = EventTarget.prototype.addEventListener, bersaglio = gOPD(Event.prototype, 'target').get;
  var annulla = Event.prototype.preventDefault, proprio = Object.prototype.hasOwnProperty;
  var WSP = WeakSet.prototype, wsHas = WSP.has, wsAdd = WSP.add, preparate = new WeakSet(), conPreload = new WeakSet();
  var dW = function (n) { return gOPD(window, n) || gOPD(Window.prototype, n) || {}; };
  var cornice = dW('frameElement').get, quanteF = dW('length').get;
  var vista = gOPD(Document.prototype, 'defaultView').get, misura = gOPD(HTMLElement.prototype, 'offsetWidth').get;
  // Dal nome locale: in un documento XML o SVG tagName resta minuscolo (o col prefisso) e il riquadro sfuggirebbe.
  function tagName(el) { return R(upper, '' + R(localName, el, []), []); }
  var GETTER = { __proto__: null };
  for (var k = 0; k < CORNICI.length; k++) {
    var CC = window[CORNICI[k]], dcw = CC && gOPD(CC.prototype, 'contentWindow');
    if (dcw && dcw.get) GETTER[k === 0 ? 'IFRAME' : k === 1 ? 'FRAME' : 'OBJECT'] = dcw.get;
  }

  // Si segna il mondo JS del documento, non la finestra: l'elemento dà la stessa finestra a ogni documento che vi
  // carica, e ognuno arriva con copie native nuove. Il prototipo di location non lo cambia la pagina.
  function regno(w) { try { return getProto(w.location); } catch (e) { return null; } }
  function preparata(w) { var r = regno(w); return !!r && R(wsHas, preparate, [r]); }

  // Una finestra con un documento suo ha già il preambolo dal suo preload: un secondo annullerebbe il rumore.
  // La forza la passa solo chi lo chiede per sé (questa finestra, un riquadro che si unisce).
  function prepara(w, forza) {
    try {
      var r = w && regno(w);
      if (!r || R(wsHas, preparate, [r])) return;
      if (!forza && !senzaPreload('' + w.location.href)) return;
      R(wsAdd, preparate, [r]);
    } catch (e) { return; }
    try { mascheraToString(w); } catch (e) {}
    for (var i = 0; i < parti.length; i++) { try { parti[i](w); } catch (e) {} }
    try { riquadri(w); } catch (e) {}
    try { aperture(w); } catch (e) {}
  }

  // Una finestra vuota aperta dalla pagina è la pagina sotto un altro nome (#798.1): si prepara prima che open ritorni.
  // L'indirizzo si converte una volta sola, qui, e al nativo va la stringa: due conversioni le vedrebbe la pagina. Una
  // finestra che carica un indirizzo web avrà il suo preload, e toccata prima lo perderebbe come un riquadro in arrivo.
  var aStringa = String, sTrim = String.prototype.trim, Indirizzo = URL, nuovo = Reflect.construct;
  var hrefUrl = gOPD(URL.prototype, 'href').get, baseDi = gOPD(NP, 'baseURI').get;
  function vuota(s, w) {
    var t = R(sTrim, s, []);
    if (!t) return true;
    try { return senzaPreload(R(hrefUrl, nuovo(Indirizzo, [t, R(baseDi, w.document, [])]), [])); } catch (e) { return false; }
  }
  function aperture(w) {
    var d = gOPD(w, 'open');
    if (!d || !R(proprio, d, ['value']) || typeof d.value !== 'function') return;
    var orig = d.value;
    defP(w, 'open', { __proto__: null, writable: d.writable, enumerable: d.enumerable, configurable: d.configurable,
      value: mask(function open() {
        var a = arguments, s = null;
        if (!a.length || a[0] === undefined) s = '';
        else if (typeof a[0] !== 'symbol') {
          s = aStringa(a[0]);
          a = { __proto__: null, length: a.length };
          for (var i = 0; i < arguments.length; i++) a[i] = arguments[i];
          a[0] = s;
        }
        var nuova = R(orig, this, a);
        if (nuova && s !== null) { try { if (vuota(s, w)) prepara(nuova); } catch (e) {} }
        return nuova;
      }, orig, 'open') });
  }

  function avvolgi(CP, prop, cw) {
    var d = gOPD(CP, prop);
    if (!d || !d.get || !d.configurable) return;
    var orig = d.get;
    defP(CP, prop, {
      __proto__: null,
      get: mask(function () {
        var r = R(orig, this, arguments);
        if (r) { try { prepara(R(cw, this, [])); } catch (e) {} }
        return r;
      }, orig, 'get ' + prop),
      set: d.set, enumerable: d.enumerable, configurable: true,
    });
  }

  // Un embed non dà la sua finestra: nasce al primo calcolo della disposizione, e la si cerca fra quelle della pagina.
  function finestraDi(el, tag) {
    var g = GETTER[tag];
    if (g) return R(g, el, []);
    if (tag !== 'EMBED' || !cornice || !quanteF) return null;
    var cerca = function () {
      var v = R(vista, R(docDi, el, []), []);
      for (var i = 0, n = R(quanteF, v, []) | 0; i < n; i++) {
        var cw = v[i];
        try { if (R(cornice, cw, []) === el) return cw; } catch (e) {}
      }
      return null;
    };
    try { return cerca() || (R(misura, el, []), cerca()); } catch (e) { return null; }
  }

  // Si tocca in anticipo un riquadro che resterà la finestra vuota della pagina, o che andrà su un'altra origine e
  // avrà una finestra nuova; mai uno che carica un documento della stessa origine.
  function anticipabile(el) { return !inArrivo(el); }
  // In Automatico un riquadro della stessa origine resta scoperto per indice finché carica: coprirlo spegne Filo lì
  // dentro. In Privacy massima (decisioni owner, D-221) uno inserito da uno script si copre appena entra, tranne nei siti
  // con accessi esenti (uno di quelli si coprirebbe); uno scritto nell'HTML, o lento, dopo qualche secondo ancora vuoto.
  var ATTESA_VUOTO = 3000, attesi = new WeakSet();
  var statoDoc = gOPD(Document.prototype, 'readyState').get;
  function tocca(el, daScript) {
    var tag = tagName(el);
    if (!TAG[tag]) return;
    if (anticipabile(el, tag) || (daScript && LIVELLO >= 2 && !ESENTI)) { prepara(finestraDi(el, tag)); return; }
    if (LIVELLO < 2 || R(wsHas, attesi, [el])) return;
    R(wsAdd, attesi, [el]);
    R(aspetta, window, [function () { try { prepara(finestraDi(el, tag)); } catch (e) {} }, ATTESA_VUOTO]);
  }
  var SEL = 'iframe,frame,object,embed';
  function cornici(n, fa) {
    var t = R(nodeType, n, []), l = null;
    if (t === 1) {
      if (TAG[tagName(n)]) fa(n);
      if (R(primoFiglio, n, [])) l = R(qsaE, n, [SEL]);
    } else if (t === 11) l = R(qsaF, n, [SEL]);
    else if (t === 9) l = R(qsaD, n, [SEL]);
    if (l) for (var i = 0, m = R(quanti, l, []); i < m; i++) fa(l[i]);
  }

  // Al load, che arriva al documento che contiene il riquadro e mai alla sua finestra, si prepara ogni documento della
  // stessa origine senza preload: tornato vuoto, o arrivato nella finestra iniziale che la pagina aveva preso per indice
  // o per nome (il documento la eredita e il preload non parte). Uno col suo preload no: avrebbe due guardie. In un sito
  // con pagine esenti (gli accessi) un documento senza preload potrebbe essere una di quelle: lì solo i vuoti.
  function segna(cw) { var r = regno(cw); if (r) R(wsAdd, conPreload, [r]); }
  function alCarico(e) {
    try {
      var el = R(bersaglio, e, []), tag = tagName(el);
      if (!TAG[tag]) return;
      var cw = finestraDi(el, tag), r = regno(cw);
      if (r && !R(wsHas, conPreload, [r])) prepara(cw, !ESENTI);
    } catch (x) {}
  }

  function toccaDaScript(el) { tocca(el, true); }

  // Il parser segna un riquadro scritto nell'HTML prima di eseguire lo script che lo segue. A documento caricato quello
  // che arriva qui l'ha inserito uno script, per una via che le funzioni avvolte non vedono.
  function osserva(w) {
    var mo = new MO(function (rec) {
      var fa = tocca;
      try { if (R(statoDoc, w.document, []) !== 'loading') fa = toccaDaScript; } catch (e) {}
      for (var i = 0; i < rec.length; i++) {
        var nodi = rec[i].addedNodes;
        for (var j = 0; j < nodi.length; j++) { try { cornici(nodi[j], fa); } catch (e) {} }
      }
    });
    R(moObserve, mo, [w.document, { __proto__: null, childList: true, subtree: true }]);
  }

  // Uno script che inserisce un riquadro lo legge per indice nella riga dopo, prima dell'osservatore: le funzioni che
  // inseriscono lo segnano subito. I riquadri di un frammento si contano prima, dopo il frammento è vuoto.
  function raccogli(args) {
    var out = { __proto__: null, n: 0 };
    for (var i = 0; i < args.length; i++) {
      var a = args[i];
      if (a === null || typeof a !== 'object') continue;
      try { cornici(a, function (el) { out[out.n++] = el; }); } catch (e) {}
    }
    return out;
  }
  function conNodi(P, nome) {
    var d = P && gOPD(P, nome), orig = d && R(proprio, d, ['value']) ? d.value : null;
    if (typeof orig !== 'function') return;
    P[nome] = mask(function () {
      var c = raccogli(arguments);
      var r = R(orig, this, arguments);
      for (var i = 0; i < c.n; i++) { try { tocca(c[i], true); } catch (e) {} }
      return r;
    }, orig, nome);
  }
  function conCornici(args) {
    for (var i = 0; i < args.length; i++) {
      var a = args[i];
      if (typeof a === 'string') {
        var s = R(lower, a, []);
        if (R(cerca, s, ['frame']) >= 0 || R(cerca, s, ['object']) >= 0) return true;
      } else if (a !== null && typeof a === 'object') return true;
    }
    return false;
  }
  function conTesto(P, nome, dove, riapre) {
    var d = P && gOPD(P, nome);
    if (!d) return;
    var dopo = function (c, args) { if (c && conCornici(args)) { try { cornici(c, toccaDaScript); } catch (e) {} } };
    if (R(proprio, d, ['value'])) {
      var orig = d.value;
      if (typeof orig !== 'function') return;
      P[nome] = mask(function () {
        var c = dove(this), r;
        try { r = R(orig, this, arguments); } finally { if (riapre) riascoltaIn(this); }
        dopo(c, arguments);
        return r;
      }, orig, nome);
    } else if (d.set && d.configurable) {
      var os = d.set;
      defP(P, nome, {
        __proto__: null, get: d.get, enumerable: d.enumerable, configurable: true,
        set: mask(function () { var c = dove(this); R(os, this, arguments); dopo(c, arguments); }, os, 'set ' + nome),
      });
    }
  }
  function se(t) { return t; }
  function suo(t) { try { return R(genitore, t, []); } catch (e) { return null; } }
  function suoOSe(t) { return suo(t) || t; }
  var DOVE = { __proto__: null, se: se, genitore: suo, genitoreOSe: suoOSe };
  // moveBefore sposta tenendo il documento del riquadro: nessuna finestra nuova da preparare.
  function inserimenti(w) {
    var p = function (n) { var C = w[n]; return C && C.prototype; }, v;
    for (var i = 0; i < VIE_NODI.length; i++) {
      v = VIE_NODI[i];
      if (v[2] !== 'sposta') { try { conNodi(p(v[0]), v[1]); } catch (e) {} }
    }
    for (var j = 0; j < VIE_TESTO.length; j++) {
      v = VIE_TESTO[j];
      try { conTesto(p(v[0]), v[1], DOVE[v[3]], R(proprio, RISCRIVONO, [v[1]])); } catch (e) {}
    }
  }

  // L'aggiunta della finestra stessa: quella di questa può essere già avvolta da chi gira prima della pagina.
  function ascoltoDi(w) {
    var d = gOPD(w.EventTarget.prototype, 'addEventListener');
    return d && R(proprio, d, ['value']) ? d.value : addEL;
  }

  // Un riquadro della stessa origine col suo preload chiede, prima dei suoi script, questo stesso preambolo: un canvas
  // annotato da uno si legge con le funzioni dell'altro. Il tipo dell'evento è un segreto della sessione. La richiesta
  // arriva alla finestra con la finestra del riquadro: il suo elemento, dentro un'ombra, da qui non si vedrebbe.
  var fonte = typeof MessageEvent === 'function' && gOPD(MessageEvent.prototype, 'source').get;
  function alCanale(e) {
    try {
      var cw = R(fonte, e, []);
      if (!cw || !cornice || !R(cornice, cw, [])) return;
      segna(cw);
      prepara(cw, true);
      if (preparata(cw)) R(annulla, e, []);
    } catch (x) {}
  }

  // La riscrittura da capo di un documento (open, o write a documento chiuso) toglie i suoi ascolti e, se è quello della
  // finestra, quelli della finestra: si rimettono subito. Stessa funzione, stessa aggiunta di allora: un doppione non
  // si aggiunge. L'aggiunta è quella presa quando la finestra si è preparata, non una riscritta dopo dalla pagina.
  var aggiunte = new WeakMap();
  function riascolta(w) {
    var r = regno(w), su = r && R(wmGet, aggiunte, [r]);
    if (!su) return;
    R(su, w.document, ['load', alCarico, true]);
    if (CANALE) R(su, w, [CANALE, alCanale, true]);
  }
  function riascoltaIn(doc) { try { var w = R(vista, doc, []); if (w) riascolta(w); } catch (e) {} }

  // Chi conta o elenca le finestre (vie-dei-riquadri.js, CONTANO_FINESTRE) trova preparate quelle vuote già entrate.
  // Dagli elementi e mai per indice: anche solo prendere la finestra di un riquadro in arrivo gli toglierebbe il preload.
  var perNome = Document.prototype.getElementsByTagName, quantiC = gOPD(HTMLCollection.prototype, 'length').get;
  var raccolte = new WeakMap(), CON_FINESTRA = ['iframe', 'frame', 'object'];
  function figlie(v) {
    var prese = { __proto__: null, length: 0 }, d, r;
    try { d = v.document; r = R(wmGet, raccolte, [d]); } catch (e) { return prese; }
    if (!r) {
      r = { __proto__: null };
      for (var q = 0; q < CON_FINESTRA.length; q++) r[q] = R(perNome, d, [CON_FINESTRA[q]]);
      R(wmSet, raccolte, [d, r]);
    }
    for (var k = 0; k < CON_FINESTRA.length; k++) {
      for (var i = 0, l = r[k], n = R(quantiC, l, []); i < n; i++) {
        try {
          var el = l[i];
          if (!anticipabile(el)) continue;
          var cw = finestraDi(el, tagName(el));
          if (cw) prese[prese.length++] = cw;
          prepara(cw);
        } catch (e) {}
      }
    }
    return prese;
  }
  function perIndice(w) {
    for (var i = 0; i < CONTANO.length; i++) {
      var O = gOPD(w, CONTANO[i]) ? w : w.Window && w.Window.prototype, d = O && gOPD(O, CONTANO[i]);
      if (!d || !d.get || !d.configurable) continue;
      defP(O, CONTANO[i], { __proto__: null, get: contaPrima(d.get, CONTANO[i]), set: d.set, enumerable: d.enumerable, configurable: true });
    }
  }
  function contaPrima(orig, nome) {
    return mask(function () {
      var r = R(orig, this, NIENTE);
      try { foto.attuale(r, this, figlie); } catch (e) {}
      return r;
    }, orig, 'get ' + nome, true);
  }

  function riquadri(w) {
    for (var i = 0; i < CORNICI.length; i++) {
      var C = w[CORNICI[i]], CP = C && C.prototype, d = CP && gOPD(CP, 'contentWindow');
      if (!d || !d.get) continue;
      for (var j = 0; j < GETTER_FINESTRA.length; j++) avvolgi(CP, GETTER_FINESTRA[j], d.get);
    }
    try { perIndice(w); } catch (e) {}
    try { inserimenti(w); } catch (e) {}
    try { osserva(w); } catch (e) {}
    try { var r = regno(w); if (r) R(wmSet, aggiunte, [r, ascoltoDi(w)]); riascolta(w); } catch (e) {}
  }

  prepara(window, true);`;

// Solo nelle prove: un segno sul prototipo che le prove dei giri leggono, mai una proprietà della finestra; fuori dalle
// prove il preambolo non ne contiene nemmeno il nome.
const SONDA = `
  try { defP(getProto(window), '__filoFpGuard', { __proto__: null, get: function () { return true; }, configurable: true }); } catch (e) {}`;

function buildPreamboloSource({ fp, canale, sonda, esenti } = {}) {
  const parti = [];
  if (fp && (fp.level | 0) > 0) parti.push(parteFingerprint(fp.seed));
  if (!parti.length) return '';
  return `(function(){
${preludio(fp, canale, esenti)}
${parti.join('\n')}
${PROPAGAZIONE}${sonda ? SONDA : ''}
})();`;
}

// La stessa guardia in un worker della pagina (#800.1), col suo seme: la fa girare il main prima dello script del
// worker (services/fingerprintWorker.js). Niente riquadri né finestre da preparare: solo il worker stesso.
function buildWorkerSource(seed, level) {
  if ((level | 0) <= 0) return '';
  return `(function(){
${preludio({ seed, level }, '', false)}
${parteFingerprint(seed)}
  try { mascheraToString(self); } catch (e) {}
  for (var i = 0; i < parti.length; i++) { try { parti[i](self); } catch (e) {} }
})();`;
}

function preludio(fp, canale, esenti) {
  return `  'use strict';
  // Presi prima degli script della pagina: un riquadro si prepara quando la pagina ha già riscritto ciò che voleva,
  // e da un call o un apply riscritti uscirebbero le copie native. I descrittori senza prototipo non leggono
  // proprietà messe dalla pagina su Object.prototype.
  var R = Reflect.apply, defP = Object.defineProperty, gOPD = Object.getOwnPropertyDescriptor;
  var getProto = Object.getPrototypeOf, imul = Math.imul, ceil = Math.ceil, floor = Math.floor;
  var nuovo0 = Reflect.construct, proprio0 = Object.prototype.hasOwnProperty;
  var WMP = WeakMap.prototype, wmGet = WMP.get, wmSet = WMP.set, wmHas = WMP.has, wmDel = WMP['delete'];
  var parti = [], CANALE = ${JSON.stringify(String(canale || ''))}, LIVELLO = ${(fp && fp.level) | 0};
  var aspetta = typeof setTimeout === 'function' ? setTimeout : null;
  var ESENTI = ${esenti ? 'true' : 'false'};

  // Un sostituto deve somigliare a un nativo anche a chi lo ispeziona: metodo senza prototype né new,
  // nessuna proprietà propria in più, testo nativo anche da Function.prototype.toString.call (#799), lunghezza e
  // prototipo da travesti.
  var masked = new WeakMap();
  ${PULISCI}
  ${TRAVESTI}
  // Un getter caldo (self, parent) non paga gli argomenti: il nativo li ignora.
  var NIENTE = [];
  function mask(fn, orig, name, getter) {
    var m = fn;
    try {
      m = getter
        ? ({ [name]() { try { return R(fn, this, NIENTE); } catch (e) { throw pulisci(e); } } })[name]
        : ({ [name]() { try { return R(fn, this, arguments); } catch (e) { throw pulisci(e); } } })[name];
      travesti(m, orig);
      R(wmSet, masked, [m, 'function ' + name + '() { [native code] }']);
    } catch (e) {}
    return m;
  }
  function mascheraToString(w) {
    var FP = w.Function.prototype, o = FP.toString;
    FP.toString = mask(function toString() {
      return (typeof this === 'function' && R(wmGet, masked, [this])) || R(o, this, arguments);
    }, o, 'toString');
  }`;
}

function buildGuardSource(seed, level, canale, sonda, esenti) {
  return buildPreamboloSource({ fp: { seed, level }, canale, sonda, esenti });
}

module.exports = { buildGuardSource, buildPreamboloSource, buildWorkerSource };
