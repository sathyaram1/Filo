// Le scorciatoie di Filo con davanti una finestrella di accesso (#2866): mai sulla finestra dell'altro tipo, e Spiega,
// Traduci, Salva e lo schermo intero non toccano la scheda dietro (come la barra dei menu, #2031). L'Aiuto va alla
// finestra da cui la finestrella è nata, portata davanti. Le lettere del doppio Ctrl seguono la stessa regola.
// Electron, ./window e il box delle lettere sono finti: niente finestre vere.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import Module from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'messages.js'));
require(join(ROOT, 'src', 'shared', 'i18n.js'));
require(join(ROOT, 'src', 'shared', 'constants.js'));

const BrowserWindowStub = {};
const portateDavanti = [];
// Il box delle lettere: ricorda dove si apre e con quali mani, così la prova sceglie come farebbe l'utente.
const BoxStub = {
  aperture: [],
  eDelBox: () => null, preparaBox() {}, chiudi() {}, aggiorna() {},
  apri(parent, _voci, mani) { this.aperture.push({ parent, mani }); return true; },
};
// La normale che la barra dei menu ridà quando davanti non ce n'è una (window.js): `ridate` conta quante volte.
const ridai = { finestra: null, ridate: 0 };
const origLoad = Module._load;
Module._load = function patched(request, parent, isMain) {
  if (request === 'electron') return { BrowserWindow: BrowserWindowStub, app: { getPath: () => ROOT }, screen: {} };
  if (request === './window') {
    return {
      portaDavanti: (w) => portateDavanti.push(w),
      ridaiFinestraNormale: () => { ridai.ridate += 1; return ridai.finestra; },
      quandoPronta: (w) => Promise.resolve(w && !w.isDestroyed() ? { ripristinata: false } : null),
    };
  }
  if (request === './boxDelleLettere') return BoxStub;
  return origLoad.call(this, request, parent, isMain);
};
process.on('exit', () => { Module._load = origLoad; });

const { collegaScorciatoie, finestraDiFilo, dispatch } = require(join(ROOT, 'src', 'main', 'shortcuts.js'));

function finestraConSchede(nome, { incognito = false } = {}) {
  const tab = { id: nome, url: `https://${nome}.example/`, title: nome, isInternal: false, ricevuti: [] };
  tab.view = { webContents: { send: (canale, payload) => tab.ricevuti.push({ canale, ...payload }) } };
  const win = {
    nome,
    distrutta: false,
    isDestroyed() { return this.distrutta; },
    _filoTabs: {
      activeId: tab.id,
      tabs: [tab],
      chiuse: [],
      schermiInteri: 0,
      navigazioni: [],
      navigate(id, url) { this.navigazioni.push([id, url]); },
      aperte: [],
      openTab(url) { this.aperte.push(url); },
      riaperte: 0,
      riapriChiusa() { this.riaperte += 1; return Promise.resolve(); },
      closeTab(id) { this.chiuse.push(id); },
      schermoPienoDi: () => false,
      toggleContentFullscreen() { this.schermiInteri += 1; },
      barra: { aperte: 0, commuta() { this.aperte += 1; } },
    },
  };
  if (incognito) win._filoIncognito = true;
  win._filoTabs.win = win;
  return { win, tab };
}

// La finestrella come la fa nascere tabs.js (_hardenAuthPopup): senza schede, col segno incognito e la finestra d'origine.
function finestrellaDi(origine) {
  return { isDestroyed: () => false, _filoOrigine: origine, ...(origine._filoIncognito ? { _filoIncognito: true } : {}) };
}

// Un webContents di Filo dentro la finestrella (i riquadri o lo strato del menu): lo collega come fanno loro.
function vistaNellaFinestrella(finestrella) {
  const ascolti = {};
  const wc = { on: (ev, fn) => { ascolti[ev] = fn; }, isDestroyed: () => false, getURL: () => 'filo://riquadri/' };
  collegaScorciatoie(wc, finestrella);
  return (input) => {
    let fermato = false;
    ascolti['before-input-event']({ preventDefault: () => { fermato = true; } }, { type: 'keyDown', isAutoRepeat: false, ...input });
    return fermato;
  };
}

const lettera = (l) => ({ key: l, code: `Key${l.toUpperCase()}`, alt: true, control: false, meta: false, shift: false });
const attesa = () => new Promise((r) => setTimeout(r, 30));

function scena() {
  const normale = finestraConSchede('normale');
  const incognito = finestraConSchede('incognito', { incognito: true });
  const finestrella = finestrellaDi(incognito.win);
  // La normale viene prima nell'elenco: è quella che il ripiego cieco sceglieva.
  BrowserWindowStub.getAllWindows = () => [normale.win, incognito.win, finestrella];
  BrowserWindowStub.getFocusedWindow = () => finestrella;
  portateDavanti.length = 0;
  ridai.finestra = normale.win;
  ridai.ridate = 0;
  return { normale, incognito, finestrella, premi: vistaNellaFinestrella(finestrella) };
}

