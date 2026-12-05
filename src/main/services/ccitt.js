// Le scansioni in bianco e nero compresse come un fax (CCITT: TIFF 2, 3 e 4), in pixel per il nome sensato (#1829), dove
// il sistema non le apre. Solo decodifica, niente disco. Regole: tests/unit/immagineTiff.test.mjs.

'use strict';

// Tabelle T.4: la scrittura in bit di ogni lunghezza, per i tratti bianchi e per quelli neri.
const BIANCHI = [
  '00110101', '000111', '0111', '1000', '1011', '1100', '1110', '1111', '10011', '10100', '00111', '01000', '001000',
  '000011', '110100', '110101', '101010', '101011', '0100111', '0001100', '0001000', '0010111', '0000011', '0000100',
  '0101000', '0101011', '0010011', '0100100', '0011000', '00000010', '00000011', '00011010', '00011011', '00010010',
  '00010011', '00010100', '00010101', '00010110', '00010111', '00101000', '00101001', '00101010', '00101011', '00101100',
  '00101101', '00000100', '00000101', '00001010', '00001011', '01010010', '01010011', '01010100', '01010101', '00100100',
  '00100101', '01011000', '01011001', '01011010', '01011011', '01001010', '01001011', '00110010', '00110011', '00110100',
];
const BIANCHI_LUNGHI = [
  '11011', '10010', '010111', '0110111', '00110110', '00110111', '01100100', '01100101', '01101000', '01100111',
  '011001100', '011001101', '011010010', '011010011', '011010100', '011010101', '011010110', '011010111', '011011000',
  '011011001', '011011010', '011011011', '010011000', '010011001', '010011010', '011000', '010011011',
];
const NERI = [
  '0000110111', '010', '11', '10', '011', '0011', '0010', '00011', '000101', '000100', '0000100', '0000101', '0000111',
  '00000100', '00000111', '000011000', '0000010111', '0000011000', '0000001000', '00001100111', '00001101000',
  '00001101100', '00000110111', '00000101000', '00000010111', '00000011000', '000011001010', '000011001011',
  '000011001100', '000011001101', '000001101000', '000001101001', '000001101010', '000001101011', '000011010010',
  '000011010011', '000011010100', '000011010101', '000011010110', '000011010111', '000001101100', '000001101101',
  '000011011010', '000011011011', '000001010100', '000001010101', '000001010110', '000001010111', '000001100100',
  '000001100101', '000001010010', '000001010011', '000000100100', '000000110111', '000000111000', '000000100111',
  '000000101000', '000001011000', '000001011001', '000000101011', '000000101100', '000001011010', '000001100110',
  '000001100111',
];
const NERI_LUNGHI = [
  '0000001111', '000011001000', '000011001001', '000001011011', '000000110011', '000000110100', '000000110101',
  '0000001101100', '0000001101101', '0000001001010', '0000001001011', '0000001001100', '0000001001101', '0000001110010',
  '0000001110011', '0000001110100', '0000001110101', '0000001110110', '0000001110111', '0000001010010', '0000001010011',
  '0000001010100', '0000001010101', '0000001011010', '0000001011011', '0000001100100', '0000001100101',
];
// Dai 1792 in su, uguali per i due colori.
const COMUNI_LUNGHI = [
  '00000001000', '00000001100', '00000001101', '000000010010', '000000010011', '000000010100', '000000010101',
  '000000010110', '000000010111', '000000011100', '000000011101', '000000011110', '000000011111',
];

function tabella(corti, lunghi) {
  const t = new Map();
  corti.forEach((c, n) => t.set(`${c.length}:${parseInt(c, 2)}`, n));
  lunghi.forEach((c, i) => t.set(`${c.length}:${parseInt(c, 2)}`, 64 * (i + 1)));
  COMUNI_LUNGHI.forEach((c, i) => t.set(`${c.length}:${parseInt(c, 2)}`, 1792 + 64 * i));
  return t;
}
const T_BIANCHI = tabella(BIANCHI, BIANCHI_LUNGHI);
const T_NERI = tabella(NERI, NERI_LUNGHI);

function lettore(src, alContrario) {
  const totale = src.length * 8;
  let bit = 0;
  const byte = (i) => {
    const b = src[i];
    if (!alContrario) return b;
    let r = 0;
    for (let k = 0; k < 8; k++) r |= ((b >> k) & 1) << (7 - k);
    return r;
  };
  return {
    fine: () => bit >= totale,
    uno: () => (bit < totale ? (byte(bit >> 3) >> (7 - (bit++ & 7))) & 1 : -1),
    guarda: (n) => { let v = 0; for (let k = 0; k < n; k++) { const p = bit + k; v = (v << 1) | (p < totale ? (byte(p >> 3) >> (7 - (p & 7))) & 1 : 0); } return v; },
    salta: (n) => { bit += n; },
    allinea: () => { bit = Math.ceil(bit / 8) * 8; },
  };
}

