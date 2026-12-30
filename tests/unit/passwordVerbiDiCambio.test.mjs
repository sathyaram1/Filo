// #2678.19: la password nuova detta con un verbo di cambio in qualunque tempo e persona, o dopo «pass» senza articolo con
// un modale o un avverbio, non arriva ai modelli; il sito dove la si cambia sì.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const m of ['guardianoStatico', 'urlExfil', 'riservatiNelTesto', 'pavimento']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const P = globalThis.SN_PAVIMENTO;
const C = require(join(ROOT, 'src', 'main', 'services', 'correttoreRiservati.js'));
const V = 'Mela!Verde77';

const controlla = (frasi) => {
  for (const t of frasi) {
    const atteso = t.replace(V, P.SEGNAPOSTO);
    assert.equal(P.oscura(t), atteso, `pavimento: ${t}`);
    assert.equal(C.oscura(t), atteso, `correttore: ${t}`);
  }
};

test('le frasi della segnalazione: presente, imperativo, verbi e costrutti nuovi, la congiunzione', () => {
  controlla([
    `cambia la password in ${V}`, `cambio la password in ${V}`, `imposta la password a ${V}`, `la password la cambio in ${V}`,
    `la password è stata settata a ${V}`, `ho settato la password a ${V}`, `ho resettato la password a ${V}`,
    `la password è passata a ${V}`, `ho cambiato la password con ${V}`, `la password l'ho messa ${V}`, `password reset to ${V}`,
    `la password è stata cambiata e ora è ${V}`,
  ]);
});

test('ogni verbo, in ogni tempo e persona e col pronome attaccato', () => {
  controlla([
    ...['cambi', 'cambiamo', 'cambiate', 'cambiano', 'cambiavo', 'cambiai', 'cambierò', 'cambiero', 'cambieremo', 'cambierei',
      'voglio cambiare', 'sto cambiando', 'puoi cambiarmi', 'cambiami', 'modifico', 'modifichi', 'modifichiamo', 'modificherò',
      'imposto', 'impostami', 'imposterei', 'reimposta', 'aggiorna', 'aggiornerò', 'setta', 'resetto', 'metti', 'metterò', 'misi',
      'sostituisci', 'sostituisco', 'sostituirò', 'sostituendo', 'rimpiazza', 'rinnova', 'ripristina'].map((v) => `${v} la password a ${V}`),
    ...['cambierà in', 'la imposto a', 'mettila a', 'diventerebbe', 'diventava', 'resterebbe', 'restava', 'rimaneva']
      .map((v) => `la password ${v} ${V}`),
    `change the password to ${V}`, `updating the password to ${V}`, `cambia la password di Netflix in ${V}`,
    `come faccio a cambiare la password di Netflix in ${V} da qui?`,
  ]);
  for (const t of ['sostituisci la password con «Mela! Verde77»', 'la password la cambio in «casa mia al mare»',
    'la password è cambiata in GattoNero', 'la password verrà cambiata in GattoNero']) {
    assert.doesNotMatch(P.oscura(t), /Mela|casa|Gatto/, t);
  }
});

test('un verbo fuori elenco, col refuso o in un\'altra lingua, e la frase dopo che la riprende col pronome', () => {
  controlla([
    ...['configura', 'ho rimesso', 'ho fissato', 'canbia', 'imposat', 'ho resetato'].map((v) => `${v} la password a ${V}`),
    `la password è tornata a ${V}`, `trasforma la password in ${V}`, `varia la password in ${V}`, `password switched to ${V}`,
    `setze das Passwort auf ${V}`, `mude a senha para ${V}`,
    `la password è scaduta, la cambio in ${V}`, `la password è debole, la cambierò in ${V}`,
    `vorrei una nuova password, la metto a ${V}`, `my password expired, I changed it to ${V}`,
  ]);
  assert.equal(P.oscura('manda la password a Mario88!'), 'manda la password a Mario88!');
});

test('la password vecchia e la nuova fra virgolette, dopo «cambiata da … a …», spariscono tutte e due', () => {
  for (const verbo of ['è stata cambiata', 'è stata modificata', 'è stata aggiornata', 'è passata']) {
    const t = `La password ${verbo} da «Mela! Verde77» a «Gatto! Nero88»`;
    assert.doesNotMatch(P.oscura(t), /Mela|Verde|Gatto|Nero/, t);
    assert.doesNotMatch(C.oscura(t), /Mela|Verde|Gatto|Nero/, t);
  }
  assert.doesNotMatch(P.oscura('la password del wifi è stata cambiata da «gatto nero» a «micio bianco»'), /gatto|micio/);
});

test('«pass» senza articolo legge gli stessi verbi di «la pass»', () => {
  controlla([
    `pass è cambiata e ora è ${V}`, `ho cambiato pass e ora è ${V}`, `pass l'ho cambiata in ${V}`, `pass la cambio in ${V}`,
    `pass deve ancora essere ${V}`,
    `pass è ancora ${V}`, `pass dovrebbe essere ${V}`, `user mario pass dovrebbe essere ${V}`, `pass deve essere ${V}`,
    `pass è stata cambiata in ${V}`, `cambia pass in ${V}`,
  ]);
  for (const t of ['il pass per il concerto dovrebbe essere valido', 'pass è ancora in ufficio']) assert.equal(C.oscura(t), t, t);
});

test('il sito o la pagina dove si cambia la password arrivano al modello', () => {
  for (const t of [
    'voglio cambiare la password su YouTube', 'ho cambiato la password su YouTube', 'come cambio la password su YouTube?', 'come cambio la password in PayPal?',
    'come cambio la password in «Impostazioni di sistema»?', 'Per cambiare la password vai su «Impostazioni» e premi «Salva»',
    'Per cambiare la password vai su YouTube', 'metti la password in OneDrive', 'imposta la password a 12 caratteri',
    'devo cambiare la password in PayPal, come faccio?', 'non riesco a impostare la password in WhatsApp', 'puoi cambiarmi la password in PayPal?',
    'il cambio della password in PayPal non funziona', 'cambio password in LinkedIn', 'sostituisci la password con FaceID',
    'metti una password a contratto.pdf', 'imposta una password a Bilancio2024.xlsx', 'aggiorna la password in config.js', 'reimposta la password a mario.rossi',
    'cambierò il pin nel 2027', 'ti passo la password a voce', 'le impostazioni della password in banca',
  ]) assert.equal(P.oscura(t), t, t);
});
