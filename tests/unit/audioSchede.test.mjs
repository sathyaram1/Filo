// #2406 — le schede di Filo che suonano (src/main/services/audioSchede.js) e i lettori della pagina, quelli veri del
// preload (src/preload/volume-scheda.js) su una pagina finta. In Electron: tests/volume-scheda.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Schede = require('../../src/main/services/audioSchede.js');
const nomiUscite = require('../../src/main/services/nomiUscite.js');
const { installa, trovaUscita } = require('../../src/preload/volume-scheda.js');

function lettore({ volume = 1 } = {}) {
  const el = new EventTarget();
  let v = volume;
  Object.assign(el, { paused: false, sinkId: '', play() {}, async setSinkId(id) { el.sinkId = id; } });
  Object.defineProperty(el, 'volume', { get: () => v, set(n) { v = n; el.dispatchEvent(new Event('volumechange')); } });
  return el;
}
const evento = (tipo, campi) => { const e = new Event(tipo); for (const [k, v] of Object.entries(campi)) Object.defineProperty(e, k, { value: v }); return e; };

// Main e pagina collegati come in Filo: un `ipcMain` e un `ipcRenderer` finti con la forma di quelli veri.
function scheda({ url = 'https://www.youtube.com/watch', uscite = [], win = {} } = {}) {
  const porte = {};
  let ascolta = () => {};
  const orologio = { t: 100000 };
  const wc = { isDestroyed: () => false, mainFrame: { framesInSubtree: [{ url, send: (_c, d) => ascolta(null, d) }] } };
  const tab = { id: 't1', url, title: 'Lofi radio', audible: true, muted: false, audioAt: Date.now(), view: { webContents: wc } };
  const w = { isDestroyed: () => false, _filoTabs: { tabs: [tab], setMuted: (_i, si) => { tab.muted = si; } }, ...win };
  Object.assign(porte, { 'filo:volume-lettore': Schede.lettore, 'filo:volume-uscite': Schede.apreUscite, 'filo:volume-fatto': Schede.fatto });
  Schede._perProve.usaFinestre(() => [w]);
  Schede._perProve.usaRilettura(async () => {});
  const origine = new URL(url).origin;
  const cerca = { n: 0 };
  const pagina = Object.assign(new EventTarget(), {
    setTimeout: (fn) => setTimeout(fn, 0), clearTimeout,
    navigator: { mediaDevices: { enumerateDevices: async () => { cerca.n += 1; return nomiUscite.leggibili(wc, origine) ? uscite : uscite.map((u) => ({ ...u, label: '' })); } } },
  });
  const mittente = { sender: wc, senderFrame: { origin: origine } };
  installa({
    window: pagina, evento: 'segreto', ora: () => orologio.t,
    ipcRenderer: { invoke: async (c, d) => porte[c](mittente, d), send: (c, d) => porte[c](mittente, d), on: (_c, fn) => { ascolta = fn; } },
  });
  return { tab, wc, mittente, origine, cerca, pagina, orologio, porte, parte: async (el) => { pagina.dispatchEvent(evento('play', { target: el })); await new Promise((r) => setTimeout(r, 5)); } };
}

test('una scheda che suona ha una riga col suo volume, e il cursore cambia i lettori di quella pagina', async () => {
  const s = scheda();
  const el = lettore({ volume: 0.8 });
  await s.parte(el);
  const [r] = await Schede.elenco();
  assert.deepEqual([r.id, r.nome, r.sito, r.volume, r.attivo, r.regolabile], ['scheda:t1', 'Lofi radio', 'youtube', 80, true, true]);
  assert.deepEqual(await Schede.regola('scheda:t1', { livello: 30 }), { ok: true, volume: 30, muto: false, prima: 80 });
  assert.equal(el.volume, 0.3);
  assert.equal((await Schede.regola('scheda:t1', { passo: -10 })).volume, 20);
  const dopo = lettore();
  await s.parte(dopo);
  assert.equal(dopo.volume, 0.2, 'il video dopo parte col volume scelto');
});

