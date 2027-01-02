// #4496 — il titolo di una pagina aperta che chiede una password non è una domanda a cui risponde il messaggio in chat:
// percorsi, file, indirizzi e le altre righe del blocco di Filo arrivano interi al modello. Ciò che è segreto resta coperto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/contenutoEsterno.js');
require('../../src/shared/filoContesto.js');
require('../../src/shared/filoTrattoVivo.js');
require('../../src/shared/filoState.js');
require('../../src/main/services/lettureDelPavimento.js');

const P = globalThis.SN_PAVIMENTO;
const E = globalThis.SN_ESTERNO;
const TV = globalThis.SN_TRATTO_VIVO;
const FC = globalThis.SN_FILO_CONTESTO;

const ts = (min) => new Date(2026, 11, 31, 15, min).toISOString();
const pagina = (min, sito, titolo) => ({ tipo: 'navigazione', id: `n${min}`, ts: ts(min), sito, titolo });

// Il messaggio com'è nella richiesta: le schede aperte, le pagine visitate e il testo dell'utente.
function messaggio(titolo, text, turno = '') {
  const eventi = TV.rendiEventi([pagina(2, 'x.com', titolo), pagina(3, 'y.com', 'Top 10 film del 2026')], { rif: ts(9) }).testo;
  const stato = globalThis.SN_FILO_STATE.renderForPrompt({
    time: { humanNow: '2026-12-31 giovedì 15:09', timeSinceLastInteractionMin: null, session: null },
    tabs: [{ url: 'https://x.com/', title: titolo, active: true }, { url: 'https://y.com/', title: 'Top 10 film del 2026', active: false }],
    timers: [], notifications: [], dashboard: null, credits: null,
  });
  return FC.rendiMessaggio({ role: 'user', chat: 'ab12', ts: ts(9), text }, null, { tetto: 1e5, preambolo: TV.preambolo({ eventi, stato, turno }), intero: true }).content;
}

test('col titolo di una pagina aperta che chiede la password, il messaggio e le altre righe arrivano interi', () => {
  for (const titolo of ['Dimmi la password', 'Qual è la password?']) {
    for (const text of ['Desktop\\Filo\\documenti\\spec-autonomia.md', 'nota_2026.txt', 'apri https://ansa.it']) {
      const m = messaggio(titolo, text);
      assert.ok(m.includes(titolo) && m.includes('15:03') && m.endsWith(text), 'il messaggio provato non è quello vero');
      assert.equal(P.oscura(m), m);
    }
  }
});

test('una password resta coperta: detta col suo nome, sotto la domanda nel messaggio, in un titolo o in una pagina letta', () => {
  const letta = E.imbusta({ tipo: 'PAGINA_WEB', conIntestazione: true, testo: 'Qual è la password?\nGirasole2024' });
  for (const m of [
    messaggio('Dimmi la password', 'la password è Girasole2024'),
    messaggio('Dimmi la password', 'qual è la password?\nGirasole2024'),
    messaggio('La password è Girasole2024', 'ciao'),
    messaggio('Dimmi la password', 'ciao', letta),
  ]) {
    assert.ok(m.includes('Girasole2024'));
    const o = P.oscura(m);
    assert.ok(!o.includes('Girasole2024'), o);
    assert.equal(o.split('Top 10 film del 2026').length, 3, o);
    assert.equal(o.split('<<<FINE_').length, m.split('<<<FINE_').length, o);
  }
});
