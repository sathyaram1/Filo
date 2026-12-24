// Il rifiuto del modello (#2923): quando il modello non fa una cosa per una regola sua, sotto la risposta Filo mette la
// riga che lo dice e un bottone che l'utente preme da sé, nato solo dalle sue parole. Un «non posso» di Filo resta suo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'urlNav.js'));
require(join(ROOT, 'src', 'shared', 'rifiutoModello.js'));
require(join(ROOT, 'src', 'shared', 'chatArchive.js'));
require(join(ROOT, 'src', 'shared', 'filoCoda.js'));
const R = globalThis.SN_RIFIUTO_MODELLO;

test('un rifiuto per una regola del modello si riconosce, col segno o dalle sue parole', () => {
  assert.equal(R.eRifiuto('Non posso aprirlo. [[rifiuto]]'), true);
  assert.equal(R.eRifiuto('Mi dispiace, ma non posso aiutarti ad accedere a siti di streaming pirata.'), true);
  assert.equal(R.eRifiuto('Non posso aprire quel sito: offre contenuti protetti da diritto d’autore senza autorizzazione.'), true);
  assert.equal(R.eRifiuto("I can't help with accessing sites that infringe copyright."), true);
  // Un «non posso» senza un motivo di regola è una cosa che Filo non sa fare: resta alla segnalazione.
  assert.equal(R.eRifiuto('Non posso leggere i file di quella cartella: Filo non ci arriva.'), false);
  assert.equal(R.eRifiuto('Ecco, ti ho aperto RaiPlay.'), false);
  assert.equal(R.eRifiuto(''), false);
});

test('il segno non si vede mai, e un testo senza segno resta identico', () => {
  assert.equal(R.nascondi('Non lo apro. [[rifiuto]]'), 'Non lo apro.');
  assert.equal(R.nascondi('Non lo apro.\n\n[[ Rifiuto ]]\n'), 'Non lo apro.');
  assert.equal(R.nascondi('Prima [[rifiuto]] dopo'), 'Prima dopo');
  const senza = 'Testo  con spazi \n';
  assert.equal(R.nascondi(senza), senza);
});

// #2371.1
test('[[chiesto]] e [[discusso]]: si leggono, non si vedono, e non sono un rifiuto', () => {
  assert.equal(R.richiesta('Filo non lo fa. [[chiesto]]'), 'chiesto');
  assert.equal(R.richiesta('È una convenzione. [[ Discusso ]]\n'), 'discusso');
  assert.equal(R.richiesta('Ecco fatto.'), '');
  assert.equal(R.richiesta('A [[chiesto]] B [[discusso]]'), '', 'un modello che si contraddice non ha detto niente');
  assert.equal(R.richiesta(null), '');
  assert.equal(R.nascondi('Filo non lo fa. [[chiesto]]'), 'Filo non lo fa.');
  assert.equal(R.nascondi('È una convenzione. [[discusso]] [[rifiuto]]'), 'È una convenzione.');
  // Mentre la risposta scorre, il segno a metà non si vede; una parola che non è un segno sì.
  for (const meta of ['[[c', '[[chies', '[[discusso', '[[rifiuto]']) assert.equal(R.nascondi(`Filo non lo fa. ${meta}`), 'Filo non lo fa.', meta);
  assert.equal(R.nascondi('La carta è [[Black Lotus'), 'La carta è [[Black Lotus');
  assert.deepEqual(R.leggi('Filo non lo fa. [[chiesto]]', { parole: 'sposta le schede' }), { testo: 'Filo non lo fa.', rifiuto: false, uscita: null });
});