test('il sito che rimette il suo volume non vince, l\'utente che muove il cursore del sito sì', async () => {
  const s = scheda();
  const el = lettore();
  await s.parte(el);
  await Schede.regola('scheda:t1', { livello: 40 });
  el.volume = 1;
  assert.equal(el.volume, 0.4);
  s.orologio.t += 5000;
  s.pagina.dispatchEvent(evento('pointerdown', { isTrusted: true }));
  el.volume = 0.6;
  assert.equal(el.volume, 0.6);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await Schede.elenco())[0].volume, 60);
  s.pagina.dispatchEvent(evento('pointerup', { isTrusted: true }));
  s.orologio.t += 5000;
  for (let i = 0; i < 12; i += 1) el.volume = 0.9;
  assert.equal(el.volume, 0.9, 'dopo un po\' di tentativi non è più una gara');
});

const quiete = () => new Promise((r) => setTimeout(r, 8));
test('una dissolvenza non è una scelta: alla pausa la riga tiene il volume scelto, alla ripresa il lettore ci torna', async () => {
  const s = scheda();
  const el = lettore({ volume: 0.8 });
  await s.parte(el);
  await Schede.regola('scheda:t1', { livello: 30 });
  const sfuma = async (da, a) => { for (let i = 1; i <= 10; i += 1) { s.orologio.t += 30; el.volume = da + (a - da) * i / 10; } };
  s.orologio.t += 5000;
  s.pagina.dispatchEvent(evento('pointerdown', { isTrusted: true, clientX: 50, clientY: 50 }));
  // Un clic che trema non tira una leva.
  s.pagina.dispatchEvent(evento('pointermove', { isTrusted: true, clientX: 52, clientY: 51 }));
  s.pagina.dispatchEvent(evento('pointerup', { isTrusted: true }));
  await sfuma(0.3, 0);
  el.paused = true;
  await quiete();
  assert.equal((await Schede.elenco())[0].volume, 30);
  // Una breve, tutta entro il tempo di un gesto.
  s.pagina.dispatchEvent(evento('pointerdown', { isTrusted: true, clientX: 50, clientY: 50 }));
  s.pagina.dispatchEvent(evento('pointerup', { isTrusted: true }));
  el.volume = 0.1; el.volume = 0;
  await quiete();
  assert.equal((await Schede.elenco())[0].volume, 30);

  el.paused = false;
  await s.parte(el);
  await sfuma(0, 0.8);
  await quiete();
  assert.equal(el.volume, 0.3);
  assert.equal((await Schede.elenco())[0].volume, 30);
});

test('il volume mosso dall\'utente nel sito vince anche col lettore in pausa e dopo un\'animazione', async () => {
  const s = scheda();
  const el = lettore({ volume: 0.8 });
  await s.parte(el);
  await Schede.regola('scheda:t1', { livello: 30 });
  const nodo = (a) => ({ getAttribute: (k) => a[k] || null });
  const preme = (a) => {
    s.orologio.t += 5000;
    s.pagina.dispatchEvent(evento('pointerdown', { isTrusted: true, clientX: 0, clientY: 0, composedPath: () => [nodo(a)] }));
    s.pagina.dispatchEvent(evento('pointerup', { isTrusted: true }));
  };
  el.paused = true;
  preme({ type: 'range' });
  el.volume = 0.5;
  await quiete();
  assert.equal((await Schede.elenco())[0].volume, 50);
  el.paused = false;
  await s.parte(el);
  assert.equal(el.volume, 0.5);
  // Il tasto del muto che scende sfumando.
  preme({ 'aria-label': 'Mute (m)' });
  for (const v of [0.4, 0.3, 0.2, 0.1, 0]) { s.orologio.t += 100; el.volume = v; }
  await quiete();
  assert.equal((await Schede.elenco())[0].volume, 0);
  assert.equal(el.volume, 0);
});

