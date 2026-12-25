// #1921.1 — la risposta scritta insieme alle azioni finisce fra le note; se l'ultimo giro non la riscrive (GLM chiude
// con la sola battuta che segue) torna nella risposta. Una nota di lavoro vera, anche lunga, resta nota (#1921.4).
// Il ciclo vero: tests/chat-risposta-fra-le-note.spec.mjs, tests/chat-risposta-ripetuta.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'rispostaAPezzi.js'));
const { rispostaFraLeNote, notaDiLavoro } = require(join(ROOT, 'src', 'main', 'services', 'giroAzioni.js'));

const RISPOSTA = 'Quasi tutto resta sul tuo computer: chat, memorie e cronologia non hanno copie altrove. '
  + 'Escono solo i testi che servono al modello per risponderti, e passano da OpenRouter.';
const BATTUTA = 'Torniamo a noi: chi sei, e a cosa ti serve di solito il computer?';
const LAVORO = 'Ho trovato la pagina dei prezzi: il piano base costa 5 € e la consegna è compresa, ma mancano i tempi di spedizione. '
  + 'Per dirti la data giusta leggo anche le condizioni di vendita del negozio…';

test('una risposta fra le note e un finale che è solo la battuta dopo: la risposta torna', () => {
  assert.equal(rispostaFraLeNote([RISPOSTA], BATTUTA), RISPOSTA);
  assert.equal(rispostaFraLeNote(['Guardo il documento della privacy.', RISPOSTA], BATTUTA), RISPOSTA);
});

test('il finale che la riscrive, anche riassunta, la lascia fra le note', () => {
  assert.equal(rispostaFraLeNote([RISPOSTA], `${RISPOSTA} ${BATTUTA}`), '');
  assert.equal(rispostaFraLeNote([RISPOSTA], RISPOSTA.slice(0, 100)), '');
});

test('il finale che ne riscrive solo la coda non basta, per quanto lungo: la risposta torna', () => {
  const coda = RISPOSTA.slice(RISPOSTA.indexOf('Escono solo'));
  assert.equal(rispostaFraLeNote([`Sì. ${RISPOSTA}`], `${coda} ${coda.length ? BATTUTA : ''}`), `Sì. ${RISPOSTA}`);
});

test('una nota di lavoro vera resta una nota anche davanti a un finale corto', () => {
  assert.equal(rispostaFraLeNote(['Guardo subito cosa dicono i documenti, così rispondo esatto.'], 'Fatto.'), '');
  assert.equal(rispostaFraLeNote([], BATTUTA), '');
  assert.equal(rispostaFraLeNote(undefined, ''), '');
});

test('una nota di lavoro lunga resta una nota, e lascia il posto alla risposta che sta fra le altre', () => {
  const diLavoro = (i) => i === 0;
  assert.ok(LAVORO.length >= 150);
  assert.equal(rispostaFraLeNote([LAVORO], 'Costa 5 €, arriva in 3 giorni.', { diLavoro }), '');
  assert.equal(rispostaFraLeNote([LAVORO + LAVORO, RISPOSTA], BATTUTA, { diLavoro }), RISPOSTA);
});

test('notaDiLavoro: lo dice il testo che annuncia un passo, o il giro con soli esiti da leggere', () => {
  const daLeggere = (e) => e.action.type !== 'TIMER' && e.action.type !== 'ONBOARDING';
  const esiti = (...tipi) => tipi.map((type) => ({ action: { type }, res: { executed: true } }));
  // La pagina letta è ancora da leggere: qualunque cosa abbia scritto intanto, non è la risposta.
  assert.equal(notaDiLavoro(LAVORO, esiti('LEGGI_PAGINA'), { daLeggere }), true);
  assert.equal(notaDiLavoro(RISPOSTA, esiti('CERCA_WEB'), { daLeggere }), true);
  // Con un'azione muta accanto decide il testo.
  assert.equal(notaDiLavoro(LAVORO, esiti('LEGGI_PAGINA', 'TIMER'), { daLeggere }), true);
  assert.equal(notaDiLavoro('Il timer è partito, adesso controllo il meteo.', esiti('TIMER'), { daLeggere }), true);
  assert.equal(notaDiLavoro('Ecco cosa ho trovato finora:', esiti('TIMER'), { daLeggere }), true);
  // La risposta sulla privacy, scritta con lettura del documento di Filo e spunta (GLM, #1921.1).
  assert.equal(notaDiLavoro(RISPOSTA, esiti('LEGGI_TRASPARENZA', 'ONBOARDING'), { daLeggere }), false);
  assert.equal(notaDiLavoro(RISPOSTA, esiti('LEGGI_TRASPARENZA'), { daLeggere }), false);
  for (const t of [
    'Il controllo resta a te, sempre.', 'Prima di aprire un file lo chiedo, e leggo solo quello che scegli tu.',
    'Se vuoi, adesso controllo anche le altre impostazioni.', 'Vuoi che ora legga le condizioni?', 'Non ti sto leggendo i messaggi.',
  ]) assert.equal(notaDiLavoro(`${RISPOSTA} ${t}`, esiti('ONBOARDING'), { daLeggere }), false, t);
});