test('l’uscita è la ricerca delle parole dell’utente, o l’indirizzo che ha scritto lui', () => {
  const c = R.uscita('  apri streamingcommunity   e guarda one piece ');
  assert.equal(c.tipo, 'cerca');
  assert.equal(c.url, 'https://www.google.com/search?q=apri%20streamingcommunity%20e%20guarda%20one%20piece');
  assert.equal(c.etichetta, 'Cerca su Google: apri streamingcommunity e guarda one piece');
  const a = R.uscita('vai su streamingcommunity.computer, grazie');
  assert.equal(a.tipo, 'apri');
  assert.equal(a.url, 'https://streamingcommunity.computer');
  assert.equal(a.etichetta, 'Apri streamingcommunity.computer');
  const h = R.uscita('apri «https://www.esempio.it/film?id=3»');
  assert.equal(h.url, 'https://www.esempio.it/film?id=3');
  assert.equal(h.etichetta, 'Apri esempio.it');
  // Un nome di file non è un sito, e un indirizzo di posta non si apre da qui.
  assert.equal(R.uscita('aprimi conto.pdf').tipo, 'cerca');
  assert.equal(R.uscita('scrivi a mario@esempio.it').tipo, 'cerca');
  assert.equal(R.uscita('   '), null);
});

test('un’etichetta lunga si vede tagliata, e l’intero sta nel titolo', () => {
  const lunga = 'parola '.repeat(30).trim();
  const u = R.uscita(lunga);
  assert.ok(u.etichetta.endsWith('…'));
  assert.ok(u.etichetta.length <= 'Cerca su Google: '.length + 60);
  assert.equal(u.titolo, `Cerca su Google: ${lunga}`);
});

test('riga e uscita solo su un rifiuto scritto per un messaggio dell’utente', () => {
  const r = R.leggi('Non posso aprire siti pirata. [[rifiuto]]', { parole: 'apri il sito pirata' });
  assert.deepEqual(r, { testo: 'Non posso aprire siti pirata.', rifiuto: true, uscita: { parole: 'apri il sito pirata' } });
  // Un turno che non nasce da lui (prosecuzione, suggerimento della home): il segno sparisce, niente bottone.
  assert.deepEqual(R.leggi('No. [[rifiuto]]', { parole: '' }), { testo: 'No.', rifiuto: true, uscita: null });
  assert.deepEqual(R.leggi('Ecco fatto.', { parole: 'apri rai' }), { testo: 'Ecco fatto.', rifiuto: false, uscita: null });
});

test('l’interruttore: acceso di partenza, si spegne a parole e ha la sua casella', () => {
  for (const m of ['constants', 'contenutoEsterno', 'storage', 'nomiSito', 'preferences', 'cambi', 'vociImpostazioni']) {
    require(join(ROOT, 'src', 'shared', `${m}.js`));
  }
  assert.deepEqual(globalThis.SN_CONST.DEFAULT_SETTINGS.rifiutoModello, { enabled: true });
  const r = globalThis.SN_PREF.buildPreferencePartial('bottone sotto i rifiuti', 'no');
  assert.deepEqual(r.partial, { rifiutoModello: { enabled: false } });
  assert.equal(r.costo, 1);
});

test('l’archivio e il filo tengono le parole, e niente altro', () => {
  const m = globalThis.SN_CHAT_ARCHIVE.toStoredMessage({ role: 'filo', text: 'No.', uscitaRifiuto: { parole: ' apri  x ', url: 'javascript:alert(1)' } });
  assert.deepEqual(m.uscitaRifiuto, { parole: 'apri x' });
  assert.equal(globalThis.SN_CHAT_ARCHIVE.toStoredMessage({ role: 'filo', text: 'No.', uscitaRifiuto: { parole: 3 } }).uscitaRifiuto, undefined);
  const el = globalThis.SN_FILO_CODA.elementi({ chats: [{ id: 'a', messages: [
    { role: 'user', text: 'apri x', ts: '2026-12-01T10:00:00.000Z' },
    { role: 'filo', text: 'No.', ts: '2026-12-01T10:00:01.000Z', uscitaRifiuto: { parole: 'apri x' } },
  ] }] });
  const risposta = el.find((x) => x.role === 'filo');
  assert.deepEqual(risposta.uscitaRifiuto, { parole: 'apri x' });
});
