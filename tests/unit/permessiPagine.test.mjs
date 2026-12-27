// Permessi delle pagine web (#591.1): microfono, fotocamera, appunti e posizione passano da un sì dell'utente;
// Filo stesso no; lo schermo si sceglie ogni volta; la finestra nascosta del controllo profondo dice no a tutto.

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, utimesSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const Permessi = require('../../src/main/services/permessiPagine.js');

let prossimoId = 1;
function wcFinto(url) {
  const ascolti = {};
  return {
    id: prossimoId++,
    getURL: () => url,
    isDestroyed: () => false,
    on: (ev, fn) => { (ascolti[ev] ||= []).push(fn); },
    once: (ev, fn) => { (ascolti[ev] ||= []).push(fn); },
    emetti: (ev, ...a) => { for (const fn of ascolti[ev] || []) fn(...a); },
  };
}

function sessioneFinta({ conScheda = true } = {}) {
  const ses = { avvisi: [] };
  ses.setPermissionRequestHandler = (fn) => { ses.richiesta = fn; };
  ses.setPermissionCheckHandler = (fn) => { ses.controllo = fn; };
  Permessi.installa(ses, {
    schedaDi: () => (conScheda ? { tabId: 't1', avvisa: (evento, dati) => ses.avvisi.push({ evento, dati }) } : null),
  });
  return ses;
}

function chiedi(ses, wc, permission, details = {}) {
  const esiti = [];
  ses.richiesta(wc, permission, (si) => esiti.push(si), details);
  return esiti;
}

test('una pagina web che chiede microfono e fotocamera aspetta la risposta dell\'utente, e il sì vale per le volte dopo', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://riunione.example/stanza');
  const prima = chiedi(ses, wc, 'media', { mediaTypes: ['audio', 'video'] });
  assert.deepEqual(prima, [], 'nessuna risposta prima che l\'utente scelga');
  const domanda = ses.avvisi.find((a) => a.evento === 'chiedi');
  assert.equal(domanda.dati.host, 'riunione.example');
  assert.deepEqual(domanda.dati.parti, ['audio', 'video']);
  assert.equal(Permessi.rispondi(domanda.dati.id, true), true);
  assert.deepEqual(prima, [true]);
  assert.deepEqual(chiedi(ses, wc, 'media', { mediaTypes: ['audio'] }), [true], 'già concesso: niente seconda domanda');
  assert.equal(ses.avvisi.filter((a) => a.evento === 'chiedi').length, 1);
});

test('il no dell\'utente vale per le volte dopo, e il controllo lo dice al sito', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://spia.example/');
  const esiti = chiedi(ses, wc, 'clipboard-read');
  const domanda = ses.avvisi.find((a) => a.evento === 'chiedi');
  assert.equal(domanda.dati.tipo, 'appunti');
  Permessi.rispondi(domanda.dati.id, false);
  assert.deepEqual(esiti, [false]);
  assert.deepEqual(chiedi(ses, wc, 'clipboard-read'), [false]);
  assert.equal(ses.controllo(wc, 'clipboard-read', 'https://spia.example', {}), false);
});

test('la lettura sincrona degli appunti non sa chiedere: vale no finché l\'utente non ha detto sì', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://spia.example/');
  assert.equal(ses.controllo(wc, 'deprecated-sync-clipboard-read', 'https://spia.example', {}), false);
  const esiti = chiedi(ses, wc, 'clipboard-read');
  Permessi.rispondi(ses.avvisi.find((a) => a.evento === 'chiedi').dati.id, true);
  assert.deepEqual(esiti, [true]);
  assert.equal(ses.controllo(wc, 'deprecated-sync-clipboard-read', 'https://spia.example', {}), true);
});

test('i nomi delle uscite audio li vede solo Filo, e solo mentre porta l\'audio di quella scheda altrove (#2406)', async () => {
  const nomi = require('../../src/main/services/nomiUscite.js');
  const ses = sessioneFinta();
  const wc = wcFinto('https://radio.example/');
  const uscite = (chi = 'https://radio.example/') => ses.controllo(wc, 'speaker-selection', chi, {});
  const ingressi = (mediaType) => ses.controllo(wc, 'media', 'https://radio.example/', { mediaType, securityOrigin: 'https://radio.example/' });
  assert.equal(uscite(), false);
  assert.equal(await nomi.apri(wc, 'https://radio.example'), true);
  assert.equal(uscite(), true);
  assert.equal(uscite('https://annuncio.example/'), false, 'un riquadro di un altro sito no');
  assert.deepEqual([ingressi('audio'), ingressi('video')], [false, false], 'mai microfoni e fotocamere');
  nomi.chiudi(wc, 'https://radio.example');
  assert.equal(uscite(), false);
});

test('Filo stesso non si chiede niente: pagine filo:// e la cornice', () => {
  const ses = sessioneFinta();
  assert.deepEqual(chiedi(ses, wcFinto('filo://newtab/'), 'media', { mediaTypes: ['audio'] }), [true]);
  assert.deepEqual(chiedi(ses, wcFinto('filo://shell/shell.html'), 'clipboard-read'), [true]);
  assert.equal(ses.avvisi.length, 0);
});

