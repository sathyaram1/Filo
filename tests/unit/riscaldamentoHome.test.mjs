// #1302 — il riscaldamento a tempo della home (una bozza lasciata lì) non sveglia il lettore del sistema con l'utente via;
// un gesto vero sì. #1302.2: provato dal messaggio che la home manda davvero fino al lettore, non dal solo lettore.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { simula } from '../helpers/statoSistemaFinto.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (...p) => readFileSync(join(ROOT, ...p), 'utf8');

// Un nodo del DOM che accetta qualunque cosa: qui conta solo cosa la home manda al main.
const finto = () => new Proxy(function () {}, {
  get(t, k) {
    if (k === Symbol.toPrimitive) return () => '';
    if (k === 'then') return undefined;
    if (!(k in t)) t[k] = finto();
    return t[k];
  },
  set(t, k, v) { t[k] = v; return true; },
  apply() { return finto(); },
});

// La home con una bozza nel campo e la finestra a fuoco: i timer non partono da soli, li chiama la prova.
function homeConBozza() {
  const intervalli = [];
  const mandati = [];
  const ascolti = {};
  const document = finto();
  document.visibilityState = 'visible';
  document.hasFocus = () => true;
  document.createElement = () => finto();
  document.addEventListener = (tipo, fn) => { (ascolti[tipo] = ascolti[tipo] || []).push(fn); };
  const window = finto();
  window.addEventListener = () => {};
  const ctx = {
    document, window, console, Date, JSON, Math, Promise, Object, Array, Number, String, Set, Map,
    setInterval: (fn, ms) => { intervalli.push({ fn, ms }); return intervalli.length; },
    clearInterval: () => {}, setTimeout: () => 0, clearTimeout: () => {},
  };
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(leggi('src', 'shared', 'messages.js'), ctx);
  vm.runInContext(leggi('src', 'shared', 'sistema.js'), ctx);
  vm.runInContext(leggi('src', 'pages', 'dashboard', 'dashboard-sistema.js'), ctx);
  const MSG = ctx.SN_MSG.MSG;
  ctx.SN_DASH_SISTEMA.init({ send: (m) => { mandati.push(m); return Promise.resolve({ ok: true }); }, MSG, ICONS: {}, bozza: () => 'una bozza' });
  return { intervalli, mandati, ascolti, MSG };
}

test('la home con una bozza, a tempo, manda un riscaldamento; un tasto manda un gesto', () => {
  const home = homeConBozza();
  const aTempo = home.intervalli.filter((x) => x.ms === 60 * 1000);
  assert.equal(aTempo.length, 1, 'il riscaldamento a tempo c\'è');
  aTempo[0].fn();
  assert.equal(home.mandati.length, 1);
  assert.deepEqual({ ...home.mandati[0] }, { type: home.MSG.SISTEMA_STATO, perChat: true, riscalda: true });
  // Un tasto vero, subito dopo: il riscaldamento non ha consumato il passo dei gesti.
  for (const fn of home.ascolti.keydown || []) fn({});
  assert.equal(home.mandati.length, 2);
  assert.deepEqual({ ...home.mandati[1] }, { type: home.MSG.SISTEMA_STATO, perChat: true });
});

test('dal messaggio della home al lettore: il riscaldamento con l\'utente assente non legge, il gesto sì', () => {
  // Il gestore del messaggio passa la richiesta della chat al lettore così com'è, senza ricomporla.
  const gestore = leggi('src', 'main', 'services', 'handlers', 'filo.js');
  const ramo = gestore.slice(gestore.indexOf('on(MSG.SISTEMA_STATO'), gestore.indexOf('on(MSG.SISTEMA_COMANDA'));
  assert.match(ramo, /if \(msg && msg\.perChat === true\) \{\s*Sistema\.perLaChat\(msg, davanti\);/);
  const home = homeConBozza();
  home.intervalli.find((x) => x.ms === 60 * 1000).fn();
  for (const fn of home.ascolti.keydown || []) fn({});
  const [riscalda, gesto] = home.mandati.map((m) => ({ ...m }));
  const esito = simula(`
const S = require(MODULO);
let letture = 0;
(async () => {
  await S._perProve.usaLettore(async () => { letture += 1; return { batteria: null, rete: null, bluetooth: null }; });
  const prima = letture;
  S._perProve.inattivita('idle');
  S.perLaChat(${JSON.stringify(riscalda)}, true);
  await attesa(S._perProve.GIRO_MS * 2);
  const assente = { letture: letture - prima, attivo: S._perProve.attivo() };
  S.perLaChat(${JSON.stringify(gesto)}, true);
  await attesa(50);
  const conGesto = letture - prima;
  S.ferma();
  S._perProve.inattivita('active');
  S.perLaChat(${JSON.stringify(riscalda)}, true);
  await attesa(50);
  const presente = letture - prima - conGesto;
  S.ferma();
  S.perLaChat(${JSON.stringify(gesto)}, false);
  await attesa(50);
  const dietro = letture - prima - conGesto - presente;
  console.log(JSON.stringify({ assente, conGesto, presente, dietro })); process.exit(0);
})();`);
  assert.deepEqual(esito.assente, { letture: 0, attivo: false });
  assert.ok(esito.conGesto >= 1, 'un gesto per la chat legge comunque');
  assert.ok(esito.presente >= 1, 'con l\'utente presente il riscaldamento legge');
  assert.equal(esito.dietro, 0, 'una home che non si vede non sveglia il lettore');
});

test('il lettore resta caricabile senza Electron per le prove', () => {
  assert.equal(typeof require(join(ROOT, 'src', 'main', 'services', 'statoSistema.js')).perLaChat, 'function');
});
