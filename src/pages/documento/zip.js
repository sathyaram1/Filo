// Lo zip di un .docx o di un .odt, letto e riscritto nella pagina: le voci che nessuno tocca escono coi byte compressi
// di prima, così la copia perde solo ciò che l'utente ha cambiato.

(function (global) {
  'use strict';

  // Un documento vero sta molto sotto: oltre è un archivio fatto per riempire la memoria, e si dice.
  const MAX_VOCE = 256 * 1024 * 1024;
  const MAX_VOCI = 20000;

  const errore = (motivo) => Object.assign(new Error(motivo), { motivo });

  let tabella = null;
  function crc32(b) {
    if (!tabella) {
      tabella = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        tabella[n] = c >>> 0;
      }
    }
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = tabella[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  async function attraversa(bytes, flusso, tetto = Infinity) {
    const lettore = new Blob([bytes]).stream().pipeThrough(flusso).getReader();
    const pezzi = [];
    let n = 0;
    for (;;) {
      const { done, value } = await lettore.read();
      if (done) break;
      n += value.length;
      if (n > tetto) { lettore.cancel().catch(() => {}); throw errore('grande'); }
      pezzi.push(value);
    }
    const out = new Uint8Array(n);
    let p = 0;
    for (const x of pezzi) { out.set(x, p); p += x.length; }
    return out;
  }

  // Un nome che sale di cartella o assoluto non è di un documento: qui non si scrive su disco, ma la copia lo farebbe
  // arrivare a chi la riceve.
  function apri(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // Un Word con password (o un vecchio .doc rinominato) non è uno zip: è il contenitore di Office di prima.
    if (bytes.length > 8 && v.getUint32(0, true) === 0xe011cfd0) throw errore('password');
    let fine = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (v.getUint32(i, true) === 0x06054b50) { fine = i; break; }
    }
    if (fine < 0) throw errore('zip');
    const quante = v.getUint16(fine + 10, true);
    let p = v.getUint32(fine + 16, true);
    if (quante > MAX_VOCI || p === 0xffffffff) throw errore('zip');
    const voci = new Map();
    const testo = new TextDecoder();
    for (let i = 0; i < quante; i++) {
      if (p + 46 > bytes.length || v.getUint32(p, true) !== 0x02014b50) throw errore('zip');
      const bandiere = v.getUint16(p + 8, true);
      const metodo = v.getUint16(p + 10, true);
      const compressi = v.getUint32(p + 20, true);
      const nN = v.getUint16(p + 28, true);
      const nome = testo.decode(bytes.subarray(p + 46, p + 46 + nN));
      const locale = v.getUint32(p + 42, true);
      if (bandiere & 1) throw errore('password');
      if (locale + 30 > bytes.length) throw errore('zip');
      const da = locale + 30 + v.getUint16(locale + 26, true) + v.getUint16(locale + 28, true);
      voci.set(nome, {
        nome, metodo, crc: v.getUint32(p + 16, true), lunghi: v.getUint32(p + 24, true),
        ora: v.getUint32(p + 12, true), dati: bytes.subarray(da, da + compressi),
      });
      p += 46 + nN + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    const letti = new Map();
    return {
      voci,
      ha: (nome) => voci.has(nome),
      async leggi(nome) {
        const e = voci.get(nome);
        if (!e) return null;
        if (!letti.has(nome)) {
          if (e.metodo !== 0 && e.metodo !== 8) throw errore('zip');
          letti.set(nome, e.metodo === 0 ? Promise.resolve(e.dati)
            : attraversa(e.dati, new DecompressionStream('deflate-raw'), MAX_VOCE));
        }
        return letti.get(nome);
      },
      async testo(nome) {
        const b = await this.leggi(nome);
        if (!b) return null;
        const utf16 = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-8';
        return new TextDecoder(utf16).decode(b);
      },
    };
  }

  /** `cambi`: { nome: Uint8Array | string }. Le altre voci passano identiche, nell'ordine di prima. → Uint8Array */
  async function scrivi(zip, cambi) {
    const codifica = new TextEncoder();
    const uscita = [];
    const nuovi = new Map(Object.entries(cambi || {}).map(([k, d]) => [k, typeof d === 'string' ? codifica.encode(d) : d]));
    const fatta = async (nome, dati, ora) => ({
      nome, metodo: 8, crc: crc32(dati), lunghi: dati.length, ora, dati: await attraversa(dati, new CompressionStream('deflate-raw')),
    });
    for (const e of zip.voci.values()) {
      const d = nuovi.get(e.nome);
      nuovi.delete(e.nome);
      uscita.push(d ? await fatta(e.nome, d, e.ora) : e);
    }
    for (const [nome, d] of nuovi) uscita.push(await fatta(nome, d, 0x00210000));
    const pezzi = [];
    const centrali = [];
    let pos = 0;
    for (const e of uscita) {
      const nome = codifica.encode(e.nome);
      const comuni = new DataView(new ArrayBuffer(26));
      comuni.setUint16(0, 20, true);
      comuni.setUint16(2, 0x0800, true);
      comuni.setUint16(4, e.metodo, true);
      comuni.setUint32(6, e.ora, true);
      comuni.setUint32(10, e.crc, true);
      comuni.setUint32(14, e.dati.length, true);
      comuni.setUint32(18, e.lunghi, true);
      comuni.setUint16(22, nome.length, true);
      const firma = (n) => { const f = new DataView(new ArrayBuffer(4)); f.setUint32(0, n, true); return new Uint8Array(f.buffer); };
      pezzi.push(firma(0x04034b50), new Uint8Array(comuni.buffer), nome, e.dati);
      const coda = new DataView(new ArrayBuffer(14));
      coda.setUint32(10, pos, true);
      centrali.push(firma(0x02014b50), new Uint8Array([20, 0]), new Uint8Array(comuni.buffer), new Uint8Array(coda.buffer), nome);
      pos += 30 + nome.length + e.dati.length;
    }
    const lunghezza = centrali.reduce((n, x) => n + x.length, 0);
    const chiusa = new DataView(new ArrayBuffer(22));
    chiusa.setUint32(0, 0x06054b50, true);
    chiusa.setUint16(8, uscita.length, true);
    chiusa.setUint16(10, uscita.length, true);
    chiusa.setUint32(12, lunghezza, true);
    chiusa.setUint32(16, pos, true);
    return new Uint8Array(await new Blob([...pezzi, ...centrali, new Uint8Array(chiusa.buffer)]).arrayBuffer());
  }

  global.SN_DOC_ZIP = Object.freeze({ apri, scrivi, errore });
})(typeof globalThis !== 'undefined' ? globalThis : this);