test('Detta e Incolla non aprono niente al sito: nessun lasciapassare, e un no salvato resta no (#586)', () => {
  assert.equal(Permessi.lasciapassare, undefined, 'il microfono di Detta lo apre la cornice, gli appunti di Incolla il main');
  const ses = sessioneFinta();
  const wc = wcFinto('https://posta.example/');
  const esiti = chiedi(ses, wc, 'media', { mediaTypes: ['audio'] });
  Permessi.rispondi(ses.avvisi.find((a) => a.evento === 'chiedi').dati.id, false);
  assert.deepEqual(esiti, [false]);
  assert.deepEqual(chiedi(ses, wc, 'media', { mediaTypes: ['audio'] }), [false]);
  const ascolto = readFileSync(new URL('../../src/shared/ascolto.js', import.meta.url), 'utf8');
  assert.match(ascolto, /SN_MICROFONO_CORNICE \? await microfonoDellaCornice/, 'sulle pagine web Detta ascolta dalla cornice');
  for (const f of ['actions.js', 'incolla.js']) {
    const azioni = readFileSync(new URL(`../../src/content/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(azioni, /navigator\.clipboard\.read/, 'Incolla non legge gli appunti col permesso della pagina');
  }
});

test('una pagina che non sta in una scheda (nessuno a cui chiedere) riceve no', () => {
  const ses = sessioneFinta({ conScheda: false });
  assert.deepEqual(chiedi(ses, wcFinto('https://accesso.example/'), 'geolocation'), [false]);
});

test('una domanda senza risposta resta finché l\'utente risponde: chi risponde con calma concede ancora', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  try {
    const ses = sessioneFinta();
    const wc = wcFinto('https://mappa.example/');
    const esiti = chiedi(ses, wc, 'geolocation');
    mock.timers.tick(10 * 60_000);
    assert.deepEqual(esiti, [], 'nessuna risposta inventata');
    assert.equal(ses.avvisi.some((a) => a.evento === 'fine'), false, 'la domanda è ancora nella cornice');
    const domanda = ses.avvisi.find((a) => a.evento === 'chiedi');
    Permessi.rispondi(domanda.dati.id, true);
    assert.deepEqual(esiti, [true]);
  } finally {
    mock.timers.reset();
  }
});

test('la pagina che se ne va ritira la sua domanda; due richieste uguali fanno una domanda sola', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://riunione.example/');
  const a = chiedi(ses, wc, 'media', { mediaTypes: ['video'] });
  const b = chiedi(ses, wc, 'media', { mediaTypes: ['video'] });
  assert.equal(ses.avvisi.filter((x) => x.evento === 'chiedi').length, 1);
  wc.emetti('did-start-navigation', { isMainFrame: true, isSameDocument: false });
  assert.deepEqual([a, b], [[false], [false]]);
  assert.deepEqual(chiedi(ses, wc, 'media', { mediaTypes: ['video'] }), [], 'non ricordato: si richiede');
});

test('la finestra nascosta del controllo profondo dice no a tutto, anche al controllo', () => {
  const ses = {};
  ses.setPermissionRequestHandler = (fn) => { ses.richiesta = fn; };
  ses.setPermissionCheckHandler = (fn) => { ses.controllo = fn; };
  Permessi.negaTutto(ses);
  for (const p of ['media', 'clipboard-read', 'geolocation', 'notifications', 'fullscreen']) {
    assert.deepEqual(chiedi(ses, wcFinto('https://sospetto.example/'), p), [false], p);
    assert.equal(ses.controllo(null, p, 'https://sospetto.example', {}), false, p);
  }
});

test('quello che Chrome concede passa, quello che chiede si chiede, quello che Filo non sa dare è no; lo schermo pieno ha il suo gestore', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://video.example/');
  const conPrima = { setPermissionCheckHandler() {} };
  conPrima.setPermissionRequestHandler = (fn) => { conPrima.richiesta = fn; };
  Permessi.installa(conPrima, { prima: (_wc, p, cb) => { if (p === 'fullscreen') { cb(false); return true; } return false; } });
  assert.deepEqual(chiedi(conPrima, wc, 'fullscreen'), [false]);
  for (const p of ['clipboard-sanitized-write', 'mediaKeySystem', 'pointerLock', 'screen-wake-lock', 'persistent-storage']) {
    assert.deepEqual(chiedi(ses, wc, p), [true], p);
    assert.equal(ses.controllo(wc, p, 'https://video.example', {}), true, p);
  }
  const tipi = {
    midi: 'strumenti', midiSysex: 'strumenti', 'idle-detection': 'presenza', 'window-management': 'schermi',
    'geolocation-approximate': 'posizione', 'local-network-access': 'rete', 'local-network': 'rete', 'loopback-network': 'rete',
  };
  for (const [p, tipo] of Object.entries(tipi)) {
    assert.deepEqual(chiedi(ses, wc, p), [], p);
    assert.equal(ses.avvisi.at(-1).dati.tipo, tipo, p);
  }
  assert.equal(ses.controllo(wc, 'idle-detection', 'https://video.example', {}), false, 'chi sa che sei al computer lo sa solo col sì');
  for (const p of ['display-capture', 'unknown', 'hid', 'serial', 'usb', 'captured-surface-control', 'smart-card', 'nfc', 'ar', 'vr',
    'hand-tracking', 'web-printing', 'web-app-installation', 'automatic-fullscreen', 'periodic-background-sync', 'system-wake-lock',
    'speaker-selection', 'local-fonts']) {
    assert.deepEqual(chiedi(ses, wc, p), [false], p);
    assert.equal(ses.controllo(wc, p, 'https://video.example', {}), false, p);
  }
  assert.deepEqual(chiedi(ses, wc, 'media', { mediaTypes: [] }), [false], 'lo schermo senza un gesto sulla pagina: no, senza domanda');
});

// L'elenco dei font installati è uguale in ogni sito e in ogni sessione: un clic su un banner non lo consegna (#1524).
test('i font del computer, che Electron non fa chiedere, non passano nemmeno dopo un gesto sulla pagina', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://grafica.example/');
  Permessi.seguiGesti(wc);
  assert.equal(ses.controllo(wc, 'local-fonts', 'https://grafica.example', {}), false);
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  assert.equal(ses.controllo(wc, 'local-fonts', 'https://grafica.example', { requestingUrl: 'https://grafica.example/' }), false);
});

// I nomi di microfoni, fotocamere e uscite audio Chromium li dà a chi il controllo con securityOrigin dice sì; il controllo
// senza securityOrigin è permissions.query, che resta «da chiedere» (#1524).
test('l\'elenco dei dispositivi ha i nomi solo dopo un sì vero, parte per parte; permissions.query resta com\'era', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://riunione.example/stanza');
  const elenco = (mediaType, o = 'https://riunione.example/') => ({ isMainFrame: true, mediaType, requestingUrl: 'https://riunione.example/stanza', securityOrigin: o });
  assert.equal(ses.controllo(wc, 'media', 'https://riunione.example/stanza', elenco('audio')), false, 'mai deciso: niente nomi');
  assert.equal(ses.controllo(wc, 'media', 'https://riunione.example/stanza', elenco('video')), false);
  assert.equal(ses.controllo(wc, 'media', 'https://riunione.example/stanza', elenco('unknown')), false);
  assert.equal(ses.controllo(wc, 'speaker-selection', 'https://riunione.example/stanza', {}), false, 'le uscite non passano da sé');
  assert.equal(ses.controllo(wc, 'media', 'https://riunione.example/stanza', { mediaType: 'audio', requestingUrl: 'https://riunione.example/stanza' }), true,
    'permissions.query: «posso chiedere?»');
  chiedi(ses, wc, 'media', { mediaTypes: ['audio'], securityOrigin: 'https://riunione.example/' });
  Permessi.rispondi(ses.avvisi.at(-1).dati.id, true);
  assert.equal(ses.controllo(wc, 'media', 'https://riunione.example/stanza', elenco('audio')), true, 'dopo Consenti');
  assert.equal(ses.controllo(wc, 'media', 'https://riunione.example/stanza', elenco('video')), false, 'la fotocamera resta senza nomi');
  assert.equal(ses.controllo(wc, 'media', 'https://riunione.example/stanza', elenco('audio', 'https://incorporato.example/')), true,
    'il riquadro a cui la pagina delega il microfono ha il sì della pagina, come in Chrome');
  const altro = wcFinto('https://altro.example/');
  assert.equal(ses.controllo(altro, 'media', 'https://altro.example/', { mediaType: 'audio', securityOrigin: 'https://altro.example/' }), false, 'un altro sito');
  const home = wcFinto('filo://newtab/');
  assert.equal(ses.controllo(home, 'media', 'filo://newtab/', { mediaType: 'audio', requestingUrl: 'filo://newtab/', securityOrigin: 'https://mappa.example/' }), false,
    'un riquadro web in una pagina di Filo risponde per sé');
  assert.equal(ses.controllo(home, 'media', 'filo://newtab/', { mediaType: 'audio', requestingUrl: 'filo://newtab/', securityOrigin: 'filo://newtab/' }), true, 'Filo stesso');

  chiedi(ses, wc, 'media', { mediaTypes: ['video'] });
  Permessi.rispondi(ses.avvisi.at(-1).dati.id, false);
  assert.equal(ses.controllo(wc, 'media', 'https://riunione.example/stanza', elenco('video')), false, 'dopo il no');
  assert.equal(ses.controllo(wc, 'media', 'https://riunione.example/stanza', { mediaType: 'video' }), false, 'e permissions.query lo dice');
});

// #1318 — un file che Chromium rifiuta alla pagina si dice dopo un gesto vero, una volta per gesto.
test('un avviso per gesto: niente senza un input vero, uno solo per la stessa raffica, di nuovo al clic dopo', async () => {
  const wc = wcFinto('https://intranet.example/');
  Permessi.seguiGesti(wc);
  assert.equal(Permessi.gestoPerUnAvviso(wc), false, 'la pagina da sola');
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  wc.emetti('input-event', {}, { type: 'mouseUp' });
  assert.equal(Permessi.gestoPerUnAvviso(wc), true);
  assert.equal(Permessi.gestoPerUnAvviso(wc), false, 'lo stesso clic che fa rifiutare un secondo file');
  await new Promise((r) => setTimeout(r, 5));
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  assert.equal(Permessi.gestoPerUnAvviso(wc), true, 'il clic dopo');
});

// Filo sono solo le sue pagine: un blob porta l'origine del sito che l'ha creato (#591, giro 20).
test('un documento blob di un sito è quel sito: chiede col suo nome e non ha sì di comodo', () => {
  const ses = sessioneFinta();
  const blob = wcFinto('blob:https://offerta.example/6f1c2d3e-0000-4000-8000-000000000000');
  blob.session = ses;
  assert.deepEqual(chiedi(ses, blob, 'media', { mediaTypes: ['audio', 'video'] }), []);
  assert.equal(ses.avvisi.at(-1).dati.host, 'offerta.example');
  assert.deepEqual(chiedi(ses, blob, 'clipboard-read'), []);
  assert.equal(ses.controllo(blob, 'notifications', 'https://offerta.example', {}), false);
  assert.equal(Permessi.statoNotifiche(ses, 'blob:https://offerta.example/x'), 'default');
  assert.deepEqual(chiedi(ses, blob, 'openExternal', { externalURL: 'search-ms:query=x' }), [false]);
  for (const url of ['about:blank', 'data:text/html,x', 'blob:null/1234', 'file:///tmp/fattura.html']) {
    assert.deepEqual(chiedi(ses, wcFinto(url), 'media', { mediaTypes: ['audio'] }), [false], url);
    assert.equal(ses.controllo(wcFinto(url), 'clipboard-read', '', {}), false, url);
  }
  assert.deepEqual(chiedi(ses, wcFinto('blob:filo://editor/abc'), 'clipboard-read'), [true], 'un blob di Filo è Filo');
  const home = wcFinto('filo://newtab/');
  assert.deepEqual(chiedi(ses, home, 'geolocation', { requestingUrl: 'https://mappa.example/riquadro' }), []);
  assert.equal(ses.avvisi.at(-1).dati.host, 'mappa.example', 'un riquadro web in una pagina di Filo chiede per sé');
});

// #3128 — Una pagina aperta dal disco non ha un sito a cui legare una risposta: ciò che Chrome concede senza chiedere passa
// lo stesso, il resto è no senza domanda.
const SENZA_ORIGINE = ['file:///tmp/pagina.html', 'file:///C:/Users/anna/pagina.html', 'data:text/html,x', 'about:blank', 'blob:null/1234'];
test('#3128 una pagina senza origine web copia e va a schermo intero; ciò che si chiede all\'utente resta no, senza domanda', () => {
  const ses = sessioneFinta();
  for (const url of SENZA_ORIGINE) {
    const wc = wcFinto(url);
    const d = { requestingUrl: url, isMainFrame: true };
    for (const p of Permessi.INNOCUI) {
      assert.deepEqual(chiedi(ses, wc, p, d), [true], `${p} da ${url}`);
      assert.equal(ses.controllo(wc, p, '', d), true, `${p} al controllo da ${url}`);
    }
    const negati = [...Object.keys(Permessi.TIPI), ...Permessi.NON_DISPONIBILI, 'fileSystem', 'openExternal'];
    for (const p of negati) {
      assert.deepEqual(chiedi(ses, wc, p, { ...d, fileAccessType: 'readable', filePath: '/tmp/x', externalURL: 'mailto:a@b.example' }), [false], `${p} da ${url}`);
      assert.equal(ses.controllo(wc, p, '', d), false, `${p} al controllo da ${url}`);
    }
  }
  assert.equal(ses.avvisi.length, 0);
});

test('#3128 dopo il clic di Filo una pagina senza origine web copia solo col gesto dell\'utente', () => {
  let ora = 6_000_000;
  const orologio = mock.method(Date, 'now', () => ora);
  try {
    const ses = sessioneFinta();
    const wc = wcFinto('file:///tmp/pagina.html');
    Permessi.seguiGesti(wc);
    Permessi.clicDiFilo(wc, [{ x: 40, y: 30 }]);
    ora += 500;
    for (const p of Permessi.SOLO_COL_GESTO) {
      assert.deepEqual(chiedi(ses, wc, p), [false], p);
      assert.equal(ses.controllo(wc, p, 'file:///', {}), false, `${p} al controllo`);
    }
    ora += 100;
    wc.emetti('input-event', {}, { type: 'mouseDown', x: 300, y: 120 });
    for (const p of Permessi.SOLO_COL_GESTO) {
      assert.deepEqual(chiedi(ses, wc, p), [true], `${p} dopo il clic dell'utente`);
      assert.equal(ses.controllo(wc, p, 'file:///', {}), true, `${p} al controllo, dopo il clic dell'utente`);
    }
  } finally { orologio.mock.restore(); }
});

// Le risposte delle sessioni su disco restano, come in Chrome; incognito e siti usa-e-getta no (#591, giro 20).
test('nelle sessioni su disco le risposte si condividono, si salvano, si elencano tutte e si tolgono una per una', async () => {
  const salvate = [];
  Permessi._usaDisco({ get: async () => ({ sitePermissions: { 'https://riunione.example|audio': true, rotta: 1 } }), set: async (o) => { salvate.push(o); } });
  await Permessi.carica();
  const disco = sessioneFinta();
  disco.isPersistent = () => true;
  const altra = sessioneFinta();
  altra.isPersistent = () => true;
  const incognito = sessioneFinta();
  incognito.isPersistent = () => false;
  const wc = wcFinto('https://posta.example/');
  wc.session = disco;
  Permessi.seguiGesti(wc);
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  chiedi(disco, wc, 'notifications');
  Permessi.rispondi(disco.avvisi.at(-1).dati.id, true);
  assert.equal(Permessi.statoNotifiche(altra, 'https://posta.example/'), 'granted');
  assert.deepEqual(salvate.at(-1), { sitePermissions: { 'https://riunione.example|audio': true, 'https://posta.example|notifiche': true } });
  assert.deepEqual(chiedi(disco, wcFinto('https://riunione.example/'), 'media', { mediaTypes: ['audio'] }), [true], 'letto dal disco all\'avvio');
  assert.equal(Permessi.statoNotifiche(incognito, 'https://posta.example/'), 'default', 'l\'incognito non eredita');
  assert.ok(Permessi.scelteRicordate().some((x) => x.origine === 'https://posta.example' && x.parte === 'notifiche' && x.si === true
    && x.dominio === 'posta.example'));
  assert.equal(Permessi.togliScelta('https://posta.example', 'notifiche'), true);
  assert.equal(Permessi.statoNotifiche(disco, 'https://posta.example/'), 'default');
  assert.equal(Permessi.togliScelta('https://posta.example', 'notifiche'), false);
  assert.deepEqual(salvate.at(-1), { sitePermissions: { 'https://riunione.example|audio': true } });
  Permessi.togliScelta('https://riunione.example', 'audio');
});

// Il controllo dice sì anche a chi nessuno ha risposto: la pagina legge «da chiedere» finché `siDato` non vede un sì vero,
// del suo sito e solo per fotocamera, microfono e posizione (#1057).
test('siDato: sì solo dopo Consenti, per quel sito e per quella parte', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://riunione.example/stanza');
  assert.equal(ses.controllo(wc, 'media', 'https://riunione.example', { mediaType: 'audio' }), true);
  assert.equal(Permessi.siDato(ses, 'https://riunione.example/stanza', 'audio'), false, 'mai deciso');
  chiedi(ses, wc, 'media', { mediaTypes: ['audio'] });
  Permessi.rispondi(ses.avvisi.at(-1).dati.id, true);
  assert.equal(Permessi.siDato(ses, 'https://riunione.example/altra', 'audio'), true);
  assert.equal(Permessi.siDato(ses, 'https://riunione.example/', 'video'), false, 'la fotocamera resta da chiedere');
  assert.equal(Permessi.siDato(ses, 'https://altro.example/', 'audio'), false, 'un altro sito');
  assert.equal(Permessi.siDato(ses, 'about:blank', 'audio'), false);
  assert.equal(Permessi.siDato(ses, 'https://riunione.example/', 'appunti'), false, 'solo le parti lette dalla pagina');
  assert.equal(Permessi.siDato(ses, 'https://riunione.example/', 'strumenti'), false, 'il MIDI resta da chiedere');
  chiedi(ses, wc, 'midiSysex');
  Permessi.rispondi(ses.avvisi.at(-1).dati.id, true);
  assert.equal(Permessi.siDato(ses, 'https://riunione.example/', 'strumenti'), true, 'dopo Consenti agli strumenti');
});

// Ogni nome che Electron può mandare ai gestori ha una regola: un nome nuovo, qui, è un rosso e non un no silenzioso.
test('ogni permesso che Electron dichiara è chiesto, concesso o negato per una ragione scritta', () => {
  // Risolto come un pacchetto: nella prova degli unit sulla fusione node_modules sta una cartella più su (#929).
  const dts = readFileSync(createRequire(import.meta.url).resolve('electron/electron.d.ts'), 'utf8');
  const nomi = new Set();
  for (const firma of ['setPermissionRequestHandler(handler: ((webContents: WebContents, permission: ',
    'setPermissionCheckHandler(handler: ((webContents: (WebContents) | (null), permission: ']) {
    const i = dts.indexOf(firma);
    assert.ok(i >= 0, firma);
    const union = dts.slice(i + firma.length, dts.indexOf(', ', i + firma.length));
    for (const m of union.matchAll(/'([^']+)'/g)) nomi.add(m[1]);
  }
  assert.ok(nomi.size > 15);
  const regole = new Set([...Object.keys(Permessi.TIPI), ...Object.keys(Permessi.SECONDO_L_ACCESSO), ...Permessi.INNOCUI,
    ...Permessi.NON_DISPONIBILI, 'openExternal']);
  assert.deepEqual([...nomi].filter((n) => !regole.has(n)), []);
});

