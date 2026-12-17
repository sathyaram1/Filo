// Il tetto di un esito e il budget di un turno (SPEC-CONTESTO § Gli esiti degli strumenti, #1563.1): le pagine, la busta
// che resta chiusa a pezzi, il deposito del main con filo(esito), il sospetto che segue le pagine, i campi e la stima.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/capabilities.js');
require('../../src/shared/constants.js');
require('../../src/shared/contenutoEsterno.js');
require('../../src/shared/filoContesto.js');
require('../../src/shared/filoCompattazione.js');
require('../../src/shared/cambi.js');
require('../../src/shared/actionLevels.js');
require('../../src/shared/actionTools.js');
require('../../src/shared/urlExfil.js');
const Esiti = require('../../src/main/services/esitiAPagine.js');

const FC = globalThis.SN_FILO_CONTESTO;
const AL = globalThis.SN_ACTION_LEVELS;

const lungo = (righe, riga = 'una riga di testo che si ripete per fare volume\n') => riga.repeat(righe);

test('un esito sotto il tetto passa intero; sopra, a pagine che stanno nel tetto e rimesse insieme ridanno il testo', () => {
  assert.deepEqual(FC.pagineDellEsito('corto', 20000), ['corto']);
  assert.equal(FC.TETTI_DI_SERIE.esito, 20000);
  const testo = lungo(3000);
  const pagine = FC.pagineDellEsito(testo, 20000);
  assert.ok(pagine.length >= 3, `pagine: ${pagine.length}`);
  for (const p of pagine) assert.ok(p.length <= 20000 * FC.CARATTERI_PER_TOKEN, `pagina di ${p.length} caratteri`);
  assert.equal(pagine.join(''), testo, 'niente si perde fra una pagina e l\'altra');
  assert.ok(pagine.slice(0, -1).every((p) => p.endsWith('\n')), 'il taglio cade a un a capo');
  const prima = FC.paginaDellEsito(pagine, 1, 'esito-x');
  assert.match(prima, new RegExp(`pagina 1 di ${pagine.length}\\. Il seguito con filo\\(esito\\) id "esito-x" e da 2`));
  assert.ok(prima.length <= 20000 * FC.CARATTERI_PER_TOKEN, 'con la riga del seguito la pagina sta ancora nel tetto');
  assert.match(FC.paginaDellEsito(pagine, pagine.length, 'esito-x'), /È l'ultima\.\]$/);
});

test('una busta tagliata a metà si chiude a fine pagina e si riapre in testa alla dopo; mai un taglio dentro una marcatura', () => {
  const testo = `prima\n<<<PAGINA_WEB>>>\n${lungo(2000)}<<<FINE_PAGINA_WEB>>>\ndopo`;
  const pagine = FC.pagineDellEsito(testo, 5000);
  assert.ok(pagine.length >= 2);
  for (const [i, p] of pagine.entries()) {
    const aperte = (p.match(/<<<PAGINA_WEB>>>/g) || []).length;
    const chiuse = (p.match(/<<<FINE_PAGINA_WEB>>>/g) || []).length;
    assert.equal(aperte, chiuse, `pagina ${i + 1}: ogni busta aperta si chiude`);
    if (i > 0) assert.ok(p.startsWith('<<<PAGINA_WEB>>>\n'), `pagina ${i + 1}: il testo di fuori riparte dentro la busta`);
  }
  assert.ok(pagine[pagine.length - 1].endsWith('<<<FINE_PAGINA_WEB>>>\ndopo'));
  // Una marcatura a cavallo del punto di taglio resta intera nella pagina dopo.
  const max = 1000 * FC.CARATTERI_PER_TOKEN - 400;
  const aCavallo = `${'x'.repeat(max - 5)}<<<FINE_PAGINA_WEB>>>`;
  const p2 = FC.pagineDellEsito(`<<<PAGINA_WEB>>>${aCavallo}${'y'.repeat(3000)}`, 1000);
  assert.ok(p2.every((p) => !/<<<[A-Z_]*$/.test(p.replace(/\n<<<FINE_PAGINA_WEB>>>$/, ''))), 'nessuna pagina finisce a metà marcatura');
  // Un'emoji non si spezza a metà.
  const emoji = FC.pagineDellEsito('😀'.repeat(3000), 1000);
  assert.ok(emoji.every((p) => !/[\uD800-\uDBFF]$/.test(p) && !/^[\uDC00-\uDFFF]/.test(p)));
});

test('il deposito: stesso esito, stessa pagina; filo(esito) dà il seguito, rifiuta numeri fuori e non passa fra incognito e no', () => {
  Esiti.svuota();
  const testo = lungo(3000);
  const fonte = { classe: 5, campo: 'web', chiave: 'web:pagina', motivo: 'ho letto una pagina' };
  const prima = Esiti.nelTetto(testo, { tetto: 20000, fonte, tipo: 'LEGGI_PAGINA' });
  assert.equal(Esiti.nelTetto(testo, { tetto: 20000, fonte, tipo: 'LEGGI_PAGINA' }), prima, 'la cache ritrova lo stesso testo');
  const id = prima.match(/id "([^"]+)"/)[1];
  const due = Esiti.pagina(id, 2);
  assert.equal(due.ok, true);
  assert.match(due.testo, /pagina 2 di \d+/);
  assert.deepEqual(due.fonte, fonte, 'la pagina porta il sospetto dell\'esito intero');
  assert.equal(Esiti.pagina(id, '').pagina, 2, 'senza numero, la pagina dopo la prima');
  assert.equal(Esiti.pagina(id, 99).motivo, 'fuori');
  assert.equal(Esiti.pagina(id, 2, { incognito: true }).motivo, 'perso', 'da una chat in incognito non si legge');
  assert.equal(Esiti.pagina('esito-nessuno', 2).motivo, 'perso');
  assert.equal(Esiti.nelTetto('breve', { tetto: 20000 }), 'breve');
  // Pieno, il deposito lascia andare i più vecchi.
  for (let i = 0; i <= Esiti.MAX_ESITI; i++) Esiti.nelTetto(`${i}\n${lungo(1200)}`, { tetto: 5000 });
  assert.equal(Esiti.pagina(id, 2).motivo, 'perso');
});

