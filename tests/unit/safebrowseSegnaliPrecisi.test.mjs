// #1809 — gli avvisi di pagina più precisi: niente «travestito» su un file di codice mostrato come testo, niente «Dati in
// chiaro» dove il browser cifra comunque l'invio, il travestito di un dominio giovane fermato come pericoloso anche dopo
// il clic, e «Continua» che tace solo i segnali dell'avviso chiuso. Il percorso vero: tests/safebrowse-segnali-pagina.spec.mjs.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SB = require('../../src/main/services/safebrowse/index.js');
const { installSafebrowse } = require('../../src/main/tabs/tabSafebrowse.js');

globalThis.SN_SAFEBROWSE = SB;

beforeEach(() => {
  for (const c of Object.values(SB._caches)) c.m.clear();
  SB.setProviders({ gsb: null, gsbPeek: null, rdap: null, ct: null, llm: null, sandbox: null, destinazione: null });
  SB.impostaFidati([]);
  SB.cifratura._svuota();
});

test('un file di codice col nome a due punti mostrato come pagina non è un programma travestito; scaricato sì', () => {
  assert.equal(SB.evaluate('https://github.com/utente/progetto/blob/main/icone.svg.js').level, 'safe');
  assert.equal(SB.evaluate('https://sito-qualunque.it/dati.json.js').level, 'safe');
  assert.equal(SB.evaluate('https://sito-qualunque.it/backup.tar.sh').level, 'safe');
  assert.equal(SB.checkLink('https://sito-qualunque.it/backup.tar.sh'), null);
  // Lo scaricamento parte davvero: il nome conta come prima.
  const sh = SB.checkLink('https://sito-qualunque.it/backup.tar.sh', 'backup.tar.sh', true);
  assert.equal(sh && sh.level, 'sospetto');
  assert.match(sh.message.body, /«backup\.tar\.sh»: sembra un documento, ma è un programma/);
  assert.equal(SB.evaluate('https://sito-qualunque.it/', { downloadName: 'icone.svg.js' }).level, 'sospetto');
  // I programmi che il browser non mostra restano travestiti già dall'indirizzo.
  assert.equal(SB.evaluate('https://documenti-fattura.it/fattura.pdf.exe').level, 'sospetto');
  assert.equal(SB.checkLink('https://documenti-fattura.it/ricevuta.jpg.scr').level, 'sospetto');
  assert.equal(SB.evaluate('https://documenti-fattura.it/setup.pdf.msi').level, 'sospetto');
});

// Una scheda finta col mixin vero: l'avviso è quello che la vista disegnerebbe.
function scheda({ incognito = false } = {}) {
  class Schede {}
  installSafebrowse(Schede);
  const s = new Schede();
  s.incognito = incognito;
  s.activeId = 1;
  s.layout = () => {};
  const fidati = [];
  // Come sitiFidati: in incognito il sito non entra nell'elenco.
  s._sbFidati = (k) => { if (!incognito) { fidati.push(k); SB.impostaFidati(fidati); } };
  s._dropTab = () => {};
  const pagina = { url: 'https://banca-esempio.it/accesso' };
  const wc = { getURL: () => pagina.url, isDestroyed: () => false, on() {}, once() {} };
  const tab = { id: 1, isInternal: false, view: { webContents: wc } };
  s.tabs = [tab];
  const mostra = (url, ctx, rete = {}) => {
    pagina.url = url;
    s._sbMostra(tab, url, s._sbApplyState(tab, SB.evaluate(url, ctx, rete)));
    return tab.sbAvviso ? tab.sbAvviso.message.title : null;
  };
  return { s, tab, pagina, mostra, fidati };
}