// Un tratto di un colore: lunghezze «lunghe» finché non arriva quella che chiude (sotto 64). -1 se il flusso è rotto.
function tratto(l, t) {
  let somma = 0;
  for (;;) {
    let v = 0;
    let trovato = -1;
    for (let n = 1; n <= 13; n++) {
      const b = l.uno();
      if (b < 0) return -1;
      v = (v << 1) | b;
      const r = t.get(`${n}:${v}`);
      if (r !== undefined) { trovato = r; break; }
    }
    if (trovato < 0) return -1;
    somma += trovato;
    if (trovato < 64) return somma;
  }
}

// I modi della codifica a due righe (T.4 2D e T.6): passo, orizzontale, verticale da -3 a +3.
function modo(l) {
  if (l.uno() === 1) return 'V0';
  if (l.uno() === 1) return l.uno() === 1 ? 'VR1' : 'VL1';
  if (l.uno() === 1) return 'H';
  if (l.uno() === 1) return 'P';
  if (l.uno() === 1) return l.uno() === 1 ? 'VR2' : 'VL2';
  if (l.uno() === 1) return l.uno() === 1 ? 'VR3' : 'VL3';
  return null;
}
const SPOSTA = { V0: 0, VR1: 1, VR2: 2, VR3: 3, VL1: -1, VL2: -2, VL3: -3 };

// Riga a una dimensione: tratti alternati, dal bianco. → posizioni dei cambi di colore, o null se il flusso è rotto.
function riga1d(l, w) {
  const cambi = [];
  let x = 0;
  let nero = false;
  while (x < w) {
    const n = tratto(l, nero ? T_NERI : T_BIANCHI);
    if (n < 0) return null;
    x = Math.min(w, x + n);
    if (x < w || cambi.length % 2 === 0) cambi.push(x);
    nero = !nero;
  }
  return cambi;
}

// Riga a due dimensioni contro quella di sopra (`rif`: i suoi cambi, dal bianco al nero e poi a vicenda).
function riga2d(l, w, rif) {
  const cambi = [];
  let a0 = -1;
  let nero = false;
  const b1Di = () => {
    for (let i = 0; i < rif.length; i++) {
      // Un cambio di indice pari porta al nero: serve quello verso il colore opposto a quello corrente.
      if (rif[i] > a0 && (i % 2 === 0) !== nero) return i;
    }
    return rif.length;
  };
  while (a0 < w) {
    const m = modo(l);
    if (!m) return null;
    const i = b1Di();
    const b1 = i < rif.length ? rif[i] : w;
    const b2 = i + 1 < rif.length ? rif[i + 1] : w;
    if (m === 'P') { a0 = b2; continue; }
    if (m === 'H') {
      const inizio = Math.max(a0, 0);
      const r1 = tratto(l, nero ? T_NERI : T_BIANCHI);
      const r2 = tratto(l, nero ? T_BIANCHI : T_NERI);
      if (r1 < 0 || r2 < 0) return null;
      const a1 = Math.min(w, inizio + r1);
      const a2 = Math.min(w, a1 + r2);
      cambi.push(a1, a2);
      a0 = a2;
      continue;
    }
    const a1 = Math.max(0, Math.min(w, b1 + SPOSTA[m]));
    cambi.push(a1);
    a0 = a1;
    nero = !nero;
  }
  // Un cambio esattamente al bordo non cambia niente: si tiene solo per non rompere l'alternanza.
  return cambi;
}

function disegna(data, y, w, cambi) {
  let nero = false;
  let x = 0;
  const riga = y * w;
  for (const c of cambi) {
    const fino = Math.min(w, Math.max(x, c));
    if (nero) data.fill(0, riga + x, riga + fino);
    x = fino;
    nero = !nero;
  }
  if (nero) data.fill(0, riga + x, riga + w);
}

// compressione 2 (Huffman modificato), 3 (T.4, `opzioni` il tag 292) o 4 (T.6). → pixel grigi, 255 bianco, 0 nero,
// oppure null se il flusso è rotto prima di metà immagine (oltre, quello che c'è basta per guardarla).
function decodifica(strisce, { w, h, righePerStriscia, compressione, opzioni = 0, alContrario = false }) {
  const data = Buffer.alloc(w * h, 255);
  let y = 0;
  let rif = [];
  for (const s of strisce) {
    const l = lettore(s, alContrario);
    const fine = Math.min(h, y + righePerStriscia);
    // Ogni striscia riparte da una riga di sopra tutta bianca.
    rif = [];
    for (; y < fine; y++) {
      let cambi = null;
      if (compressione === 2) {
        cambi = riga1d(l, w);
        l.allinea();
      } else if (compressione === 4) {
        cambi = riga2d(l, w, rif);
      } else {
        // T.4: ogni riga dopo il suo EOL (undici zeri e un uno); con il 2D un bit dice come è scritta.
        let zeri = 0;
        while (!l.fine() && !(zeri >= 11 && l.guarda(1) === 1)) { if (l.uno() === 0) zeri++; else zeri = 0; }
        if (zeri >= 11) l.salta(1);
        const dueD = (opzioni & 1) ? l.uno() === 0 : false;
        cambi = dueD ? riga2d(l, w, rif) : riga1d(l, w);
      }
      if (!cambi) return y >= h / 2 ? data : null;
      disegna(data, y, w, cambi);
      rif = cambi;
    }
  }
  return data;
}

module.exports = { decodifica, T_BIANCHI, T_NERI };