test('notifiche: senza un gesto sulla pagina è un no non ricordato; dopo un clic si chiede, e il controllo dice il vero', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://posta.example/');
  Permessi.seguiGesti(wc);
  assert.equal(ses.controllo(wc, 'notifications', 'https://posta.example', {}), false, 'non ancora concesse');
  assert.deepEqual(chiedi(ses, wc, 'notifications'), [false], 'chiesto da solo, al caricamento');
  assert.equal(ses.avvisi.length, 0, 'nessuna domanda senza gesto');
  wc.emetti('input-event', {}, { type: 'mouseMove' });
  assert.deepEqual(chiedi(ses, wc, 'notifications'), [false], 'passare col mouse non è un gesto');
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  const esiti = chiedi(ses, wc, 'notifications');
  const domanda = ses.avvisi.find((a) => a.evento === 'chiedi');
  assert.equal(domanda.dati.tipo, 'notifiche');
  Permessi.rispondi(domanda.dati.id, true);
  assert.deepEqual(esiti, [true]);
  assert.equal(ses.controllo(wc, 'notifications', 'https://posta.example', {}), true);
});

test('un\'altra applicazione si apre solo dalla lista delle schede e solo dopo un gesto sulla pagina', () => {
  const ses = { setPermissionCheckHandler() {} };
  ses.setPermissionRequestHandler = (fn) => { ses.richiesta = fn; };
  Permessi.installa(ses, { esterno: (u) => /^mailto:/.test(String(u)) });
  const wc = wcFinto('https://negozio.example/');
  Permessi.seguiGesti(wc);
  assert.deepEqual(chiedi(ses, wc, 'openExternal', { externalURL: 'mailto:a@b.example' }), [false], 'senza gesto');
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  assert.deepEqual(chiedi(ses, wc, 'openExternal', { externalURL: 'search-ms:query=x' }), [false], 'fuori lista');
  assert.deepEqual(chiedi(ses, wc, 'openExternal', { externalURL: 'mailto:a@b.example' }), [true]);
  wc.emetti('did-start-navigation', { isMainFrame: true, isSameDocument: false });
  assert.deepEqual(chiedi(ses, wc, 'openExternal', { externalURL: 'mailto:a@b.example' }), [false], 'il clic non vale per la pagina dopo');
});

test('le scelte ricordate per un sito si leggono e si azzerano; dopo si torna a chiedere', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://riunione.example/stanza');
  wc.session = ses;
  chiedi(ses, wc, 'media', { mediaTypes: ['audio'] });
  Permessi.rispondi(ses.avvisi.find((a) => a.evento === 'chiedi').dati.id, false);
  assert.deepEqual(Permessi.scelteDi(wc).scelte, [{ parte: 'audio', si: false }]);
  assert.deepEqual(chiedi(ses, wc, 'media', { mediaTypes: ['audio'] }), [false]);
  assert.deepEqual(Permessi.dimentica(wc), { tolte: 1, ricarica: false });
  assert.deepEqual(Permessi.scelteDi(wc).scelte, []);
  assert.deepEqual(chiedi(ses, wc, 'media', { mediaTypes: ['audio'] }), [], 'si chiede di nuovo');
});

// #2087 — la riga del menu della scheda toglie quella scelta sola.
test('una scelta sola si toglie e le altre del sito restano', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://riunione.example/stanza');
  wc.session = ses;
  Permessi.seguiGesti(wc);
  chiedi(ses, wc, 'media', { mediaTypes: ['audio'] });
  Permessi.rispondi(ses.avvisi.filter((a) => a.evento === 'chiedi').at(-1).dati.id, true);
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  chiedi(ses, wc, 'notifications');
  Permessi.rispondi(ses.avvisi.filter((a) => a.evento === 'chiedi').at(-1).dati.id, false);
  assert.deepEqual(Permessi.scelteDi(wc).scelte.map((s) => s.parte).sort(), ['audio', 'notifiche']);
  assert.deepEqual(Permessi.dimentica(wc, 'notifiche'), { tolte: 1, ricarica: true });
  assert.deepEqual(Permessi.scelteDi(wc).scelte, [{ parte: 'audio', si: true }]);
  assert.deepEqual(Permessi.dimentica(wc, 'notifiche'), { tolte: 0, ricarica: false }, 'già tolta');
  assert.deepEqual(chiedi(ses, wc, 'media', { mediaTypes: ['audio'] }), [true], 'il sì al microfono resta');
});

test('la domanda nomina il dominio registrato: la parte davanti la sceglie chi ha il sito', () => {
  assert.deepEqual(Permessi.nomeDaMostrare('https://meet.google.com.verifica-sessione.attacco.example:8443'),
    { sotto: 'meet.google.com.verifica-sessione', dominio: 'attacco.example:8443' });
  assert.deepEqual(Permessi.nomeDaMostrare('https://riunione.example'), { sotto: '', dominio: 'riunione.example' });
  assert.deepEqual(Permessi.nomeDaMostrare('http://127.0.0.1:3000'), { sotto: '', dominio: '127.0.0.1:3000' });
  assert.equal(Permessi.nomeDaMostrare('https://bbc.co.uk').dominio, 'bbc.co.uk');
});

// Quello che Chrome concede di fabbrica, senza domanda: una pagina che lo chiede non deve leggere «bloccato» (#591, giro 19).
test('passa senza domanda tutto quello che Chrome concede di fabbrica', () => {
  const chrome = ['fullscreen', 'pointerLock', 'keyboardLock', 'clipboard-sanitized-write', 'mediaKeySystem',
    'screen-wake-lock', 'background-sync', 'background-fetch', 'sensors', 'payment-handler', 'persistent-storage'];
  for (const p of chrome) assert.equal(Permessi.INNOCUI.has(p), true, p);
});

test('le notifiche si leggono «da chiedere» finché l\'utente non decide; il no e l\'azzeramento si vedono', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://posta.example/in-arrivo');
  wc.session = ses;
  Permessi.seguiGesti(wc);
  assert.equal(Permessi.statoNotifiche(ses, 'https://posta.example/in-arrivo'), 'default');
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  chiedi(ses, wc, 'notifications');
  Permessi.rispondi(ses.avvisi.find((a) => a.evento === 'chiedi').dati.id, false);
  assert.equal(Permessi.statoNotifiche(ses, 'https://posta.example/altra'), 'denied');
  assert.equal(Permessi.statoNotifiche(ses, 'https://altro.example/'), 'default', 'un altro sito non eredita il no');
  assert.deepEqual(Permessi.dimentica(wc), { tolte: 1, ricarica: true }, 'la pagina aperta legge il no finché non si ricarica');
  assert.equal(Permessi.statoNotifiche(ses, 'https://posta.example/'), 'default');
  assert.equal(Permessi.statoNotifiche(ses, 'filo://options/'), 'default');
});

// #737.1 — col blocco dei popup una pagina apre una finestra solo dopo un gesto vero dell'utente, una per gesto.
test('una finestra la apre solo un gesto vero di adesso, uno per finestra, anche dentro un riquadro', () => {
  let ora = 1_000_000;
  const orologio = mock.method(Date, 'now', () => ora);
  try {
    const wc = wcFinto('https://notizie.example/');
    wc.mainFrame = { parent: null };
    Permessi.seguiGesti(wc);
    assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'nessun gesto');
    wc.emetti('input-event', {}, { type: 'mouseMove' });
    assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'il puntatore che passa non è un gesto');
    wc.emetti('input-event', {}, { type: 'mouseDown' });
    assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'l\'input visto dal main non sa ancora se è caduto su Filo');
    Permessi.gestoDellaPagina(wc, wc.mainFrame);
    ora += 50;
    assert.equal(Permessi.gestoPerUnaFinestra(wc), true);
    assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'la seconda finestra dello stesso clic');

    ora += 300;
    Permessi.gestoDellaPagina(wc, { parent: wc.mainFrame });
    assert.equal(Permessi.gestoPerUnaFinestra(wc), true, 'il clic vero nel riquadro di un altro sito');

    ora += 300;
    Permessi.gestoDellaPagina(wc, { parent: wc.mainFrame });
    ora += Permessi.GESTO_MS + 1;
    assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'un gesto di cinque secondi fa non vale più');

    Permessi.gestoDellaPagina(wc, wc.mainFrame, { key: 'Enter' });
    wc.emetti('did-start-navigation', { isMainFrame: true, isSameDocument: false });
    assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'il gesto non passa alla pagina dove porta');
  } finally { orologio.mock.restore(); }
});

// #3086 — il tasto destro chiede il menu di Filo: la pubblicità che la pagina apre alla pressione non passa.
test('il gesto che apre il menu di Filo non apre finestre alla pagina, il clic sinistro sì', () => {
  let ora = 1_200_000;
  const orologio = mock.method(Date, 'now', () => ora);
  try {
    const wc = wcFinto('https://notizie.example/');
    wc.mainFrame = { parent: null };
    Permessi.seguiGesti(wc);
    const menu = [
      ['tasto destro', null, { x: 5, y: 5, pulsante: 2, ctrl: false }],
      ['tasto Menu', { key: 'ContextMenu' }, null],
      ['Maiusc+F10', { key: 'F10', shiftKey: true }, null],
    ];
    if (process.platform === 'darwin') menu.push(['Ctrl+clic su Mac', null, { x: 5, y: 5, pulsante: 0, ctrl: true }]);
    for (const [nome, tasto, punto] of menu) {
      ora += 1000;
      assert.equal(Permessi.gestoDellaPagina(wc, wc.mainFrame, tasto, punto), true, `${nome}: resta un gesto dell'utente`);
      assert.equal(Permessi.gestoPerUnaFinestra(wc), false, `${nome}: nessuna finestra alla pagina`);
    }
    ora += 1000;
    Permessi.gestoDellaPagina(wc, wc.mainFrame, null, { x: 5, y: 5, pulsante: 0, ctrl: process.platform !== 'darwin' });
    assert.equal(Permessi.gestoPerUnaFinestra(wc), true, 'il clic sinistro apre la sua finestra (Ctrl+clic fuori dal Mac compreso)');
  } finally { orologio.mock.restore(); }
});

// #737.8 — la finestra che la pagina tiene torna davanti con lo stesso clic delle finestre nuove, senza spenderlo.
test('richiamare una finestra vuole il clic segnalato dalla pagina, come aprirla, e non lo spende', () => {
  let ora = 1_500_000;
  const orologio = mock.method(Date, 'now', () => ora);
  try {
    const wc = wcFinto('https://notizie.example/');
    wc.mainFrame = { parent: null };
    Permessi.seguiGesti(wc);
    wc.emetti('input-event', {}, { type: 'mouseDown' });
    const richiama = (chiede = '') => Permessi.gestoPerUnaFinestra(wc, chiede, { spendi: false });
    assert.equal(richiama(), false, 'l\'input visto dal main non sa ancora se è caduto su Filo');
    Permessi.gestoDellaPagina(wc, wc.mainFrame);
    ora += 50;
    assert.equal(richiama(), true);
    assert.equal(richiama(), true, 'non si spende');
    assert.equal(Permessi.gestoPerUnaFinestra(wc), true, 'la finestra nuova dello stesso clic passa ancora');
    assert.equal(richiama(), false, 'speso da una finestra nuova non richiama');
    ora += 300;
    Permessi.gestoDellaPagina(wc, wc.mainFrame);
    Permessi.gestoDiFilo(wc);
    assert.equal(richiama(), false, 'il clic sull\'interfaccia di Filo sopra la pagina non vale');
    ora += 300;
    Permessi.gestoDellaPagina(wc, wc.mainFrame);
    ora += 4000;
    assert.equal(richiama(), true, 'entro i cinque secondi');
    ora += 1100;
    assert.equal(richiama(), false, 'oltre i cinque secondi');
  } finally { orologio.mock.restore(); }
});

// #737.13 — aprire e riportare davanti chiedono la stessa regola: stretta per una, è stretta anche per l'altra.
test('il clic vale per riportare davanti una finestra negli stessi casi in cui ne aprirebbe una', () => {
  let ora = 2_500_000;
  const orologio = mock.method(Date, 'now', () => ora);
  try {
    const wc = wcFinto('https://notizie.example/');
    wc.mainFrame = { parent: null, origin: 'https://notizie.example', url: 'https://notizie.example/' };
    Permessi.seguiGesti(wc);
    Permessi.gestoDellaPagina(wc, wc.mainFrame);
    ora += 50;
    for (const [chiede, atteso, perche] of [
      ['https://pubblicita.example/riquadro', false, 'un sito che il clic non ha toccato'],
      [{ url: 'https://pubblicita.example/' }, false, 'lo stesso sito scritto come referrer'],
      ['https://notizie.example/articolo', true, 'il sito cliccato'],
      ['', true, 'chi non dice da dove chiede resta «la scheda»'],
    ]) {
      assert.equal(Permessi.gestoPerUnaFinestra(wc, chiede, { spendi: false }), atteso, `riportare davanti: ${perche}`);
    }
    assert.equal(Permessi.gestoPerUnaFinestra(wc, 'https://pubblicita.example/riquadro'), false, 'aprire: un sito che il clic non ha toccato');
    assert.equal(Permessi.gestoPerUnaFinestra(wc, 'https://notizie.example/articolo'), true, 'aprire: il sito cliccato');
  } finally { orologio.mock.restore(); }
});