for (const incognito of [false, true]) {
  test(`${incognito ? 'in incognito' : 'fuori incognito'}: chiusi «Dati in chiaro», il programma partito da solo dopo avvisa`, () => {
    const { s, tab, mostra } = scheda({ incognito });
    const url = 'https://banca-esempio.it/accesso';
    assert.equal(mostra(url, { hasPassword: true, insecureForm: true }), 'Dati in chiaro');
    s._sbScelta(tab, 'continua');
    assert.equal(tab.sbAvviso, null);
    // Lo stesso segnale non torna.
    assert.equal(mostra(url, { hasPassword: true, insecureForm: true }), null);
    assert.equal(mostra(url, { hasPassword: true, insecureForm: true, autoDownload: 'setup.exe' }), 'Scaricamento partito da solo');
    assert.equal(tab.sbAvviso.level, 'sospetto');
    assert.match(tab.sbAvviso.message.body, /ha avviato da sola lo scaricamento/);
  });
}

test('chiuso «Scaricamento partito da solo», il file travestito offerto dopo avvisa; chiusa la pagina di un utente, il programma partito da solo avvisa', () => {
  const { s, tab, mostra } = scheda({ incognito: true });
  const url = 'https://scarica-subito.it/';
  assert.equal(mostra(url, { autoDownload: 'setup.exe' }), 'Scaricamento partito da solo');
  s._sbScelta(tab, 'continua');
  assert.ok(mostra(url, { autoDownload: 'setup.exe', downloadName: 'fattura.pdf.exe' }));
  assert.match(tab.sbAvviso.message.body, /«fattura\.pdf\.exe», che sembra un documento ma è un programma/);

  const b = scheda({ incognito: true });
  const ospitata = 'https://sites.google.com/view/pagina-prova/';
  const sus = { llm: { suspicious: true, reason: null } };
  assert.equal(b.mostra(ospitata, {}, sus), 'Pagina pubblicata da un utente');
  b.s._sbScelta(b.tab, 'continua');
  assert.equal(b.mostra(ospitata, {}, sus), null);
  assert.equal(b.mostra(ospitata, { autoDownload: 'setup.exe' }, sus), 'Scaricamento partito da solo');
});

test('fuori incognito il «Continua» su un avviso del sito lo rende fidato: un altro segnale solo sospetto del sito resta muto (D47)', () => {
  const { s, tab, mostra, fidati } = scheda();
  const url = 'http://area-clienti-esempio.it/';
  assert.equal(mostra(url, {}, { ageDays: 5 }), 'Dominio registrato da poco');
  s._sbScelta(tab, 'continua');
  assert.deepEqual(fidati, ['area-clienti-esempio.it']);
  assert.equal(mostra(url, { hasPassword: true }, { ageDays: 5 }), null);
  // In incognito il sito non diventa fidato: tace lo stesso segnale (la password è solo un rinforzo), un file no.
  SB.impostaFidati([]);
  const inc = scheda({ incognito: true });
  assert.equal(inc.mostra(url, {}, { ageDays: 5 }), 'Dominio registrato da poco');
  inc.s._sbScelta(inc.tab, 'continua');
  assert.equal(inc.mostra(url, { hasPassword: true }, { ageDays: 5 }), null);
  assert.equal(inc.mostra(url, { downloadName: 'fattura.pdf.exe' }, { ageDays: 5 }), 'Programma travestito da documento');
});

test('il «confermo» su un link sosia non torna ad avvisare quando la pagina aperta chiede la password', () => {
  const { s, tab, mostra } = scheda();
  const url = 'https://paypa1.com/login';
  let aperto = 0;
  s._sbPrimaDelClic(tab, url, (segna) => { aperto++; segna(tab); }, { daFilo: true });
  assert.equal(tab.sbAvviso.level, 'pericoloso');
  s._sbScelta(tab, 'procedi', { testo: 'confermo' });
  assert.equal(aperto, 1);
  assert.equal(mostra(url, { hasPassword: true }), null);
});

