// #1727.1 — cosa tiene sveglio l'orologio dell'attività vive in un posto solo: il gesto vero che i preload riferiscono.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../src/preload/presenza.js');
const leggi = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('è un gesto vero solo l\'input dell\'utente, non un modificatore né il dito che appoggia', () => {
  assert.equal(P.gestoVero({ isTrusted: false, type: 'pointerdown' }), false, 'un evento della pagina');
  assert.equal(P.gestoVero({ isTrusted: true, type: 'pointerdown', pointerType: 'mouse' }), true);
  assert.equal(P.gestoVero({ isTrusted: true, type: 'pointerdown', pointerType: 'touch' }), false, 'il tocco conta quando finisce');
  assert.equal(P.gestoVero({ isTrusted: true, type: 'touchend' }), true);
  assert.equal(P.gestoVero({ isTrusted: true, type: 'keydown', key: 'Shift' }), false);
  assert.equal(P.gestoVero({ isTrusted: true, type: 'keydown', key: 'a' }), true);
});

test('le pagine web, quelle di Filo e lo strato ascoltano lo stesso gesto; i content script non dicono l\'interazione', () => {
  for (const f of ['src/preload/page-preload.js', 'src/preload/internal-preload.js', 'src/preload/riquadri-preload.js']) {
    assert.match(leggi(f), /require\('\.\/presenza\.js'\)/, f);
  }
  assert.match(leggi('src/preload/page-preload.js'), /for \(const ev of Presenza\.GESTI\)/, 'il gesto della pagina usa gli stessi eventi');
  assert.doesNotMatch(leggi('src/content/content.js'), /lastInteractionAt/, 'la pagina conta solo lo scorrimento');
  const gestore = leggi('src/main/services/handlers/tabs.js');
  const attivita = gestore.slice(gestore.indexOf('on(MSG.TAB_ACTIVITY'), gestore.indexOf('}, sender.frame)', gestore.indexOf('on(MSG.TAB_ACTIVITY')));
  assert.ok(attivita.length > 0);
  assert.doesNotMatch(attivita, /lastInteractionAt/, 'un messaggio non sposta l\'orologio');
});