// Una voce della barra dei menu, cliccata.
function voceDellaBarra(etichetta) {
  const { template } = require(join(ROOT, 'src', 'main', 'menu.js'));
  const piatte = (vv) => vv.flatMap((v) => [v, ...(Array.isArray(v.submenu) ? piatte(v.submenu) : [])]);
  const voce = piatte(template('win32')).find((v) => v.label === etichetta);
  assert.ok(voce && typeof voce.click === 'function', `manca la voce «${etichetta}»`);
  return () => voce.click(voce, null, {});
}

const aiuti = (tab) => tab.ricevuti.filter((m) => m.command === 'open-help-sidebar').length;

// #2934.1 — tasto e barra dei menu seguono la stessa regola anche quando la finestra d'origine non c'è più.
test('chiusa la finestra in incognito, dalla sua finestrella né Alt+H né le voci della barra toccano la normale', async () => {
  const { normale, incognito, finestrella, premi } = scena();
  incognito.win.distrutta = true;
  BrowserWindowStub.getAllWindows = () => [normale.win, finestrella];
  assert.equal(premi(lettera('h')), true, 'Alt+H resta di Filo, non va al sito');
  await voceDellaBarra('Assistente laterale')();
  await voceDellaBarra('Barra laterale')();
  await attesa();
  assert.equal(aiuti(normale.tab), 0, 'l\'Aiuto non si apre nella normale');
  assert.equal(normale.win._filoTabs.barra.aperte, 0, 'la barra laterale della normale resta com\'era');
  assert.deepEqual(portateDavanti, [], 'la normale non viene portata davanti');
  assert.equal(ridai.ridate, 0, 'e non viene ridata');
});

test('chiusa la finestra normale, Alt+H dalla sua finestrella fa quello che fa la voce della barra: l\'Aiuto nella normale ridata', async () => {
  const { normale, finestrella: diIncognito } = scena();
  const vecchia = finestraConSchede('vecchia');
  const finestrella = finestrellaDi(vecchia.win);
  vecchia.win.distrutta = true;
  BrowserWindowStub.getAllWindows = () => [diIncognito._filoOrigine, finestrella];
  BrowserWindowStub.getFocusedWindow = () => finestrella;
  const premi = vistaNellaFinestrella(finestrella);
  assert.equal(premi(lettera('h')), true);
  await attesa();
  assert.equal(aiuti(normale.tab), 1, 'il tasto apre l\'Aiuto nella normale ridata');
  assert.equal(aiuti(diIncognito._filoOrigine._filoTabs.tabs[0]), 0, 'mai nell\'incognito');
  await voceDellaBarra('Assistente laterale')();
  await attesa();
  assert.equal(aiuti(normale.tab), 2, 'la voce della barra fa lo stesso');
  assert.equal(aiuti(diIncognito._filoOrigine._filoTabs.tabs[0]), 0);
  assert.ok(portateDavanti.includes(normale.win), 'la normale torna davanti');
});

test('Alt+S, Alt+E e Alt+T da una finestrella in incognito non toccano nessuna scheda dietro', async () => {
  const { normale, incognito, premi } = scena();
  for (const l of ['s', 'e', 't']) assert.equal(premi(lettera(l)), true, `Alt+${l} è di Filo, non del sito`);
  await attesa();
  assert.deepEqual(normale.tab.ricevuti, [], 'la finestra normale non riceve niente');
  assert.deepEqual(incognito.tab.ricevuti, [], 'nemmeno la scheda che aspetta l\'accesso');
  assert.deepEqual([...normale.win._filoTabs.chiuse, ...incognito.win._filoTabs.chiuse], [], 'nessuna scheda chiusa');
});

test('Alt+H da una finestrella apre l\'Aiuto nella finestra da cui è nata, portata davanti', async () => {
  const { normale, incognito, premi } = scena();
  assert.equal(premi(lettera('h')), true);
  await attesa();
  assert.deepEqual(incognito.tab.ricevuti.map((m) => m.command), ['open-help-sidebar']);
  assert.deepEqual(normale.tab.ricevuti, []);
  assert.deepEqual(portateDavanti, [incognito.win]);
});

test('lo schermo intero da una finestrella non fa niente, né a lei né alla finestra dietro', () => {
  const { normale, incognito, premi } = scena();
  assert.equal(premi({ key: 'F11', code: 'F11', alt: false, control: false, meta: false, shift: false }), false);
  assert.equal(normale.win._filoTabs.schermiInteri + incognito.win._filoTabs.schermiInteri, 0);
});