test('un avviso «pericoloso» nuovo compare dopo un «Continua» e dopo un «confermo» su un pericolo diverso', () => {
  const { s, tab, mostra } = scheda();
  const url = 'https://scarica-giovane.it/';
  assert.equal(mostra(url, { hasPassword: true, insecureForm: true }), 'Dati in chiaro');
  s._sbScelta(tab, 'continua');
  mostra(url, { hasPassword: true, insecureForm: true, autoDownload: 'aggiorna.exe' }, { ageDays: 3 });
  assert.equal(tab.sbAvviso && tab.sbAvviso.level, 'pericoloso');
  s._sbScelta(tab, 'procedi', { testo: 'confermo' });
  assert.equal(tab.sbAvviso, null);
  // Lo stesso pericolo confermato non torna; uno nuovo sì.
  assert.equal(mostra(url, { hasPassword: true, insecureForm: true, autoDownload: 'aggiorna.exe' }, { ageDays: 3 }), null);
  mostra(url, { hasPassword: true, insecureForm: true, autoDownload: 'aggiorna.exe', downloadName: 'fattura.pdf.exe' }, { ageDays: 3 });
  assert.equal(tab.sbAvviso && tab.sbAvviso.level, 'pericoloso');
});

// #1809 r1 — età, certificato e giudizio AI che arrivano dopo il «Continua» dicono di più sul sito, non riaprono l'avviso.
for (const incognito of [false, true]) {
  test(`${incognito ? 'in incognito' : 'fuori incognito'}: i controlli arrivati dopo il «Continua» non riaprono «Dati in chiaro»`, () => {
    const { s, tab, mostra } = scheda({ incognito });
    const url = 'https://banca-fretta.it/accesso';
    const modulo = { hasPassword: true, insecureForm: true };
    assert.equal(mostra(url, modulo), 'Dati in chiaro');
    s._sbScelta(tab, 'continua');
    assert.equal(mostra(url, modulo, { ageDays: 3 }), null);
    assert.equal(mostra(url, modulo, { ageDays: 3, llm: { suspicious: true, reason: 'Imita una banca.' } }), null);
    assert.equal(mostra(url, modulo, { ageDays: 3, cert: { status: 'self_signed' } }), null);
    // Solo l'età, senza il modulo (lo scaricamento di un programma qualunque, giudicato dal suo indirizzo): tace anche lei.
    assert.equal(mostra(url, {}, { ageDays: 3 }), null);
    // Un fatto nuovo della pagina avvisa ancora.
    assert.equal(mostra(url, { ...modulo, downloadName: 'fattura.pdf.exe' }, { ageDays: 900 }), 'Programma travestito da documento');
    assert.match(tab.sbAvviso.message.body, /fattura\.pdf\.exe/);
  });
}

test('chi chiude senza un avviso davanti tace tutto il sito nella scheda, come prima', () => {
  const { s, tab } = scheda();
  s.safebrowseDismiss(tab.id, 'https://scarica-subito.it/');
  assert.equal(s._sbApplyState(tab, SB.evaluate('https://scarica-subito.it/', { autoDownload: 'setup.exe' })).level, 'safe');
});

// #814.13 — l'avviso che ferma il file prima che scenda: l'età del dominio arriva dopo il clic e lo alza a pericoloso.
function conEta(giorni) {
  let rispondi;
  const chieste = [];
  SB.setProviders({ rdap: (reg) => { chieste.push(reg); return new Promise((ok) => { rispondi = () => ok(giorni); }); } });
  return { chieste, rispondi: () => rispondi() };
}
const attesa = () => new Promise((r) => setImmediate(r));

test('file travestito su un dominio di due giorni: l\'avviso sale a pericoloso, e «Continua» premuto prima non lo fa scendere', async () => {
  const eta = conEta(2);
  const { s, tab } = scheda();
  let aperto = 0;
  const url = 'https://fatture-nuove.it/scarica/fattura.pdf.exe';
  assert.equal(s._sbPrimaDelClic(tab, url, () => { aperto++; }, { daFilo: true }), true);
  assert.equal(tab.sbAvviso.level, 'sospetto');
  s._sbScelta(tab, 'continua');
  await attesa();
  assert.deepEqual(eta.chieste, ['fatture-nuove.it']);
  assert.equal(aperto, 0, 'la scelta aspetta l\'età');
  eta.rispondi();
  await SB._settled();
  await attesa();
  assert.equal(tab.sbAvviso.level, 'pericoloso');
  assert.match(tab.sbAvviso.message.body, /registrato 2 giorni fa/);
  assert.equal(aperto, 0);
  s._sbScelta(tab, 'continua');
  assert.equal(aperto, 0, 'su un pericoloso «Continua» non vale');
  s._sbScelta(tab, 'procedi', { testo: 'confermo' });
  assert.equal(aperto, 1);
  // Cliccato di nuovo: l'età è nota, l'avviso è subito pericoloso.
  tab.sbAvviso = null;
  s._sbPrimaDelClic(tab, url, () => {}, { daFilo: true });
  assert.equal(tab.sbAvviso.level, 'pericoloso');
});

