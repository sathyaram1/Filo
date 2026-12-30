// Titolo, artista, album e copertina scritti dentro un file audio (#3492): ID3v2, FLAC, MP4 e Vorbis/Opus.
// Legge solo la testa del file (più l'indice in fondo di un m4a); un file rovinato dà un oggetto vuoto, mai un errore.
// Prove: tests/unit/lettoreAudioMain.test.mjs.
'use strict';

const fs = require('node:fs');

const TESTA_MAX = 8 * 1024 * 1024;
const COPERTINA_MAX = 6 * 1024 * 1024;
const TESTO_MAX = 300;

const pulisci = (s) => String(s || '').replace(/\u0000[\s\S]*$/, '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, TESTO_MAX);

function immagine(byte) {
  if (!byte || byte.length < 12 || byte.length > COPERTINA_MAX) return '';
  const tipo = byte[0] === 0xff && byte[1] === 0xd8 ? 'jpeg'
    : byte.toString('latin1', 1, 4) === 'PNG' ? 'png'
      : byte.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : '';
  return tipo ? `data:image/${tipo};base64,${byte.toString('base64')}` : '';
}

function testoId3(b) {
  const cod = b[0];
  const t = b.subarray(1);
  if (cod === 3) return pulisci(t.toString('utf8'));
  if (cod === 1 || cod === 2) {
    const be = cod === 2 || (t[0] === 0xfe && t[1] === 0xff);
    const dati = (t[0] === 0xff && t[1] === 0xfe) || (t[0] === 0xfe && t[1] === 0xff) ? t.subarray(2) : t;
    const pari = Buffer.from(dati.subarray(0, dati.length - (dati.length % 2)));
    return pulisci((be ? pari.swap16() : pari).toString('utf16le'));
  }
  return pulisci(t.toString('latin1'));
}

const setteBit = (b, o) => ((b[o] & 127) << 21) | ((b[o + 1] & 127) << 14) | ((b[o + 2] & 127) << 7) | (b[o + 3] & 127);

function id3(b) {
  const out = {};
  const ver = b[3];
  if (ver < 2 || ver > 4) return out;
  const fine = Math.min(b.length, 10 + setteBit(b, 6));
  const corto = ver === 2;
  const nomi = corto ? { TT2: 'titolo', TP1: 'artista', TAL: 'album', PIC: 'c' } : { TIT2: 'titolo', TPE1: 'artista', TALB: 'album', APIC: 'c' };
  let o = 10;
  if (!corto && (b[5] & 0x40)) o += ver === 4 ? setteBit(b, 10) : b.readUInt32BE(10) + 4;
  while (o + (corto ? 6 : 10) < fine) {
    const id = b.toString('latin1', o, o + (corto ? 3 : 4));
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
    const lungo = corto ? b.readUIntBE(o + 3, 3) : ver === 4 ? setteBit(b, o + 4) : b.readUInt32BE(o + 4);
    const da = o + (corto ? 6 : 10);
    if (!(lungo > 0) || da + lungo > b.length) break;
    const dato = b.subarray(da, da + lungo);
    const campo = nomi[id];
    if (campo === 'c' && !out.copertina) {
      // Codifica, tipo, categoria e descrizione stanno prima dell'immagine, che si riconosce dalla sua firma.
      const jpg = dato.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
      const png = dato.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      const inizio = [jpg, png].filter((x) => x >= 0 && x < 600).sort((x, y) => x - y)[0];
      if (inizio !== undefined) out.copertina = immagine(dato.subarray(inizio));
    } else if (campo && campo !== 'c' && !out[campo]) out[campo] = testoId3(dato);
    o = da + lungo;
  }
  return out;
}

function commenti(b, da) {
  const out = {};
  let o = da + 4 + b.readUInt32LE(da);
  const quanti = b.readUInt32LE(o);
  o += 4;
  for (let i = 0; i < quanti && o + 4 < b.length; i++) {
    const lungo = b.readUInt32LE(o);
    o += 4;
    const m = /^([^=]{1,40})=([\s\S]*)$/.exec(b.toString('utf8', o, Math.min(b.length, o + Math.min(lungo, 2000))));
    const campo = m && { TITLE: 'titolo', ARTIST: 'artista', ALBUM: 'album' }[m[1].toUpperCase()];
    if (campo && !out[campo]) out[campo] = pulisci(m[2]);
    o += lungo;
  }
  return out;
}

function flac(b) {
  let out = {};
  let o = 4;
  let ultimo = false;
  while (!ultimo && o + 4 < b.length) {
    ultimo = (b[o] & 128) !== 0;
    const tipo = b[o] & 127;
    const lungo = b.readUIntBE(o + 1, 3);
    const da = o + 4;
    if (da + lungo > b.length) break;
    if (tipo === 4) out = { ...out, ...commenti(b, da) };
    if (tipo === 6 && !out.copertina) {
      let p = da + 4;
      p += 4 + b.readUInt32BE(p);
      p += 4 + b.readUInt32BE(p) + 16;
      out.copertina = immagine(b.subarray(p + 4, p + 4 + b.readUInt32BE(p)));
    }
    o = da + lungo;
  }
  return out;
}

function mp4(b) {
  const out = {};
  const giro = (da, a) => {
    let o = da;
    while (o + 8 <= a) {
      const lungo = b.readUInt32BE(o);
      const nome = b.toString('latin1', o + 4, o + 8);
      if (lungo < 8 || o + lungo > a) break;
      if (['moov', 'udta', 'ilst'].includes(nome)) giro(o + 8, o + lungo);
      else if (nome === 'meta') giro(o + 12, o + lungo);
      else {
        const campo = { '\u00a9nam': 'titolo', '\u00a9ART': 'artista', '\u00a9alb': 'album', covr: 'copertina' }[nome];
        if (campo && lungo > 24) {
          const dato = b.subarray(o + 24, o + 8 + b.readUInt32BE(o + 8));
          out[campo] = campo === 'copertina' ? immagine(dato) : pulisci(dato.toString('utf8'));
        }
      }
      o += lungo;
    }
  };
  giro(0, b.length);
  return out;
}

// L'indice di un m4a può stare in fondo, dopo tutto il suono: se ne cerca il posto saltando di blocco in blocco.
function indiceMp4(fd, size) {
  const h = Buffer.alloc(16);
  let o = 0;
  for (let i = 0; i < 64 && o + 8 <= size; i++) {
    fs.readSync(fd, h, 0, 16, o);
    let lungo = h.readUInt32BE(0);
    if (lungo === 1) lungo = Number(h.readBigUInt64BE(8));
    if (lungo === 0) lungo = size - o;
    if (lungo < 8) return null;
    if (h.toString('latin1', 4, 8) === 'moov') {
      const b = Buffer.alloc(Math.min(lungo, TESTA_MAX * 2));
      return b.subarray(0, fs.readSync(fd, b, 0, b.length, o));
    }
    o += lungo;
  }
  return null;
}

function daiByte(b) {
  try {
    if (b.toString('latin1', 0, 3) === 'ID3') return id3(b);
    if (b.toString('latin1', 0, 4) === 'fLaC') return flac(b);
    if (b.toString('latin1', 0, 4) === 'OggS') {
      const testa = b.subarray(0, 65536);
      const v = testa.indexOf('\u0003vorbis', 0, 'latin1');
      const o = testa.indexOf('OpusTags', 0, 'latin1');
      return v >= 0 ? commenti(testa, v + 7) : o >= 0 ? commenti(testa, o + 8) : {};
    }
    if (b.toString('latin1', 4, 8) === 'ftyp') return mp4(b);
  } catch (_) {}
  return {};
}

function leggi(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const { size } = fs.fstatSync(fd);
    const b = Buffer.alloc(Math.min(size, TESTA_MAX));
    fs.readSync(fd, b, 0, b.length, 0);
    if (b.toString('latin1', 4, 8) === 'ftyp') {
      const moov = indiceMp4(fd, size);
      try { return moov ? mp4(moov) : {}; } catch (_) { return {}; }
    }
    return daiByte(b);
  } catch (_) {
    return {};
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch (_) {} }
  }
}

module.exports = { leggi, daiByte };