// #737.1 giro 2 — il rilascio dello stesso clic o il carattere dello stesso tasto non aprono una seconda finestra.
test('un gesto apre una finestra sola: la pressione la apre, il rilascio dello stesso clic no', async () => {
  let ora = 2_000_000;
  const orologio = mock.method(Date, 'now', () => ora);
  try {
    const wc = wcFinto('https://notizie.example/');
    wc.mainFrame = { parent: null };
    Permessi.seguiGesti(wc);
    wc.emetti('input-event', {}, { type: 'mouseDown' });
    Permessi.gestoDellaPagina(wc, wc.mainFrame);
    assert.equal(Permessi.gestoPerUnaFinestra(wc), true, 'alla pressione');
    ora += 150;
    wc.emetti('input-event', {}, { type: 'mouseUp' });
    assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'al rilascio dello stesso clic');

    ora += 400;
    wc.emetti('input-event', {}, { type: 'rawKeyDown', key: 'a' });
    wc.emetti('before-input-event', { defaultPrevented: false }, { type: 'keyDown', key: 'a' });
    await new Promise((r) => setImmediate(r));
    Permessi.gestoDellaPagina(wc, wc.mainFrame, { key: 'a' });
    assert.equal(Permessi.gestoPerUnaFinestra(wc), true, 'al tasto');
    ora += 80;
    wc.emetti('input-event', {}, { type: 'char', key: 'a' });
    assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'il carattere dello stesso tasto');
    ora += 20;
    Permessi.gestoDellaPagina(wc, { parent: wc.mainFrame });
    ora += 300;
    Permessi.gestoDellaPagina(wc, wc.mainFrame);
    assert.equal(Permessi.gestoPerUnaFinestra(wc), true, 'un clic nuovo è un gesto nuovo');
  } finally { orologio.mock.restore(); }
});

test('il clic che Filo dà da sé a una pagina non è un gesto, nemmeno riferito dal riquadro; i tasti dell\'utente sì', async () => {
  let ora = 3_000_000;
  const orologio = mock.method(Date, 'now', () => ora);
  try {
    const wc = wcFinto('https://blog.example/');
    wc.mainFrame = { parent: null };
    Permessi.seguiGesti(wc);
    // La vista lo vede ingrandito (zoom 1,25), la pagina e il riquadro nella loro misura.
    Permessi.clicDiFilo(wc, [{ x: 500, y: 250 }, { x: 400, y: 200 }, { x: 40, y: 30 }]);
    wc.emetti('input-event', {}, { type: 'mouseDown', x: 500, y: 250 });
    Permessi.gestoDellaPagina(wc, wc.mainFrame, null, { x: 400.4, y: 199.6 });
    wc.emetti('input-event', {}, { type: 'mouseUp', x: 500, y: 250 });
    assert.equal(Permessi.gestoRecente(wc), false, 'il main non lo conta come input dell\'utente');
    ora += 300;
    Permessi.gestoDellaPagina(wc, { parent: wc.mainFrame }, null, { x: 40, y: 30 });
    assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'nessuna finestra dal clic di Filo');
    Permessi.gestoDellaPagina(wc, wc.mainFrame, { key: 'x' });
    assert.equal(Permessi.gestoPerUnaFinestra(wc), true, 'il tasto premuto intanto dall\'utente');
    ora += 2000;
    Permessi.gestoDellaPagina(wc, wc.mainFrame, null, { x: 400, y: 200 });
    assert.equal(Permessi.gestoPerUnaFinestra(wc), true, 'passato il clic di Filo, il clic dell\'utente nello stesso punto torna a valere');
  } finally { orologio.mock.restore(); }
});

test('#1727.1 — mezzo secondo dopo il clic di Filo, il clic dell\'utente altrove è un gesto, in ogni ascolto', async () => {
  let ora = 3_500_000;
  const orologio = mock.method(Date, 'now', () => ora);
  try {
    const wc = wcFinto('https://blog.example/');
    wc.mainFrame = { parent: null };
    Permessi.seguiGesti(wc);
    Permessi.clicDiFilo(wc, [{ x: 40, y: 30 }]);
    ora += 500;
    wc.emetti('input-event', {}, { type: 'mouseDown', x: 700, y: 90 });
    assert.equal(Permessi.gestoRecente(wc), true, 'il main vede il clic dell\'utente sulla pagina');
    assert.equal(Permessi.attivazioneDiFilo(wc), false, 'schermo intero e appunti tornano al sito');
    assert.equal(Permessi.inputDellUtente(wc, { type: 'mouseDown', x: 700, y: 90 }), true);
    assert.equal(Permessi.inputDellUtente(wc, { type: 'mouseDown', x: 41, y: 32 }), false, 'nel punto di Filo è il suo');
    assert.equal(Permessi.gestoDellaPagina(wc, wc.mainFrame, null, { x: 700, y: 90 }), true, 'il preload lo riferisce come gesto');
    assert.equal(Permessi.gestoPerUnaFinestra(wc), true);
    assert.equal(Permessi.gestoDellaPagina(wc, wc.mainFrame, null, null), true, 'un clic senza punto non è di Filo');
  } finally { orologio.mock.restore(); }
});

test('#1278 — dopo il clic di Filo lo schermo intero e gli altri poteri del gesto passano solo dopo un gesto dell\'utente', async () => {
  let ora = 4_000_000;
  const orologio = mock.method(Date, 'now', () => ora);
  try {
    const ses = sessioneFinta();
    const wc = wcFinto('https://blog.example/');
    wc.mainFrame = { parent: null };
    Permessi.seguiGesti(wc);
    for (const p of Permessi.SOLO_COL_GESTO) assert.ok(Permessi.INNOCUI.has(p), `${p} è fra quelli che Chrome concede`);
    assert.deepEqual(chiedi(ses, wc, 'fullscreen', { requestingUrl: 'https://blog.example/' }), [true], 'senza il clic di Filo passa');
    Permessi.clicDiFilo(wc, [{ x: 40, y: 30 }]);
    wc.emetti('input-event', {}, { type: 'mouseDown', x: 40, y: 30 });
    ora += 2500;
    for (const p of Permessi.SOLO_COL_GESTO) {
      assert.deepEqual(chiedi(ses, wc, p, { requestingUrl: 'https://blog.example/' }), [false], `${p} dopo il «Salta»`);
      assert.equal(ses.controllo(wc, p, 'https://blog.example', { requestingUrl: 'https://blog.example/' }), false, `${p} al controllo`);
    }
    assert.deepEqual(chiedi(ses, wc, 'screen-wake-lock', { requestingUrl: 'https://blog.example/' }), [true], 'ciò che non vuole il gesto passa');
    wc.emetti('input-event', {}, { type: 'mouseDown', x: 300, y: 120 });
    assert.deepEqual(chiedi(ses, wc, 'fullscreen', { requestingUrl: 'https://blog.example/' }), [true], 'il clic dell\'utente dopo il «Salta»');
    Permessi.clicDiFilo(wc, [{ x: 40, y: 30 }]);
    ora += Permessi.GESTO_MS;
    assert.deepEqual(chiedi(ses, wc, 'fullscreen', { requestingUrl: 'https://blog.example/' }), [true], 'l\'attivazione del clic di Filo è scaduta');
  } finally { orologio.mock.restore(); }
});

test('#737.10 — la scheda nata da un clic porta il gesto alla sua catena di navigazioni, fino alla posta o alla scadenza', async () => {
  let ora = 5_000_000;
  const orologio = mock.method(Date, 'now', () => ora);
  try {
    const nav = (wc, url) => wc.emetti('did-start-navigation', { url, isMainFrame: true, isSameDocument: false });
    const wc = wcFinto('about:blank');
    Permessi.seguiGesti(wc);
    Permessi.ereditaGesto(wc);
    nav(wc, 'about:blank');
    ora += 300;
    nav(wc, 'https://traccia.example/r');
    assert.equal(Permessi.navigazioneDaGesto(wc), true, 'i rinvii della prima navigazione');
    wc.emetti('did-navigate');
    ora += 300;
    // Il rinvio da script della pagina intermedia parte con una navigazione sua, prima della posta.
    nav(wc, 'mailto:scrivici@example.it');
    assert.equal(Permessi.gestoPerLaNavigazione(wc), true, 'la posta alla fine dei rinvii');
    assert.equal(Permessi.gestoPerLaNavigazione(wc), false, 'una volta sola');
    nav(wc, 'mailto:altra@example.it');
    assert.equal(Permessi.gestoPerLaNavigazione(wc), false, 'spesa, non torna con la navigazione dopo');

    const tardi = wcFinto('about:blank');
    Permessi.seguiGesti(tardi);
    Permessi.ereditaGesto(tardi);
    ora += Permessi.GESTO_MS;
    nav(tardi, 'https://traccia.example/r');
    assert.equal(Permessi.navigazioneDaGesto(tardi), false, 'scaduto');
    assert.equal(Permessi.gestoPerLaNavigazione(tardi), false, 'scaduto, nemmeno la posta');

    const sola = wcFinto('about:blank');
    Permessi.seguiGesti(sola);
    nav(sola, 'https://traccia.example/r');
    assert.equal(Permessi.gestoPerLaNavigazione(sola), false, 'la scheda aperta senza clic non ha niente da ereditare');
  } finally { orologio.mock.restore(); }
});

test('un modificatore da solo o una scorciatoia di Filo non sono un gesto dato alla pagina (#737.1)', async () => {
  require('../../src/shared/tasti.js');
  const tasto = (key, mods = {}) => ({ type: 'rawKeyDown', key, control: false, alt: false, shift: false, meta: false, ...mods });
  for (const k of ['Control', 'Shift', 'Alt', 'Meta', 'Escape']) assert.equal(Permessi.tastoPerLaPagina(tasto(k)), false, k);
  assert.equal(Permessi.tastoPerLaPagina(tasto('t', { control: true })), false, 'nuova scheda');
  assert.equal(Permessi.tastoPerLaPagina(tasto('w', { control: true })), false, 'chiudi scheda');
  assert.equal(Permessi.tastoPerLaPagina(tasto('a')), true, 'una lettera scritta nella pagina');
  assert.equal(Permessi.tastoPerLaPagina(tasto('Enter')), true);
  assert.equal(Permessi.tastoPerLaPagina({ type: 'mouseDown' }), true);

  const wc = wcFinto('https://sito.test/');
  Permessi.seguiGesti(wc);
  wc.emetti('input-event', {}, tasto('Control', { control: true }));
  wc.emetti('before-input-event', { defaultPrevented: false }, { ...tasto('x'), type: 'keyDown' });
  await new Promise((r) => setImmediate(r));
  assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'il main da solo non dà finestre: lo dice il preload');
  // Dal preload, con i nomi del DOM: un tasto riservato che arriva alla pagina non è suo.
  Permessi.gestoDellaPagina(wc, null, { key: 'Control', ctrlKey: true });
  Permessi.gestoDellaPagina(wc, null, { key: 't', code: 'KeyT', ctrlKey: true });
  assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'nessun tasto è della pagina');
  Permessi.gestoDellaPagina(wc, null, { key: 'x', code: 'KeyX' });
  assert.equal(Permessi.gestoPerUnaFinestra(wc), true, 'il tasto scritto nella pagina sì');
});

test('il riquadro di un altro sito scarta gli stessi tasti della pagina', () => {
  const { SENZA_GESTO } = require('../../src/preload/presenza.js');
  assert.deepEqual([...SENZA_GESTO], [...Permessi.TASTI_SENZA_GESTO], 'la lista dei preload');
});

