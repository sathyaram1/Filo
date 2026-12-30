// Il rifiuto (#2923, #2187): sotto un no Filo mette la riga che dice di chi è il limite, suo o del modello in uso, e la
// segnalazione. Di chi è lo dice il modello col segno; l'uscita nasce solo dalle parole dell'utente.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const m of ['urlNav', 'rifiutoModello', 'chatArchive', 'filoCoda', 'deckChat']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const R = globalThis.SN_RIFIUTO_MODELLO;

test('un rifiuto per una regola si riconosce, col segno o dalle sue parole: non parte la segnalazione di una mancanza', () => {
  assert.equal(R.eRifiuto('Non posso aprirlo. [[rifiuto]]'), true);
  assert.equal(R.eRifiuto('Non lo scrivo. [[limite: accusa una persona senza prove]]'), true);
  assert.equal(R.eRifiuto('Mi dispiace, ma non posso aiutarti: va contro le mie linee guida.'), true);
  assert.equal(R.eRifiuto('Non posso aprire quel sito: offre contenuti protetti da diritto d’autore senza autorizzazione.'), true);
  assert.equal(R.eRifiuto("I can't help with that, it's against my guidelines."), true);
  // Un «non posso» senza un motivo di regola è una cosa che Filo non sa fare: resta alla segnalazione.
  assert.equal(R.eRifiuto('Non posso leggere i file di quella cartella: Filo non ci arriva.'), false);
  assert.equal(R.eRifiuto('Ecco, ti ho aperto RaiPlay.'), false);
  assert.equal(R.eRifiuto(''), false);
});

test('il segno non si vede mai, nemmeno mentre arriva, e un testo senza segno resta identico', () => {
  assert.equal(R.nascondi('Non lo apro. [[rifiuto]]'), 'Non lo apro.');
  assert.equal(R.nascondi('Non lo apro.\n\n[[ Rifiuto : una regola\nsu due righe ]]\n'), 'Non lo apro.');
  assert.equal(R.nascondi('Prima [[limite: motivo]] dopo'), 'Prima dopo');
  for (const meta of ['[[l', '[[limite', '[[limite: accusa di', '[[rifiuto: x]']) assert.equal(R.nascondi(`No. ${meta}`), 'No.', meta);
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
  const c = R.uscita('  apri il forum   dei giochi da tavolo ');
  assert.equal(c.tipo, 'cerca');
  assert.equal(c.url, 'https://www.google.com/search?q=apri%20il%20forum%20dei%20giochi%20da%20tavolo');
  assert.equal(c.etichetta, 'Cerca su Google: apri il forum dei giochi da tavolo');
  const a = R.uscita('vai su giochi-esempio.it, grazie');
  assert.equal(a.tipo, 'apri');
  assert.equal(a.url, 'https://giochi-esempio.it');
  assert.equal(a.etichetta, 'Apri giochi-esempio.it');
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

test('la riga dice di chi è il limite come l’ha dichiarato il modello, e solo su un messaggio dell’utente', () => {
  assert.deepEqual(R.leggi('Non lo apro. [[rifiuto: un sito non ammesso]]', { parole: 'apri il sito' }),
    { testo: 'Non lo apro.', rifiuto: true, uscita: { parole: 'apri il sito', motivo: 'un sito non ammesso' } });
  assert.deepEqual(R.leggi('Non la scrivo. [[limite: accusa una persona senza prove]]', { parole: 'scrivila' }).uscita,
    { parole: 'scrivila', di: 'filo', motivo: 'accusa una persona senza prove' });
  // Senza il segno non si sa di chi è il limite: la riga non c'è, invece di dire il falso.
  assert.equal(R.leggi('Non posso: va contro le mie linee guida.', { parole: 'fallo' }).uscita, null);
  // Un turno che non nasce da lui (prosecuzione, suggerimento della home): il segno sparisce, niente riga.
  assert.deepEqual(R.leggi('No. [[rifiuto]]', { parole: '' }), { testo: 'No.', rifiuto: true, uscita: null });
  assert.deepEqual(R.leggi('Ecco fatto.', { parole: 'apri rai' }), { testo: 'Ecco fatto.', rifiuto: false, uscita: null });
});

test('la segnalazione è un INVIA_FEEDBACK col motivo del modello, senza le parole dell’utente', () => {
  const s = R.segnalazione({ parole: 'Mario Rossi mi ha rubato la bici', di: 'filo', motivo: 'una recensione che accusa una persona di furto' });
  assert.equal(s.type, 'INVIA_FEEDBACK');
  assert.match(s.testo, /limite di Filo/);
  assert.match(s.testo, /accusa una persona di furto/);
  assert.doesNotMatch(`${s.titolo} ${s.testo}`, /Mario|Rossi|bici/);
  assert.match(R.segnalazione({ parole: 'x' }).testo, /regola del modello in uso/);
});

test('l’interruttore: acceso di partenza, si spegne a parole e ha la sua casella', () => {
  for (const m of ['constants', 'contenutoEsterno', 'storage', 'nomiSito', 'preferences', 'cambi', 'vociImpostazioni']) {
    require(join(ROOT, 'src', 'shared', `${m}.js`));
  }
  assert.deepEqual(globalThis.SN_CONST.DEFAULT_SETTINGS.rifiutoModello, { enabled: true });
  for (const nome of ['bottone sotto i rifiuti', 'riga sotto i rifiuti']) {
    const r = globalThis.SN_PREF.buildPreferencePartial(nome, 'no');
    assert.deepEqual(r.partial, { rifiutoModello: { enabled: false } });
    assert.equal(r.costo, 1);
  }
});

test('riaperta, la conversazione dice ancora di chi era il limite; una riga di prima è di un limite del modello', () => {
  const vecchia = globalThis.SN_CHAT_ARCHIVE.toStoredMessage({ role: 'filo', text: 'No.', uscitaRifiuto: { parole: ' apri  x ', url: 'javascript:alert(1)' } });
  assert.deepEqual(vecchia.uscitaRifiuto, { parole: 'apri x' });
  assert.equal(globalThis.SN_CHAT_ARCHIVE.toStoredMessage({ role: 'filo', text: 'No.', uscitaRifiuto: { parole: 3 } }).uscitaRifiuto, undefined);
  const dato = { parole: 'apri x', di: 'filo', motivo: 'perché no' };
  const m = globalThis.SN_CHAT_ARCHIVE.toStoredMessage({ role: 'filo', text: 'No.', uscitaRifiuto: dato });
  const el = globalThis.SN_FILO_CODA.elementi({ chats: [{ id: 'a', messages: [
    { role: 'user', text: 'apri x', ts: '2026-12-01T10:00:00.000Z' },
    { ...m, ts: '2026-12-01T10:00:01.000Z' },
  ] }] });
  assert.deepEqual(el.find((x) => x.role === 'filo').uscitaRifiuto, dato);
  assert.deepEqual(globalThis.SN_DECK_CHAT.cleanMessage({ who: 'bot', turn: 't', reply: 'No.', rifiuto: { ...dato, url: 'x' } }).rifiuto, dato);
});
