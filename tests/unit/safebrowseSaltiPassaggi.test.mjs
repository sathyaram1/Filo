// #1309 e #1310.2 sulla scheda finta col mixin vero: i passaggi di un reindirizzamento chiesti alla lista, i verdetti
// tardivi per documento, i salti automatici di fila. Il percorso vero: tests/safebrowse-salti-e-passaggi.spec.mjs.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SB = require('../../src/main/services/safebrowse/index.js');
const { SALTI_SOSPETTI } = require('../../src/main/services/safebrowse/engine.js');
const { installSafebrowse } = require('../../src/main/tabs/tabSafebrowse.js');

globalThis.SN_SAFEBROWSE = SB;

let giudizi;
beforeEach(() => {
  for (const c of Object.values(SB._caches)) c.m.clear();
  SB._azzeraFermo();
  giudizi = [];
  SB.setProviders({ gsb: null, gsbPeek: null, rdap: null, ct: null, sandbox: null, destinazione: null,
    llm: async (meta) => { giudizi.push(meta.host); return { suspicious: false, reason: null }; } });
  SB.impostaFidati([]);
});

function scheda() {
  class Schede {}
  installSafebrowse(Schede);
  const s = new Schede();
  s.activeId = 1;
  s.layout = () => {};
  s._sbFidati = () => {};
  const pagina = { url: 'about:blank' };
  const wc = { getURL: () => pagina.url, isDestroyed: () => false, on() {}, once() {} };
  const tab = { id: 1, isInternal: false, view: { webContents: wc } };
  s.tabs = [tab];
  // Una navigazione della pagina intera come la vede il main: partenza, reindirizzamenti, arrivo.
  const naviga = (passi, { da = 'https://pagina-prima.it/', gesto = false } = {}) => {
    s._sbInizioNavigazione(tab, wc, { url: passi[0], isMainFrame: true, isSameDocument: false, initiator: da ? { url: da } : null });
    if (gesto) tab._sbNav.gesto = true;
    for (const p of passi.slice(1)) s._sbReindirizzata(tab, p, true);
    pagina.url = passi[passi.length - 1];
    s._sbOnNavigate(tab, pagina.url);
  };
  return { s, tab, pagina, naviga };
}

test('un passaggio in lista del reindirizzamento fa avvisare la pagina d\'arrivo, nominandolo', async () => {
  const chieste = [];
  SB.setProviders({ gsb: async (u) => { chieste.push(u); return { listed: u.includes('passaggio-truffa'), category: 'phishing' }; } });
  const { tab, naviga } = scheda();
  naviga(['https://corto.example/x', 'https://passaggio-truffa.com/r?id=1', 'https://pagina-pulita.it/accesso']);
  await SB._settled();
  assert.deepEqual(chieste.sort(), ['https://corto.example/x', 'https://pagina-pulita.it/accesso', 'https://passaggio-truffa.com/r?id=1'].sort());
  assert.equal(tab.sbAvviso && tab.sbAvviso.level, 'pericoloso');
  assert.equal(tab.sbAvviso.message.title, 'Link segnalato come pericoloso');
  assert.match(tab.sbAvviso.message.body, /passa da passaggio-truffa\.com\/r/);
  assert.equal(tab.sbAvviso.url, 'https://pagina-pulita.it/accesso');
});

test('il verdetto della lista arrivato tardi non copre la pagina pulita dove la scheda è passata', async () => {
  const lenti = [];
  SB.setProviders({ gsb: (u) => new Promise((ok) => { lenti.push(() => ok({ listed: u.endsWith('/in-lista'), category: 'phishing' })); }) });
  const { tab, naviga } = scheda();
  naviga(['https://stesso-sito.it/in-lista']);
  naviga(['https://stesso-sito.it/pulita'], { gesto: true });
  for (const r of lenti) r();
  await SB._settled();
  assert.equal(tab.sbAvviso || null, null);
  assert.equal(tab.sbLevel, 'safe');
});

test('un cambio d\'indirizzo senza ricarica passa dalla lista e avvisa; la pagina pulita non perde l\'avviso che ha', async () => {
  SB.setProviders({ gsb: async (u) => ({ listed: u.endsWith('/conto/verifica'), category: 'phishing' }) });
  const { s, tab, naviga, pagina } = scheda();
  naviga(['https://app-singola.it/']);
  await SB._settled();
  assert.equal(tab.sbAvviso || null, null);
  pagina.url = 'https://app-singola.it/conto/verifica';
  s._sbInPagina(tab, pagina.url);
  await SB._settled();
  assert.equal(tab.sbAvviso && tab.sbAvviso.level, 'pericoloso');
  pagina.url = 'https://app-singola.it/';
  s._sbInPagina(tab, pagina.url);
  await SB._settled();
  assert.equal(tab.sbAvviso && tab.sbAvviso.level, 'pericoloso', 'un altro indirizzo dello stesso documento non toglie l\'avviso');
  assert.deepEqual(giudizi, [], 'senza modello');
});

test('oltre la soglia di salti automatici di fila la pagina d\'arrivo è sospetta, senza modello', async () => {
  const { tab, naviga } = scheda();
  // Ogni tappa chiede una password su una piattaforma dove ogni sotto-indirizzo è di un altro: il giudizio parte.
  for (let i = 1; i <= SALTI_SOSPETTI + 4; i++) {
    naviga([`https://tappa${i}.surge.sh/`], { da: i === 1 ? '' : `https://tappa${i - 1}.surge.sh/` });
    tab._sbDoc.indizi.hasPassword = true;
    s_get(tab, `https://tappa${i}.surge.sh/`);
  }
  await SB._settled();
  assert.equal(tab.sbAvviso && tab.sbAvviso.level, 'sospetto');
  assert.equal(tab.sbAvviso.message.title, 'Arrivata dopo troppi salti');
  assert.match(tab.sbAvviso.message.body, new RegExp(`${SALTI_SOSPETTI + 3} volte di fila`));
  assert.ok(giudizi.length <= SALTI_SOSPETTI, `giudizi: ${giudizi.length}`);
  for (let i = SALTI_SOSPETTI + 2; i <= SALTI_SOSPETTI + 4; i++) assert.ok(!giudizi.includes(`tappa${i}.surge.sh`), `tappa${i}`);
});

// Il content script che chiede il verdetto con la password a schermo, come safebrowseGet.
let ultimo = null;
function s_get(tab, url) { ultimo.safebrowseGet(tab.id, url, { hasPassword: true }); }

test('un accesso che rimbalza 5 volte, un salto per clic e una pagina che si ricarica da sé non fanno salti sospetti', async () => {
  const { s, tab, naviga } = scheda();
  for (let i = 1; i <= 5; i++) naviga([`https://sso${i}.esempio.it/`], { da: `https://sso${i - 1}.esempio.it/` });
  assert.equal(tab.sbLevel, 'safe');
  assert.equal(tab._sbSalti.n, 5);
  naviga(['https://cliccato.esempio.it/'], { gesto: true });
  assert.equal(tab._sbSalti.n, 0);
  for (let i = 0; i < SALTI_SOSPETTI + 5; i++) naviga(['https://cruscotto.esempio.it/'], { da: 'https://cruscotto.esempio.it/' });
  assert.equal(tab._sbSalti.n, 1, 'la stessa pagina ricaricata non è un salto nuovo');
  assert.equal(tab.sbLevel, 'safe');
  void s;
});

beforeEach(() => { ultimo = null; });
const scheda0 = scheda;
// Ogni scheda creata è quella a cui parla s_get.
// eslint-disable-next-line no-func-assign
scheda = undefined;
