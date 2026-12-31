// La cache V8 dei moduli che il preload delle pagine interne chiede con require (#3183): nel renderer Node la sua non la
// usa, e ogni pagina ricompilava un megabyte e mezzo di content script. Se qualcosa non torna, compila Node come prima.
// Il pacco sta nella cartella che dà il main (cacheCodice.js). Prove: tests/unit/codiceCompilato.test.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const v8 = require('node:v8');
const vm = require('node:vm');
const zlib = require('node:zlib');

const ARGOMENTO = '--filo-codice-compilato=';
const NOME = 'pagine.bin';
const SRC = path.join(__dirname, '..') + path.sep;

// V8 rifiuta da sé la cache di un altro motore o di altre opzioni; del testo guarda solo la lunghezza.
const impronta = (testo) => `${testo.length}:${zlib.crc32(testo)}`;
const segno = () => `${process.versions.v8}:${process.arch}:${v8.cachedDataVersionTag()}`;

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

/** Aggancia la cache ai require di questa pagina, o torna null. `cartella` vuota: resta la strada di Node. */
function aggancia(cartella, Module = require('node:module')) {
  if (!cartella || typeof Module.prototype?._compile !== 'function') return null;
  const file = path.join(cartella, NOME);
  const presi = leggi(file);
  const nuovi = new Map();
  const diNode = Module.prototype._compile;

  Module.prototype._compile = function compila(testo, nome, formato) {
    if (typeof testo !== 'string' || !nome.startsWith(SRC) || !nome.endsWith('.js') || (formato && formato !== 'commonjs')) {
      return diNode.call(this, testo, nome, formato);
    }
    let fn;
    try {
      const chiave = path.relative(SRC, nome);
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
    // L'involucro di Electron prende anche process, global e Buffer, che dopo il preload spariscono dalla pagina.
    return fn.call(this.exports, this.exports, chiedi, this, nome, path.dirname(nome), process, global, Buffer);
  };

  return {
    /** Finiti i require della pagina: si torna alla strada di Node e si lascia il pacco letto. */
    finiti() {
      Module.prototype._compile = diNode;
      presi.clear();
      return nuovi.size;
    },
    /** A pagina ferma (il codice già eseguito entra nella cache): scrive i moduli che mancavano accanto a quelli che c'erano. */
    salva() {
      if (!nuovi.size) return 0;
      const tutti = leggi(file);
      for (const [chiave, { script, impronta: imp }] of nuovi) {
        try {
          const dati = script.createCachedData();
          tutti.set(chiave, { impronta: imp, somma: zlib.crc32(dati), dati });
        } catch (_) {}
      }
      const quanti = nuovi.size;
      nuovi.clear();
      scrivi(file, tutti);
      return quanti;
    },
  };
}

const cartellaDa = (argv) => (argv.find((a) => String(a).startsWith(ARGOMENTO)) || '').slice(ARGOMENTO.length);

module.exports = { aggancia, cartellaDa, ARGOMENTO, NOME };