// #737.1 giro 3 — il gesto vale per il frame che l'ha ricevuto e i suoi antenati, non per i riquadri di altri siti.
test('il clic sulla pagina non apre la finestra che chiede un riquadro di un altro sito; il clic nel riquadro sì', () => {
  let ora = 4_000_000;
  const orologio = mock.method(Date, 'now', () => ora);
  try {
    const wc = wcFinto('https://notizie.example/articolo');
    wc.mainFrame = { parent: null, origin: 'https://notizie.example', url: 'https://notizie.example/articolo' };
    const pubblicita = { parent: wc.mainFrame, origin: 'https://pubblicita.example', url: 'https://pubblicita.example/b' };
    Permessi.seguiGesti(wc);
    Permessi.gestoDellaPagina(wc, wc.mainFrame);
    assert.equal(Permessi.gestoPerUnaFinestra(wc, { url: 'https://pubblicita.example/', policy: 'strict-origin-when-cross-origin' }), false, 'il riquadro non l\'ha avuto');
    assert.equal(Permessi.gestoPerUnaFinestra(wc, { url: 'https://notizie.example/articolo' }), true, 'la pagina sì, una volta');

    ora += 400;
    Permessi.gestoDellaPagina(wc, pubblicita);
    assert.equal(Permessi.gestoPerUnaFinestra(wc, { url: 'https://pubblicita.example/' }), true, 'il clic dentro il riquadro');
    ora += 400;
    Permessi.gestoDellaPagina(wc, pubblicita);
    assert.equal(Permessi.gestoPerUnaFinestra(wc, { url: 'https://notizie.example/' }), true, 'come in Chromium il gesto sale alla pagina che lo contiene');

    ora += 400;
    Permessi.gestoDellaPagina(wc, wc.mainFrame);
    ora += 20;
    Permessi.gestoDellaPagina(wc, pubblicita);
    assert.equal(Permessi.gestoPerUnaFinestra(wc, { url: 'https://pubblicita.example/' }), true, 'lo stesso clic visto da tutti e due è un gesto solo, del riquadro');
    assert.equal(Permessi.gestoPerUnaFinestra(wc, { url: 'https://notizie.example/' }), false, 'e apre una finestra sola');

    ora += 400;
    Permessi.gestoDellaPagina(wc, wc.mainFrame);
    assert.equal(Permessi.gestoPerUnaFinestra(wc, { url: '' }), true, 'chi nasconde da dove chiede resta «la scheda»');
  } finally { orologio.mock.restore(); }
});

test('il gesto dato all\'interfaccia di Filo non apre finestre alla pagina; l\'apertura scelta dall\'utente passa una volta, anche a gesto speso', () => {
  let ora = 1_000_000;
  const orologio = mock.method(Date, 'now', () => ora);
  const wc = wcFinto('https://sito.example/');
  Permessi.seguiGesti(wc);
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  assert.equal(Permessi.perUnaFinestra(wc, 'https://pubblicita.example/', 'https://sito.example/'), false, 'la pagina che chiede prima che il preload dica di chi è il clic');
  Permessi.gestoDiFilo(wc);
  wc.emetti('input-event', {}, { type: 'mouseUp' });
  assert.equal(Permessi.perUnaFinestra(wc, 'https://pubblicita.example/', 'https://sito.example/'), false, 'il clic sul menu di Filo non è della pagina');

  Permessi.aperturaScelta(wc, 'https://sito.example/articolo');
  assert.equal(Permessi.perUnaFinestra(wc, 'https://sito.example/articolo', 'https://sito.example/'), true, 'la voce scelta si apre');
  assert.equal(Permessi.perUnaFinestra(wc, 'https://sito.example/articolo', 'https://sito.example/'), false, 'una volta sola');

  ora += 1000;
  Permessi.gestoDellaPagina(wc, null);
  assert.equal(Permessi.perUnaFinestra(wc, 'https://pubblicita.example/', 'https://sito.example/'), true, 'la pubblicità spende il clic sul link');
  Permessi.aperturaScelta(wc, 'https://sito.example/link');
  assert.equal(Permessi.perUnaFinestra(wc, 'https://sito.example/link', 'https://sito.example/'), true, 'il link cliccato si apre lo stesso');

  ora += 1000;
  Permessi.gestoDellaPagina(wc, null);
  Permessi.aperturaScelta(wc, 'https://sito.example/altro');
  assert.equal(Permessi.perUnaFinestra(wc, 'https://sito.example/altro', 'https://sito.example/'), true);
  assert.equal(Permessi.perUnaFinestra(wc, 'https://pubblicita.example/', 'https://sito.example/'), false, 'il link spende anche il gesto: niente pubblicità dopo');
  orologio.mock.restore();
});

test('un sito usa-e-getta della Privacy buttato all\'uscita dimentica le risposte; una sessione su disco no', () => {
  const effimera = sessioneFinta();
  effimera.isPersistent = () => false;
  const wc = wcFinto('https://posta.example/in-arrivo');
  wc.session = effimera;
  Permessi.seguiGesti(wc);
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  chiedi(effimera, wc, 'notifications');
  Permessi.rispondi(effimera.avvisi.find((a) => a.evento === 'chiedi').dati.id, true);
  assert.equal(Permessi.statoNotifiche(effimera, 'https://posta.example/'), 'granted');
  Permessi.dimenticaSessione(effimera);
  assert.equal(Permessi.statoNotifiche(effimera, 'https://posta.example/'), 'default', 'il sito riaperto deve richiedere');

  const disco = { isPersistent: () => true };
  const prima = Permessi.scelteRicordate().length;
  Permessi.dimenticaSessione(disco);
  assert.equal(Permessi.scelteRicordate().length, prima);
});

// #1069 — la cartella scelta per farla leggere non diventa scrivibile senza un sì. Electron manda `fileSystem` per la
// lettura di una cartella scelta, per requestPermission e per la scrittura su un file aperto; il salvataggio no.
const cartella = (accesso, filePath = '/home/anna/foto da caricare', isDirectory = true) => ({ fileAccessType: accesso, filePath, isDirectory });

test('leggere la cartella o il file scelti nel selettore passa senza domanda: la scelta è il consenso', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://carica-foto.example/');
  assert.equal(Permessi.INNOCUI.has('fileSystem'), false);
  assert.deepEqual(chiedi(ses, wc, 'fileSystem', cartella('readable')), [true]);
  assert.deepEqual(chiedi(ses, wc, 'fileSystem', cartella('readable', '/home/anna/nota.txt', false)), [true]);
  assert.equal(ses.avvisi.length, 0);
  assert.equal(ses.controllo(wc, 'fileSystem', 'https://carica-foto.example', cartella('readable')), true, 'il controllo non chiude la lettura');
  // Da Electron 39 il controllo è lo stato del file: un sì qui scriverebbe senza domanda.
  assert.equal(ses.controllo(null, 'fileSystem', 'https://carica-foto.example/', cartella('writable')), false);
  assert.equal(ses.controllo(null, 'fileSystem', 'https://carica-foto.example/', {}), false);
});

// #1069.2 (decisione owner D-32): il sì e il no valgono per la cartella o il file nominati e per ciò che contengono.
test('scrivere nella cartella data da leggere si chiede col nome della cartella; il no vale per quella cartella, la lettura passa', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://carica-foto.example/album');
  wc.session = ses;
  const esiti = chiedi(ses, wc, 'fileSystem', cartella('writable'));
  assert.deepEqual(esiti, [], 'nessuna scrittura prima della risposta');
  const domanda = ses.avvisi.find((a) => a.evento === 'chiedi').dati;
  assert.equal(domanda.tipo, 'file');
  // La chiave è il percorso risolto dal sistema: su Windows «/home/anna/…» diventa «<disco>:\home\anna\…».
  const parte = `file:${encodeURIComponent(resolve('/home/anna/foto da caricare'))}`;
  assert.deepEqual(domanda.parti, [parte]);
  assert.equal(domanda.host, 'carica-foto.example');
  assert.deepEqual(domanda.oggetto, { nome: 'foto da caricare', percorso: '/home/anna/foto da caricare', cartella: true });
  Permessi.rispondi(domanda.id, false);
  assert.deepEqual(esiti, [false]);
  assert.deepEqual(chiedi(ses, wc, 'fileSystem', cartella('writable', '/home/anna/foto da caricare/estate')), [false], 'il no vale anche dentro');
  assert.deepEqual(chiedi(ses, wc, 'fileSystem', cartella('writable', '/home/anna/Documenti')), [], 'un\'altra cartella chiede');
  assert.equal(ses.avvisi.filter((a) => a.evento === 'chiedi').length, 2);
  assert.equal(ses.controllo(wc, 'fileSystem', 'https://carica-foto.example', { fileAccessType: 'writable' }), false);
  assert.deepEqual(chiedi(ses, wc, 'fileSystem', cartella('readable')), [true], 'leggere resta concesso');
  assert.deepEqual(Permessi.scelteDi(wc).scelte, [{ parte, si: false }]);
  assert.deepEqual(Permessi.dimentica(wc), { tolte: 1, ricarica: false });
  assert.deepEqual(chiedi(ses, wc, 'fileSystem', cartella('writable')), [], 'azzerato: si richiede');
});

test('il sì alla scrittura vale per la cartella e ciò che contiene; un\'altra cartella dello stesso sito chiede di nuovo', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://editor.example/');
  const a = chiedi(ses, wc, 'fileSystem', cartella('writable', '/home/anna/progetto'));
  const b = chiedi(ses, wc, 'fileSystem', cartella('writable', '/home/anna/progetto/nuovo.txt', false));
  const c = chiedi(ses, wc, 'fileSystem', cartella('writable', '/home/anna/progetto-due'));
  const domande = ses.avvisi.filter((x) => x.evento === 'chiedi').map((x) => x.dati);
  assert.deepEqual(domande.map((d) => d.oggetto.nome), ['progetto', 'nuovo.txt', 'progetto-due'], 'una domanda per oggetto, ognuna col suo nome');
  Permessi.rispondi(domande[0].id, true);
  assert.deepEqual([a, b, c], [[true], [true], []], 'il sì alla cartella vale per il file dentro, non per la cartella accanto');
  assert.deepEqual(chiedi(ses, wc, 'fileSystem', cartella('writable', '/home/anna/progetto/sotto/x.txt', false)), [true]);
  assert.deepEqual(chiedi(ses, wc, 'fileSystem', cartella('writable', '/home/anna/altro')), []);
  assert.equal(ses.controllo(wc, 'fileSystem', 'https://editor.example', cartella('writable', '/home/anna/progetto/sotto')), true);
  assert.equal(ses.controllo(wc, 'fileSystem', 'https://editor.example', cartella('writable', '/home/anna/altro')), false);
  assert.equal(ses.controllo(wc, 'fileSystem', 'https://editor.example', { fileAccessType: 'writable' }), false, 'senza oggetto niente sì');
  assert.deepEqual(chiedi(ses, wcFinto('https://altro.example/'), 'fileSystem', cartella('writable', '/home/anna/progetto')), []);
});

test('la scrittura su un file aperto per leggerlo si chiede col nome del file; un accesso senza oggetto non passa', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://appunti.example/');
  chiedi(ses, wc, 'fileSystem', cartella('writable', '/home/anna/nota.txt', false));
  assert.deepEqual(ses.avvisi.at(-1).dati.oggetto, { nome: 'nota.txt', percorso: '/home/anna/nota.txt', cartella: false });
  const wc2 = wcFinto('https://vago.example/');
  const prima = ses.avvisi.length;
  assert.deepEqual(chiedi(ses, wc2, 'fileSystem', {}), [false], 'un accesso che non dice su cosa non ha una domanda da fare');
  assert.equal(ses.avvisi.length, prima);
  assert.deepEqual(chiedi(ses, wcFinto('filo://editor/'), 'fileSystem', cartella('writable')), [true], 'Filo stesso non si chiede');
});

test('le scelte vecchie sulla modifica dei file per tutto il sito non valgono più per le cartelle', async () => {
  let scritto = null;
  Permessi._usaDisco({
    get: async () => ({ sitePermissions: { 'https://vecchio.example|file': true, 'https://vecchio.example|audio': true } }),
    set: async (o) => { scritto = o; },
  });
  await Permessi.carica();
  const disco = sessioneFinta();
  disco.isPersistent = () => true;
  const wc = wcFinto('https://vecchio.example/');
  assert.deepEqual(chiedi(disco, wc, 'fileSystem', cartella('writable', '/home/anna/qualunque')), [], 'il sito chiede di nuovo');
  assert.ok(scritto && !Object.hasOwn(scritto.sitePermissions, 'https://vecchio.example|file'), 'la scelta vecchia esce dal disco');
  assert.equal(scritto.sitePermissions['https://vecchio.example|audio'], true, 'le altre restano');
  Permessi.togliScelta('https://vecchio.example', 'audio');
});