test('lo stesso file su un dominio vecchio resta sospetto, e «Continua» lo fa scendere appena l\'età è arrivata', async () => {
  const eta = conEta(900);
  const { s, tab } = scheda();
  let aperto = 0;
  s._sbPrimaDelClic(tab, 'https://fatture-online.it/fattura.pdf.exe', () => { aperto++; }, { daFilo: true });
  s._sbScelta(tab, 'continua');
  await attesa();
  assert.equal(aperto, 0);
  eta.rispondi();
  await SB._settled();
  await attesa();
  assert.equal(aperto, 1);
  assert.equal(tab.sbAvviso, null);
});

test('l\'età si chiede solo dopo un clic su un avviso: un link pulito o un sito della whitelist no', () => {
  const eta = conEta(2);
  const { s, tab } = scheda();
  assert.equal(s._sbPrimaDelClic(tab, 'https://notizie-qualunque.it/articolo', () => {}, { daFilo: true }), false);
  s._sbPrimaDelClic(tab, 'https://github.com/a/b/fattura.pdf.exe', () => {}, { daFilo: true });
  assert.deepEqual(eta.chieste, []);
});

// Un riquadro come lo dà Electron (WebFrameMain): l'indirizzo di adesso, chi lo contiene, e il suo numero.
let numeroRiquadro = 0;
const riquadro = (url, parent = null) => ({ url, parent, processId: 7, routingId: ++numeroRiquadro });
// Il riquadro come arriva: la risposta con le sue intestazioni, poi il commit del documento.
function arriva(url, intestazioni = {}, parent = null) {
  const f = riquadro(url, parent);
  SB.cifratura.registraRisposta({ url, responseHeaders: intestazioni });
  SB.cifratura.documentoArrivato(url, f.processId, f.routingId);
  return f;
}

test('«Dati in chiaro» non scatta se la pagina chiede l\'upgrade delle richieste o se la destinazione è HSTS', () => {
  const C = SB.cifratura;
  const hints = { insecureForm: true, insecureFormTo: ['banca-esempio.it'] };
  const pagina = 'https://banca-esempio.it/accesso';
  assert.equal(SB.moduloInChiaro(hints, riquadro(pagina)), true);
  // Solo la politica applicata: quella «Report-Only» non cambia l'invio.
  assert.equal(SB.moduloInChiaro(hints, arriva(pagina, { 'Content-Security-Policy-Report-Only': ['upgrade-insecure-requests'] })), true);
  const conUpgrade = arriva(pagina + '#x', { 'Content-Security-Policy': ["default-src 'self'; Upgrade-Insecure-Requests"] });
  assert.equal(SB.moduloInChiaro(hints, conUpgrade), false);
  // Un riquadro dentro quella pagina eredita la politica.
  assert.equal(SB.moduloInChiaro(hints, arriva('https://accessi-altrove.it/form', {}, conUpgrade)), false);

  C._svuota();
  const altra = 'https://negozio-esempio.it/paga';
  const verso = { insecureForm: true, insecureFormTo: ['negozio-esempio.it', 'pagamenti.negozio-esempio.it'] };
  C.registraRisposta({ url: altra, responseHeaders: { 'strict-transport-security': ['max-age=31536000'] } });
  assert.equal(SB.moduloInChiaro(verso, riquadro(altra)), true, 'il sottodominio non è coperto senza includeSubDomains');
  C.registraRisposta({ url: altra, responseHeaders: { 'Strict-Transport-Security': ['max-age=31536000; includeSubDomains'] } });
  assert.equal(SB.moduloInChiaro(verso, riquadro(altra)), false);
  // max-age=0 lo toglie; da una risposta http non vale.
  C.registraRisposta({ url: altra, responseHeaders: { 'strict-transport-security': ['max-age=0'] } });
  assert.equal(SB.moduloInChiaro(verso, riquadro(altra)), true);
  C.registraRisposta({ url: 'http://negozio-esempio.it/', responseHeaders: { 'strict-transport-security': ['max-age=31536000; includeSubDomains'] } });
  assert.equal(SB.moduloInChiaro(verso, riquadro(altra)), true);
  // Scaduto.
  C.registraRisposta({ url: altra, responseHeaders: { 'strict-transport-security': ['max-age=10; includeSubDomains'] } }, Date.now() - 60_000);
  assert.equal(SB.moduloInChiaro(verso, riquadro(altra)), true);
  assert.equal(SB.moduloInChiaro({ insecureForm: false }, riquadro(altra)), false);
});

