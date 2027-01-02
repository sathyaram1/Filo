// #4296 — quello che ferma l'aggiornamento a computer fermo: ogni riga è una cosa che l'utente perderebbe, o di cui si
// accorgerebbe, se Filo si chiudesse da solo in quel momento. Ciò che si può fare davvero nell'app (pagine, scaricamenti,
// registrazione, comandi lasciati accesi) lo prova tests/aggiornamento-da-fermo.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { impedimento, impedimenti } = require(join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));

const ORA = Date.parse('2027-01-01T20:00:00Z');
const tra = (min) => new Date(ORA + min * 60 * 1000).toISOString();
const SCHEDA = { id: 7, title: 'Modulo PA', url: 'https://esempio.it' };

function finestra(extra = {}, schede = {}) {
  return {
    isVisible: () => true, isFullScreen: () => false,
    _filoTabs: {
      tabs: [SCHEDA], ...Object.fromEntries(['schedeCheSuonano', 'schedeInRipresa', 'schedeConAiutoAperto', 'schedeConMessaggioAMeta',
        'schedeCheNonSiRiaprono', 'schedeCheEscono', 'schedeConTestoDaPerdere', 'schedeCheAvvisano'].map((d) => [d, () => []])), ...schede,
    },
    ...extra,
  };
}
const TRANQUILLO = {
  ora: () => ORA, finestre: () => [finestra()], modelli: () => false, modelliAdesso: () => false, lavori: () => [], turni: () => false, compiti: () => false, riflette: () => false, microfono: () => false,
  registra: () => false, scaricamenti: () => false, caricamenti: () => false, permessi: () => false, conferma: () => false,
  rimasti: async () => false, timer: async () => [], schermoIntero: async () => false, batteria: async () => ({ livello: 80, collegata: false }),
};
const con = (x, opzioni = { ultimo: true }) => impedimento({ ...TRANQUILLO, ...x }, opzioni);
const lavoro = (tipo, testo = '', ambito = '') => ({ id: `${tipo}-${testo}`, tipo, testo, ambito });
const nella = (domanda) => ({ finestre: () => [finestra({}, { [domanda]: () => [SCHEDA] })] });

test('niente da perdere: l\'aggiornamento può partire', async () => {
  assert.equal(await con({}), null);
  // I casi vicini che non fermano.
  assert.equal(await con({ timer: async () => [{ endsAt: tra(11) }, { endsAt: tra(5), paused: true }] }), null, 'un timer lontano o in pausa');
  assert.equal(await con({ batteria: async () => ({ livello: 10, collegata: true }) }), null, 'quasi scarico, ma attaccato alla corrente');
  assert.equal(await con({ batteria: async () => null }), null, 'un fisso non ha la batteria');
});

for (const [cosa, codice, fonti] of [
  ['una finestra in incognito aperta', 'incognito', { finestre: () => [finestra(), finestra({ _filoIncognito: true })] }],
  ['la finestrella di un accesso', 'accesso', { finestre: () => [finestra(), { isVisible: () => true, isFullScreen: () => false, _filoFinestrella: true }] }],
  ['Filo che risponde o lavora in una pagina o in un\'applicazione', 'lavoro', { lavori: () => [lavoro('risposta')] }],
  ['un comando che gira', 'comando', { lavori: () => [lavoro('comando')] }],
  ['la riflessione', 'riflessione', { riflette: () => true }],
  ['una trascrizione', 'trascrizione', { microfono: () => true }],
  ['una chiamata a un modello', 'modelli', { modelli: () => true }],
  ['una sveglia fra nove minuti', 'timer', { timer: async () => [{ endsAt: tra(9) }] }],
  ['un timer che sta suonando', 'timer', { timer: async () => [{ endsAt: tra(-3), ringing: true }] }],
  ['un programma a schermo intero o una presentazione', 'schermo', { schermoIntero: async () => true }],
  ['Filo a schermo intero', 'schermo', { finestre: () => [finestra({ isFullScreen: () => true })] }],
  ['il portatile a batteria sotto il 20%', 'batteria', { batteria: async () => ({ livello: 19, collegata: false }) }],
]) {
  test(`ferma l'aggiornamento: ${cosa}`, async () => {
    assert.equal((await con(fonti))?.codice, codice);
  });
}