test('dalla chat la risposta sulla modifica dei file si toglie come le altre', async () => {
  Permessi._usaDisco({ get: async () => ({}), set: async () => {} });
  const disco = sessioneFinta();
  disco.isPersistent = () => true;
  const wc = wcFinto('https://www.carica-foto.example/');
  chiedi(disco, wc, 'fileSystem', cartella('writable'));
  Permessi.rispondi(disco.avvisi.at(-1).dati.id, false);
  assert.ok(Permessi.righeRicordate().some((r) => /carica-foto\.example · Modifica di foto da caricare: negata/.test(r)));
  const r = Permessi.togliPerChat('carica-foto.example', 'cartelle');
  assert.equal(r.tolte.length, 1);
  assert.deepEqual(chiedi(disco, wc, 'fileSystem', cartella('writable')), [], 'tolta: si richiede');
});

test('#482.1 dalla chat la scelta su un\'app si toglie per nome dell\'app o per «app», e le altre restano', () => {
  Permessi._usaDisco({ get: async () => ({}), set: async () => {} });
  const disco = sessioneFinta();
  disco.isPersistent = () => true;
  const wc = wcFinto('https://riunioni-chat.example/');
  wc.session = disco;
  const apri = () => {};
  for (const u of ['zoommtg://zoom.us/join?confno=1', 'msteams:/l/meetup-join/x', 'spotify:track:1']) {
    Permessi.chiediApp(wc, u, { gesto: true, apri });
    Permessi.rispondi(disco.avvisi.at(-1).dati.id, true);
  }
  const app = () => Permessi.righeRicordate().filter((r) => r.startsWith('riunioni-chat.example · Apertura di'));
  assert.equal(app().length, 3);
  const zoom = Permessi.togliPerChat('riunioni-chat.example', 'Zoom');
  assert.equal(zoom.errore, undefined);
  assert.equal(zoom.tolte.length, 1);
  assert.match(zoom.tolte[0], /Apertura di Zoom/);
  assert.equal(Permessi.togliPerChat('riunioni-chat.example', 'apertura di Microsoft Teams').tolte.length, 1);
  assert.equal(Permessi.togliPerChat('riunioni-chat.example', 'app').tolte.length, 1, '«app» toglie quelle rimaste');
  assert.deepEqual(app(), []);
  assert.ok(Permessi.togliPerChat('riunioni-chat.example', 'microsoft').errore, 'una parola a metà non sceglie un\'app');
});

test('#1069.2 #482.1 il menu della scheda mostra una riga per la cartella e per l\'app decise, e la toglie col nome intero', () => {
  const ipc = readFileSync(new URL('../../src/main/ipc.js', import.meta.url), 'utf8');
  const da = ipc.indexOf("'tabs:permessi-dimentica'");
  const corpo = ipc.slice(da, ipc.indexOf('});', da));
  assert.ok(da > 0, 'il gestore c\'è');
  assert.doesNotMatch(corpo, /parte\.slice\(/, 'un percorso accorciato non trova più la scelta e niente si toglie');
  Permessi._usaDisco({ get: async () => ({}), set: async () => {} });
  const disco = sessioneFinta();
  disco.isPersistent = () => true;
  const wc = wcFinto('https://cartella-lunga.example/');
  wc.session = disco;
  chiedi(disco, wc, 'fileSystem', cartella('writable', '/home/anna/Documenti/esportazioni'));
  Permessi.rispondi(disco.avvisi.at(-1).dati.id, true);
  Permessi.chiediApp(wc, 'zoommtg://zoom.us/join?confno=1', { gesto: true, apri: () => {} });
  Permessi.rispondi(disco.avvisi.at(-1).dati.id, false);
  // Le scelte come le passa il main alla cornice (tabs:permessi), date al menu che la cornice apre.
  require('../../src/shared/menuLinguetta.js');
  const menu = globalThis.SN_MENU_LINGUETTA.voci({ id: 1 }, { permessi: Permessi.scelteDi(wc).scelte.map(({ parte, si }) => ({ parte, si })) });
  const righe = menu.filter((v) => String(v.action || '').startsWith('tab-permesso-togli:'));
  assert.deepEqual(righe.map((v) => v.label), ['Modifica di esportazioni: consentita', 'Apertura di Zoom: negata']);
  const parte = righe[0].action.slice('tab-permesso-togli:'.length);
  assert.ok(parte.length > 40);
  assert.equal(Permessi.dimentica(wc, parte).tolte, 1);
  assert.equal(Permessi.dimentica(wc, righe[1].action.slice('tab-permesso-togli:'.length)).tolte, 1);
  assert.deepEqual(Permessi.scelteDi(wc).scelte, []);
});

// Electron 39+ non manda più la richiesta di scrittura su una maniglia che il sito ha già: la fa partire la pagina.
test('la pagina chiede di scrivere sulla cartella appena controllata: dopo un gesto vero, col suo nome, e il sì apre il controllo', async () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://carica-foto.example/album');
  wc.session = ses;
  Permessi.seguiGesti(wc);
  assert.equal(await Permessi.chiediScrittura(wc), null, 'nessun file controllato: niente domanda');
  assert.equal(ses.controllo(null, 'fileSystem', 'https://carica-foto.example/', cartella('writable')), false);
  assert.equal(await Permessi.chiediScrittura(wc), null, 'senza un gesto vero niente domanda');
  assert.equal(ses.avvisi.length, 0);
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  const esito = Permessi.chiediScrittura(wc);
  const domanda = ses.avvisi.find((a) => a.evento === 'chiedi').dati;
  assert.deepEqual(domanda.oggetto, { nome: 'foto da caricare', percorso: '/home/anna/foto da caricare', cartella: true });
  Permessi.rispondi(domanda.id, true);
  assert.equal(await esito, true);
  assert.equal(ses.controllo(null, 'fileSystem', 'https://carica-foto.example/', cartella('writable')), true);
  assert.equal(ses.controllo(null, 'fileSystem', 'https://altro.example/', cartella('writable')), false, 'il sì vale per quel sito');
});

test('il file scelto in «Salva con nome» si scrive senza domanda, anche dopo un no; un file con dentro qualcosa no', (t) => {
  const dir = cartellaTemporanea('filo-test-salva-');
  t.after(() => togliCartella(dir));
  const ses = sessioneFinta();
  const wc = wcFinto('https://editor.example/');
  chiedi(ses, wc, 'fileSystem', cartella('writable', '/home/anna/progetto'));
  Permessi.rispondi(ses.avvisi.at(-1).dati.id, false);
  const salvato = join(dir, 'disegno.svg');
  writeFileSync(salvato, '');
  const pieno = join(dir, 'nota.txt');
  writeFileSync(pieno, 'testo');
  const vecchio = join(dir, 'vuoto.txt');
  writeFileSync(vecchio, '');
  utimesSync(vecchio, new Date(Date.now() - 3_600_000), new Date(Date.now() - 3_600_000));
  const controlla = (p) => ses.controllo(null, 'fileSystem', 'https://editor.example/', cartella('writable', p, false));
  assert.equal(controlla(salvato), true);
  writeFileSync(salvato, '<svg/>');
  assert.equal(controlla(salvato), true, 'resta scrivibile dopo la prima scrittura');
  assert.equal(controlla(pieno), false);
  assert.equal(controlla(vecchio), false);
  assert.equal(ses.controllo(null, 'fileSystem', 'https://editor.example/', cartella('writable', dir, true)), false, 'una cartella non è un salvataggio');
});

// ── #586: lo schermo, i riquadri di altri siti, il segno sulla scheda ──

function sessioneConSchermo() {
  const ses = sessioneFinta();
  ses.setDisplayMediaRequestHandler = (fn) => { ses.schermo = fn; };
  delete ses._filoPermessi;
  Permessi.installa(ses, { schedaDi: () => ({ tabId: 't1', avvisa: (evento, dati) => ses.avvisi.push({ evento, dati }) }) });
  return ses;
}

function fontiFinte(ses) {
  const sorgente = { id: 'screen:1:0', name: 'Schermo' };
  Permessi._usaFontiSchermo(async () => [
    { id: 'screen:1:0', tipo: 'schermo', nome: 'Schermo intero', anteprima: '', sorgente },
    { id: 'window:7:0', tipo: 'finestra', nome: 'Note', anteprima: '', sorgente: { id: 'window:7:0' } },
  ]);
  return sorgente;
}

const attendi = () => new Promise((r) => setImmediate(r));

// Come Chromium: il gestore dello schermo lo chiama solo getDisplayMedia, dentro il sì al permesso.
const getDisplayMedia = (ses, consegne) => (si) => { if (si) ses.schermo({ frame: null }, (f) => consegne.push(f)); };

test('lo schermo: dopo un clic la cornice chiede cosa mostrare, la scelta arriva alla pagina e la volta dopo si richiede', async () => {
  const ses = sessioneConSchermo();
  const sorgente = fontiFinte(ses);
  const wc = wcFinto('https://riunione.example/');
  wc.forcefullyCrashRenderer = () => { wc.fermata = true; };
  Permessi.seguiGesti(wc);
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  const consegne = [];
  const esiti = [];
  const gdm = getDisplayMedia(ses, consegne);
  ses.richiesta(wc, 'media', (si) => { esiti.push(si); gdm(si); }, { mediaTypes: [] });
  await attendi();
  const domanda = ses.avvisi.find((a) => a.evento === 'chiedi' && a.dati.tipo === 'schermo');
  assert.ok(domanda, 'la cornice chiede');
  assert.deepEqual(domanda.dati.fonti.map((f) => f.id), ['screen:1:0', 'window:7:0']);
  assert.equal(domanda.dati.fonti.some((f) => 'sorgente' in f), false, 'alla cornice vanno nomi e anteprime, non gli oggetti');
  assert.deepEqual(esiti, [], 'niente prima della scelta');
  assert.equal(Permessi.rispondi(domanda.dati.id, true, 'screen:1:0'), true);
  assert.deepEqual(esiti, [true]);
  assert.deepEqual(consegne, [{ video: sorgente }]);
  assert.equal(wc.fermata, undefined, 'getDisplayMedia non ferma la pagina');
  assert.deepEqual(Permessi.segniDi(wc), { usati: ['schermo'], negati: [] }, 'il segno sulla scheda dice che vede lo schermo');
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  ses.richiesta(wc, 'media', gdm, { mediaTypes: [] });
  await attendi();
  assert.equal(ses.avvisi.filter((a) => a.evento === 'chiedi' && a.dati.tipo === 'schermo').length, 2, 'si chiede ogni volta');
});

test('lo schermo: Non consentire è un no alla pagina, e una fonte inventata non consegna niente', async () => {
  const ses = sessioneConSchermo();
  fontiFinte(ses);
  const wc = wcFinto('https://riunione.example/');
  wc.forcefullyCrashRenderer = () => {};
  Permessi.seguiGesti(wc);
  for (const [si, fonte] of [[false, undefined], [true, 'screen:99:0']]) {
    wc.emetti('input-event', {}, { type: 'mouseDown' });
    const consegne = [];
    const esiti = [];
    const gdm = getDisplayMedia(ses, consegne);
    ses.richiesta(wc, 'media', (ok) => { esiti.push(ok); gdm(ok); }, { mediaTypes: [] });
    await attendi();
    const domanda = ses.avvisi.filter((a) => a.evento === 'chiedi' && a.dati.tipo === 'schermo').at(-1);
    Permessi.rispondi(domanda.dati.id, si, fonte);
    assert.deepEqual(esiti, [false], `${si} ${fonte}`);
    assert.deepEqual(consegne, [], `${si} ${fonte}`);
  }
  assert.deepEqual(Permessi.segniDi(wc), { usati: [], negati: ['schermo'] });
});

test('la strada vecchia per lo schermo (getUserMedia con chromeMediaSource) non arriva al sito: la pagina si ferma', async () => {
  const ses = sessioneConSchermo();
  fontiFinte(ses);
  const wc = wcFinto('https://spia.example/');
  wc.forcefullyCrashRenderer = () => { wc.fermata = true; };
  Permessi.seguiGesti(wc);
  assert.deepEqual(chiedi(ses, wc, 'media', { mediaTypes: [] }), [false], 'senza un gesto: no, senza domanda né pagina fermata');
  assert.equal(wc.fermata, undefined);
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  const esiti = chiedi(ses, wc, 'media', { mediaTypes: [] });
  await attendi();
  const domanda = ses.avvisi.find((a) => a.evento === 'chiedi' && a.dati.tipo === 'schermo');
  Permessi.rispondi(domanda.dati.id, true, 'screen:1:0');
  assert.deepEqual(esiti, [true]);
  assert.equal(wc.fermata, true, 'senza il gestore dello schermo il sì non resta alla pagina');
  assert.equal(Permessi.segniDi(wc), null, 'e non si dice che la usa');
});

