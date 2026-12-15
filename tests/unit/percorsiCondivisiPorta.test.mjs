// #810.5 — il percorso dell'Aiuto che va al server (e da lì ad altri utenti dello stesso sito) passa dalla porta delle
// uscite prima di entrare in coda: una password letta dalla pagina, finita nel nome di un bottone, resta qui.
// La raccolta oggi è spenta (la riaccende #989): la pipeline si prova accesa, come in pathsRaccolta.test.mjs.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'pathsSafety.js'));
require(join(ROOT, 'src', 'shared', 'paths.js'));
require(join(ROOT, 'src', 'shared', 'cmdClassify.js'));
require(join(ROOT, 'src', 'shared', 'actionLevels.js'));
require(join(ROOT, 'src', 'shared', 'guardianoStatico.js'));
require(join(ROOT, 'src', 'shared', 'urlExfil.js'));
require(join(ROOT, 'src', 'main', 'services', 'pathsCollector.js'));

const { ACTIONS } = globalThis.SN_CONST;
const X = globalThis.SN_URL_EXFIL;
const C = globalThis.SN_PATHS_COLLECTOR;

const PAGINA = { testo: 'Il tuo account\nLa tua nuova password è Tr7kq29Lm. Cambiala al primo accesso.', host: 'banca-esempio.it' };
// La porta vera, con quello che l'Aiuto ha davanti su quella pagina: la stessa che il main le passa dal sender.
const porta = async (p) => X.valutaUscita(p, { pagina: PAGINA, daPagina: true });

function sessione(passi) {
  return {
    rawUrl: 'https://banca-esempio.it/profilo/sicurezza',
    rawSteps: passi,
    rawUserMessages: ['come cambio la password?'],
    success: true,
  };
}

function modelli(intento = 'cambiare la password del conto') {
  const visti = [];
  const fn = async ({ action }) => {
    visti.push(action);
    if (action === ACTIONS.HELP_INTENT_GUESS) return { text: intento };
    if (action === ACTIONS.HELP_INTENT_JUDGE) return { text: '{"ok": true}' };
    return { text: '' };
  };
  fn.visti = visti;
  return fn;
}

beforeEach(() => { C._reset(); C._setAuto(false); C._setAccesa(true); });
afterEach(() => { C._reset(); });

test('una password letta dalla pagina nel nome di un elemento non entra in coda, e i due modelli non si pagano', async () => {
  assert.equal(X.verboUscita('PERCORSO_CONDIVISO'), 'non ho condiviso il percorso');
  const invoke = modelli();
  const r = await C.collectAndSave({
    session: sessione([{ selector: '#menu', action: 'click' }, { selector: '[aria-label="Accedi con Tr7kq29Lm"]', action: 'click' }]),
    invokeAI: invoke,
    porta,
  });
  assert.equal(r.saved, false);
  assert.match(r.reason, /^non ho condiviso il percorso: conteneva una password letta/);
  assert.deepEqual(C._peek(), []);
  assert.deepEqual(invoke.visti, []);
});

test('un intento che riporta la password letta si ferma prima della coda', async () => {
  const r = await C.collectAndSave({
    session: sessione([{ selector: '#impostazioni', action: 'click' }]),
    invokeAI: modelli('entrare con la password Tr7kq29Lm'),
    porta,
  });
  assert.equal(r.saved, false);
  assert.match(r.reason, /^non ho condiviso il percorso/);
  assert.deepEqual(C._peek(), []);
});

test('un percorso pulito sulla stessa pagina entra in coda', async () => {
  const r = await C.collectAndSave({
    session: sessione([{ selector: '#menu', action: 'click' }, { selector: '[aria-label="Sicurezza"]', action: 'click' }]),
    invokeAI: modelli(),
    porta,
  });
  assert.equal(r.saved, true, r.reason);
  assert.equal(C._peek().length, 1);
});

test('senza porta, o con una porta che si rompe, il percorso non entra in coda', async () => {
  const s = sessione([{ selector: '#menu', action: 'click' }]);
  for (const p of [undefined, async () => { throw new Error('guasto'); }, async () => null]) {
    const r = await C.collectAndSave({ session: s, invokeAI: modelli(), porta: p });
    assert.equal(r.saved, false);
  }
  assert.deepEqual(C._peek(), []);
});

test('il main passa la porta delle uscite col sender della pagina che condivide', () => {
  const ai = readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers', 'ai.js'), 'utf8');
  const h = ai.slice(ai.indexOf('on(MSG.SAVE_PATH'));
  assert.match(h, /const porta = \(percorso\) => controllaUscita\(percorso, \{ sender \}\);/);
  assert.match(h, /collectAndSave\(\{ session: msg\.payload\?\.session, invokeAI, porta \}\)/);
});
