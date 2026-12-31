// Il documento dentro un .p7m e il nome di chi l'ha firmato (#3496). Legge la struttura, NON verifica la firma: chi lo
// mostra lo deve dire. Prove: tests/unit/archivi.test.mjs.
'use strict';

const SIGNED_DATA = '2a864886f70d010702';
const NOME_COMUNE = '550403';
const FINE = Symbol('fine');
// Gira nel processo di Filo, e ogni elemento occupa memoria: un file fatto di milioni di elementi vuoti lo chiuderebbe.
// Un documento da 512 MB firmato a pezzi da 1 KB ne ha mezzo milione.
const ELEMENTI_MAX = 1_000_000;

function lettore(b) {
  let elementi = 0;

  // Un elemento DER o BER: { tag, dentro, fine }. Con la lunghezza indefinita finisce alla coppia di zeri.
  function leggi(i) {
    if (++elementi > ELEMENTI_MAX) throw new Error('troppi');
    const tag = b[i];
    let l = b[i + 1];
    if (l === undefined) throw new Error('corto');
    let da = i + 2;
    if (l === 0x80) {
      const figli = [];
      let p = da;
      for (;;) {
        if (b[p] === 0 && b[p + 1] === 0) return { tag, da, a: p, fine: p + 2, figli };
        const f = leggi(p);
        figli.push(f);
        p = f.fine;
      }
    }
    if (l > 0x80) {
      const n = l & 0x7f;
      if (n > 6) throw new Error('lungo');
      l = 0;
      for (let k = 0; k < n; k++) l = l * 256 + b[da + k];
      da += n;
    }
    if (da + l > b.length) throw new Error('corto');
    return { tag, da, a: da + l, fine: da + l, figli: null };
  }
  function figliDi(e) {
    if (e.figli) return e.figli;
    const out = [];
    for (let p = e.da; p < e.a;) { const f = leggi(p); out.push(f); p = f.fine; }
    return out;
  }
  // Una stringa di byte può essere a pezzi (tag 0x24): si ricompone, copiandola una volta sola.
  function byteDi(e) {
    const pezzi = [];
    (function scendi(x) { if (x.tag & 0x20) figliDi(x).forEach(scendi); else pezzi.push(b.subarray(x.da, x.a)); })(e);
    return pezzi.length === 1 ? pezzi[0] : Buffer.concat(pezzi);
  }
  const oid = (e) => b.toString('hex', e.da, e.a);
  const testo = (e) => (e.tag === 0x1e ? Buffer.from(b.subarray(e.da, e.a)).swap16().toString('utf16le') : b.toString(e.tag === 0x0c ? 'utf8' : 'latin1', e.da, e.a));
  function nomeIn(soggetto) {
    for (const gruppo of figliDi(soggetto)) for (const a of figliDi(gruppo)) {
      const [tipo, valore] = figliDi(a);
      if (tipo && valore && oid(tipo) === NOME_COMUNE) return testo(valore).trim();
    }
    return '';
  }
  return { leggi, figliDi, byteDi, oid, nomeIn };
}

/** { ok, contenuto: Buffer, firmatari: [nome] } o { ok: false }. */
function apri(grezzo) {
  try {
    let b = grezzo;
    if (b[0] !== 0x30) b = Buffer.from(b.toString('latin1').replace(/-----(BEGIN|END) [A-Z0-9 ]+-----/g, '').replace(/\s+/g, ''), 'base64');
    const { leggi, figliDi, byteDi, oid, nomeIn } = lettore(b);
    const [tipo, busta] = figliDi(leggi(0));
    if (oid(tipo) !== SIGNED_DATA) return { ok: false };
    const parti = figliDi(figliDi(busta)[0]);
    const [, dentro] = figliDi(parti[2]);
    if (!dentro) return { ok: false };
    const contenuto = byteDi(figliDi(dentro)[0]);
    const firmatari = new Set();
    try {
      const certificati = new Map();
      const elenco = parti.find((p) => p.tag === 0xa0);
      for (const c of elenco ? figliDi(elenco) : []) {
        const campi = figliDi(figliDi(c)[0]);
        const k = campi[0].tag === 0xa0 ? 1 : 0;
        certificati.set(oid(campi[k]), nomeIn(campi[k + 4]));
      }
      for (const f of figliDi(parti[parti.length - 1])) {
        // Chi ha firmato è nominato col numero del suo certificato: gli altri certificati sono di chi li garantisce.
        const chi = figliDi(f)[1];
        const numero = chi.tag === 0x30 ? oid(figliDi(chi)[1]) : FINE;
        const nome = certificati.get(numero) || (certificati.size === 1 ? [...certificati.values()][0] : '');
        if (nome) firmatari.add(nome);
      }
    } catch (_) { /* senza nomi si dice solo che è firmato */ }
    return { ok: true, contenuto, firmatari: [...firmatari] };
  } catch (_) { return { ok: false }; }
}

module.exports = { apri };
