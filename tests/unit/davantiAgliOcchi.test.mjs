// #662.2: «davanti agli occhi» ha una regola sola, per la scheda davanti e per la riga del ripiego che conta come detta. Il giro vero, con le schede: tests/ripiego-crediti.spec.mjs (Z1-Z4).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { sorgenteHome } from '../helpers/home.mjs';

const require = createRequire(import.meta.url);
const { mittenteDavanti, schedaDavanti } = require('../../src/main/services/davantiAgliOcchi.js');

function finestra({ attiva = 1, fuoco = false, distrutta = false } = {}) {
  const wc = (id) => ({ id, isDestroyed: () => false });
  return {
    isFocused: () => fuoco,
    isDestroyed: () => distrutta,
    _filoTabs: { activeId: attiva, tabs: [{ id: 1, view: { webContents: wc('home') } }, { id: 2, view: { webContents: wc('sito') } }] },
  };
}

test('la scheda attiva con la finestra davanti, o col fuoco dichiarato dalla pagina; una scheda dietro mai', () => {
  const win = finestra({ attiva: 1 });
  assert.equal(mittenteDavanti({ win, tab: { id: 1 } }, true), true, 'il fuoco sulla pagina');
  assert.equal(mittenteDavanti({ win, tab: { id: 1 } }, false), false, 'Filo dietro un’altra applicazione');
  assert.equal(mittenteDavanti({ win: finestra({ attiva: 1, fuoco: true }), tab: { id: 1 } }, false), true, 'il fuoco sulla barra delle schede');
  assert.equal(mittenteDavanti({ win, tab: { id: 2 } }, true), false, 'una scheda dietro, anche col fuoco che dice lei');
  assert.equal(mittenteDavanti({ win, tab: { id: 1 }, riserva: true }, true), false, 'la home pronta in riserva');
  assert.equal(mittenteDavanti({ win: null, tab: { id: 1 } }, true), false);
  const accanto = (visibile) => ({ win: { ...win, _filoTabs: { ...win._filoTabs, chatAccanto: { visibile: () => visibile } } }, tab: null, accanto: true });
  assert.equal(mittenteDavanti(accanto(true), true), true, 'la chat accanto a vista');
  assert.equal(mittenteDavanti(accanto(true), false), false, 'la chat accanto con Filo dietro un’altra applicazione');
  assert.equal(mittenteDavanti(accanto(false), true), false, 'la chat accanto chiusa o nascosta');
  assert.equal(mittenteDavanti(null, true), false);
});

test('la chat accanto alla pagina è davanti quando è a vista, chiusa o sotto la home no', () => {
  const win = finestra({ attiva: 2, fuoco: true });
  let aVista = true;
  win._filoTabs.chatAccanto = { visibile: () => aVista };
  const sender = { win, tab: null, accanto: true };
  assert.equal(mittenteDavanti(sender, false), true);
  assert.equal(mittenteDavanti({ ...sender, win: { ...win, isFocused: () => false } }, false), false, 'Filo dietro un’altra applicazione');
  aVista = false;
  assert.equal(mittenteDavanti(sender, true), false);
});

test('la scheda davanti: l’attiva della finestra col fuoco; nessuna con Filo dietro un’altra applicazione', () => {
  assert.equal(schedaDavanti([finestra({ attiva: 2, fuoco: true })]).id, 'sito');
  assert.equal(schedaDavanti([finestra({ attiva: 2 }), finestra({ attiva: 1, fuoco: true })]).id, 'home');
  assert.equal(schedaDavanti([finestra({ attiva: 1 })]), null);
  assert.equal(schedaDavanti([finestra({ attiva: 1, fuoco: true, distrutta: true })]), null);
  assert.equal(schedaDavanti([]), null);
});

// Gli avvisi in coda li mostra la barra della finestra davanti (#1509): la riga del ripiego che li zittisce chiede
// alla stessa regola, e nessuna pagina li prende più.
test('la riga del ripiego chiede alla regola sola, e nessuna pagina prende gli avvisi in coda', () => {
  const ai = readFileSync(new URL('../../src/main/services/handlers/ai.js', import.meta.url), 'utf8');
  assert.doesNotMatch(ai, /AVVISI_IN_CODA|\.prendi\(/);
  const wallet = readFileSync(new URL('../../src/main/services/handlers/wallet.js', import.meta.url), 'utf8');
  assert.match(wallet, /on\(MSG\.KEY_FALLBACK_SHOWN, async \(msg, sender\) => \(\{ ok: true, detto: rigaArrivata\(msg, sender\) \}\)\)/);
  const arrivata = /function rigaArrivata\(msg, sender\) \{([\s\S]*?)\n {2}\}/.exec(wallet)[1];
  assert.match(arrivata, /Davanti\.mittenteDavanti\(sender, msg && msg\.fuoco\)/);
  for (const f of ['src/content/popup.js', 'src/pages/dashboard/dashboard.js']) {
    const src = f.endsWith('dashboard.js') ? sorgenteHome() : readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
    assert.match(src, /type: MSG\.KEY_FALLBACK_SHOWN, fuoco \}/, `${f} dice se ha il fuoco`);
  }
});
