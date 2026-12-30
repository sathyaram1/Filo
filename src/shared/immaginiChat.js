// Un'immagine data a una chat di Filo (#1623), allegata a una segnalazione (#1664) o da trascrivere (#2374), nella forma
// che chi la riceve legge: PNG, JPEG, WebP o GIF entro il tetto. Converte solo dove c'è un canvas; il main ne usa INTERA.

(function (global) {
  'use strict';

  // I formati che i fornitori accettano tutti: il resto (SVG, BMP, TIFF, AVIF…) si ridisegna. INTERA è il controllo di
  // chi riceve il data: da un altro processo (lo strato sopra la scheda).
  const FORMATI = 'png|jpeg|webp|gif';
  const LETTA = new RegExp(`^data:image\\/(${FORMATI});base64,`, 'i');
  const INTERA = new RegExp(`^data:image\\/(${FORMATI});base64,[A-Za-z0-9+/=]+$`);
  const tetti = () => (global.SN_CONST && global.SN_CONST.ALLEGATI_CHAT) || {};
  const byteDi = (dataUrl) => Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4);

  const comeDataUrl = (blob) => new Promise((ok) => {
    try {
      const r = new FileReader();
      r.onload = () => ok(typeof r.result === 'string' ? r.result : '');
      r.onerror = () => ok('');
      r.readAsDataURL(blob);
    } catch (_) { ok(''); }
  });

  function blobDa(dataUrl) {
    try {
      const s = String(dataUrl || '');
      const tipo = (/^data:([^;,]+)/i.exec(s) || [])[1] || '';
      const bin = atob(s.slice(s.indexOf(',') + 1));
      const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return new Blob([u], { type: tipo });
    } catch (_) { return null; }
  }

  // createImageBitmap non apre l'SVG: per quello passa da un'<img>, che senza misure proprie prende quelle del disegno.
  async function apri(blob) {
    try {
      const bmp = await createImageBitmap(blob);
      return { src: bmp, w: bmp.width, h: bmp.height, chiudi: () => { try { bmp.close(); } catch (_) {} } };
    } catch (_) { /* sotto */ }
    let url = '';
    try {
      url = URL.createObjectURL(blob);
      const img = new Image();
      img.src = url;
      await img.decode();
      const w = img.naturalWidth || 1024;
      const h = img.naturalHeight || w;
      return { src: img, w, h, chiudi: () => { try { URL.revokeObjectURL(url); } catch (_) {} } };
    } catch (_) {
      try { if (url) URL.revokeObjectURL(url); } catch (_) {}
      return null;
    }
  }

  function disegna(im, lato, tipo, fondo = '') {
    const k = Math.min(1, lato / Math.max(im.w, im.h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.w * k));
    c.height = Math.max(1, Math.round(im.h * k));
    const g = c.getContext('2d');
    if (fondo || tipo === 'image/jpeg') {
      g.fillStyle = fondo || '#fff';
      g.fillRect(0, 0, c.width, c.height);
    }
    g.drawImage(im.src, 0, 0, c.width, c.height);
    return c.toDataURL(tipo, 0.85);
  }

  const COLORE = /^#[0-9a-f]{6}$/i;
  const luce = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const SCURO = '#1f1d1a';
  const CHIARO = '#ffffff';
  // Sotto quanto stacco fra il disegno e il fondo della pagina una scritta non si legge più (luminosità 0..1).
  const STACCO_MINIMO = 0.25;

  // Il fondo su cui posare un'immagine con parti trasparenti, perché resti com'era sulla pagina: il colore della pagina
  // sotto di lei, o l'opposto del disegno se su quel colore non si staccherebbe (un logo bianco pensato per una foto
  // scura). '' se l'immagine è tutta piena: allora non si ridisegna.
  function fondoDietro(im, fondo) {
    let d;
    try {
      const k = Math.min(1, 256 / Math.max(im.w, im.h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.w * k));
      c.height = Math.max(1, Math.round(im.h * k));
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(im.src, 0, 0, c.width, c.height);
      d = g.getImageData(0, 0, c.width, c.height).data;
    } catch (_) { return fondo; }
    let trasparente = false;
    let somma = 0;
    let peso = 0;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3] / 255;
      if (a < 0.98) trasparente = true;
      somma += a * luce(d[i], d[i + 1], d[i + 2]);
      peso += a;
    }
    if (!trasparente) return '';
    if (!peso) return fondo;
    const disegno = somma / peso;
    const n = Number.parseInt(fondo.slice(1), 16);
    const pagina = luce((n >> 16) & 255, (n >> 8) & 255, n & 255);
    if (Math.abs(disegno - pagina) >= STACCO_MINIMO) return fondo;
    return disegno > 0.5 ? SCURO : CHIARO;
  }

  // Torna il data: da mandare, o '' se l'immagine non si apre (anche un file rovinato col nome giusto: il modello
  // lo rifiuterebbe). Entro il tetto e in un formato letto resta com'è; un altro formato diventa PNG (tiene la
  // trasparenza di un logo); oltre il tetto si rimpicciolisce in JPEG finché ci sta. Con `fondo` ('#rrggbb', il colore
  // della pagina sotto l'immagine) una trasparenza si riempie come la mostrava la pagina: chi legge vede quello che
  // vedeva l'utente, non una scritta chiara su bianco.
  async function perLaChat(blob, { fondo = '' } = {}) {
    const f = COLORE.test(String(fondo)) ? String(fondo) : '';
    const tetto = tetti().tettoImmagineByte || 4 * 1024 * 1024;
    const url = await entroIlTetto(blob, tetto, tetti().latoRimpicciolita || 2048, f);
    if (url && blob.size > tetto && await animata(blob)) segnaFermata(url, blob.size);
    return url;
  }

  // Le GIF animate che la chat ha già rimpicciolito a un fotogramma, col peso di prima: chi poi le manda con una
  // segnalazione lo deve sapere, e dal JPEG non si vede più. Una firma, non i byte.
  const fermate = new Map();
  const firma = (dataUrl) => `${dataUrl.length}:${dataUrl.slice(-200)}`;
  function segnaFermata(dataUrl, byte) {
    if (typeof dataUrl === 'string' && dataUrl && Number(byte) > 0) fermate.set(firma(dataUrl), Number(byte));
  }
  const pesoFermata = (dataUrl) => (typeof dataUrl === 'string' && fermate.get(firma(dataUrl))) || 0;
  // Segue il nome del file fra virgolette, uguale in ogni punto che allega.
  function avvisoFerma(byte) {
    const N = global.SN_NUMERI;
    const peso = N ? `pesa ${N.byte(byte, { perEccesso: true })}, e ` : '';
    return `parte ferma: ${peso}oltre i 4 MB parte solo il primo fotogramma. Per mandarla in movimento, accorciala`;
  }

  async function entroIlTetto(blob, tetto, lato, fondo = '') {
    if (!blob) return '';
    const im = await apri(blob);
    if (!im) return '';
    try {
      const sotto = fondo && !/^image\/jpeg$/i.test(blob.type || '') ? fondoDietro(im, fondo) : '';
      if (blob.size <= tetto) {
        const originale = await comeDataUrl(blob);
        if (!sotto && LETTA.test(originale)) return originale;
        const png = disegna(im, Math.min(lato, Math.max(im.w, im.h)), 'image/png', sotto);
        if (LETTA.test(png) && byteDi(png) <= tetto) return png;
      }
      for (let l = lato; l >= 256; l = Math.floor(l * 0.7)) {
        const url = disegna(im, l, 'image/jpeg', sotto);
        if (LETTA.test(url) && byteDi(url) <= tetto) return url;
      }
      return '';
    } catch (_) {
      return '';
    } finally {
      im.chiudi();
    }
  }

  const MOTIVO_FORMATO = 'formato che Filo non sa aprire (salvala come JPEG o PNG)';
  // Chi la legge è l'owner, non un modello: tiene più dettaglio della chat, e una foto da 12 MP ci sta già in JPEG.
  const LATO_SEGNALAZIONE = 4096;

  const attach = () => global.SN_FEEDBACK_ATTACH;
  const ammessa = (file) => !!attach() && typeof attach().classify === 'function' && attach().classify(file) === 'image';

  // Un'immagine fuori dai tipi ammessi che però si può aprire e ridisegnare. L'SVG resta fuori: è un documento
  // attivo (src/shared/feedbackAttachTypes.js).
  function daRidisegnare(file) {
    if (!file || !attach() || ammessa(file)) return false;
    const tipo = String(file.type || '').toLowerCase().trim();
    if (tipo.startsWith('image/')) return !tipo.includes('svg');
    const ext = (/\.([a-z0-9]+)$/i.exec(String(file.name || '')) || [])[1] || '';
    const A = attach();
    const nota = (s) => !!(s && typeof s.has === 'function' && s.has(ext.toLowerCase()));
    return (!tipo || tipo === 'application/octet-stream') && (nota(A.RIDISEGNABILI_EXT) || nota(A.NON_APRIBILI_EXT));
  }

  // Quanti fotogrammi ha una GIF, leggendo i blocchi senza decodificarli: una animata ridisegnata resta ferma, e
  // chi la manda deve saperlo. 0 se i byte non sono una GIF.
  function fotogrammiGif(byte) {
    const b = byte instanceof Uint8Array ? byte : new Uint8Array(byte || []);
    if (b.length < 13 || String.fromCharCode(b[0], b[1], b[2]) !== 'GIF') return 0;
    let i = 13 + ((b[10] & 0x80) ? 3 * (2 << (b[10] & 7)) : 0);
    const salta = () => { while (i < b.length && b[i] !== 0) i += b[i] + 1; i += 1; };
    let n = 0;
    while (i < b.length) {
      const t = b[i];
      if (t === 0x3b) break;
      if (t === 0x21) { i += 2; salta(); continue; }
      if (t !== 0x2c) break;
      n += 1;
      const f = b[i + 9];
      i += 10 + ((f & 0x80) ? 3 * (2 << (f & 7)) : 0) + 1;
      salta();
    }
    return n;
  }
  const eGif = (file) => /^image\/gif$/i.test(file.type || '') || /\.gif$/i.test(String(file.name || ''));
  async function animata(file) {
    try { return eGif(file) && fotogrammiGif(new Uint8Array(await file.arrayBuffer())) > 1; } catch (_) { return false; }
  }

  // Una foto del telefono passa spesso i 4 MB, e un AVIF non era fra i tipi ammessi (#1664): prima di rifiutarla si
  // rimpicciolisce o si ridisegna. Torna { file } da allegare, { motivo } se non si può, null se non è un'immagine.
  async function perLaSegnalazione(file) {
    if (!file || !attach()) return null;
    const L = attach().LIMITI || {};
    const tetto = L.byte || 4 * 1024 * 1024;
    const nome = String(file.name || '');
    const buona = ammessa(file);
    if (buona && file.size <= tetto) return { file };
    if (!buona && !daRidisegnare(file)) return null;
    const url = await entroIlTetto(file, tetto, LATO_SEGNALAZIONE);
    const blob = url ? blobDa(url) : null;
    if (!blob) return { motivo: buona ? `troppo grande (max ${Math.round(tetto / 1048576)} MB)` : MOTIVO_FORMATO };
    const avviso = await animata(file) ? { avviso: avvisoFerma(file.size) } : {};
    try { return { file: new File([blob], nome || 'immagine', { type: blob.type }), ...avviso }; } catch (_) {
      blob.name = nome;
      return { file: blob, ...avviso };
    }
  }

  function caricaImmagine(src) {
    return new Promise((resolve) => {
      if (!src) { resolve(null); return; }
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
  }

  // La schermata sale solo sotto il tetto degli allegati (#1667): PNG se ci sta, poi WebP più leggero, poi più
  // piccola. Un PNG di uno schermo grande ad alta densità passa facilmente i 4 MB, e il deposito lo rifiuterebbe.
  function telaEntro(c, tetto) {
    const sotto = (u) => byteDi(u) < tetto;
    let u = c.toDataURL('image/png');
    if (sotto(u)) return u;
    for (const q of [0.92, 0.8, 0.65]) {
      u = c.toDataURL('image/webp', q);
      if (sotto(u)) return u;
    }
    let w = c.width;
    let h = c.height;
    for (let i = 0; i < 8 && w > 64 && h > 64; i++) {
      w = Math.round(w * 0.75);
      h = Math.round(h * 0.75);
      const r = document.createElement('canvas');
      r.width = w; r.height = h;
      r.getContext('2d').drawImage(c, 0, 0, w, h);
      u = r.toDataURL('image/webp', 0.8);
      r.width = 0; r.height = 0;
      if (sotto(u)) return u;
    }
    return null;
  }

  // Un'immagine sola di tutta l'app per il riquadro «Invia feedback»: la barra in alto (se ci si è disegnato) sopra la
  // pagina coi suoi tratti. null se non si riesce.
  async function schermataAnnotata(shotDataUrl, topbarDataUrl, tratti, tetto) {
    const [pagina, barra] = await Promise.all([caricaImmagine(shotDataUrl), caricaImmagine(topbarDataUrl)]);
    if (!pagina && !barra) return null;
    const c = document.createElement('canvas');
    try {
      const w = pagina ? (pagina.naturalWidth || window.innerWidth) : barra.naturalWidth;
      const barH = barra ? Math.round(barra.naturalHeight * (w / Math.max(1, barra.naturalWidth))) : 0;
      const pagH = pagina ? (pagina.naturalHeight || window.innerHeight) : 0;
      c.width = w; c.height = barH + pagH;
      const cx = c.getContext('2d');
      if (barra) cx.drawImage(barra, 0, 0, w, barH);
      if (pagina) {
        cx.drawImage(pagina, 0, barH, w, pagH);
        const sx = w / Math.max(1, window.innerWidth);
        const sy = pagH / Math.max(1, window.innerHeight);
        cx.lineCap = 'round';
        cx.lineJoin = 'round';
        for (const s of tratti) {
          if (s.points.length < 1) continue;
          cx.strokeStyle = s.color;
          cx.lineWidth = s.width * Math.max(sx, sy);
          cx.beginPath();
          s.points.forEach((p, i) => (i ? cx.lineTo(p.x * sx, barH + p.y * sy) : cx.moveTo(p.x * sx, barH + p.y * sy)));
          if (s.points.length === 1) cx.lineTo(s.points[0].x * sx + 0.1, barH + s.points[0].y * sy + 0.1);
          cx.stroke();
        }
      }
      return telaEntro(c, tetto);
    } catch (_) {
      return null;
    } finally {
      c.width = 0; c.height = 0;
    }
  }

  global.SN_IMMAGINI_CHAT = {
    schermataAnnotata, perLaChat, perLaSegnalazione, daRidisegnare, fotogrammiGif, segnaFermata, pesoFermata, avvisoFerma, blobDa, comeDataUrl, byteDi, LETTA, INTERA,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