test('la finestra di Filo di una finestrella è quella da cui è nata, e chiusa quella nessuna', () => {
  const { incognito, finestrella } = scena();
  assert.equal(finestraDiFilo(finestrella), incognito.win);
  assert.equal(finestraDiFilo(null), incognito.win, 'anche senza ripiego, con la finestrella a fuoco');
  incognito.win.distrutta = true;
  assert.equal(finestraDiFilo(finestrella), null, 'mai la normale al suo posto');
});

test('chi chiede con la sua finestra (barra dei menu, chat) resta su quella anche con la finestrella a fuoco', async () => {
  const { normale, incognito } = scena();
  dispatch('explain-selection', incognito.win, 'menu_app');
  await attesa();
  assert.deepEqual(incognito.tab.ricevuti.map((m) => m.command), ['explain-selection']);
  assert.deepEqual(normale.tab.ricevuti, []);
  assert.deepEqual(portateDavanti, [], 'non è passata da una finestrella: niente da portare davanti');
});

// Ctrl, Ctrl e una lettera, dalla vista di Filo che ha il fuoco dentro la finestrella.
function doppioCtrl(premi, l) {
  for (let i = 0; i < 2; i++) {
    premi({ type: 'keyDown', key: 'Control', code: 'ControlLeft', control: true });
    premi({ type: 'keyUp', key: 'Control', code: 'ControlLeft', control: false });
  }
  return premi({ key: l, code: `Key${l.toUpperCase()}`, alt: false, control: false, meta: false, shift: false });
}

test('Ctrl, Ctrl e A, F o L da una finestrella non toccano la scheda che aspetta l\'accesso né la finestra dietro', async () => {
  const { normale, incognito, premi } = scena();
  for (const l of ['a', 'f', 'l']) assert.equal(doppioCtrl(premi, l), true, `la ${l} è del gesto, non del sito`);
  // Salva per dopo chiede subito alla scheda: la chiusura che seguirebbe non serve aspettarla.
  await attesa();
  for (const w of [normale, incognito]) {
    assert.deepEqual(w.tab.ricevuti, [], `${w.win.nome}: la scheda non riceve niente`);
    assert.deepEqual(w.win._filoTabs.chiuse, [], `${w.win.nome}: nessuna scheda salvata e chiusa`);
    assert.equal(w.win._filoTabs.schermiInteri, 0, `${w.win.nome}: niente schermo intero`);
  }
  assert.deepEqual(portateDavanti, []);
});

test('Ctrl, Ctrl e H, Z o C da una finestrella agiscono sulla finestra da cui è nata, portata davanti, senza la scheda che aspetta', async () => {
  const { normale, incognito, premi } = scena();
  for (const l of ['h', 'z', 'c']) assert.equal(doppioCtrl(premi, l), true);
  await attesa();
  const t = incognito.win._filoTabs;
  assert.deepEqual(incognito.tab.ricevuti.map((m) => m.command), ['open-help-sidebar'], 'l\'Aiuto è della finestra');
  assert.equal(t.riaperte, 1, 'la scheda chiusa si riapre lì');
  assert.deepEqual(t.navigazioni, [], 'la scheda che aspetta l\'accesso resta sul suo sito');
  assert.deepEqual(t.aperte, ['filo://newtab/?cerca'], 'la ricerca si apre in una scheda nuova');
  assert.deepEqual(portateDavanti.filter((w) => w !== incognito.win), [], 'mai la finestra normale');
  assert.ok(portateDavanti.length >= 3, 'ogni azione porta davanti la finestra su cui agisce');
  assert.deepEqual([normale.tab.ricevuti, normale.win._filoTabs.aperte, normale.win._filoTabs.riaperte], [[], [], 0]);
});

test('la scelta fatta nel box aperto da una finestrella segue la stessa regola', async () => {
  const { incognito, premi } = scena();
  BoxStub.aperture.length = 0;
  // Una lettera senza azione apre il box.
  assert.equal(doppioCtrl(premi, 'q'), true);
  await attesa();
  const { parent, mani } = BoxStub.aperture.at(-1);
  assert.equal(parent, incognito.win, 'il box si apre sulla finestra da cui è nata la finestrella');
  mani.chiuso();
  mani.scegli('salvaPerDopo');
  mani.scegli('schermoIntero');
  await attesa();
  assert.deepEqual([incognito.tab.ricevuti, incognito.win._filoTabs.chiuse, incognito.win._filoTabs.schermiInteri], [[], [], 0]);
  mani.scegli('aiuto');
  await attesa();
  assert.deepEqual(incognito.tab.ricevuti.map((m) => m.command), ['open-help-sidebar']);
});

test('ogni azione del doppio Ctrl dice su cosa agisce', () => {
  const { AZIONI, PORTATA } = require(join(ROOT, 'src', 'main', 'lettereDiFilo.js'));
  const ammesse = ['scheda', 'schermo', 'finestra', 'sistema'];
  for (const id of Object.keys(AZIONI)) assert.ok(ammesse.includes(PORTATA[id]), `${id}: manca la portata`);
});