test('filo(esito) è una lettura a costo 0 col sospetto dell\'esito, sta fra gli strumenti e le uscite la leggono di fuori', () => {
  const a = { type: 'LEGGI_ESITO', id: 'esito-a', da: 2, _output: { esitoLungo: 'esito-a', pagina: 2, pagine: 3, testo: 'seguito', fonte: { classe: 5, campo: 'web', chiave: 'web:pagina', motivo: 'x' } } };
  assert.equal(AL.costoFor(a), 0);
  assert.ok(AL.diSolaLettura('LEGGI_ESITO'));
  assert.equal(AL.fonteDi(a).classe, 5);
  assert.equal(AL.fonteDi({ ...a, _output: { ...a._output, fonte: null } }), null, 'un esito di Filo resta pulito');
  assert.equal(globalThis.SN_URL_EXFIL.contestoDaAzioni([a]).nonFidato, true);
  const T = globalThis.SN_ACTION_TOOLS;
  const filo = T.definitions().find((t) => t.function.name === 'filo');
  assert.ok(filo.function.parameters.properties.azione.enum.includes('esito'));
  const [azione] = T.toolCallsToActions([{ id: 'c1', name: 'filo', arguments: JSON.stringify({ azione: 'esito', id: 'esito-a', da: 2 }) }]);
  assert.equal(azione.type, 'LEGGI_ESITO');
  assert.equal(azione.id, 'esito-a');
});

