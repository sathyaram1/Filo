// #3041 — un'azione nuova sta tutta nel suo modulo di services/azioni/: preparazione ed esecuzione, senza toccare
// handlers.js. Qui il caricatore che l'app usa (tabellaAzioni.js) e la sentinella sul preambolo di eseguiAzioneFilo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const T = require(join(ROOT, 'src', 'main', 'services', 'tabellaAzioni.js'));

function cartellaCon(file) {
  const dir = mkdtempSync(join(tmpdir(), 'filo-azioni-'));
  for (const [nome, testo] of Object.entries(file)) writeFileSync(join(dir, nome), testo);
  return dir;
}

const FINTA = `
async function azioneFinta(action, { segnoPreparato }) {
  return { executed: true, kept: true, output: { visto: action._preparata, segnoPreparato } };
}
async function preparaFinta(action, { perEsecuzione, parole }) {
  if (parole === 'fermati') return { executed: false, kept: false, output: { error: 'fermata nella preparazione' } };
  action._preparata = 'scritta dal main';
  perEsecuzione.segnoPreparato = 42;
  return null;
}
async function primaDellUscitaFinta(action) { action.url = 'https://example.com/scelto-dal-main'; }
module.exports = {
  FINTA: azioneFinta,
  primaDellUscita: { FINTA: primaDellUscitaFinta },
  prepara: { FINTA: preparaFinta },
};
`;

// Gli stessi passi di eseguiAzioneFilo, con le stesse funzioni: prima della porta, la porta, dopo, l'esecuzione.
async function comeEseguiAzioneFilo(tabella, action, opzioni = {}) {
  const type = String(action.type).toUpperCase();
  const perEsecuzione = {};
  const tutte = { ...opzioni, type, perEsecuzione };
  const prima = await T.prepara(tabella, 'primaDellUscita', type, action, tutte);
  if (prima) return prima;
  const dopo = await T.prepara(tabella, 'prepara', type, action, tutte);
  if (dopo) return dopo;
  const esegui = Object.hasOwn(tabella.esegui, type) ? tabella.esegui[type] : null;
  return esegui ? esegui(action, { ...tutte, ...perEsecuzione }) : { executed: false, kept: false };
}