// #1809.1 — la politica dell'intestazione è del documento, non dell'indirizzo che mostra adesso.
test('l\'upgrade dell\'intestazione resta al documento quando l\'app di una pagina sola cambia indirizzo da sé', () => {
  const hints = { insecureForm: true, insecureFormTo: ['app-esempio.it'] };
  const app = arriva('https://app-esempio.it/', { 'content-security-policy': ['upgrade-insecure-requests'] });
  app.url = 'https://app-esempio.it/accesso';
  assert.equal(SB.moduloInChiaro(hints, app), false, 'la pagina top dopo il pushState');
  // Un riquadro dentro l'app, con l'app passata a un altro indirizzo: eredita lo stesso.
  assert.equal(SB.moduloInChiaro(hints, arriva('https://accessi-esempio.it/modulo', {}, app)), false, 'il riquadro dentro l\'app');
  // Un documento nuovo nello stesso riquadro, arrivato senza upgrade, non tiene quello di prima.
  SB.cifratura.registraRisposta({ url: 'https://altro-esempio.it/', responseHeaders: {} });
  SB.cifratura.documentoArrivato('https://altro-esempio.it/', app.processId, app.routingId);
  app.url = 'https://altro-esempio.it/';
  assert.equal(SB.moduloInChiaro(hints, app), true, 'il documento nuovo nello stesso riquadro');
  // Lo stesso indirizzo servito di nuovo senza la politica: vale l'ultima risposta.
  const prima = arriva('https://ritorno-esempio.it/', { 'content-security-policy': ['upgrade-insecure-requests'] });
  assert.equal(SB.moduloInChiaro(hints, prima), false);
  assert.equal(SB.moduloInChiaro(hints, arriva('https://ritorno-esempio.it/', {})), true, 'ricaricata senza la politica');
});

test('la pagina che dichiara upgrade-insecure-requests nel meta non dà il modulo in chiaro; senza, sì', () => {
  const { pageHints } = require('../../src/content/safebrowseHints.js');
  // `dove`: 'head' il meta sta nella testata, 'body' in fondo alla pagina. Il selettore lo risolve come il browser.
  const doc = (meta, dove = 'head') => {
    const pw = { getAttribute: (k) => (k === 'type' ? 'password' : null), labels: [], form: null, getClientRects: () => [] };
    const form = { getAttribute: (k) => (k === 'action' ? 'http://banca-esempio.it/entra' : null) };
    pw.form = form;
    const m = meta ? [{ dove, getAttribute: (k) => (k === 'http-equiv' ? 'Content-Security-Policy' : meta) }] : [];
    return {
      location: { protocol: 'https:' }, baseURI: 'https://banca-esempio.it/accesso',
      querySelector: (sel) => (/password/.test(sel) ? pw : null),
      querySelectorAll: (sel) => {
        if (/^head\s*>\s*meta/.test(sel)) return m.filter((x) => x.dove === 'head');
        if (/^meta/.test(sel)) return m;
        if (/password/.test(sel)) return [pw];
        return [];
      },
    };
  };
  const pagina = riquadro('https://banca-esempio.it/accesso');
  const senza = pageHints(doc(null));
  assert.equal(senza.insecureForm, true);
  assert.deepEqual(senza.insecureFormTo, ['banca-esempio.it']);
  assert.equal(SB.moduloInChiaro(senza, pagina), true);
  assert.equal(SB.moduloInChiaro(pageHints(doc("default-src 'self'")), pagina), true);
  assert.equal(SB.moduloInChiaro(pageHints(doc("default-src 'self'; upgrade-insecure-requests")), pagina), false);
  // #1809.1 — fuori dalla testata il browser ignora il meta: il modulo parte in chiaro.
  assert.equal(SB.moduloInChiaro(pageHints(doc('upgrade-insecure-requests', 'body')), pagina), true, 'meta in fondo alla pagina');
});

