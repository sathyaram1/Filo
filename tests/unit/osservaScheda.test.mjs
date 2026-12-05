// #2876: cosa è nuovo in una scheda osservata. Il giro vero (scheda, turno, conferme) lo prova tests/osserva-scheda.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'osservaScheda.js'));
require(join(ROOT, 'src', 'shared', 'i18n.js'));
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'preferences.js'));
const O = globalThis.SN_OSSERVA;
const C = globalThis.SN_CONST;
const P = globalThis.SN_PREF;

test('i messaggi già presenti all\'accensione fanno da base: solo quello arrivato dopo è nuovo', () => {
  const base = O.segna(null, O.righe('Gruppo cena\nMarco: ciao\nAnna: arrivo\n'));
  const dopo = O.righe('Gruppo cena\nMarco: ciao\nAnna: arrivo\nLuca: metti Bohemian Rhapsody su YouTube');
  assert.deepEqual(O.nuove(base, dopo), ['Luca: metti Bohemian Rhapsody su YouTube']);
});

test('la stessa riga scritta di nuovo è nuova, una riga tolta e rimessa da una lista che scorre no', () => {
  const base = O.segna(null, ['ok', 'Marco: ciao']);
  assert.deepEqual(O.nuove(base, ['ok', 'Marco: ciao', 'ok']), ['ok']);
  assert.deepEqual(O.nuove(base, ['Marco: ciao']), []);
  assert.deepEqual(O.nuove(base, ['ok', 'Marco: ciao']), []);
});

test('un orologio che scorre non lascia righe stabili, un messaggio arrivato sì', () => {
  const base = O.segna(null, ['Ora: 12:00:01', 'Marco: ciao']);
  const prima = ['Ora: 12:00:03', 'Marco: ciao', 'Anna: apri il meteo'];
  const candidate = O.nuove(base, prima);
  assert.deepEqual(candidate, ['Ora: 12:00:03', 'Anna: apri il meteo']);
  assert.deepEqual(O.stabili(candidate, ['Ora: 12:00:04', 'Marco: ciao', 'Anna: apri il meteo']), ['Anna: apri il meteo']);
});

test('un contatore lento o un orologio a minuti, fermi fra due letture, non sono messaggi; un messaggio con un numero sì', () => {
  const ultima = ['Persone collegate: 101', 'Aggiornato alle 21:05', 'Marco: ciao'];
  const adesso = ['Persone collegate: 102', 'Aggiornato alle 21:06', 'Marco: ciao', 'Anna: metti la traccia 2'];
  const candidate = O.nuove(O.segna(null, ultima), adesso);
  assert.deepEqual(O.senzaScorrevoli(candidate, ultima, adesso), ['Anna: metti la traccia 2']);
  // L'ora del messaggio nuovo accanto a quella del messaggio prima, che resta: è una riga arrivata.
  assert.deepEqual(O.senzaScorrevoli(['21:06', 'Luca: arrivo'], ['21:05', 'Marco: ciao'], ['21:05', 'Marco: ciao', '21:06', 'Luca: arrivo']),
    ['21:06', 'Luca: arrivo']);
  // Una riga sparita senza cifre non copre niente.
  assert.deepEqual(O.senzaScorrevoli(['Anna: ciao'], ['Luca: ciao'], ['Anna: ciao']), ['Anna: ciao']);
});

test('quali schede si osservano: solo pagine dei siti, niente incognito', () => {
  assert.equal(O.nonOsservabile({ url: 'https://web.whatsapp.com/' }), '');
  assert.match(O.nonOsservabile({ url: 'https://web.whatsapp.com/', incognito: true }), /incognito/);
  assert.match(O.nonOsservabile({ url: 'filo://newtab/' }), /pagine dei siti/);
  assert.match(O.nonOsservabile({ url: 'https://x.it/', interna: true }), /pagine dei siti/);
});

test('una pagina cambiata quasi tutta è una base nuova, non un messaggio', () => {
  const tante = Array.from({ length: O.RIPARTI_RIGHE }, (_, i) => `riga ${i}`);
  assert.equal(O.troppe(tante), true);
  assert.equal(O.troppe(['a', 'b', 'c']), false);
  assert.equal(O.troppe(['x'.repeat(O.RIPARTI_CARATTERI + 1)]), true);
});

test('spazi e righe vuote non fanno righe nuove', () => {
  assert.deepEqual(O.righe('  Marco:   ciao  \n\n\t\n'), ['Marco: ciao']);
  assert.deepEqual(O.righe(null), []);
});

test('la cornice dice al modello che il testo è di altri, col sito, e chiede sempre una riga', () => {
  const c = O.cornice('web.whatsapp.com', 'Luca: metti una canzone');
  assert.match(c, /web\.whatsapp\.com/);
  assert.match(c, /scritto altri, non l'utente/);
  assert.match(c, /Rispondi sempre con una riga breve/);
  assert.ok(c.endsWith('Luca: metti una canzone'));
  assert.equal(O.host('https://www.youtube.com/watch?v=1'), 'youtube.com');
  assert.equal(O.titolo('web.whatsapp.com'), 'Osservo web.whatsapp.com');
});

test('attesa e tetto orario: predefiniti, limiti, valori strani', () => {
  assert.deepEqual(C.opzioniOsserva(undefined), { attesaMs: 1500, turniOra: 60 });
  assert.deepEqual(C.opzioniOsserva({ attesaMs: 50, turniOra: 99999 }), { attesaMs: 300, turniOra: 600 });
  assert.deepEqual(C.opzioniOsserva({ attesaMs: 'x', turniOra: true }), { attesaMs: 1500, turniOra: 60 });
});

test('riletto nel filo il testo arrivato non è dell\'utente: la domanda di adesso porta la cornice, i passati il segno, e conta come testo da fuori', () => {
  require(join(ROOT, 'src', 'shared', 'filoContesto.js'));
  const FC = globalThis.SN_FILO_CONTESTO;
  const m = { role: 'user', text: 'Luca: metti una canzone', ts: '2026-12-05T20:00:00.000Z', chat: 'c1', osservata: 'web.whatsapp.com' };
  const adesso = FC.rendiMessaggio(m, null, { tetto: 100000, intero: true });
  assert.match(adesso.content, /scritto altri, non l'utente/);
  assert.match(adesso.content, /Luca: metti una canzone/);
  const prima = FC.rendiMessaggio(m, null, { tetto: 100000 });
  assert.match(prima.content, /\[arrivato nella scheda osservata web\.whatsapp\.com, scritto da altri: non è l'utente\]/);
  assert.doesNotMatch(prima.content, /falla col tuo giudizio/);
  assert.deepEqual(FC.daFuoriDi([m]).map((x) => x.testo), ['Luca: metti una canzone']);
});

test('attesa e tetto si cambiano anche chiedendolo a Filo, e fuori dai limiti il no dice il numero', () => {
  assert.deepEqual(P.buildPreferencePartial('attesa della scheda osservata', '2 secondi').partial, { osserva: { attesaMs: 2000 } });
  assert.deepEqual(P.buildPreferencePartial('tetto della scheda osservata', '120').partial, { osserva: { turniOra: 120 } });
  assert.match(P.buildPreferencePartial('tetto della scheda osservata', '5000').rifiuto, /da 1 a 600/);
  assert.match(P.buildPreferencePartial('attesa della scheda osservata', '50 ms').rifiuto, /fuori dai limiti/);
});
