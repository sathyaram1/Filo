// #1527 — i canali che la lista dei siti ammette controllano chi chiede: gli appunti mai alla pagina, allo strato dei
// riquadri col menu aperto lì e una volta sola (#1056), i byte di un'immagine senza cookie né rete di casa senza menu e
// coi cookie solo verso l'host del riquadro, la porta delle uscite solo su un testo uscito dall'Aiuto. Senza il lavoro è ROSSO.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

require('node:dns').promises.lookup = async () => [{ address: '93.184.216.34', family: 4 }];
const A = require('../../src/main/services/appuntiDaiSiti.js');
const P = require('../../src/main/services/perContoDellaScheda.js');
const R = require('../../src/main/services/risposteAiuto.js');

const frame = { frameTreeNodeId: 3, origin: 'https://sito.example', detached: false };
function sito({ menu = null, frameDiChi = frame } = {}) {
  const wc = { _filoMenuAperto: menu, isDestroyed: () => false };
  const win = { _filoTabs: { inVista: (id) => id === 7 }, isDestroyed: () => false };
  return { wc, win, tab: { id: 7, url: 'https://sito.example/' }, url: 'https://sito.example/', frame: frameDiChi, interna: false };
}
const ORIGINE = 'https://sito.example/';

// #1056 — col menu nello strato la pagina non chiede più gli appunti né la loro cronologia: li legge il main per lo
// strato del menu. Fuori da Filo li chiede solo lo strato dei riquadri (l'Aiuto), che disegna il suo menu.
test('appunti di sistema: la pagina mai, nemmeno col menu appena aperto lì; lo strato dei riquadri col menu, una volta sola', () => {
  const menu = () => ({ alle: Date.now() - 20000, nodo: 3, origine: 'https://sito.example' });
  assert.equal(A.appuntiDiSistemaLeggibili(sito({ menu: menu() }), ORIGINE), false, 'dalla pagina col menu aperto');
  const strato = { id: 'riquadri' };
  assert.equal(A.appuntiDiSistemaLeggibili({ ...sito(), strato }, ORIGINE), false, 'strato senza menu');
  const s = { ...sito({ menu: menu() }), strato };
  assert.equal(A.appuntiDiSistemaLeggibili(s, ORIGINE), true, 'scegliere Incolla chiede secondi');
  assert.equal(A.appuntiDiSistemaLeggibili(s, ORIGINE), false, 'un menu, una lettura');
  const vecchio = { ...sito({ menu: { alle: Date.now() - A.SCELTA_DAL_MENU_MS - 1, nodo: 3, origine: 'https://sito.example' } }), strato };
  assert.equal(A.appuntiDiSistemaLeggibili(vecchio, ORIGINE), false, 'un menu vecchio');
  const sfondo = { ...sito({ menu: menu() }), strato };
  sfondo.tab = { id: 8, url: ORIGINE };
  assert.equal(A.appuntiDiSistemaLeggibili(sfondo, ORIGINE), false, 'da una scheda di sfondo');
  assert.equal(A.appuntiDiSistemaLeggibili({ url: 'filo://home/', interna: true }, 'filo://home/'), true, 'da Filo');
  assert.equal(A.appuntiDiSistemaLeggibili({ ...sito(), dalMenuDiFilo: true }, ORIGINE), false, 'nessun segno dichiarato apre la porta');
});

test('cronologia: la pagina mai, nemmeno col menu appena aperto lì; lo strato dei riquadri col menu; Filo sempre', async () => {
  const menu = { alle: Date.now(), nodo: 3, origine: 'https://sito.example' };
  assert.equal(await A.elencoLeggibile(sito({ menu }), ORIGINE), false, 'dalla pagina');
  assert.equal(await A.elencoLeggibile({ ...sito({ menu }), strato: { id: 'riquadri' } }, ORIGINE), true, 'dallo strato dei riquadri');
  assert.equal(await A.elencoLeggibile({ url: 'filo://menu/', interna: true }, 'filo://menu/'), true, 'lo strato del menu');
});