// #1809.1 — «Continua» resta con la rotella quanto l'età può davvero farsi aspettare: il tetto viene dai registri.
test('il «Continua» in attesa dell\'età resta con la rotella fin oltre il tetto dei due registri, poi torna premibile', async (t) => {
  assert.equal(SB.ATTESA_ETA_MS, SB.net.RDAP_TIMEOUT_MS + SB.net.CT_TIMEOUT_MS);
  // Lo stato che la vista dell'avviso manda alla sua pagina porta quel tetto.
  const { AvvisoSito } = require('../../src/main/avvisoSito.js');
  const vista = Object.create(AvvisoSito.prototype);
  vista.su = { id: 3, sbAvviso: { level: 'sospetto', url: 'https://fatture-esempio.it/f.pdf.exe', message: { title: 'T', body: 'B' }, prima: { n: 1 } } };
  assert.equal(vista._stato().attesaMs, SB.ATTESA_ETA_MS);

  // La pagina dell'avviso, con un documento finto: il tasto aspetta quanto dice lo stato, non un numero suo.
  const fs = require('node:fs');
  const vm = require('node:vm');
  const el = () => {
    const classi = new Set();
    const attr = new Map();
    const ascolta = {};
    return {
      hidden: false, disabled: false, textContent: '', value: '', dataset: {}, style: { setProperty() {} },
      classList: { add: (c) => classi.add(c), remove: (c) => classi.delete(c), contains: (c) => classi.has(c) },
      setAttribute: (k, v) => attr.set(k, String(v)), removeAttribute: (k) => attr.delete(k), getAttribute: (k) => attr.get(k) ?? null,
      addEventListener: (n, f) => { ascolta[n] = f; }, focus() {}, replaceChildren() {}, append() {},
      clic: () => ascolta.click && ascolta.click(),
    };
  };
  const els = {};
  for (const id of ['carta', 'titolo', 'corpo', 'conferma', 'parola', 'indietro', 'avanti']) els[id] = el();
  let onStato = null;
  const scelte = [];
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const window = { avvisoSito: { onStato: (f) => { onStato = f; }, scelta: (...a) => scelte.push(a), menu() {} } };
  const document = { documentElement: el(), getElementById: (id) => els[id], addEventListener() {}, createElement: el };
  vm.runInNewContext(fs.readFileSync(new URL('../../src/renderer/avviso-sito.js', import.meta.url), 'utf8'),
    { window, document, setTimeout, clearTimeout });
  const attesaMs = 30000;
  onStato({ scheda: '3', level: 'sospetto', title: 'T', body: 'B', prima: 1, giro: 1, attesaMs });
  t.mock.timers.tick(1000);
  assert.equal(els.avanti.disabled, false);
  els.avanti.clic();
  assert.deepEqual(scelte, [['3', 'continua', '']]);
  t.mock.timers.tick(attesaMs - 1);
  assert.equal(els.avanti.getAttribute('aria-busy'), 'true', 'ancora in attesa a un passo dal tetto dei registri');
  assert.equal(els.avanti.disabled, true);
  t.mock.timers.tick(10000);
  assert.equal(els.avanti.getAttribute('aria-busy'), null, 'passato il tetto, il tasto torna premibile');
  assert.equal(els.avanti.disabled, false);
});