test('il finto «stai per chiudere» arriva alle pagine solo un attimo prima di chiudersi', async () => {
  let sentito = 0;
  const pagine = { finestre: () => [finestra({}, { schedeCheAvvisano: () => { sentito++; return []; } })] };
  await con(pagine, {});
  assert.equal(sentito, 0);
  await con(pagine);
  assert.equal(sentito, 1);
});

test('la domanda al modello per sapere se chiudersi non conta come un lavoro in corso: fermerebbe lei l\'aggiornamento', async () => {
  const C = require(join(ROOT, 'src', 'main', 'services', 'chiamateInCorso.js'));
  const chiama = C.segui(async () => C.alLavoro());
  assert.equal(await C.nonContare(chiama), false);
  assert.equal(await chiama(), true, 'quella di un lavoro sì');
});

test('il motivo porta alla scheda che ferma, e una domanda che si rompe ferma anche lei', async () => {
  assert.deepEqual((await con(nella('schedeConTestoDaPerdere'))).scheda, { id: 7, titolo: 'Modulo PA' });
  assert.equal((await con({ scaricamenti: () => { throw new Error('rotto'); } }))?.codice, 'scaricamento', 'nel dubbio Filo si chiudeva');
});

test('chi riavvia il computer le sente tutte, non solo la prima; dalla chat la risposta in corso non conta, gli altri lavori sì', async () => {
  const altra = { id: 8, title: 'Disegno', url: 'https://disegno.it' };
  const fonti = {
    ...TRANQUILLO, turni: () => true, modelli: () => true, modelliAdesso: () => true, rimasti: async () => true,
    caricamenti: () => { throw new Error('rotto'); },
    finestre: () => [finestra({}, { schedeConTestoDaPerdere: () => [SCHEDA, altra] }), finestra({ _filoIncognito: true }, { schedeConTestoDaPerdere: () => [SCHEDA] })],
  };
  const righe = async (o) => (await impedimenti(fonti, o)).map((v) => v.riga);
  const resto = ['Un comando avviato da Filo gira ancora: si interrompe', 'Non riesco a capire se in Filo perderesti qualcosa',
    'Ciò che hai scritto o fatto in «Modulo PA» non torna', 'Ciò che hai scritto o fatto in «Disegno» non torna'];
  assert.deepEqual(await righe({}), ['Filo sta facendo un lavoro: si interrompe', ...resto]);
  const mio = lavoro('risposta', 'riavvia il pc');
  Object.assign(fonti, {
    turni: (t) => t?.reqId !== 'r1', modelliAdesso: (t) => t?.id !== mio.id,
    lavori: () => [mio, lavoro('risposta', 'scrivi il verbale'), lavoro('comando', 'ffmpeg -i gita.mov gita.mp4'), lavoro('salute'), lavoro('risposta', 'regalo per Anna', 'incognito')],
  });
  const altrove = ['Filo sta rispondendo a «scrivi il verbale»: si interrompe', 'Filo sta sistemando il computer: si interrompe', 'Filo sta facendo un lavoro: si interrompe',
    'Il comando «ffmpeg -i gita.mov gita.mp4» gira ancora: si interrompe', ...resto.slice(1)];
  assert.deepEqual(await righe({ turno: { id: mio.id, reqId: 'r1' } }), altrove, 'nominati, e dell’incognito solo che c’è');
  fonti.lavori = () => [mio];
  fonti.rimasti = async () => false;
  assert.deepEqual(await righe({ turno: { id: mio.id, reqId: 'r1' } }), resto.slice(1), 'la risposta che chiede non si conta');
});

test('una chiamata a un modello sa di quale risposta è: dalla chat si contano solo quelle degli altri', async () => {
  const C = require(join(ROOT, 'src', 'main', 'services', 'chiamateInCorso.js'));
  const L = require(join(ROOT, 'src', 'main', 'services', 'lavoriInCorso.js'));
  const mia = L.inizia({ tipo: 'risposta', testo: 'riavvia il pc' });
  try {
    const conto = C.segui(async () => C.senzaNome(mia.id));
    assert.equal(await L.dentro(mia, 'r1', conto), false);
    assert.equal(await conto(), true, 'una pagina che chiede a un modello');
  } finally { mia(); }
});