test('il budget di un turno: il primo giro parte sempre, gli altri finché stanno nel budget, una stima mancata vale il minimo', () => {
  assert.equal(FC.TETTI_DI_SERIE.budget, 2000000);
  assert.equal(FC.giroNelBudget({ spesi: 5e6, prossima: 1e6, budget: 100000, primo: true }), true);
  assert.equal(FC.giroNelBudget({ spesi: 1950000, prossima: 50000 }), true);
  assert.equal(FC.giroNelBudget({ spesi: 1950000, prossima: 50001 }), false);
  assert.equal(FC.giroNelBudget({ spesi: 1999500, prossima: 0 }), false, 'senza stima conta il minimo');
  // Tredici giri da 40.000 token stanno nel budget di serie: i 12 giri non sono più il tetto.
  let spesi = 0;
  let giri = 0;
  while (FC.giroNelBudget({ spesi, prossima: 40000, primo: giri === 0 })) { spesi += 40000; giri += 1; }
  assert.ok(giri > 12, `giri: ${giri}`);
});

test('tetto di un esito e budget si cambiano in Preferenze, nei Modelli predefiniti e a parole, dentro i loro limiti', () => {
  assert.ok(FC.NUMERI_DEI_TETTI.includes('esito') && FC.NUMERI_DEI_TETTI.includes('budget'));
  assert.equal(FC.campoDelTetto('esito'), 'contestoEsito');
  assert.equal(FC.campoDelTetto('budget'), 'contestoBudget');
  const t = FC.tetti({ esito: 5000 }, { budget: 300000 });
  assert.equal(t.esito, 5000);
  assert.equal(t.da.esito, 'utente');
  assert.equal(t.budget, 300000);
  assert.equal(t.da.budget, 'predefiniti');
  assert.equal(FC.tetti({}, {}).budget, 2000000);
  assert.equal(FC.numeroDelTetto('budget', '10'), FC.LIMITI.budget[0]);
  globalThis.self = globalThis;
  for (const m of ['timeFormat', 'storage', 'themeTokens', 'tabColor', 'ttsVoices', 'filoMemory', 'preferences']) require(`../../src/shared/${m}.js`);
  const P = globalThis.SN_PREF;
  const K = globalThis.SN_CAMBI;
  assert.deepEqual(P.buildPreferencePartial('tetto di un esito', '30 mila').partial, { contestoFilo: { esito: 30000 } });
  assert.deepEqual(P.buildPreferencePartial('budget di un messaggio', '5 milioni').partial, { contestoFilo: { budget: 5000000 } });
  assert.deepEqual(P.buildPreferencePartial('budget_messaggio', 'predefinito').partial, { contestoFilo: { budget: null } });
  assert.equal(K.fraseCambio({ chiave: 'contestoFilo.budget', prima: null, dopo: 500000 }),
    'budget in token di un messaggio della chat: come i predefiniti → 500.000 token');
});

test('la stima accanto al budget dice il costo di un messaggio che lo usa tutto e il peso di un esito al tetto', () => {
  const prezzo = { prompt: 0.1e-6, completion: 0.5e-6, cacheRead: 0.01e-6 };
  const r = globalThis.SN_FILO_COMPATTAZIONE.stimaBudget({ budget: 2000000, esito: 20000, soglia: 70000, base: 19000, prezzoChat: prezzo });
  assert.ok(r.giri >= 20 && r.giri <= 40, `giri: ${r.giri}`);
  assert.ok(r.usd > 0.01 && r.usd < 0.2, `usd: ${r.usd}`);
  assert.match(r.testo, /^Un messaggio che usa tutto il budget fa circa \d+ giri: al più circa [\d,]+ \$ e \d+ min di modello\. Un esito lungo quanto il tetto costa circa [\d,]+ \$ quando arriva e [\d,]+ \$ a ogni messaggio dopo/);
  const doppio = globalThis.SN_FILO_COMPATTAZIONE.stimaBudget({ budget: 4000000, esito: 20000, soglia: 70000, base: 19000, prezzoChat: prezzo });
  assert.ok(doppio.usd > r.usd * 1.8, 'la stima segue il budget scritto');
  assert.equal(globalThis.SN_FILO_COMPATTAZIONE.stimaBudget({ budget: 2000000, prezzoChat: null }), null);
});