test('una scheda va sulle cuffie col nome del sistema; il sito quei nomi non li legge; l\'uscita che non c\'è si dice', async () => {
  const uscite = [{ kind: 'audiooutput', deviceId: 'default', label: 'Cuffie (Sony)' }, { kind: 'audiooutput', deviceId: 'abc', label: 'Cuffie (Sony) (054c:0ce6)' }];
  const s = scheda({ uscite });
  const el = lettore();
  await s.parte(el);
  assert.deepEqual(await Schede.porta('scheda:t1', { id: 'u2', nome: 'Cuffie (Sony)' }), { ok: true, prima: null });
  assert.equal(el.sinkId, 'abc');
  assert.equal((await Schede.elenco())[0].uscita, 'u2');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(nomiUscite.leggibili(s.wc, s.origine), false, 'finita la ricerca i nomi si richiudono');
  assert.equal(await s.porte['filo:volume-uscite']({ ...s.mittente, sender: {} }, { apri: true }), false, 'chi non è una scheda non li apre');
  s.cerca.n = 0;
  for (let i = 0; i < 3; i += 1) await s.parte(el);
  assert.equal(s.cerca.n, 0, 'un lettore che riparte sulla sua uscita non riapre i nomi: le ripartenze le decide il sito');
  assert.equal((await Schede.porta('scheda:t1', { id: 'u9', nome: 'Televisore' })).errore, 'uscita-non-cambiata');
  assert.equal(el.sinkId, 'abc');
  Schede.riportaOrfane([{ id: 'u2' }]);
  assert.equal(el.sinkId, 'abc');
  Schede.riportaOrfane([{ id: 'u1' }]);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(el.sinkId, '', 'staccate le cuffie, la scheda torna a sentirsi dal computer');
  assert.equal(await s.porte['filo:volume-uscite'](s.mittente, { apri: true }), false, 'un sito da solo non può farseli mostrare');
});

test('spente le cuffie di una scheda, basta premere play: le uscite si rileggono senza la home, e la scheda torna al computer', async () => {
  const s = scheda({ uscite: [{ kind: 'audiooutput', deviceId: 'abc', label: 'Cuffie (Sony)' }] });
  let letture = 0;
  let collegate = true;
  Schede._perProve.usaRilettura(async () => { letture += 1; Schede.riportaOrfane([{ id: 'u1' }, ...(collegate ? [{ id: 'u2' }] : [])]); });
  const el = lettore();
  await s.parte(el);
  assert.equal(letture, 0, 'una scheda che segue il computer non fa rileggere niente');
  await Schede.porta('scheda:t1', { id: 'u2', nome: 'Cuffie (Sony)' });
  collegate = false;
  await s.parte(el);
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([el.sinkId, letture], ['', 1]);
});

test('zittita suona ancora; ferma da poco è in pausa; ferma da ore non c\'è; il muto si toglie alzando', async () => {
  const s = scheda();
  await s.parte(lettore());
  await Schede.regola('scheda:t1', { muto: true });
  Object.assign(s.tab, { audible: false, _mediaInCorso: true });
  assert.deepEqual([(await Schede.elenco())[0].attivo, (await Schede.elenco())[0].muto], [true, true]);
  await Schede.regola('scheda:t1', { livello: 50 });
  assert.equal(s.tab.muted, false);
  s.tab._mediaInCorso = false;
  assert.equal((await Schede.elenco())[0].attivo, false);
  s.tab.audioAt = Date.now() - 3 * 3600e3;
  assert.deepEqual(await Schede.elenco(), []);
});

test('senza un lettore da regolare la scheda si zittisce soltanto; in incognito il titolo non esce', async () => {
  const s = scheda({ win: { _filoIncognito: true } });
  const [r] = await Schede.elenco();
  assert.deepEqual([r.nome, r.alModello, r.sito, r.volume, r.regolabile, r.portabile], ['Scheda in incognito', 'Scheda in incognito', undefined, null, false, false]);
  assert.equal((await Schede.regola('scheda:t1', { livello: 20 })).errore, 'scheda-non-regolabile');
  assert.equal((await Schede.regola('scheda:t1', { muto: true })).ok, true);
  assert.equal(s.tab.muted, true);
  assert.equal((await Schede.regola('scheda:sparita', { muto: true })).errore, 'programma-muto');
});

test('il nome del sistema trova l\'uscita del motore, mai per somiglianza', () => {
  const d = (deviceId, label) => ({ kind: 'audiooutput', deviceId, label });
  const lista = [d('default', 'Cuffie'), d('1', 'Cuffie (Sony) (Bluetooth)'), d('2', 'Cuffie (Sony XM5)')];
  assert.equal(trovaUscita(lista, 'Cuffie (Sony)').deviceId, '1');
  assert.equal(trovaUscita(lista, 'Cuffie (Son'), null);
  assert.equal(trovaUscita(lista, ''), null);
});
