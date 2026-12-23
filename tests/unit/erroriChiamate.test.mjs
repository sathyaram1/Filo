// #1352: un rinnovo della sessione fallito non si presenta come la risposta della chiamata, su nessuna delle strade
// della Gestione (segno del mittente, domande, crediti, compiti, e il cancello d'owner che mostra il messaggio).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const E = require(join(ROOT, 'src', 'main', 'services', 'erroriChiamate.js'));
const guasti = require(join(ROOT, 'src', 'main', 'auth', 'guastiAccesso.js'));

const FORMATTATORI = { erroreSegno: E.erroreSegno, erroreDomande: E.erroreDomande, erroreCrediti: E.erroreCrediti, erroreCompiti: E.erroreCompiti };

test('un rinnovo che il proxy respinge con 403 parla del servizio d’accesso in ogni formattatore', () => {
  for (const status of [403, 404, 407, 429, 503]) {
    const e = guasti.nonRaggiungibile(status);
    for (const [nome, f] of Object.entries(FORMATTATORI)) {
      const frase = f(e, 'non ancora');
      assert.match(frase, /servizio di accesso non ha risposto/, `${nome} ${status}`);
      assert.doesNotMatch(frase, /\d{3}|Il server ha risposto|non (ancora )?pubblicat/, `${nome} ${status}`);
    }
  }
});

test('un rinnovo rifiutato per sempre chiede di rifare l’accesso, senza numeri', () => {
  const e = guasti.sessioneRifiutata(400);
  for (const [nome, f] of Object.entries(FORMATTATORI)) {
    assert.equal(f(e), 'La sessione non vale più: rifai l\'accesso.', nome);
  }
});

test('l’errore HTTP della chiamata resta detto come prima', () => {
  const e = Object.assign(new Error('callable ownerSenderFlag 500'), { httpStatus: 500, code: 'INTERNAL', detail: '' });
  assert.equal(E.erroreSegno(e), 'Il server ha risposto con un errore 500.');
  assert.equal(E.erroreDomande(Object.assign(new Error('x'), { httpStatus: 404, code: '' })), 'Le domande non sono ancora pubblicate sul server: arrivano col prossimo aggiornamento del server.');
  assert.equal(E.fraseAccesso(e), '');
  assert.equal(E.fraseAccesso(null), '');
  assert.equal(E.fraseAccesso({ code: 'toString' }), '');
});

test('il cancello d’owner e i 404 a mano dei gestori non leggono uno stato del rinnovo', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers', 'auth.js'), 'utf8');
  assert.match(src, /error: fraseAccesso\(e\) \|\| e\?\.message/);
  // Nessun formattatore rimasto nel gestore: la regola sta in erroriChiamate.js.
  assert.doesNotMatch(src, /function errore(Segno|Domande|Crediti|Compiti)\(/);
  assert.equal(guasti.nonRaggiungibile(404).httpStatus, undefined, 'un 404 del rinnovo non diventa «non ancora pubblicato»');
});
