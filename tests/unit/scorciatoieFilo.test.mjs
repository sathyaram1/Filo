// #842: le scorciatoie di Spiega, Traduci, Salva per dopo e Aiuto le sceglie l'utente. Una regola sola (SN_TASTI)
// legge la combinazione premuta o detta, la rifiuta col motivo, la fa scattare e la nomina; la vecchia si libera.
// Chiude anche #545.5: Ctrl+Shift+T, W, L e R li prende Filo, quindi non si danno a un modulo dell'Editor.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { sorgenteSchede } from '../helpers/sorgenteSchede.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const f of ['constants.js', 'tasti.js', 'preferences.js', 'cambi.js', 'voceChat.js']) require(join(ROOT, 'src', 'shared', f));
const T = globalThis.SN_TASTI;
const P = globalThis.SN_PREF;
const { comandoDaTasto, configura } = require(join(ROOT, 'src', 'main', 'shortcuts.js'));
// Come Electron passa alla voce della barra un tasto premuto; un clic col mouse ha triggeredByAccelerator falso.
const DAL_TASTO = { triggeredByAccelerator: true };

const tasto = (key, mods = {}, altro = {}) => ({
  type: 'keyDown', key, code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : '',
  alt: false, control: false, meta: false, shift: false, ...mods, ...altro,
});
const conScelta = (mappa, fn) => { try { T.usaScorciatoieFilo(mappa); return fn(); } finally { T.usaScorciatoieFilo({}); } };

test('di serie sono Alt+E, Alt+T, Alt+S e Alt+H; una scelta illeggibile vale quella di serie', () => {
  assert.deepEqual(T.AZIONI_FILO.map((a) => a.serie), ['Alt+E', 'Alt+T', 'Alt+S', 'Alt+H']);
  conScelta({ 'explain-selection': 'Ctrl+Pippo', 'translate-selection': 42, 'save-for-later': 'K', 'open-help-sidebar': '' }, () => {
    for (const a of T.AZIONI_FILO) assert.equal(T.scorciatoiaFilo(a.id), a.serie, a.id);
  });
  assert.equal(T.scorciatoiaFilo('inventata'), '');
});

test('cambiata Traduci, scatta la nuova su ogni sistema e la vecchia non fa più niente', () => {
  configura({ scorciatoie: { 'translate-selection': 'Ctrl+Shift+Y' } });
  try {
    const nuova = tasto('Y', { control: true, shift: true });
    assert.equal(comandoDaTasto(nuova, 'win32'), 'translate-selection');
    assert.equal(comandoDaTasto(nuova, 'linux'), 'translate-selection');
    // Su Mac Ctrl si preme Cmd, e il tasto Control da solo non è quella combinazione.
    assert.equal(comandoDaTasto(tasto('Y', { meta: true, shift: true }), 'darwin'), 'translate-selection');
    assert.equal(comandoDaTasto(nuova, 'darwin'), null);
    for (const sistema of ['win32', 'linux']) assert.equal(comandoDaTasto(tasto('t', { alt: true }), sistema), null, sistema);
    assert.equal(comandoDaTasto(tasto('t', { alt: true, control: true }), 'darwin'), null);
    // Le altre tre restano dove erano.
    assert.equal(comandoDaTasto(tasto('e', { alt: true }), 'win32'), 'explain-selection');
    // Shift in più o in meno è un'altra combinazione.
    assert.equal(comandoDaTasto(tasto('y', { control: true }), 'win32'), null);
    assert.equal(comandoDaTasto({ ...nuova, type: 'keyUp' }, 'win32'), null);
  } finally {
    configura({});
  }
});

test('il nome segue la scelta: su Mac dice i tasti veri', () => {
  conScelta({ 'translate-selection': 'Ctrl+Shift+Y', 'open-help-sidebar': 'Alt+Shift+K' }, () => {
    const nomi = (s) => Object.fromEntries(T.scorciatoieFilo(s).map((x) => [x.id, x.etichetta]));
    assert.deepEqual(nomi('win32'), {
      'explain-selection': 'Alt+E', 'translate-selection': 'Ctrl+Shift+Y', 'save-for-later': 'Alt+S', 'open-help-sidebar': 'Alt+Shift+K',
    });
    assert.deepEqual(nomi('darwin'), {
      'explain-selection': 'Ctrl+Alt+E', 'translate-selection': 'Cmd+Shift+Y', 'save-for-later': 'Ctrl+Alt+S', 'open-help-sidebar': 'Ctrl+Alt+Shift+K',
    });
    // Il nome che il Mac legge è quello che fa scattare l'azione.
    assert.equal(comandoDaTasto(tasto('K', { control: true, alt: true, shift: true }), 'darwin'), 'open-help-sidebar');
    assert.equal(T.scorciatoieFilo('win32').find((x) => x.id === 'translate-selection').diSerie, false);
  });
});

