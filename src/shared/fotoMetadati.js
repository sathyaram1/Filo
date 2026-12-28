// Cosa una foto porta con sé oltre ai pixel (#3489): scatto, posizione, dichiarazione d'origine. Legge i byte, li toglie
// senza ricomprimere, e riscrive ciò che deve restare. Una dichiarazione «fatta con l'AI» non si perde mai uscendo da Filo.

(function (global) {
  'use strict';

  const AI = { trainedalgorithmicmedia: 'trainedAlgorithmicMedia', compositewithtrainedalgorithmicmedia: 'compositeWithTrainedAlgorithmicMedia', algorithmicallyenhanced: 'algorithmicallyEnhanced' };
  const URI_SORGENTE = 'http://cv.iptc.org/newscodes/digitalsourcetype/';
  const TESTA_XMP = 'http://ns.adobe.com/xap/1.0/\0';
  // Ciò che di un PNG serve a mostrarlo com'è; il resto (testi, Exif, date) è un racconto sul file.
  const PNG_PIXEL = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'pHYs', 'bKGD', 'cICP', 'acTL', 'fcTL', 'fdAT']);

  const latin1 = (b, i, n) => { let s = ''; const f = Math.min(b.length, i + n); for (let j = i; j < f; j++) s += String.fromCharCode(b[j]); return s; };
  const daTesto = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
  function unisci(parti) {
    const out = new Uint8Array(parti.reduce((n, p) => n + p.length, 0));
    let i = 0;
    for (const p of parti) { out.set(p, i); i += p.length; }
    return out;
  }
  const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const u32le = (b, i) => ((b[i + 3] << 24) | (b[i + 2] << 16) | (b[i + 1] << 8) | b[i]) >>> 0;
  const be32 = (n) => new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  const le32 = (n) => be32(n).reverse();

  function tipoDi(b) {
    if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
    if (u32(b, 0) === 0x89504e47) return 'image/png';
    if (latin1(b, 0, 4) === 'RIFF' && latin1(b, 8, 4) === 'WEBP') return 'image/webp';
    return '';
  }

  // ── i pezzi di ogni formato ──
  // [{ m: marcatore, da, a }] dei segmenti, compresi i dati di scansione; ciò che sta dopo la fine (l'anteprima di un
  // telefono, una seconda foto) non è la foto: `fine` lo lascia fuori.
  function pezziJpeg(b) {
    const out = [];
    let i = 2;
    while (i + 1 < b.length) {
      if (b[i] !== 0xff) return { pezzi: out, fine: b.length, rotto: true };
      const m = b[i + 1];
      if (m === 0xff) { i += 1; continue; }
      if (m === 0xd9) return { pezzi: out, fine: i + 2 };
      const n = (b[i + 2] << 8) | b[i + 3];
      let a = i + 2 + n;
      if (m === 0xda) while (a + 1 < b.length && !(b[a] === 0xff && b[a + 1] !== 0 && !(b[a + 1] >= 0xd0 && b[a + 1] <= 0xd7))) a += 1;
      out.push({ m, da: i, a: Math.min(a, b.length) });
      i = a;
    }
    return { pezzi: out, fine: b.length, rotto: true };
  }
  function pezziPng(b) {
    const out = [];
    let i = 8;
    while (i + 12 <= b.length) {
      const n = u32(b, i);
      const tipo = latin1(b, i + 4, 4);
      const a = i + 12 + n;
      if (a > b.length) break;
      out.push({ tipo, da: i, a, dati: b.subarray(i + 8, i + 8 + n) });
      if (tipo === 'IEND') break;
      i = a;
    }
    return out;
  }
  function pezziWebp(b) {
    const out = [];
    let i = 12;
    while (i + 8 <= b.length) {
      const n = u32le(b, i + 4);
      out.push({ tipo: latin1(b, i, 4), dati: b.subarray(i + 8, Math.min(b.length, i + 8 + n)) });
      i += 8 + n + (n & 1);
    }
    return out;
  }

  // ── Exif ──
  function exif(t) {
    const out = { orientamento: 1 };
    const le = latin1(t, 0, 2) === 'II';
    if (!le && latin1(t, 0, 2) !== 'MM') return out;
    const c2 = (i) => (le ? (t[i + 1] << 8) | t[i] : (t[i] << 8) | t[i + 1]) || 0;
    const c4 = (i) => (i + 4 <= t.length ? (le ? u32le(t, i) : u32(t, i)) : 0);
    const testo = (v) => latin1(t, v.n > 4 ? c4(v.i) : v.i, Math.min(v.n, 200)).replace(/\0[\s\S]*$/, '').trim();
    const razionali = (v) => { const da = c4(v.i); return Array.from({ length: Math.min(v.n, 3) }, (_, k) => c4(da + k * 8) / (c4(da + k * 8 + 4) || 1)); };
    const ifd = (da) => {
      const voci = {};
      if (!da || da + 2 > t.length) return voci;
      const n = Math.min(c2(da), 500);
      for (let k = 0; k < n; k++) { const i = da + 2 + k * 12; if (i + 12 > t.length) break; voci[c2(i)] = { tipo: c2(i + 2), n: c4(i + 4), i: i + 8 }; }
      return voci;
    };
    const zero = ifd(c4(4));
    if (zero[0x112]) out.orientamento = Math.min(8, Math.max(1, c2(zero[0x112].i))) || 1;
    out.macchina = [zero[0x10f], zero[0x110]].filter(Boolean).map(testo).filter(Boolean)
      .reduce((a, x) => (a && x.toLowerCase().startsWith(a.toLowerCase()) ? x : `${a} ${x}`.trim()), '');
    const sub = zero[0x8769] ? ifd(c4(zero[0x8769].i)) : {};
    const data = sub[0x9003] || zero[0x132];
    if (data) out.data = testo(data);
    const g = zero[0x8825] ? ifd(c4(zero[0x8825].i)) : {};
    if (g[2] && g[4]) {
      const gradi = (v) => { const [d, m, s] = razionali(v); return d + (m || 0) / 60 + (s || 0) / 3600; };
      const lat = gradi(g[2]) * (g[1] && /s/i.test(latin1(t, g[1].i, 1)) ? -1 : 1);
      const lon = gradi(g[4]) * (g[3] && /w/i.test(latin1(t, g[3].i, 1)) ? -1 : 1);
      if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) out.gps = { lat, lon };
    }
    return out;
  }

  // Un Exif nuovo con le sole cose da tenere: il verso della foto, e la posizione con la data se l'utente le vuole.
  function scriviExif({ orientamento = 1, gps = null, data = '' }) {
    const voci = [];
    const coda = [];
    const nIfd = 1 + (gps ? 1 : 0) + (data && gps ? 1 : 0);
    let libero = 8 + 2 + nIfd * 12 + 4;
    const metti = (byte) => { const qui = libero; coda.push(byte); libero += byte.length; return qui; };
    const voce = (tag, tipo, n, valore) => { const v = new Uint8Array(12); v.set([tag & 255, tag >> 8, tipo, 0], 0); v.set(le32(n), 4); v.set(valore, 8); return v; };
    voci.push(voce(0x112, 3, 1, le32(orientamento)));
    if (data && gps) { const t = daTesto(`${data}\0`); const p = t.length & 1 ? unisci([t, new Uint8Array(1)]) : t; voci.push(voce(0x132, 2, t.length, le32(metti(p)))); }
    if (gps) {
      const terna = (v) => {
        const a = Math.abs(v);
        const d = Math.floor(a);
        const m = Math.floor((a - d) * 60);
        const s = Math.round(((a - d) * 60 - m) * 60 * 10000);
        return unisci([d, 1, m, 1, s, 10000].map(le32));
      };
      const qui = libero;
      const dati = qui + 2 + 4 * 12 + 4;
      const lettera = (c) => new Uint8Array([c.charCodeAt(0), 0, 0, 0]);
      metti(unisci([
        new Uint8Array([4, 0]), voce(1, 2, 2, lettera(gps.lat < 0 ? 'S' : 'N')), voce(2, 5, 3, le32(dati)),
        voce(3, 2, 2, lettera(gps.lon < 0 ? 'W' : 'E')), voce(4, 5, 3, le32(dati + 24)), new Uint8Array(4), terna(gps.lat), terna(gps.lon),
      ]));
      voci.push(voce(0x8825, 4, 1, le32(qui)));
    }
    return unisci([daTesto('II'), new Uint8Array([42, 0]), le32(8), new Uint8Array([nIfd, 0]), ...voci, new Uint8Array(4), ...coda]);
  }

  function dichiarazione(testo) {
    for (const m of String(testo).matchAll(/digitalsourcetype\/(\w+)/gi)) { const c = AI[m[1].toLowerCase()]; if (c) return URI_SORGENTE + c; }
    return '';
  }
  function xmpCon(ai) {
    return `<?xpacket begin="\u00ef\u00bb\u00bf" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" Iptc4xmpExt:DigitalSourceType="${ai}"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  }

  // La posizione che un programma di fotoritocco scrive nella descrizione: «45,27.8520N», «45,27,51N» o gradi col segno.
  function posizioneNelRacconto(racconto) {
    const gradi = (nome, max) => {
      const t = new RegExp(`GPS${nome}(?:\\s*=\\s*["']|>)\\s*([^"'<]{1,40})`, 'i').exec(racconto);
      const m = t && /^(-?\d{1,3}(?:\.\d+)?)(?:,(\d{1,2}(?:\.\d+)?))?(?:,(\d{1,2}(?:\.\d+)?))?\s*([NSEW])?\s*$/i.exec(t[1]);
      if (!m) return NaN;
      const v = Math.abs(Number(m[1])) + Number(m[2] || 0) / 60 + Number(m[3] || 0) / 3600;
      return v > max ? NaN : m[1][0] === '-' || /[SW]/i.test(m[4] || '') ? -v : v;
    };
    const [lat, lon] = [gradi('Latitude', 90), gradi('Longitude', 180)];
    return Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon) ? { lat, lon } : null;
  }

  // { tipo, orientamento, data?, macchina?, gps?, gpsNascosta?, ai? }: solo ciò che il file dice davvero.
  function leggi(byte) {
    const b = byte instanceof Uint8Array ? byte : new Uint8Array(byte || 0);
    const tipo = tipoDi(b);
    let e = { orientamento: 1 };
    let racconto = '';
    if (tipo === 'image/jpeg') {
      for (const p of pezziJpeg(b).pezzi) {
        if (p.m < 0xe0 || p.m > 0xef) continue;
        const dati = b.subarray(p.da + 4, p.a);
        if (p.m === 0xe1 && latin1(dati, 0, 6) === 'Exif\0\0') e = exif(dati.subarray(6));
        else racconto += latin1(dati, 0, dati.length);
      }
    } else if (tipo === 'image/png') {
      for (const p of pezziPng(b)) {
        if (p.tipo === 'eXIf') e = exif(p.dati);
        else if (!PNG_PIXEL.has(p.tipo)) racconto += `${latin1(p.dati, 0, p.dati.length)}\n`;
      }
      // Stable Diffusion e ComfyUI non dichiarano una sorgente: scrivono i parametri con cui hanno generato.
      if (!dichiarazione(racconto) && /^(?:parameters|workflow|prompt)\0/m.test(racconto)) racconto += 'digitalsourcetype/trainedAlgorithmicMedia';
    } else if (tipo === 'image/webp') {
      for (const p of pezziWebp(b)) {
        if (p.tipo === 'EXIF') e = exif(latin1(p.dati, 0, 6) === 'Exif\0\0' ? p.dati.subarray(6) : p.dati);
        else if (p.tipo === 'XMP ' || p.tipo === 'C2PA') racconto += latin1(p.dati, 0, p.dati.length);
      }
    }
    if (!e.gps) {
      const gps = posizioneNelRacconto(racconto);
      if (gps) e.gps = gps;
      // C'è ma non si legge (scritta in un altro modo, o in un testo compresso): non si mostra, e non deve uscire lo stesso.
      else if (/GPSL(?:at|ong)itude/i.test(racconto) || /^(?:XML:com\.adobe\.xmp\0\x01|Raw profile type )/m.test(racconto)) e.gpsNascosta = true;
    }
    const ai = dichiarazione(racconto);
    return { tipo, ...e, ...(ai ? { ai } : {}) };
  }

  let tabella = null;
  function crc(b) {
    if (!tabella) tabella = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = tabella[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function pezzoPng(tipo, dati) { const corpo = unisci([daTesto(tipo), dati]); return unisci([be32(dati.length), corpo, be32(crc(corpo))]); }
  function segmento(m, dati) { const n = dati.length + 2; return unisci([new Uint8Array([0xff, m, n >> 8, n & 255]), dati]); }

  function misureWebp(pezzi) {
    const x = pezzi.find((p) => p.tipo === 'VP8X');
    if (x) return { coda: x.dati.slice(4, 10), alfa: !!(x.dati[0] & 0x10), base: x.dati[0] };
    const l = pezzi.find((p) => p.tipo === 'VP8L');
    const v = pezzi.find((p) => p.tipo === 'VP8 ');
    let w = 1; let h = 1; let alfa = false;
    if (l) { const n = u32le(l.dati, 1); w = (n & 0x3fff) + 1; h = ((n >>> 14) & 0x3fff) + 1; alfa = !!((n >>> 28) & 1); }
    else if (v) { w = ((v.dati[7] << 8) | v.dati[6]) & 0x3fff; h = ((v.dati[9] << 8) | v.dati[8]) & 0x3fff; }
    return { coda: new Uint8Array([(w - 1) & 255, ((w - 1) >> 8) & 255, 0, (h - 1) & 255, ((h - 1) >> 8) & 255, 0]), alfa, base: 0 };
  }

  // Gli stessi pixel, byte per byte, col solo racconto che si vuole tenere. Un formato che non si sa riscrivere torna null:
  // chi chiama lo ricodifica invece di lasciar passare quello che non ha guardato.
  function riscrivi(byte, { ai = '', gps = null, data = '', orientamento = 1 } = {}) {
    const b = byte instanceof Uint8Array ? byte : new Uint8Array(byte || 0);
    const tipo = tipoDi(b);
    const conExif = gps || orientamento > 1;
    if (tipo === 'image/jpeg') {
      const { pezzi, fine, rotto } = pezziJpeg(b);
      if (rotto) return null;
      const icc = (p) => p.m === 0xe2 && latin1(b, p.da + 4, 11) === 'ICC_PROFILE';
      const resta = pezzi.filter((p) => p.m === 0xe0 || p.m === 0xee || icc(p) || p.m < 0xe0 || (p.m > 0xef && p.m !== 0xfe));
      const jfif = resta.filter((p) => p.m === 0xe0);
      return unisci([
        b.subarray(0, 2), ...jfif.map((p) => b.subarray(p.da, p.a)),
        ...(conExif ? [segmento(0xe1, unisci([daTesto('Exif\0\0'), scriviExif({ orientamento, gps, data })]))] : []),
        ...(ai ? [segmento(0xe1, daTesto(TESTA_XMP + xmpCon(ai)))] : []),
        ...resta.filter((p) => p.m !== 0xe0).map((p) => b.subarray(p.da, p.a)), b.subarray(fine - 2, fine),
      ]);
    }
    if (tipo === 'image/png') {
      const out = [b.subarray(0, 8)];
      for (const p of pezziPng(b)) {
        if (!PNG_PIXEL.has(p.tipo)) continue;
        out.push(b.subarray(p.da, p.a));
        if (p.tipo !== 'IHDR') continue;
        if (conExif) out.push(pezzoPng('eXIf', scriviExif({ orientamento, gps, data })));
        if (ai) out.push(pezzoPng('iTXt', daTesto(`XML:com.adobe.xmp\0\0\0\0\0${xmpCon(ai)}`)));
      }
      return unisci(out);
    }
    if (tipo === 'image/webp') {
      const pezzi = pezziWebp(b);
      const corpo = pezzi.filter((p) => !['EXIF', 'XMP ', 'C2PA', 'VP8X'].includes(p.tipo));
      const x = misureWebp(pezzi);
      const lista = corpo.map((p) => [p.tipo, p.dati]);
      if (conExif) lista.push(['EXIF', scriviExif({ orientamento, gps, data })]);
      if (ai) lista.push(['XMP ', daTesto(xmpCon(ai))]);
      const bit = (x.base & 0x32) | (x.alfa ? 0x10 : 0) | (conExif ? 0x08 : 0) | (ai ? 0x04 : 0);
      if (bit) lista.unshift(['VP8X', unisci([new Uint8Array([bit, 0, 0, 0]), x.coda])]);
      const dati = lista.map(([t, d]) => unisci([daTesto(t), le32(d.length), d, new Uint8Array(d.length & 1)]));
      const n = dati.reduce((s, d) => s + d.length, 4);
      return unisci([daTesto('RIFF'), le32(n), daTesto('WEBP'), ...dati]);
    }
    return null;
  }

  global.SN_FOTO_METADATI = Object.freeze({ leggi, riscrivi, tipoDi });
})(typeof globalThis !== 'undefined' ? globalThis : this);
