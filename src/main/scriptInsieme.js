// Gli script consecutivi di una pagina filo:// in un file solo: cento richieste tenevano occupata la pagina più del
// codice che portano. Non cambia cosa gira né l'ordine. Prova: tests/unit/scriptInsieme.test.mjs

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');

const RADICE = path.join(__dirname, '..', '..');
const HOST = 'insieme';
// Come i preload: il pacchetto se li porta scritti da beforePack, dai sorgenti si compongono nella cartella dati.
const NEL_PACCHETTO = path.join(RADICE, 'generato', HOST);
const INDICE = 'indice.json';
const SCRIPT = '<script src="([^"]+)"></script>';
const TRATTO = new RegExp(`${SCRIPT}(?:(?:\\s|<!--(?:(?!-->)[\\s\\S])*-->)*${SCRIPT})+`, 'g');

const impronta = (testo) => createHash('sha256').update(testo).digest('hex').slice(0, 16);

/**
 * Il codice di un file da mettere insieme agli altri, o null se deve restare solo. Solo un'espressione unica (la
 * nostra IIFE): dichiarazioni in cima e 'use strict' di file varrebbero per tutti quelli dopo.
 */
function chiuso(codice) {
  const corpo = codice.replace(/^\uFEFF/, '').replace(/;\s*$/, '');
  try { new vm.Script(`void (\n${corpo}\n)`); } catch (_) { return null; }
  // Da soli, uno che cade non ferma quelli dopo.
  return `try{(\n${corpo}\n)}catch(e){reportError(e)}`;
}

/** I tratti di `html` da unire: `[{ da, a, codice }]`, posizioni nel testo. `fileDi` dà il file di un indirizzo, o null. */
function tratti(html, pagina, fileDi) {
  const out = [];
  // Una pagina con una regola sua ammette posti precisi: un posto in più la allargherebbe.
  if (/http-equiv="Content-Security-Policy"/i.test(html)) return { tratti: out, file: [] };
  const file = [];
  for (const t of html.matchAll(TRATTO)) {
    let corso = null;
    const posa = () => { if (corso && corso.pezzi.length > 1) out.push({ da: corso.da, a: corso.a, codice: `${corso.pezzi.join('\n')}\n` }); corso = null; };
    for (const m of t[0].matchAll(new RegExp(SCRIPT, 'g'))) {
      let f = null;
      try { f = fileDi(new URL(m[1], pagina)); } catch (_) {}
      if (f) file.push(f);
      let pezzo = null;
      try { pezzo = f && chiuso(fs.readFileSync(f, 'utf8')); } catch (_) {}
      if (!pezzo) { posa(); continue; }
      corso ||= { da: t.index + m.index, pezzi: [] };
      corso.pezzi.push(pezzo);
      corso.a = t.index + m.index + m[0].length;
    }
    posa();
  }
  return { tratti: out, file };
}

// Mai a metà: più Filo che partono insieme leggono un file intero.
function scriviIntero(dest, testo) {
  const prov = `${dest}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(prov, testo);
  try { fs.renameSync(prov, dest); } catch (e) { try { fs.unlinkSync(prov); } catch (_) {} if (!fs.existsSync(dest)) throw e; }
}

/** Scrive in `cartella` i file della pagina e ne dà la voce d'indice. */
function componi(cartella, chiave, html, pagina, fileDi) {
  const base = chiave.replace(/[^\w]+/g, '-');
  const t = tratti(html, pagina, fileDi);
  const voce = { html: impronta(html), file: t.file, tratti: [] };
  t.tratti.forEach(({ da, a, codice }, i) => {
    const nome = `${base}-${i}-${impronta(codice)}.js`;
    if (!fs.existsSync(path.join(cartella, nome))) scriviIntero(path.join(cartella, nome), codice);
    voce.tratti.push([da, a, nome]);
  });
  const vivi = new Set(voce.tratti.map((x) => x[2]));
  const suoi = new RegExp(`^${base}-\\d+-[0-9a-f]{16}\\.js$`);
  for (const n of fs.readdirSync(cartella)) if (suoi.test(n) && !vivi.has(n)) { try { fs.unlinkSync(path.join(cartella, n)); } catch (_) {} }
  return voce;
}

const timbro = (file) => file.map((f) => { try { const s = fs.statSync(f); return `${s.mtimeMs}:${s.size}`; } catch (_) { return '-'; } }).join('|');

/** Chi unisce le pagine di questo Filo. `cartella` è dove stanno i file; `fissa` se li ha scritti il pacchetto. */
function crea({ cartella, fissa, fileDi }) {
  let indice = {};
  try { indice = JSON.parse(fs.readFileSync(path.join(cartella, INDICE), 'utf8')); } catch (_) {}
  return function unisci(html, pagina, file, schema) {
    const chiave = path.relative(RADICE, file).split(path.sep).join('/');
    let voce = Object.prototype.hasOwnProperty.call(indice, chiave) ? indice[chiave] : null;
    if (!fissa && (!voce || voce.html !== impronta(html) || voce.timbro !== timbro(voce.file) || voce.tratti.some((t) => !fs.existsSync(path.join(cartella, t[2]))))) {
      try {
        voce = componi(cartella, chiave, html, pagina, fileDi);
        voce.timbro = timbro(voce.file);
        indice[chiave] = voce;
        scriviIntero(path.join(cartella, INDICE), JSON.stringify(indice));
      } catch (e) {
        // Separati funzionano come sempre.
        console.warn('[Filo script insieme]', e?.message || e);
        return html;
      }
    }
    if (!voce) return html;
    let out = '';
    let fin = 0;
    for (const [da, a, nome] of voce.tratti) { out += `${html.slice(fin, da)}<script src="${schema}://${HOST}/${nome}"></script>`; fin = a; }
    return out + html.slice(fin);
  };
}

/**
 * Per beforePack: scrive tutte le pagine da zero, con lo stesso esito a ogni giro. Coi `timbri` la cartella vale per un
 * Filo dai sorgenti: il banco parte così, o misurerebbe la composizione, che chi installa Filo non fa mai.
 */
function perIlPacchetto(pagine, fileDi, { cartella = NEL_PACCHETTO, timbri = false } = {}) {
  fs.rmSync(cartella, { recursive: true, force: true });
  fs.mkdirSync(cartella, { recursive: true });
  const indice = {};
  for (const { pagina, file } of pagine) {
    const chiave = path.relative(RADICE, file).split(path.sep).join('/');
    const voce = componi(cartella, chiave, fs.readFileSync(file, 'utf8'), pagina, fileDi);
    if (timbri) indice[chiave] = { ...voce, timbro: timbro(voce.file) };
    else if (voce.tratti.length) indice[chiave] = { tratti: voce.tratti };
  }
  fs.writeFileSync(path.join(cartella, INDICE), JSON.stringify(indice));
  return indice;
}

module.exports = { HOST, NEL_PACCHETTO, INDICE, chiuso, tratti, crea, perIlPacchetto };
