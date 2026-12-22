// Le visite aperte ma non ancora nel filo (la pagina carica ancora), tenute in un file piccolo finché il filo non le ha:
// se Filo si interrompe di colpo, all'avvio dopo entrano alla loro ora (#1810 r2). Mai per l'incognito.
// Regole delle visite: src/main/tabs/visite.js; prova: tests/visite-dopo-un-arresto.spec.mjs.

'use strict';

const path = require('node:path');
const fs = require('node:fs');

const NOME = 'visite-in-attesa.json';

function cartella() {
  const root = require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA') ||require('electron').app.getPath('userData');
  return path.join(root, 'filo');
}
const file = () => path.join(cartella(), NOME);

const aperte = new Map();
let programmata = false;
let recupero = null;

// Una scrittura per giro: dieci pagine aperte insieme sono un file solo, scritto prima che la pagina abbia finito.
function salva() {
  if (programmata) return;
  programmata = true;
  setImmediate(() => {
    programmata = false;
    try {
      if (!aperte.size) { fs.rmSync(file(), { force: true }); return; }
      require('../services/scritturaAtomica').scriviSync(file(), JSON.stringify([...aperte.values()]));
    } catch (e) { console.warn('[Filo] visite in attesa non salvate:', e?.message || e); }
  });
}

function metti(id, visita) {
  if (!id || !visita || !visita.url) return;
  aperte.set(id, { url: String(visita.url), titolo: String(visita.titolo || ''), scheda: visita.scheda ?? null, ts: visita.ts });
  salva();
}

function togli(id) {
  if (aperte.delete(id)) salva();
}

// Quelle rimaste dall'avvio di prima: entrano una volta, e non due se il filo le aveva già (l'arresto è arrivato
// dopo la scrittura nel filo e prima di togliere la riga da qui).
function recupera() {
  if (recupero) return recupero;
  let rimaste = [];
  try { rimaste = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch (_) { rimaste = []; }
  if (!Array.isArray(rimaste)) rimaste = [];
  recupero = (async () => {
    const F = require('../services/ilFilo');
    const gia = new Set((await F.pagine({ da: null, a: null }, { incognito: false })).map((p) => `${p.ts}|${p.url}`));
    let entrate = 0;
    for (const v of rimaste) {
      if (!v || typeof v.url !== 'string' || !v.url || gia.has(`${v.ts}|${v.url}`)) continue;
      await F.registraVisita({ url: v.url, titolo: v.titolo || '', scheda: v.scheda ?? undefined, ts: v.ts }, { incognito: false });
      entrate++;
    }
    salva();
    return entrate;
  })().catch((e) => { console.warn('[Filo] visite rimaste dall\'avvio di prima:', e?.message || e); return 0; });
  return recupero;
}

module.exports = { metti, togli, recupera, file };
