// Il lettore di archivi ZIP dei fogli (.xlsx, .ods): l'indice in fondo al file, e ogni voce sciolta a pezzi, così un
// foglio da un milione di righe non diventa mai una stringa sola. Gira nel lavoratore della pagina e in Node.

(function (global) {
  'use strict';

  // Un archivio gonfiato apposta (pochi KB che diventano terabyte) si ferma qui; un foglio vero sta molto sotto.
  const MAX_SCIOLTI = 4 * 1024 * 1024 * 1024;

  const errore = (motivo) => Object.assign(new Error(motivo), { motivo });

  function apri(byte) {
    const dv = new DataView(byte.buffer, byte.byteOffset, byte.byteLength);
    let fine = -1;
    for (let i = byte.length - 22; i >= Math.max(0, byte.length - 22 - 65535); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { fine = i; break; }
    }
    if (fine < 0) throw errore('rovinato');
    const quante = dv.getUint16(fine + 10, true);
    let p = dv.getUint32(fine + 16, true);
    const voci = new Map();
    const utf8 = new TextDecoder('utf-8');
    for (let k = 0; k < quante; k++) {
      if (p + 46 > byte.length || dv.getUint32(p, true) !== 0x02014b50) break;
      const nl = dv.getUint16(p + 28, true);
      const el = dv.getUint16(p + 30, true);
      const nome = utf8.decode(byte.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/').replace(/^\//, '');
      voci.set(nome, {
        cifrata: (dv.getUint16(p + 8, true) & 1) === 1,
        metodo: dv.getUint16(p + 10, true), compressi: dv.getUint32(p + 20, true), da: dv.getUint32(p + 42, true),
      });
      p += 46 + nl + el + dv.getUint16(p + 32, true);
    }
    if (!voci.size) throw errore('rovinato');

    let sciolti = 0;
    // I pezzi di testo di una voce, nell'ordine: chi legge tiene solo quello che gli serve.
    async function* pezzi(nome) {
      const v = voci.get(nome);
      if (!v) return;
      if (v.cifrata) throw errore('password');
      if (v.da + 30 > byte.length || dv.getUint32(v.da, true) !== 0x04034b50) throw errore('rovinato');
      const inizio = v.da + 30 + dv.getUint16(v.da + 26, true) + dv.getUint16(v.da + 28, true);
      const dati = byte.subarray(inizio, inizio + v.compressi);
      const testo = new TextDecoder('utf-8');
      if (v.metodo === 0) { yield testo.decode(dati); return; }
      if (v.metodo !== 8) throw errore('rovinato');
      const flusso = new Blob([dati]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      for (;;) {
        let r;
        try { r = await flusso.read(); } catch (_) { throw errore('rovinato'); }
        if (r.done) break;
        sciolti += r.value.length;
        if (sciolti > MAX_SCIOLTI) throw errore('grande');
        yield testo.decode(r.value, { stream: true });
      }
      const coda = testo.decode();
      if (coda) yield coda;
    }

    async function testo(nome) {
      const parti = [];
      for await (const t of pezzi(nome)) parti.push(t);
      return parti.join('');
    }

    return { ha: (n) => voci.has(n), nomi: () => [...voci.keys()], pezzi, testo };
  }

  // Un XML letto a blocchi che finiscono con la chiusura di `nome` (una riga, una scritta), col suo prefisso se c'è: chi
  // chiama riceve solo blocchi interi, e alla fine il resto. Un taglio sull'apertura perderebbe l'elemento, e tutti quelli
  // dopo scalerebbero di un posto.
  async function* aBlocchi(pezzi, nome) {
    const chiusura = new RegExp(`</(?:[\\w.-]+:)?${nome}\\s*>`, 'y');
    let resto = '';
    for await (const t of pezzi) {
      // Prima di qui la chiusura non c'era: basta guardare il pezzo nuovo, e la coda di quello di prima.
      const da = Math.max(0, resto.length - 256);
      resto += t;
      for (let p = resto.lastIndexOf('</'); p >= da; p = p > 0 ? resto.lastIndexOf('</', p - 1) : -1) {
        chiusura.lastIndex = p;
        if (!chiusura.test(resto)) continue;
        yield resto.slice(0, chiusura.lastIndex);
        resto = resto.slice(chiusura.lastIndex);
        break;
      }
    }
    if (resto) yield resto;
  }

  // I nomi dopo i primi cinque servono alle tabelle HTML col nome «.xls».
  const ENTITA = {
    lt: '<', gt: '>', amp: '&', quot: '"', apos: '\'', nbsp: '\u00a0', euro: '€', pound: '£', agrave: 'à', egrave: 'è', eacute: 'é',
    igrave: 'ì', ograve: 'ò', ugrave: 'ù', Agrave: 'À', Egrave: 'È', deg: '°', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘',
    ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', hellip: '…', middot: '·', minus: '−', times: '×',
  };
  function scioglie(s) {
    if (s.indexOf('&') < 0) return s;
    return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (tutto, n) => {
      if (n[0] !== '#') return Object.prototype.hasOwnProperty.call(ENTITA, n) ? ENTITA[n] : tutto;
      const c = /^#x/i.test(n) ? parseInt(n.slice(2), 16) : parseInt(n.slice(1), 10);
      return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : '';
    });
  }

  // Il valore di un attributo, '' se manca: `nome` senza prefisso trova anche `r:id`.
  const modelli = new Map();
  function attr(tag, nome) {
    let re = modelli.get(nome);
    if (!re) { re = new RegExp(`(?:^|[\\s:])${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`); modelli.set(nome, re); }
    const m = re.exec(tag);
    return m ? scioglie(m[1] != null ? m[1] : m[2]) : '';
  }

  global.SN_FOGLIO_ZIP = Object.freeze({ apri, aBlocchi, scioglie, attr, errore });
})(typeof globalThis !== 'undefined' ? globalThis : self);