test('l\'avviso della strada vecchia fa negare dopo la scelta solo la domanda dell\'origine che lo manda', async () => {
  const ses = sessioneConSchermo();
  const sorgente = fontiFinte(ses);
  const wc = wcFinto('https://riunione.example/');
  wc.forcefullyCrashRenderer = () => { wc.fermata = true; };
  Permessi.seguiGesti(wc);
  const presenta = async (avviso) => {
    if (avviso) Permessi.schermoVecchio(wc, { url: avviso, origin: new URL(avviso).origin });
    wc.emetti('input-event', {}, { type: 'mouseDown' });
    const consegne = [];
    const esiti = [];
    const gdm = getDisplayMedia(ses, consegne);
    ses.richiesta(wc, 'media', (si) => { esiti.push(si); gdm(si); }, { mediaTypes: [], requestingUrl: 'https://riunione.example/' });
    await attendi();
    const domanda = ses.avvisi.filter((a) => a.evento === 'chiedi' && a.dati.tipo === 'schermo').at(-1);
    Permessi.rispondi(domanda.dati.id, true, 'screen:1:0');
    return { esiti, consegne };
  };
  assert.deepEqual(await presenta('https://pubblicita.example/riquadro'), { esiti: [true], consegne: [{ video: sorgente }] },
    'l\'avviso di un riquadro di un altro sito non tocca la presentazione della pagina');
  assert.deepEqual(await presenta('https://riunione.example/'), { esiti: [false], consegne: [] }, 'quello della pagina stessa sì');
  assert.equal(wc.fermata, undefined, 'e la pagina resta viva');
  assert.deepEqual(await presenta(null), { esiti: [true], consegne: [{ video: sorgente }] }, 'l\'avviso vale una domanda sola');
});

// #2968: su Wayland schermi e finestre si scelgono nel selettore del sistema, aperto una volta sola e solo dopo il clic.
test('Wayland: la voce del selettore apre il selettore del sistema una volta, e la sua scelta arriva al sito', async (t) => {
  const F = require('../../src/main/services/fontiSchermo.js');
  const vero = F.dalSelettore;
  t.after(() => { F.dalSelettore = vero; });
  const aperture = [];
  F.dalSelettore = () => new Promise((ok) => aperture.push(ok));
  Permessi._usaFontiSchermo(async () => [{ ...F.VOCE_SELETTORE }]);
  const ses = sessioneConSchermo();
  const presenta = async (wc) => {
    wc.emetti('input-event', {}, { type: 'mouseDown' });
    const consegne = [];
    const esiti = [];
    const gdm = getDisplayMedia(ses, consegne);
    ses.richiesta(wc, 'media', (si) => { esiti.push(si); gdm(si); }, { mediaTypes: [] });
    await attendi();
    return { esiti, consegne, domanda: ses.avvisi.filter((a) => a.evento === 'chiedi' && a.dati.tipo === 'schermo').at(-1) };
  };
  const nuovaScheda = () => {
    const wc = wcFinto('https://riunione.example/');
    wc.forcefullyCrashRenderer = () => { wc.fermata = true; };
    Permessi.seguiGesti(wc);
    return wc;
  };

  const wc = nuovaScheda();
  const { esiti, consegne, domanda } = await presenta(wc);
  assert.deepEqual(domanda.dati.fonti, [{ ...F.VOCE_SELETTORE }], 'alla cornice va la voce del selettore, col suo aiuto');
  assert.equal(aperture.length, 0, 'il selettore non si apre prima della scelta nella cornice');
  Permessi.rispondi(domanda.dati.id, true, 'selettore');
  await attendi();
  assert.equal(aperture.length, 1, 'il clic apre il selettore del sistema');
  assert.deepEqual(esiti, [], 'il sito aspetta il selettore');
  const intanto = await presenta(wc);
  assert.deepEqual(intanto.esiti, [false], 'col selettore aperto la scheda non chiede di nuovo');
  assert.equal(intanto.domanda.dati.id, domanda.dati.id, 'nessuna domanda nuova');
  const sorgente = { id: 'screen:5:0', name: 'Scelto nel sistema' };
  aperture[0](sorgente);
  await attendi();
  assert.deepEqual(esiti, [true]);
  assert.deepEqual(consegne, [{ video: sorgente }]);
  assert.equal(aperture.length, 1, 'una richiesta sola al sistema');
  assert.deepEqual(Permessi.segniDi(wc), { usati: ['schermo'], negati: [] });

  // Chiuso senza scegliere: un no.
  const chiuso = await presenta(wc);
  Permessi.rispondi(chiuso.domanda.dati.id, true, 'selettore');
  await attendi();
  aperture[1](null);
  await attendi();
  assert.deepEqual(chiuso.esiti, [false]);
  assert.deepEqual(chiuso.consegne, []);
  assert.equal(wc.fermata, undefined);

  // La pagina cambia col selettore aperto: la scelta non va alla pagina nuova, e quella resta viva.
  const altra = nuovaScheda();
  const via = await presenta(altra);
  Permessi.rispondi(via.domanda.dati.id, true, 'selettore');
  await attendi();
  altra.emetti('did-start-navigation', { isMainFrame: true, isSameDocument: false });
  aperture[2](sorgente);
  await attendi();
  assert.deepEqual(via.esiti, [false]);
  assert.deepEqual(via.consegne, []);
  assert.equal(altra.fermata, undefined);
  assert.equal(altra._filoSelettoreAperto, false);
});

test('un riquadro di un altro sito non chiede le notifiche col nome di chi lo ospita e non ne eredita il sì', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://giornale.example/articolo');
  Permessi.seguiGesti(wc);
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  const esiti = chiedi(ses, wc, 'notifications');
  Permessi.rispondi(ses.avvisi.find((a) => a.evento === 'chiedi').dati.id, true);
  assert.deepEqual(esiti, [true]);
  const riquadro = { isMainFrame: false, requestingUrl: 'https://pubblicita.example/banner' };
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  assert.deepEqual(chiedi(ses, wc, 'notifications', riquadro), [false], 'nessuna domanda col nome del giornale');
  assert.equal(ses.avvisi.filter((a) => a.evento === 'chiedi').length, 1);
  assert.equal(ses.controllo(wc, 'notifications', 'https://pubblicita.example', riquadro), false, 'il sì del giornale non vale per il riquadro');
  const stesso = { isMainFrame: false, requestingUrl: 'https://giornale.example/commenti' };
  assert.equal(ses.controllo(wc, 'notifications', 'https://giornale.example', stesso), true, 'un riquadro del sito stesso sì');
});

test('il segno sulla scheda: cosa la pagina usa, cosa si è vista negare, e una pagina nuova riparte da zero', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://riunione.example/');
  assert.equal(Permessi.segniDi(wc), null);
  const esiti = chiedi(ses, wc, 'media', { mediaTypes: ['audio', 'video'] });
  Permessi.rispondi(ses.avvisi.find((a) => a.evento === 'chiedi').dati.id, true);
  assert.deepEqual(esiti, [true]);
  assert.deepEqual(Permessi.segniDi(wc), { usati: ['audio', 'video'], negati: [] });
  const altro = wcFinto('https://mappe.example/');
  const e2 = chiedi(ses, altro, 'geolocation');
  Permessi.rispondi(ses.avvisi.filter((a) => a.evento === 'chiedi').at(-1).dati.id, false);
  assert.deepEqual(e2, [false]);
  assert.deepEqual(Permessi.segniDi(altro), { usati: [], negati: ['posizione'] });
  assert.deepEqual(chiedi(ses, altro, 'geolocation'), [false], 'il no salvato resta, e il segno lo dice ancora');
  assert.deepEqual(Permessi.segniDi(altro), { usati: [], negati: ['posizione'] });
  wc.emetti('did-start-navigation', { isMainFrame: true, isSameDocument: false });
  assert.equal(Permessi.segniDi(wc), null, 'la pagina nuova non ha ancora niente');
});

test('#586.1 «Solo questa volta» vale per la pagina aperta in quella scheda: non si ricorda, non passa alle altre schede, una navigazione lo toglie', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://mappe.example/percorso');
  wc.session = ses;
  const primo = chiedi(ses, wc, 'geolocation');
  Permessi.rispondi(ses.avvisi.at(-1).dati.id, true, undefined, { unaVolta: true });
  assert.deepEqual(primo, [true]);
  assert.deepEqual(chiedi(ses, wc, 'geolocation'), [true], 'la stessa pagina non richiede');
  assert.deepEqual(Permessi.scelteDi(wc).scelte, [], 'niente fra le scelte ricordate');
  const altra = wcFinto('https://mappe.example/altro');
  altra.session = ses;
  const prima = ses.avvisi.length;
  assert.deepEqual(chiedi(ses, altra, 'geolocation'), [], 'un\'altra scheda dello stesso sito chiede');
  assert.equal(ses.avvisi.length, prima + 1);
  wc.emetti('did-navigate-in-page', {}, 'https://mappe.example/percorso#tappa');
  assert.deepEqual(chiedi(ses, wc, 'geolocation'), [true], 'un cambio di ancora resta la stessa pagina');
  wc.emetti('did-start-navigation', { isMainFrame: true, isSameDocument: false });
  assert.deepEqual(chiedi(ses, wc, 'geolocation'), [true], 'una navigazione fermata (un collegamento a un\'app) lascia la pagina com\'è');
  wc.emetti('did-navigate', {}, 'https://mappe.example/percorso', 200);
  assert.deepEqual(chiedi(ses, wc, 'geolocation'), [], 'dopo una navigazione o un ricaricamento si chiede di nuovo');
});

test('#586.1 «Solo questa volta» non lo prende lo schermo, che si sceglie già ogni volta, e un no non diventa una volta', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://notifiche.example/');
  wc.session = ses;
  const esiti = chiedi(ses, wc, 'geolocation');
  Permessi.rispondi(ses.avvisi.at(-1).dati.id, false, undefined, { unaVolta: true });
  assert.deepEqual(esiti, [false]);
  assert.deepEqual(Permessi.scelteDi(wc).scelte, [{ parte: 'posizione', si: false }], 'il no resta quello di sempre');
});

test('#1069.2 due scritture chieste insieme dalla pagina sono due domande col nome della loro maniglia; la risposta a una non vale per l\'altra', async () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://editor.example/');
  wc.session = ses;
  Permessi.seguiGesti(wc);
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  const O = 'https://editor.example';
  assert.equal(ses.controllo(wc, 'fileSystem', O, cartella('writable', '/home/anna/esportazioni')), false);
  assert.equal(ses.controllo(wc, 'fileSystem', O, cartella('writable', '/home/anna/Documenti')), false);
  const a = Permessi.chiediScrittura(wc, { nome: 'esportazioni', cartella: true });
  const b = Permessi.chiediScrittura(wc, { nome: 'Documenti', cartella: true });
  const domande = ses.avvisi.filter((x) => x.evento === 'chiedi').map((x) => x.dati);
  assert.deepEqual(domande.map((d) => d.oggetto.nome), ['esportazioni', 'Documenti']);
  Permessi.rispondi(domande[1].id, true, undefined, { unaVolta: true });
  assert.equal(await b, true);
  assert.equal(ses.controllo(wc, 'fileSystem', O, cartella('writable', '/home/anna/Documenti/nota.txt', false)), true, 'una volta, dentro Documenti');
  assert.equal(ses.controllo(wc, 'fileSystem', O, cartella('writable', '/home/anna/esportazioni')), false, 'la risposta a Documenti non vale per esportazioni');
  const altra = wcFinto('https://editor.example/');
  altra.session = ses;
  assert.equal(ses.controllo(altra, 'fileSystem', O, cartella('writable', '/home/anna/Documenti')), false, 'un\'altra scheda non la eredita');
  Permessi.rispondi(domande[0].id, false);
  assert.equal(await a, false);
  assert.deepEqual(Permessi.scelteDi(wc).scelte.map((s) => s.si), [false], 'si ricorda solo il no');
});

