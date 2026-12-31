// Solo la traccia audio di un MP4/M4A, a tratti di pochi minuti, e un MP3 a tratti: decodificare intero un video in alta
// definizione, o due ore di stereo, esaurisce la memoria della finestra. Gli altri formati si decodificano interi.
// Gira nella finestra nascosta di src/main/services/decodificaMedia.js. Prove: tests/unit/tracciaAudio.test.mjs.

(function (global) {
  'use strict';

  const PARTE_S = 300;
  const PARTE_MP3 = 8 * 1024 * 1024;
  const MOOV_MAX = 128 * 1024 * 1024;
  const SCATOLE_MAX = 10000;

  const vista = (u) => new DataView(u.buffer, u.byteOffset, u.byteLength);
  const nome = (u, i) => String.fromCharCode(u[i], u[i + 1], u[i + 2], u[i + 3]);

  // Le scatole fra `da` e `a`: [{ tipo, da, a }], con l'inizio e la fine del contenuto.
  function scatole(u, da, a) {
    const v = vista(u);
    const out = [];
    let i = da;
    while (i + 8 <= a) {
      let lungo = v.getUint32(i);
      let testa = 8;
      if (lungo === 1 && i + 16 <= a) { lungo = Number(v.getBigUint64(i + 8)); testa = 16; }
      if (lungo === 0) lungo = a - i;
      if (lungo < testa || i + lungo > a) break;
      out.push({ tipo: nome(u, i + 4), da: i + testa, a: i + lungo });
      i += lungo;
    }
    return out;
  }
  function dentro(u, s, ...via) {
    let qui = s;
    for (const t of via) {
      qui = qui && scatole(u, qui.da, qui.a).find((x) => x.tipo === t);
    }
    return qui || null;
  }

  // Il descrittore AAC dentro `esds`: { profilo, frequenza (indice), canali } del nucleo, o null se non è un AAC che si
  // può incorniciare in ADTS.
  function configurazioneAac(u, s) {
    let i = s.da + 4;
    const descrittore = () => {
      const tag = u[i++];
      let n = 0;
      for (let k = 0; k < 4; k++) { const b = u[i++]; n = (n << 7) | (b & 0x7f); if (!(b & 0x80)) break; }
      return { tag, n };
    };
    if (descrittore().tag !== 3) return null;
    const segni = u[i + 2];
    i += 3 + (segni & 0x80 ? 2 : 0) + (segni & 0x20 ? 2 : 0);
    if (segni & 0x40) i += 1 + u[i];
    if (descrittore().tag !== 4) return null;
    if (u[i] !== 0x40 && u[i] !== 0x67) return null;
    i += 13;
    const c = descrittore();
    if (c.tag !== 5 || c.n < 2 || i + c.n > s.a) return null;
    let bit = 0;
    const leggi = (n) => {
      let x = 0;
      for (; n > 0; n--, bit++) x = (x << 1) | ((u[i + (bit >> 3)] >> (7 - (bit & 7))) & 1);
      return x;
    };
    let profilo = leggi(5);
    const frequenza = leggi(4);
    if (frequenza >= 13) return null;
    const canali = leggi(4);
    // HE-AAC: nel flusso c'è un AAC di base, e il decodificatore trova da sé il resto.
    if (profilo === 5 || profilo === 29) {
      if (leggi(4) === 15) return null;
      profilo = leggi(5);
    }
    if (profilo < 1 || profilo > 4 || canali < 1 || canali > 7) return null;
    return { profilo, frequenza, canali };
  }

  function configurazione(u, stsd) {
    const voce = scatole(u, stsd.da + 8, stsd.a)[0];
    if (!voce || voce.tipo !== 'mp4a') return null;
    const versione = vista(u).getUint16(voce.da + 8);
    const inizio = voce.da + 28 + (versione === 1 ? 16 : versione === 2 ? 36 : 0);
    const corpo = { da: inizio, a: voce.a };
    const esds = dentro(u, corpo, 'esds') || dentro(u, corpo, 'wave', 'esds');
    return esds ? configurazioneAac(u, esds) : null;
  }

  // Dove sta ogni fotogramma audio nel file: [posizioni, misure].
  function fotogrammi(u, stbl) {
    const v = vista(u);
    const [stsz, stsc] = [dentro(u, stbl, 'stsz'), dentro(u, stbl, 'stsc')];
    const stco = dentro(u, stbl, 'stco');
    const co64 = dentro(u, stbl, 'co64');
    const co = stco || co64;
    if (!stsz || !stsc || !co) return null;
    const uguale = v.getUint32(stsz.da + 4);
    const quanti = v.getUint32(stsz.da + 8);
    if (!quanti || (!uguale && stsz.da + 12 + quanti * 4 > stsz.a) || quanti > 50e6) return null;
    const blocchi = v.getUint32(co.da + 4);
    const passo = stco ? 4 : 8;
    if (co.da + 8 + blocchi * passo > co.a) return null;
    const gruppi = v.getUint32(stsc.da + 4);
    if (!gruppi || stsc.da + 8 + gruppi * 12 > stsc.a) return null;
    const dove = new Float64Array(quanti);
    const misure = new Uint32Array(quanti);
    let n = 0;
    let g = 0;
    for (let b = 0; b < blocchi && n < quanti; b++) {
      while (g + 1 < gruppi && v.getUint32(stsc.da + 8 + (g + 1) * 12) <= b + 1) g++;
      const nel = v.getUint32(stsc.da + 8 + g * 12 + 4);
      const p = co.da + 8 + b * passo;
      let qui = stco ? v.getUint32(p) : Number(v.getBigUint64(p));
      for (let k = 0; k < nel && n < quanti; k++, n++) {
        dove[n] = qui;
        misure[n] = uguale || v.getUint32(stsz.da + 12 + n * 4);
        qui += misure[n];
      }
    }
    return n === quanti ? { dove, misure } : null;
  }

  // I fotogrammi nudi, ognuno con la sua testata ADTS: un file AAC che si decodifica da solo.
  function adts(byte, misure, { profilo, frequenza, canali }) {
    const out = new Uint8Array(byte.length + misure.length * 7);
    let da = 0;
    let a = 0;
    for (const m of misure) {
      const tot = m + 7;
      if (tot > 8191) throw new Error('fotogramma troppo grande');
      out[a] = 0xff;
      out[a + 1] = 0xf1;
      out[a + 2] = ((profilo - 1) << 6) | (frequenza << 2) | (canali >> 2);
      out[a + 3] = ((canali & 3) << 6) | (tot >> 11);
      out[a + 4] = (tot >> 3) & 0xff;
      out[a + 5] = ((tot & 7) << 5) | 0x1f;
      out[a + 6] = 0xfc;
      out.set(byte.subarray(da, da + m), a + 7);
      da += m;
      a += tot;
    }
    return out;
  }

  async function mp4(leggi, lunghezza) {
    let moov = null;
    for (let i = 0, n = 0; i + 8 <= lunghezza && n < SCATOLE_MAX; n++) {
      const t = await leggi([[i, Math.min(16, lunghezza - i)]]);
      const v = vista(t);
      let lungo = v.getUint32(0);
      if (lungo === 1 && t.length === 16) lungo = Number(v.getBigUint64(8));
      else if (lungo === 0) lungo = lunghezza - i;
      const tipo = nome(t, 4);
      // Un MP4 a frammenti tiene gli indici sparsi: si decodifica intero.
      if (tipo === 'moof' || lungo < 8) return null;
      if (tipo === 'moov') { moov = [i, lungo]; break; }
      i += lungo;
    }
    if (!moov || moov[1] > MOOV_MAX || moov[0] + moov[1] > lunghezza) return null;
    const u = await leggi([moov]);
    const radice = scatole(u, 0, u.length)[0];
    for (const trak of scatole(u, radice.da, radice.a).filter((x) => x.tipo === 'trak')) {
      const mdia = dentro(u, trak, 'mdia');
      const hdlr = mdia && dentro(u, mdia, 'hdlr');
      if (!hdlr || nome(u, hdlr.da + 8) !== 'soun') continue;
      const mdhd = dentro(u, mdia, 'mdhd');
      const stbl = dentro(u, mdia, 'minf', 'stbl');
      const stsd = stbl && dentro(u, stbl, 'stsd');
      const stts = stbl && dentro(u, stbl, 'stts');
      const conf = stsd && configurazione(u, stsd);
      const f = conf && fotogrammi(u, stbl);
      if (!mdhd || !stts || !f) return null;
      const v = vista(u);
      const lunga = u[mdhd.da] === 1;
      const scala = v.getUint32(mdhd.da + (lunga ? 20 : 12));
      const passo = v.getUint32(stts.da + 12);
      if (!scala || !passo) return null;
      const quanti = f.misure.length;
      if (f.dove.some((d, k) => d + f.misure[k] > lunghezza)) return null;
      const perParte = Math.max(1, Math.round((PARTE_S * scala) / passo));
      const parti = [];
      for (let da = 0; da < quanti; da += perParte) {
        const a = Math.min(quanti, da + perParte);
        parti.push(async () => {
          const tratti = [];
          for (let k = da; k < a; k++) {
            const ultimo = tratti[tratti.length - 1];
            if (ultimo && ultimo[0] + ultimo[1] === f.dove[k]) ultimo[1] += f.misure[k];
            else tratti.push([f.dove[k], f.misure[k]]);
          }
          return adts(await leggi(tratti), f.misure.subarray(da, a), conf);
        });
      }
      return { secondi: (quanti * passo) / scala, parti };
    }
    return null;
  }

  const eMpegAudio = (u, i) => u[i] === 0xff && (u[i + 1] & 0xe0) === 0xe0 && (u[i + 1] & 0x18) !== 0x08
    && (u[i + 1] & 0x06) === 0x02 && (u[i + 2] & 0xf0) !== 0xf0 && (u[i + 2] & 0x0c) !== 0x0c;

  // Un MP3 si taglia dove comincia un fotogramma: al decodificatore ogni tratto è un MP3.
  async function mp3(leggi, lunghezza, inizio) {
    if (lunghezza - inizio <= PARTE_MP3) return null;
    const tagli = [inizio];
    for (let i = inizio + PARTE_MP3; i < lunghezza; i += PARTE_MP3) {
      const t = await leggi([[i, Math.min(8192, lunghezza - i)]]);
      let k = 0;
      while (k + 3 < t.length && !eMpegAudio(t, k)) k++;
      if (k + 3 < t.length) tagli.push(i + k);
    }
    return { secondi: null, parti: tagli.map((da, k) => () => leggi([[da, (tagli[k + 1] ?? lunghezza) - da]])) };
  }

  // `leggi([[da, quanti], …])` → i byte di quei tratti, uno dopo l'altro. → { secondi | null, parti: [() => byte] }, ogni
  // parte un file audio che si decodifica da solo, o null: si decodifica intero.
  async function apri(leggi, lunghezza) {
    if (!(lunghezza >= 16)) return null;
    const t = await leggi([[0, 16]]);
    if (nome(t, 4) === 'ftyp') return mp4(leggi, lunghezza);
    if (nome(t, 0).startsWith('ID3')) {
      return mp3(leggi, lunghezza, 10 + ((t[6] & 0x7f) << 21) + ((t[7] & 0x7f) << 14) + ((t[8] & 0x7f) << 7) + (t[9] & 0x7f));
    }
    return eMpegAudio(t, 0) ? mp3(leggi, lunghezza, 0) : null;
  }

  global.SN_TRACCIA_AUDIO = { apri };
})(typeof globalThis !== 'undefined' ? globalThis : this);