test('un modulo nuovo nella cartella delle azioni viene preparato ed eseguito, senza elenchi da toccare', async () => {
  const dir = cartellaCon({ 'finta.js': FINTA, 'leggimi.txt': 'non è un modulo' });
  try {
    const tabella = T.carica(dir);
    assert.deepEqual(Object.keys(tabella.esegui), ['FINTA']);
    const action = { type: 'finta', url: 'https://scritto-dal-modello.example/' };
    const r = await comeEseguiAzioneFilo(tabella, action);
    assert.deepEqual(r, { executed: true, kept: true, output: { visto: 'scritta dal main', segnoPreparato: 42 } });
    assert.equal(action.url, 'https://example.com/scelto-dal-main', 'la preparazione prima della porta scrive l’indirizzo');
    // Una preparazione che dice no ferma l'azione col suo esito, e l'esecuzione non parte.
    const ferma = { type: 'FINTA' };
    assert.deepEqual(await comeEseguiAzioneFilo(tabella, ferma, { parole: 'fermati' }),
      { executed: false, kept: false, output: { error: 'fermata nella preparazione' } });
    assert.equal(ferma._preparata, undefined);
    // Un tipo senza preparazione passa dritto; uno che non c'è non trova niente, nemmeno nel prototipo.
    assert.equal(await T.prepara(tabella, 'prepara', 'CONSTRUCTOR', {}, {}), null);
    assert.equal(await T.prepara(tabella, 'prepara', '__PROTO__', {}, {}), null);
    await assert.rejects(T.prepara(tabella, 'dopoIlGate', 'FINTA', {}, {}), /fase sconosciuta/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('due moduli con lo stesso tipo, o una preparazione senza esecuzione, fermano il caricamento', () => {
  const casi = [
    [{ 'a.js': FINTA, 'b.js': FINTA }, /FINTA è in due moduli/],
    [{ 'a.js': 'module.exports = { ALTRA: async () => ({}), prepara: { ALTRE: async () => null } };' }, /prepara\.ALTRE non ha un'esecuzione/],
    [{ 'a.js': 'module.exports = { ALTRA: { non: "una funzione" } };' }, /ALTRA non è una funzione/],
  ];
  for (const [file, errore] of casi) {
    const dir = cartellaCon(file);
    try { assert.throws(() => T.carica(dir), errore); } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

test('handlers.js non prepara più le azioni per tipo: chiama le due fasi intorno alla porta delle uscite', () => {
  const h = readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers.js'), 'utf8');
  const corpo = h.slice(h.indexOf('async function eseguiAzioneFilo('), h.indexOf('const Levels = globalThis.SN_ACTION_LEVELS'));
  assert.ok(corpo.length > 500, 'il preambolo di eseguiAzioneFilo non si trova più');
  assert.doesNotMatch(corpo, /\bif \(\(?type === '/, 'un ramo per tipo nel preambolo: la preparazione va nel modulo dell’azione');
  const prima = corpo.indexOf("TabellaAzioni.prepara(TABELLA, 'primaDellUscita'");
  const porta = corpo.indexOf('await controllaUscita(action');
  const dopo = corpo.indexOf("TabellaAzioni.prepara(TABELLA, 'prepara'");
  assert.ok(prima > 0 && prima < porta && porta < dopo, 'le preparazioni stanno una prima e una dopo la porta delle uscite');
  assert.doesNotMatch(h, /require\('\.\/azioni\//, 'i moduli delle azioni li legge tabellaAzioni.js dalla cartella');
  assert.match(h, /const TABELLA = TabellaAzioni\.carica\(\);\nconst AZIONI = TABELLA\.esegui;/);
});

test('le preparazioni dei moduli veri: ogni voce punta a una funzione del suo file, e chi scrive l’indirizzo sta prima della porta', () => {
  const dir = join(ROOT, 'src', 'main', 'services', 'azioni');
  const fasi = {};
  for (const nome of ['file', 'impostazioni', 'memoria', 'naviga', 'sistema', 'sveglie']) {
    const testo = readFileSync(join(dir, `${nome}.js`), 'utf8');
    for (const [, costante, fase] of [['PRIMA_DELL_USCITA', 'primaDellUscita'], ['PREPARA', 'prepara']].map((c) => [null, ...c])) {
      const m = new RegExp(`\\nconst ${costante} = \\{\\n([\\s\\S]*?)\\n\\};`).exec(testo);
      if (!m) continue;
      assert.match(testo, new RegExp(`\\n  ${fase}: ${costante},\\n`), `${nome}.js non esporta ${costante}`);
      for (const [, tipo, fn] of m[1].matchAll(/^\s+([A-Z_]+): ([^,]+),$/gm)) {
        if (/^\w+$/.test(fn)) assert.match(testo, new RegExp(`\\nasync function ${fn}\\(action\\b`), `${nome}.js: ${tipo} punta a ${fn}`);
        (fasi[fase] ||= []).push(tipo);
      }
    }
  }
  for (const t of ['NAVIGA', 'APRI_SALVATA', 'SALVA_PER_DOPO']) assert.ok(fasi.primaDellUscita.includes(t), t);
  // Il terminale spento si dice dopo la porta: un comando con un segreto si ferma per il segreto, non per il terminale.
  assert.ok(fasi.prepara.includes('ESEGUI_COMANDO'));
  const tutti = [...fasi.primaDellUscita, ...fasi.prepara];
  assert.deepEqual(tutti.filter((t, i) => tutti.indexOf(t) !== i), [], 'un tipo preparato due volte');
});