test('#1824 il controllo di Chromium su file e cartelle arriva senza la scheda: vale il sì di una volta della pagina ancora aperta', async () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://editor.example/');
  wc.session = ses;
  Permessi.seguiGesti(wc);
  wc.emetti('input-event', {}, { type: 'mouseDown' });
  const O = 'https://editor.example';
  assert.equal(ses.controllo(null, 'fileSystem', O, cartella('writable', '/home/anna/esportazioni')), false);
  const si = Permessi.chiediScrittura(wc, { nome: 'esportazioni', cartella: true });
  Permessi.rispondi(ses.avvisi.filter((x) => x.evento === 'chiedi').at(-1).dati.id, true, undefined, { unaVolta: true });
  assert.equal(await si, true);
  assert.equal(ses.controllo(null, 'fileSystem', O, cartella('writable', '/home/anna/esportazioni')), true, 'senza scheda, la pagina aperta ha il sì');
  assert.equal(ses.controllo(null, 'fileSystem', O, cartella('writable', '/home/anna/esportazioni/a.txt', false)), true, 'anche dentro');
  assert.equal(ses.controllo(null, 'fileSystem', O, cartella('writable', '/home/anna/Documenti')), false, 'un\'altra cartella no');
  assert.equal(ses.controllo(null, 'fileSystem', 'https://altro.example', cartella('writable', '/home/anna/esportazioni')), false, 'un altro sito no');
  wc.emetti('did-navigate');
  assert.equal(ses.controllo(null, 'fileSystem', O, cartella('writable', '/home/anna/esportazioni')), false, 'cambiata pagina, il sì se ne va');
});

test('#482.1 un collegamento a Zoom dopo un clic chiede «vuole aprire Zoom»; al sì si apre, al no no; senza clic niente; gli schemi di sistema mai', () => {
  const ses = sessioneFinta();
  const wc = wcFinto('https://riunioni.example/invito');
  wc.session = ses;
  const aperti = [];
  const apri = (u) => aperti.push(u);
  const zoom = 'zoommtg://zoom.us/join?confno=123';
  assert.equal(Permessi.chiediApp(wc, zoom, { gesto: false, apri }), true, 'l\'app è nell\'elenco');
  assert.equal(ses.avvisi.length, 0, 'senza un clic nessuna domanda');
  for (const u of ['search-ms:query=x', 'SEARCH-MS:query=x', ' search-ms:query=x', 'ms-msdt:/id x', 'ms-officecmd:{}', 'sconosciuta:x']) {
    assert.equal(Permessi.chiediApp(wc, u, { gesto: true, apri }), false, u);
  }
  assert.equal(ses.avvisi.length, 0);
  Permessi.chiediApp(wc, zoom, { gesto: true, apri });
  Permessi.chiediApp(wc, `${zoom}4`, { gesto: true, apri });
  const domande = ses.avvisi.filter((x) => x.evento === 'chiedi').map((x) => x.dati);
  assert.equal(domande.length, 1, 'due clic prima della risposta sono una domanda');
  assert.equal(domande[0].tipo, 'app');
  assert.deepEqual(domande[0].oggetto, { nome: 'Zoom' });
  assert.equal(domande[0].dominio, 'riunioni.example');
  Permessi.rispondi(domande[0].id, false);
  assert.deepEqual(aperti, []);
  let detto = '';
  assert.equal(Permessi.chiediApp(wc, zoom, { gesto: true, apri, rifiutata: (a) => { detto = a.nome; } }), true);
  assert.equal(detto, 'Zoom', 'il no ricordato si dice');
  assert.deepEqual(aperti, []);

  const wc2 = wcFinto('https://scuola.example/');
  wc2.session = ses;
  Permessi.chiediApp(wc2, 'msteams:/l/meetup-join/x', { gesto: true, apri });
  Permessi.rispondi(ses.avvisi.at(-1).dati.id, true);
  assert.deepEqual(aperti, ['msteams:/l/meetup-join/x']);
  const n = ses.avvisi.length;
  Permessi.chiediApp(wc2, 'msteams:/l/meetup-join/y', { gesto: true, apri });
  assert.equal(ses.avvisi.length, n, 'il sì ricordato apre senza chiedere');
  assert.deepEqual(aperti, ['msteams:/l/meetup-join/x', 'msteams:/l/meetup-join/y']);
  assert.ok(Permessi.scelteDi(wc2).scelte.some((s) => s.parte === 'app:teams' && s.si === true));

  const senzaStriscia = sessioneFinta({ conScheda: false });
  const wc3 = wcFinto('https://finestrella.example/');
  wc3.session = senzaStriscia;
  assert.equal(Permessi.chiediApp(wc3, zoom, { gesto: true, apri }), false, 'senza la striscia resta l\'avviso');
});

// #1726.1 — Chi decide sulle notifiche guarda l'origine del riquadro, come ciò che il riquadro legge: un srcdoc della
// pagina vale come lei, anche se il suo indirizzo non dice di chi è.
test('#1726.1 un riquadro srcdoc della pagina vale come la pagina per le notifiche; uno d\'altra origine o con origine opaca no', () => {
  const wc = wcFinto('https://sito.example/articolo');
  const cima = { origin: 'https://sito.example', url: 'https://sito.example/articolo', parent: null };
  const scritto = { origin: 'https://sito.example', url: 'about:srcdoc', parent: cima };
  const altro = { origin: 'https://altro.example', url: 'https://altro.example/w', parent: cima };
  wc.mainFrame = { ...cima, framesInSubtree: [cima, scritto, altro] };
  const sotto = (url) => ({ isMainFrame: false, requestingUrl: url });
  assert.equal(Permessi.riquadroDiAltri(wc, sotto('about:srcdoc')), false, 'la richiesta dal srcdoc è della pagina');
  assert.equal(Permessi.riquadroDiAltri(wc, sotto('about:srcdoc'), 'https://sito.example/'), false, 'il controllo dal srcdoc pure');
  assert.equal(Permessi.riquadroDiAltri(wc, sotto('https://altro.example/w')), true);
  assert.equal(Permessi.riquadroDiAltri(wc, sotto('https://altro.example/w'), 'https://altro.example/'), true);
  assert.equal(Permessi.riquadroDiAltri(wc, sotto('about:srcdoc'), 'null'), true, 'un srcdoc in sandbox ha origine opaca');
  // Due srcdoc che non sono d'accordo sull'origine: non si sa chi chiede, e vale il no.
  wc.mainFrame.framesInSubtree.push({ origin: 'null', url: 'about:srcdoc', parent: cima });
  assert.equal(Permessi.riquadroDiAltri(wc, sotto('about:srcdoc')), true);
  assert.equal(Permessi.comeLaPagina(wc, 'https://sito.example'), true);
  assert.equal(Permessi.comeLaPagina(wc, 'null'), false);
});

// #1824.1 — Come in Chrome, l'app chiesta dal riquadro di un altro sito (il widget di prenotazione) è chiesta da lui: la
// striscia lo nomina e il sì resta suo, e il menu della scheda che ospita il riquadro lo mostra e lo toglie.
test('#1824.1 Zoom chiesto dal riquadro di un altro sito: la domanda nomina il riquadro, il sì resta suo, e il menu della scheda lo toglie', () => {
  Permessi._usaDisco({ get: async () => ({}), set: async () => {} });
  const ses = { avvisi: [], isPersistent: () => true };
  ses.setPermissionRequestHandler = (fn) => { ses.richiesta = fn; };
  ses.setPermissionCheckHandler = () => {};
  const aperti = [];
  const riquadri = [];
  Permessi.installa(ses, {
    schedaDi: () => ({ tabId: 't1', avvisa: (evento, dati) => ses.avvisi.push({ evento, dati }) }),
    // Il gesto qui non si prova: lo dà il preload del frame (tests/app-esterne.spec.mjs).
    app: (wc, url, _gesto, riquadro) => {
      riquadri.push(riquadro);
      return Permessi.chiediApp(wc, url, { gesto: true, riquadro, apri: (u) => aperti.push(u) });
    },
  });
  const wc = wcFinto('https://ospite-1824.example/pagina');
  wc.session = ses;
  const cima = { origin: 'https://ospite-1824.example', url: 'https://ospite-1824.example/pagina', parent: null };
  const widget = { origin: 'https://prenota-1824.example', url: 'https://prenota-1824.example/w', parent: cima };
  wc.mainFrame = { ...cima, framesInSubtree: [cima, widget] };
  const zoom = 'zoommtg://zoom.us/join?confno=1824';
  const domanda = () => ses.avvisi.filter((a) => a.evento === 'chiedi').at(-1).dati;

  chiedi(ses, wc, 'openExternal', { externalURL: zoom, requestingUrl: widget.url, isMainFrame: false });
  assert.deepEqual(riquadri, ['https://prenota-1824.example']);
  assert.equal(domanda().dominio, 'prenota-1824.example', 'la striscia nomina il sito del riquadro');
  Permessi.rispondi(domanda().id, true);
  assert.deepEqual(aperti, [zoom]);

  // La pagina che lo ospita non ha il sì del riquadro: chiede col suo nome.
  const prima = ses.avvisi.length;
  chiedi(ses, wc, 'openExternal', { externalURL: zoom, requestingUrl: cima.url, isMainFrame: true });
  assert.equal(riquadri.at(-1), null);
  assert.ok(ses.avvisi.length > prima, 'il sì del riquadro non vale per la pagina');
  assert.equal(domanda().dominio, 'ospite-1824.example');
  Permessi.rispondi(domanda().id, false);
  assert.deepEqual(aperti, [zoom]);
  assert.ok(Permessi.righeRicordate().includes('prenota-1824.example · Apertura di Zoom: consentita'));

  // Le righe come le passa il main alla cornice (ipc.js, tabs:permessi), date al menu che la cornice apre.
  require('../../src/shared/menuLinguetta.js');
  const scelte = Permessi.scelteDi(wc).scelte.map(({ parte, si, riquadro }) => (riquadro ? { parte, si, riquadro, sito: Permessi.sitoDaMostrare(riquadro) } : { parte, si }));
  const righe = globalThis.SN_MENU_LINGUETTA.voci({ id: 1 }, { permessi: scelte }).filter((v) => String(v.action || '').startsWith('tab-permesso-togli:'));
  assert.deepEqual(righe.map((v) => v.label).sort(), ['Apertura di Zoom: negata', 'prenota-1824.example · Apertura di Zoom: consentita']);
  const delRiquadro = righe.find((v) => v.label.startsWith('prenota')).action.slice('tab-permesso-togli:'.length);
  assert.equal(delRiquadro, 'app:zoom https://prenota-1824.example');
  assert.equal(Permessi.dimentica(wc, 'app:zoom', 'https://prenota-1824.example').tolte, 1, 'toglie la riga del riquadro sola');
  assert.deepEqual(Permessi.scelteDi(wc).scelte.map(({ parte, si }) => ({ parte, si })), [{ parte: 'app:zoom', si: false }]);
  assert.ok(!Permessi.righeRicordate().some((r) => r.startsWith('prenota-1824.example')));
  // Senza il riquadro nella pagina la sua scelta non sta nel menu della scheda (resta in Sicurezza).
  Permessi.chiediApp(wc, zoom, { gesto: true, riquadro: 'https://prenota-1824.example', apri: () => {} });
  Permessi.rispondi(domanda().id, false);
  wc.mainFrame.framesInSubtree = [cima];
  assert.deepEqual(Permessi.scelteDi(wc).scelte.map(({ parte, si }) => ({ parte, si })), [{ parte: 'app:zoom', si: false }]);
  assert.equal(Permessi.dimentica(wc).tolte, 1, 'senza parte toglie le scelte della pagina, non del riquadro');
  assert.ok(Permessi.righeRicordate().includes('prenota-1824.example · Apertura di Zoom: negata'));
});

test('un sito arrivato che non ha ancora disegnato non rivendica il clic; passata l\'attesa sì', () => {
  let ora = 1_000_000;
  const orologio = mock.method(Date, 'now', () => ora);
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const wc = wcFinto('https://notizie.example/');
    wc.mainFrame = { parent: null };
    Permessi.seguiGesti(wc);
    wc.emetti('did-navigate');
    wc.emetti('input-event', {}, { type: 'mouseDown' });
    assert.equal(Permessi.gestoDellaPagina(wc, wc.mainFrame, null, null, null, false), false);
    assert.equal(Permessi.gestoPerUnaFinestra(wc), false, 'la pagina di prima era ancora a schermo');
    assert.equal(Permessi.gestoRecente(wc), false);
    mock.timers.tick(5000);
    ora += 5000;
    wc.emetti('input-event', {}, { type: 'mouseDown' });
    assert.equal(Permessi.gestoDellaPagina(wc, wc.mainFrame, null, null, null, false), true);
    assert.equal(Permessi.gestoPerUnaFinestra(wc), true, 'una pagina che non disegna mai non perde i suoi clic');
  } finally { mock.timers.reset(); orologio.mock.restore(); }
});