test('un riquadro apre qualcosa nella pagina sopra solo dopo il menu aperto lì o un tasto di Filo', () => {
  assert.equal(A.sceltaDallUtenteQui(sito(), ORIGINE), false);
  assert.equal(A.sceltaDallUtenteQui(sito({ menu: { alle: Date.now() - 30000, nodo: 3, origine: 'https://sito.example' } }), ORIGINE), true);
  const tasto = sito();
  tasto.wc._filoScorciatoiaAlle = Date.now();
  assert.equal(A.sceltaDallUtenteQui(tasto, ORIGINE), true);
});

test('le regole dei byte per un sito: senza menu né cookie né rete di casa; col menu cookie solo all\'host del riquadro', () => {
  assert.deepEqual(P.perUnSitoDopoIlMenu(sito(), false), { credenziali: 'omit', lanSeLaPaginaCiSta: false });
  const riquadro = { ...sito(), frame: { url: 'https://widget.example/x' } };
  assert.deepEqual(P.perUnSitoDopoIlMenu(riquadro, true), { credenziali: 'include', cookieSoloSu: 'widget.example', lanSeLaPaginaCiSta: true });
  assert.deepEqual(P.perUnSitoDopoIlMenu({ ...sito(), frame: { url: 'about:blank' }, url: 'about:blank' }, true), { credenziali: 'omit', lanSeLaPaginaCiSta: false });
});

let passi = [];
let rotte = {};
P._dip.richiesta = async (_ses, url, opz) => {
  passi.push({ url, credenziali: opz.credenziali });
  const r = rotte[url];
  if (r && r.redirect) return { rimando: r.redirect };
  return { risposta: new Response('ok', { status: 200 }) };
};
beforeEach(() => { passi = []; rotte = {}; });
const scheda = (url) => ({
  wc: { id: 9, session: { resolveProxy: async () => 'DIRECT' }, getUserAgent: () => 'Filo', isDestroyed: () => false },
  url, tab: { url }, frame: { url },
});

test('cookieSoloSu: i cookie vanno all\'host del riquadro, mai a un altro, nemmeno dopo un rimando', async () => {
  const s = scheda('https://sito.example/pagina');
  await P.perContoDellaScheda(s, 'https://cdn.example/foto.jpg', { credenziali: 'include', cookieSoloSu: 'sito.example' });
  assert.deepEqual(passi.map((p) => p.credenziali), ['omit'], 'un altro host non riceve i cookie');
  passi = [];
  rotte['https://sito.example/foto.jpg'] = { redirect: 'https://tracker.example/x.jpg' };
  await P.perContoDellaScheda(s, 'https://sito.example/foto.jpg', { credenziali: 'include', cookieSoloSu: 'sito.example' });
  assert.deepEqual(passi.map((p) => p.credenziali), ['include', 'omit'], 'il rimando verso un altro host parte senza');
  passi = [];
  await P.perContoDellaScheda(s, 'https://cdn.example/foto.jpg', { credenziali: 'include' });
  assert.deepEqual(passi.map((p) => p.credenziali), ['include'], 'senza la regola resta com\'era (Salva immagine come)');
});

test('la porta delle uscite giudica per un sito solo un testo uscito da una risposta dell\'Aiuto a quella scheda', () => {
  const wc = {};
  assert.equal(R.proposto(wc, 'mario.rossi@example.com'), false);
  R.ricorda(wc, '{"highlight":{"action":"fill","selector":"#e","value":"mario \\"rossi\\""}}');
  assert.equal(R.proposto(wc, 'mario "rossi"'), true, 'il valore scritto dentro il JSON della risposta');
  assert.equal(R.proposto(wc, 'password-di-un-altro-sito'), false, 'un testo scelto dalla pagina');
  assert.equal(R.proposto({}, 'mario "rossi"'), false, 'un\'altra scheda');
  assert.equal(R.proposto(wc, '   '), false);
});
