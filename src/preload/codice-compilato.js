// La cache V8 dei moduli che il preload delle pagine interne chiede con require (#3183): Node lì la sua cache non la usa,
// e ogni pagina ricompilava da capo un megabyte e mezzo di content script. Se qualcosa non torna, compila Node come prima.
// La cartella la dà il main (cacheCodice.js); regole in patterns/le-pagine-interne-riusano-il-codice-compilato.md.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const v8 = require('node:v8');
const vm = require('node:vm');
const zlib = require('node:zlib');

const ARGOMENTO = '--filo-codice-compilato=';
const NOME = 'pagine.bin';
const RADICE = path.join(__dirname, '..');

// V8 rifiuta da sé la cache di un altro motore o di altre opzioni; il testo cambiato no, ne guarda solo la lunghezza.
const impronta = (testo) => `${testo.length}:${zlib.crc32(testo)}`;
const segno = () => `${process.versions.electron}:${process.arch}:${v8.cachedDataVersionTag()}`;

function leggi(file) {
  try {
    const p = v8.deserialize(fs.readFileSync(file));
    return p && p.segno === segno() && p.moduli instanceof Map ? p.moduli : new Map();
  } catch (_) { return new Map(); }
}

// Mai a metà: un'altra pagina può leggerlo mentre si scrive.
function scrivi(file, moduli) {
  const prov = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(prov, v8.serialize({ segno: segno(), moduli }));
    fs.renameSync(prov, file);
  } catch (_) { try { fs.unlinkSync(prov); } catch (_e) {} }
}

/** Aggancia la cache ai require di questa pagina. `cartella`: vuota, niente cambia. Ritorna { salva } o null. */
function aggancia(cartella, Module = require('node:module')) {
  if (!cartella || typeof Module.prototype?._compile !== 'function') return null;
  const file = path.join(cartella, NOME);
  let presi = leggi(file);
  let nuovi = new Map();
  const diNode = Module.prototype._compile;

  Module.prototype._compile = function compila(testo, nome, formato) {
    if (typeof testo !== 'string' || !nome.startsWith(RADICE) || !nome.endsWith('.js') || (formato && formato !== 'commonjs')) {
      return diNode.call(this, testo, nome, formato);
    }
    let fn;
    try {
      const chiave = path.relative(RADICE, nome);
      const imp = impronta(testo);
      const v = presi.get(chiave);
      const buona = !!v && v.impronta === imp && zlib.crc32(v.dati) === v.somma;
      const script = new vm.Script(Module.wrap(testo), { filename: nome, ...(buona ? { cachedData: v.dati } : {}) });
      if (!buona || script.cachedDataRejected) nuovi.set(chiave, { script, impronta: imp });
      fn = script.runInThisContext();
    } catch (_) { return diNode.call(this, testo, nome, formato); }
    const chiedi = (x) => this.require(x);
    chiedi.resolve = (x) => Module._resolveFilename(x, this);
    chiedi.cache = Module._cache;
    return fn.call(this.exports, this.exports, chiedi, this, nome, path.dirname(nome), process, global, Buffer);
  };

  return {
    /** A pagina ferma: scrive il codice dei moduli che la cache non aveva, insieme a quello che altre pagine ci hanno messo. */
    salva() {
      Module.prototype._compile = diNode;
      const daScrivere = nuovi;
      presi = null;
      nuovi = null;
      if (!daScrivere?.size) return 0;
      const tutti = leggi(file);
      for (const [chiave, { script, impronta: imp }] of daScrivere) {
        try {
          const dati = script.createCachedData();
          tutti.set(chiave, { impronta: imp, somma: zlib.crc32(dati), dati });
        } catch (_) {}
      }
      scrivi(file, tutti);
      return daScrivere.size;
    },
  };
}

const cartellaDa = (argv) => (argv.find((a) => String(a).startsWith(ARGOMENTO)) || '').slice(ARGOMENTO.length);

module.exports = { aggancia, cartellaDa, ARGOMENTO, NOME };