test('i tasti presi da Filo seguono la scelta: la vecchia si libera, la nuova è presa', () => {
  conScelta({ 'translate-selection': 'Ctrl+Shift+Y' }, () => {
    for (const s of ['win32', 'linux', 'darwin']) {
      assert.equal(T.riservato(s === 'darwin' ? 'Cmd+Shift+Y' : 'Ctrl+Shift+Y', s), true, s);
      assert.equal(T.riservato('Ctrl+Shift+Y', s), true, s);
    }
    assert.equal(T.riservato('Alt+T', 'win32'), false, 'Alt+T è tornato libero per un modulo');
    assert.equal(T.rifiutoScritta('Alt+T', 'win32'), null);
    assert.equal(T.rifiutoScritta('Ctrl+Shift+Y', 'win32').tipo, 'presa');
  });
});

test('#545.5: Ctrl+Shift+T, W, L e R sono di Filo come senza Shift, su ogni sistema', () => {
  for (const s of ['win32', 'linux', 'darwin']) {
    for (const l of ['T', 'W', 'L', 'R']) {
      const scritta = s === 'darwin' ? `Cmd+Shift+${l}` : `Ctrl+Shift+${l}`;
      assert.equal(T.riservato(scritta, s), true, `${scritta} su ${s}`);
      const r = T.rifiutoScritta(scritta, s);
      assert.equal(r && r.tipo, 'presa', `${scritta} su ${s}`);
      assert.ok(r.cosa, 'il rifiuto dice cosa fa quel tasto');
    }
  }
  // #1476: con Shift riapre l'ultima scheda chiusa, come nei browser.
  assert.match(T.chiLaPrende('Ctrl+Shift+T', 'win32'), /riapre l'ultima scheda chiusa/);
  assert.match(T.chiLaPrende('Cmd+Shift+T', 'darwin'), /riapre l'ultima scheda chiusa/);
});

const rifiuto = (id, scritta, sistema = 'win32') => {
  const d = T.scorciatoiaDaScritta(scritta, sistema);
  const r = d.rifiuto || T.rifiutoScorciatoiaFilo(id, d.accel, sistema);
  return r ? T.testoRifiutoFilo(r, sistema) : '';
};

test('una combinazione presa, del sistema o di un\'altra azione si rifiuta col motivo', () => {
  assert.match(rifiuto('translate-selection', 'Ctrl+T'), /^Ctrl\+T è già in uso \(apre una scheda nuova\)/);
  assert.match(rifiuto('translate-selection', 'Alt+E'), /già la scorciatoia di «Spiega»/);
  assert.match(rifiuto('translate-selection', 'Alt+F4'), /sistema operativo/);
  assert.match(rifiuto('translate-selection', 'Ctrl+C'), /copia/);
  assert.match(rifiuto('translate-selection', 'Ctrl+S'), /Editor/);
  assert.match(rifiuto('translate-selection', 'Ctrl+0'), /100%/);
  assert.match(rifiuto('translate-selection', 'Ctrl+Shift+Spazio'), /microfono/);
  assert.match(rifiuto('translate-selection', 'Alt+3'), /scheda/);
  assert.match(rifiuto('translate-selection', 'Ctrl+Alt+E'), /AltGr/);
  assert.equal(rifiuto('translate-selection', 'Ctrl+Alt+E', 'linux'), '');
  assert.match(rifiuto('translate-selection', 'Y'), /Ctrl o Alt/);
  assert.match(rifiuto('translate-selection', 'Shift+Y'), /Ctrl o Alt/);
  assert.match(rifiuto('translate-selection', 'Ctrl+Pippo+Y'), /Non riconosco «Pippo»/);
  assert.match(rifiuto('translate-selection', 'Ctrl+'), /Manca il tasto/);
  assert.match(rifiuto('translate-selection', 'Ctrl+Shift+-'), /Shift/);
  assert.match(rifiuto('translate-selection', 'Cmd+Q', 'darwin'), /chiude Filo/);
  // La sua stessa combinazione non è un conflitto, e una libera passa.
  assert.equal(rifiuto('translate-selection', 'Alt+T'), '');
  assert.equal(rifiuto('translate-selection', 'Ctrl+Shift+Y'), '');
  assert.equal(rifiuto('translate-selection', 'Ctrl+Maiusc+F5'), '');
});

test('i tasti che l\'Editor e il microfono usano non si danno a un\'azione di Filo, che li toglierebbe ovunque', () => {
  const editor = readFileSync(join(ROOT, 'src', 'pages', 'editor', 'editor.js'), 'utf8');
  const elenco = editor.slice(editor.indexOf('const TASTI_EDITOR = ['), editor.indexOf('];', editor.indexOf('const TASTI_EDITOR = [')));
  const voci = [...elenco.matchAll(/tasti: \['((?:\\\\|[^'])+)'\](, shift: true)?/g)].map((m) => `Ctrl+${m[2] ? 'Shift+' : ''}${m[1].replace('\\\\', '\\')}`);
  assert.ok(voci.length >= 12, `la sentinella non trova più i tasti dell'Editor (${voci.length})`);
  for (const accel of [...voci, globalThis.SN_VOCE_CHAT.TASTO, 'Ctrl+=', 'Ctrl+-']) {
    for (const s of ['win32', 'linux', 'darwin']) {
      const r = T.rifiutoScorciatoiaFilo('explain-selection', accel, s);
      assert.ok(r, `${accel} su ${s} si darebbe a Spiega`);
    }
  }
});

test('la combinazione premuta diventa la forma salvata, coi tasti veri di ogni sistema', () => {
  const ev = (o) => ({ ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...o });
  assert.deepEqual(T.scorciatoiaDaEvento(ev({ key: 'Y', code: 'KeyY', ctrlKey: true, shiftKey: true }), 'win32'), { accel: 'Ctrl+Shift+Y' });
  assert.deepEqual(T.scorciatoiaDaEvento(ev({ key: 'Control', ctrlKey: true }), 'win32'), { attesa: true });
  // Il simbolo si salva col carattere che esce: Shift è già dentro.
  assert.deepEqual(T.scorciatoiaDaEvento(ev({ key: '?', code: 'Slash', ctrlKey: true, shiftKey: true }), 'win32'), { accel: 'Ctrl+?' });
  // Le cifre dal tasto fisico: Shift+1 resta 1.
  assert.deepEqual(T.scorciatoiaDaEvento(ev({ key: '!', code: 'Digit1', ctrlKey: true, shiftKey: true }), 'win32'), { accel: 'Ctrl+Shift+1' });
  assert.deepEqual(T.scorciatoiaDaEvento(ev({ key: ' ', code: 'Space', ctrlKey: true, altKey: true }), 'linux'), { accel: 'Ctrl+Alt+Spazio' });
  assert.deepEqual(T.scorciatoiaDaEvento(ev({ key: 'F5', code: 'F5', altKey: true }), 'win32'), { accel: 'Alt+F5' });
  // AltGr su Windows arriva come Ctrl+Alt: si legge, e il controllo lo rifiuta.
  const altgr = T.scorciatoiaDaEvento(ev({ key: '€', code: 'KeyE', ctrlKey: true, altKey: true }), 'win32');
  assert.equal(altgr.accel, 'Ctrl+Alt+E');
  assert.equal(T.rifiutoScorciatoiaFilo('translate-selection', altgr.accel, 'win32').tipo, 'altgr');
  assert.equal(T.scorciatoiaDaEvento(ev({ key: 'k', code: 'KeyK', metaKey: true }), 'win32').rifiuto.tipo, 'win');
  // Mac: Cmd è Ctrl, Control+Opzione è la forma di serie, Opzione o Control da soli no.
  assert.deepEqual(T.scorciatoiaDaEvento(ev({ key: 'k', code: 'KeyK', metaKey: true, shiftKey: true }), 'darwin'), { accel: 'Ctrl+Shift+K' });
  assert.deepEqual(T.scorciatoiaDaEvento(ev({ key: '˚', code: 'KeyK', ctrlKey: true, altKey: true }), 'darwin'), { accel: 'Alt+K' });
  assert.equal(T.scorciatoiaDaEvento(ev({ key: '˚', code: 'KeyK', altKey: true }), 'darwin').rifiuto.tipo, 'macOpzione');
  assert.equal(T.scorciatoiaDaEvento(ev({ key: 'k', code: 'KeyK', ctrlKey: true }), 'darwin').rifiuto.tipo, 'macControl');
  for (const r of ['macOpzione', 'macControl', 'macDue', 'win']) assert.ok(T.testoRifiutoFilo({ tipo: r }, 'darwin').length > 20);
  // Quello che si registra scatta alla stessa pressione.
  for (const [s, e, attesa] of [
    ['win32', ev({ key: 'Y', code: 'KeyY', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+Y'],
    ['darwin', ev({ key: '˚', code: 'KeyK', ctrlKey: true, altKey: true }), 'Alt+K'],
    ['darwin', ev({ key: 'k', code: 'KeyK', metaKey: true, shiftKey: true }), 'Ctrl+Shift+K'],
  ]) {
    const { accel } = T.scorciatoiaDaEvento(e, s);
    assert.equal(accel, attesa);
    assert.equal(T.combaciaFilo(e, accel, s), true, `${accel} su ${s}`);
  }
});

test('la combinazione detta a parole: nomi italiani, e su Mac «Ctrl» con Alt è il Control', () => {
  assert.deepEqual(T.scorciatoiaDaScritta('ctrl + maiusc + y', 'win32'), { accel: 'Ctrl+Shift+Y' });
  assert.deepEqual(T.scorciatoiaDaScritta('Ctrl+Maiusc+Spazio', 'linux'), { accel: 'Ctrl+Shift+Spazio' });
  assert.deepEqual(T.scorciatoiaDaScritta('Ctrl+Alt+K', 'darwin'), { accel: 'Alt+K' });
  assert.deepEqual(T.scorciatoiaDaScritta('Cmd+Alt+K', 'darwin'), { accel: 'Ctrl+Alt+K' });
  assert.deepEqual(T.scorciatoiaDaScritta('Ctrl+K', 'darwin'), { accel: 'Ctrl+K' });
  assert.deepEqual(T.scorciatoiaDaScritta('Ctrl+Alt+K', 'win32'), { accel: 'Ctrl+Alt+K' });
  assert.equal(T.scorciatoiaDaScritta('   ', 'win32'), null);
  // Il nome che Filo mostra, riletto, è la stessa combinazione.
  for (const accel of ['Alt+K', 'Ctrl+Shift+Y', 'Ctrl+Alt+Shift+K', 'Alt+Shift+Invio']) {
    for (const s of ['win32', 'darwin', 'linux']) {
      assert.deepEqual(T.scorciatoiaDaScritta(T.etichettaFilo(accel, s), s), { accel }, `${accel} su ${s}`);
    }
  }
});

test('su Mac «Ctrl» senza Alt vale Cmd anche quando il tasto ha una A nel nome (verifica #842)', () => {
  for (const [scritta, accel] of [['Ctrl+Shift+A', 'Ctrl+Shift+A'], ['Ctrl+Shift+Spazio', 'Ctrl+Shift+Spazio'],
    ['Control+PagGiù', 'Ctrl+PagGiù'], ['Ctrl+Alt+A', 'Alt+A'], ['Ctrl+Pausa', 'Ctrl+Pausa']]) {
    assert.deepEqual(T.scorciatoiaDaScritta(scritta, 'darwin'), { accel }, scritta);
  }
});

test('i moduli dell\'Editor hanno gli stessi rifiuti delle quattro: AltGr e il microfono delle chat (verifica #842)', () => {
  assert.equal(T.rifiutoScritta('Ctrl+Alt+E', 'win32').tipo, 'altgr');
  assert.equal(T.rifiutoScritta('Ctrl+Alt+Shift+1', 'win32').tipo, 'altgr');
  assert.equal(T.rifiutoScritta('Ctrl+Alt+E', 'linux'), null);
  assert.equal(T.rifiutoScritta('Ctrl+Alt+Invio', 'win32'), null, 'AltGr scrive solo con un tasto che è un carattere');
  for (const s of ['win32', 'linux', 'darwin']) {
    const r = T.rifiutoScritta(s === 'darwin' ? 'Cmd+Shift+Spazio' : 'Ctrl+Shift+Spazio', s);
    assert.equal(r && r.tipo, 'presa', s);
    assert.match(r.cosa, /microfono/);
  }
  const editor = readFileSync(join(ROOT, 'src', 'pages', 'editor', 'editor.js'), 'utf8');
  assert.match(editor, /r\.tipo === 'altgr'/, 'l\'Editor spiega il rifiuto AltGr con le sue parole');
});

test('una combinazione di uno strumento del pannello dell\'Editor non va a una delle quattro (verifica #842, #1433)', () => {
  require(join(ROOT, 'src', 'shared', 'pannelliApp.js'));
  const build = (v) => P.buildPreferencePartial('scorciatoia', v);
  const pannelli = (sc, elementi = ['word-count', 'comment']) => ({ editor: { elementi, config: { 'word-count': { shortcut: sc } } } });
  try {
    T.usaScorciatoiePannelli(pannelli('Ctrl+Shift+Y'));
    const r = T.rifiutoScorciatoiaFilo('translate-selection', 'Ctrl+Shift+Y', 'win32');
    assert.equal(r && r.tipo, 'presa');
    assert.match(T.testoRifiutoFilo(r, 'win32'), /«Conteggio» fra gli strumenti dell'Editor/);
    assert.match(build('Traduci: Ctrl+Shift+Y').rifiuto, /«Conteggio»/);
    // Il tasto di serie preso da uno strumento: «tutte di serie» rimette le altre e dice perché quella resta.
    conScelta({ 'translate-selection': 'Ctrl+Shift+Y' }, () => {
      T.usaScorciatoiePannelli(pannelli('Alt+T'));
      const tutte = build('tutte di serie');
      assert.deepEqual(tutte.partial.scorciatoie, { 'explain-selection': '', 'save-for-later': '', 'open-help-sidebar': '' });
      assert.match(tutte.label, /tranne «Traduci»: Alt\+T è già in uso/);
      assert.match(build('Traduci: di serie').rifiuto, /«Conteggio»/);
    });
    // Tolto dal pannello lo strumento parte lo stesso col suo tasto (#1433), quindi la combinazione resta sua.
    T.usaScorciatoiePannelli(pannelli('Ctrl+Shift+Y', ['comment']));
    assert.equal(T.rifiutoScorciatoiaFilo('translate-selection', 'Ctrl+Shift+Y', 'win32')?.tipo, 'presa', 'tolto lo strumento, la combinazione resta sua');
    T.usaScorciatoiePannelli(null);
    assert.equal(T.rifiutoScorciatoiaFilo('translate-selection', 'Ctrl+Shift+Y', 'win32'), null);
  } finally {
    T.usaScorciatoiePannelli(null);
  }
});

test('chiederlo a Filo cambia la scorciatoia con gli stessi controlli', () => {
  const build = (v) => P.buildPreferencePartial('scorciatoia', v);
  conScelta({}, () => {
    const r = build('Traduci: Ctrl+Maiusc+Y');
    assert.deepEqual(r.partial, { scorciatoie: { 'translate-selection': 'Ctrl+Shift+Y' } });
    assert.match(r.label, /«Traduci»/);
    assert.equal(r.costo, 1);
    assert.deepEqual(build('la traduzione = Ctrl+Shift+Y').partial, { scorciatoie: { 'translate-selection': 'Ctrl+Shift+Y' } });
    assert.match(build('Traduci: Ctrl+T').rifiuto, /scheda nuova/);
    assert.match(build('Aiuto: Alt+E').rifiuto, /«Spiega»/);
    assert.ok(build('Pippo: Ctrl+Shift+Y').rifiuto);
    assert.deepEqual(build('Aiuto: di serie').partial, { scorciatoie: { 'open-help-sidebar': '' } });
    assert.deepEqual(build('tutte di serie').partial.scorciatoie,
      { 'explain-selection': '', 'translate-selection': '', 'save-for-later': '', 'open-help-sidebar': '' });
    // Scegliere il tasto di serie salva «di serie», non una copia del tasto.
    assert.deepEqual(build('Spiega: Alt+E').partial, { scorciatoie: { 'explain-selection': '' } });
    assert.equal(build('Traduci'), null);
  });
  const setter = P.setterDi('scorciatoie.translate-selection');
  assert.deepEqual(setter.scrive, T.AZIONI_FILO.map((a) => `scorciatoie.${a.id}`));
  assert.equal(globalThis.SN_CAMBI.voce('scorciatoie.translate-selection').nome, 'scorciatoia di «Traduci»');
});

test('il main ascolta i tasti delle quattro solo da SN_TASTI, e lo fa sapere a chi registra', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'shortcuts.js'), 'utf8');
  assert.match(src, /azioneFiloDaTasto\(/);
  assert.doesNotMatch(src, /'Alt\+[A-Z]':/, 'una tabella di tasti scritta a mano in shortcuts.js');
  // Mentre le Preferenze registrano, i tasti che il main prende prima della pagina devono arrivarle.
  for (const rel of [['src', 'main', 'tabs.js'], ['src', 'main', 'tabs', 'tabZoom.js'], ['src', 'main', 'shortcuts.js']]) {
    const testo = rel.join('/') === 'src/main/tabs.js' ? sorgenteSchede() : readFileSync(join(ROOT, ...rel), 'utf8');
    assert.match(testo, /staRegistrandoTasti\(wc\)/, rel.join('/'));
  }
});

test('#1265: «tutte di serie» calcola il risultato vero, a catena, e dice di ognuna cosa è successo', () => {
  require(join(ROOT, 'src', 'shared', 'pannelliApp.js'));
  const build = (v) => P.buildPreferencePartial('scorciatoia', v);
  const modulo = { editor: { elementi: ['word-count'], config: { 'word-count': { shortcut: 'Alt+T' } } } };
  try {
    T.usaScorciatoiePannelli(modulo);
    conScelta({ 'explain-selection': 'Alt+Shift+E', 'translate-selection': 'Alt+E' }, () => {
      const esito = T.applicaScorciatoieFilo(Object.fromEntries(T.AZIONI_FILO.map((a) => [a.id, ''])), 'win32');
      assert.deepEqual(esito.buone, ['save-for-later', 'open-help-sidebar']);
      assert.deepEqual(esito.rifiutate.map(([id, r]) => [id, r.tipo]), [['explain-selection', 'filo'], ['translate-selection', 'presa']]);
      const tutte = build('tutte di serie');
      assert.deepEqual(tutte.partial.scorciatoie, { 'save-for-later': '', 'open-help-sidebar': '' });
      assert.match(tutte.label, /^Scorciatoie di Salva per dopo e Chiedi a Filo → di serie/);
      assert.match(tutte.label, /«Traduci»: Alt\+T è già in uso/);
      assert.match(tutte.label, /«Spiega»: Alt\+E è già la scorciatoia di «Traduci»/);
    });
    // Scambiate fra loro, tornano di serie insieme: nessuna delle due tiene il tasto dell'altra.
    T.usaScorciatoiePannelli(null);
    conScelta({ 'explain-selection': 'Alt+T', 'translate-selection': 'Alt+E' }, () => {
      assert.deepEqual(build('tutte di serie').partial.scorciatoie,
        { 'explain-selection': '', 'translate-selection': '', 'save-for-later': '', 'open-help-sidebar': '' });
      assert.match(build('Spiega: di serie').rifiuto, /«Traduci»/, 'da sola no: Alt+E lo tiene Traduci');
    });
  } finally {
    T.usaScorciatoiePannelli(null);
  }
});

test('#1265: Ctrl+Invio invia nelle pagine di Filo, quindi non va a una delle quattro', () => {
  const build = (v) => P.buildPreferencePartial('scorciatoia', v);
  for (const s of ['win32', 'linux', 'darwin']) {
    assert.match(rifiuto('translate-selection', s === 'darwin' ? 'Cmd+Invio' : 'Ctrl+Invio', s), /invia nelle pagine di Filo/, s);
  }
  assert.match(build('Traduci: Ctrl+Invio').rifiuto, /invia nelle pagine di Filo/);
  assert.equal(rifiuto('translate-selection', 'Ctrl+Shift+Invio'), '');
});

test('#1265: un tasto funzione da solo si accetta, tranne quelli di browser, sistema e Filo, che dicono di chi sono', () => {
  const build = (v) => P.buildPreferencePartial('scorciatoia', v);
  conScelta({}, () => {
    assert.deepEqual(build('Aiuto: F1').partial, { scorciatoie: { 'open-help-sidebar': 'F1' } });
    for (const s of ['win32', 'linux', 'darwin']) {
      for (const f of ['F1', 'F2', 'F8', 'Shift+F2', 'F13']) assert.equal(rifiuto('open-help-sidebar', f, s), '', `${f} su ${s}`);
      for (const [f, motivo] of [['F3', /cerca/], ['F5', /ricarica/], ['F6', /indirizzi/], ['F7', /cursore/], ['F10', /menu del browser/],
        ['F12', /sviluppatori/], ['Shift+F10', /menu del tasto destro/]]) {
        const testo = rifiuto('open-help-sidebar', f, s);
        assert.match(testo, motivo, `${f} su ${s}`);
        assert.doesNotMatch(testo, /mentre scrivi/, `${f} su ${s}: il motivo falso`);
      }
    }
    assert.match(rifiuto('open-help-sidebar', 'F11', 'win32'), /schermo intero/);
    assert.match(rifiuto('open-help-sidebar', 'F11', 'darwin'), /sistema operativo/);
    // Le lettere senza Ctrl o Alt restano rifiutate col loro motivo.
    assert.match(rifiuto('open-help-sidebar', 'K'), /mentre scrivi/);
  });
  // Premuto in Preferenze e poi premuto davvero, F1 fa partire l'Aiuto.
  const f1 = { key: 'F1', code: 'F1', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
  for (const s of ['win32', 'darwin']) assert.deepEqual(T.scorciatoiaDaEvento(f1, s), { accel: 'F1' }, s);
  configura({ scorciatoie: { 'open-help-sidebar': 'F1' } });
  try {
    for (const s of ['win32', 'linux', 'darwin']) {
      assert.equal(comandoDaTasto({ type: 'keyDown', key: 'F1', code: 'F1', alt: false, control: false, meta: false, shift: false }, s), 'open-help-sidebar', s);
      assert.equal(comandoDaTasto({ type: 'keyDown', key: 'F1', code: 'F1', alt: false, control: true, meta: false, shift: false }, s), null, s);
    }
    assert.equal(T.scorciatoieFilo('darwin').find((x) => x.id === 'open-help-sidebar').etichetta, 'F1');
  } finally {
    configura({});
  }
});

test('#1265: anche un modulo dell\'Editor prende un tasto funzione da solo, con gli stessi rifiuti', () => {
  const ev = (code, o = {}) => ({ key: code, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...o });
  for (const s of ['win32', 'linux', 'darwin']) {
    const r = T.tastoFisicoDaEvento(ev('F2'), null, s);
    assert.equal(r.tasto, '|F2', s);
    assert.equal(r.nome, 'F2');
    assert.equal(T.tastoValido(r.tasto), true);
    assert.equal(T.rifiutoFisico(r.tasto, null, s), null, s);
    assert.equal(T.combaciaFisico(ev('F2'), r.tasto), true);
    assert.equal(T.combaciaFisico(ev('F2', { ctrlKey: true }), r.tasto), false);
    assert.deepEqual(T.tastoFisicoDaScritta('F2', null, s), { tasto: '|F2', nome: 'F2' }, s);
    assert.equal(T.rifiutoScritta('F2', s), null, s);
    const f5 = T.tastoFisicoDaEvento(ev('F5'), null, s);
    assert.equal(T.rifiutoFisico(f5.tasto, null, s).tipo, 'browser', s);
    const menu = T.tastoFisicoDaEvento(ev('F10', { shiftKey: true }), null, s);
    assert.equal(T.rifiutoFisico(menu.tasto, null, s).tipo, 'presa', s);
    assert.equal(T.tastoFisicoDaEvento(ev('KeyK', { key: 'k' }), null, s).rifiuto.tipo, 'senzaModificatore', s);
  }
  assert.equal(T.rifiutoFisico('|F11', null, 'win32').tipo, 'presa');
  assert.equal(T.rifiutoFisico('|F11', null, 'darwin').tipo, 'sistema');
  assert.equal(T.tastoValido('|KeyK'), false, 'una lettera da sola non è un tasto salvabile');
  assert.equal(T.tastoFunzione(ev('F2')), true);
  assert.equal(T.tastoFunzione(ev('KeyF', { key: 'f' })), false);
  const editor = readFileSync(join(ROOT, 'src', 'pages', 'editor', 'editor.js'), 'utf8');
  assert.match(editor, /TASTI\.tastoFunzione\(e\)/, 'il campo dell\'Editor ascolta anche un tasto funzione da solo');
  assert.match(editor, /r\.tipo === 'browser'/, 'l\'Editor dice di chi è un tasto funzione dei browser');
});

test('#1265: su Mac, mentre si registra, Cmd+Q, H, M, C, V, A vanno alle Preferenze invece di fare la loro cosa', () => {
  const { template } = require(join(ROOT, 'src', 'main', 'menu.js'));
  const { registraTasti } = require(join(ROOT, 'src', 'main', 'shortcuts.js'));
  const piatte = (barra) => barra.flatMap((m) => m.submenu || []);
  const mandati = [];
  const wc = { sendInputEvent: (e) => mandati.push(e) };
  const voci = piatte(template('darwin', { registrando: true, aFuoco: () => wc }));
  // Quali role hanno un tasto lo sa Electron: lo chiede alla barra vera tests/scorciatoie-personalizzate.spec.mjs.
  // Fuori dall'ascolto la barra resta quella coi role del sistema.
  assert.ok(piatte(template('darwin')).some((v) => v.role === 'quit'));
  assert.ok(!piatte(template('darwin', { registrando: true })).some((v) => v.role === 'quit'));
  assert.ok(piatte(template('win32', { registrando: true })).some((v) => v.role === 'quit'), 'fuori dal Mac la barra non cambia');
  // La barra si rifà quando comincia l'ascolto e torna com'era quando finisce.
  const menu = require(join(ROOT, 'src', 'main', 'menu.js'));
  const rifai = menu.registrazioneCambiata;
  const barre = [];
  menu.registrazioneCambiata = (r) => barre.push(r);
  try {
    registraTasti(wc, true);
    registraTasti(wc, false);
  } finally {
    menu.registrazioneCambiata = rifai;
  }
  assert.deepEqual(barre, [true, false]);
  registraTasti(wc, true);
  try {
    for (const [lettera, cosa] of [['Q', /chiude Filo/], ['H', /nasconde Filo/], ['M', /riduce a icona/], ['C', /copia/], ['V', /incolla/], ['A', /seleziona tutto/]]) {
      const voce = voci.find((v) => v.accelerator === `Cmd+${lettera}`);
      assert.ok(voce && typeof voce.click === 'function', `Cmd+${lettera} non è nella barra rifatta`);
      mandati.length = 0;
      voce.click(voce, null, DAL_TASTO);
      assert.deepEqual(mandati.map((e) => [e.type, e.keyCode, e.modifiers.join('+')]), [['keyDown', lettera, 'meta'], ['keyUp', lettera, 'meta']]);
      // Le Preferenze lo ricevono come Cmd+lettera e lo rifiutano col motivo.
      const premuto = T.scorciatoiaDaEvento({ key: lettera.toLowerCase(), code: `Key${lettera}`, metaKey: true, ctrlKey: false, altKey: false, shiftKey: false }, 'darwin');
      assert.match(T.testoRifiutoFilo(T.rifiutoScorciatoiaFilo('translate-selection', premuto.accel, 'darwin'), 'darwin'), cosa, lettera);
    }
  } finally {
    registraTasti(wc, false);
  }
});

test('su Mac la barra dei menu, che vede i tasti per prima, li rigira alle Preferenze che stanno registrando', () => {
  const { oRegistra } = require(join(ROOT, 'src', 'main', 'menu.js'));
  const { registraTasti } = require(join(ROOT, 'src', 'main', 'shortcuts.js'));
  const mandati = [];
  const wc = { sendInputEvent: (e) => mandati.push(e) };
  let fatto = 0;
  const voce = oRegistra('CommandOrControl+Shift+T', () => { fatto += 1; }, true, () => wc);
  voce(null, null, DAL_TASTO);
  assert.equal(fatto, 1, 'senza registrazione la voce fa la sua cosa');
  registraTasti(wc, true);
  voce(null, null, DAL_TASTO);
  assert.equal(fatto, 1, 'mentre si registra la voce non apre la scheda');
  assert.deepEqual(mandati.map((e) => [e.type, e.keyCode, e.modifiers.join('+')]),
    [['keyDown', 'T', 'meta+shift'], ['keyUp', 'T', 'meta+shift']]);
  mandati.length = 0;
  voce(null, null, { triggeredByAccelerator: false });
  assert.equal(fatto, 2, 'un clic col mouse sulla voce apre la scheda anche mentre si registra');
  assert.deepEqual(mandati, []);
  registraTasti(wc, false);
  voce(null, null, DAL_TASTO);
  assert.equal(fatto, 3);
});

test('#1265.1: su Mac, mentre una riga aspetta i tasti, un clic col mouse su una voce della barra fa la cosa della voce', () => {
  const { template } = require(join(ROOT, 'src', 'main', 'menu.js'));
  const { registraTasti } = require(join(ROOT, 'src', 'main', 'shortcuts.js'));
  // Electron finto: le voci di sistema rifatte senza role chiedono a lui di fare la loro cosa.
  const fatti = [];
  const percorsoElectron = require.resolve('electron', { paths: [join(ROOT, 'src', 'main')] });
  const vero = require.cache[percorsoElectron];
  require.cache[percorsoElectron] = { id: percorsoElectron, filename: percorsoElectron, loaded: true, exports: {
    app: { quit: () => fatti.push('quit') },
    Menu: { sendActionToFirstResponder: (a) => fatti.push(a) },
  } };
  const mandati = [];
  const wc = { sendInputEvent: (e) => mandati.push(e) };
  const voci = template('darwin', { registrando: true, aFuoco: () => wc }).flatMap((m) => m.submenu || []);
  registraTasti(wc, true);
  try {
    for (const [nome, cosa] of [['Esci da Filo', 'quit'], ['Copia', 'copy:'], ['Incolla', 'paste:'], ['Seleziona tutto', 'selectAll:'], ['Nascondi Filo', 'hide:'], ['Riduci a icona', 'performMiniaturize:']]) {
      const voce = voci.find((v) => v.label === nome);
      fatti.length = 0;
      mandati.length = 0;
      voce.click(voce, null, { triggeredByAccelerator: false });
      assert.deepEqual(fatti, [cosa], `${nome} col mouse non ha fatto la sua cosa`);
      assert.deepEqual(mandati, [], `${nome} col mouse è arrivato alle Preferenze come un tasto`);
      // Dal tasto invece va alle Preferenze, che lo rifiutano col motivo.
      voce.click(voce, null, DAL_TASTO);
      assert.deepEqual(fatti, [cosa], `${nome} dal tasto ha fatto la sua cosa invece di andare alle Preferenze`);
      assert.equal(mandati.length, 2, nome);
    }
    // Le voci di Filo col tasto: dal mouse nessuna arriva alle Preferenze.
    for (const voce of voci.filter((v) => v.accelerator && typeof v.click === 'function')) {
      mandati.length = 0;
      try { Promise.resolve(voce.click(voce, null, { triggeredByAccelerator: false })).catch(() => {}); } catch (_) { /* senza Electron vero la voce può lanciare */ }
      assert.deepEqual(mandati, [], `${voce.label} col mouse è arrivato alle Preferenze come un tasto`);
    }
  } finally {
    registraTasti(wc, false);
    if (vero) require.cache[percorsoElectron] = vero; else delete require.cache[percorsoElectron];
  }
});
