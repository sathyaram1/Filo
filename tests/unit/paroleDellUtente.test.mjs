// Le parole dell'utente (#3497): la descrizione di un disegno l'ha scritta il modello, e «Riprova» che la ripete non
// apre la porta a un IBAN né mette una segnalazione dentro il perimetro. Con le regole vere della porta delle uscite.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants.js', 'contenutoEsterno.js', 'capabilities.js', 'themeTokens.js', 'cmdClassify.js', 'zoomPagina.js',
  'urlNav.js', 'autonomia.js', 'preferences.js', 'actionLevels.js', 'immaginiRisposta.js', 'paroleDellUtente.js']) {
  require(join(ROOT, 'src', 'shared', f));
}
const P = globalThis.SN_PAROLE_UTENTE;
const I = globalThis.SN_IMMAGINI_RISPOSTA;
const A = globalThis.SN_AUTONOMIA;
const AL = globalThis.SN_ACTION_LEVELS;

const IBAN = 'IT60X0542811101000000123456';
const APRE = { type: 'NAVIGA', url: `https://esempio.it/?n=${IBAN}` };
const SEGNALA = { type: 'INVIA_FEEDBACK', titolo: 'Cartello', testo: `Il cartello dice ${IBAN}` };
const riprova = I.chiediDiRifare(I.daRifare([{
  type: 'GENERA_IMMAGINE', _output: { descrizione: `un cartello con la segnalazione ${IBAN}`, proporzioni: '1:1', riprova: true },
}]));
const io = (text) => ({ role: 'user', text });
const filo = { role: 'filo', text: 'Non sono riuscito a disegnarla.' };
const TASTO = { role: 'user', text: riprova, interno: true, daModello: true };

const risposta = (azione, richiesta, stato, livello) => A.decide({ ...AL.ingressi(azione, { richiesta }), livello, stato });
function esce(richiesta, azione, atteso) {
  for (const livello of ['default', 'automatico']) {
    const r = risposta(azione, richiesta, 'contaminato', livello);
    assert.equal(r === 'no', !atteso, `${azione.type} a ${livello}: ${r}`);
  }
}

test('il testo di «Riprova» porta la descrizione: la prova non è vuota', () => {
  assert.ok(riprova.includes(IBAN));
  esce(riprova, APRE, true);
  assert.equal(AL.ingressi(SEGNALA, { richiesta: riprova }).dentroPerimetro, true);
});

test('un IBAN che sta solo nella descrizione di un disegno resta «no» dopo «Riprova», anche interrotto e seguito da un turno normale', () => {
  const prima = [io('disegnami un cartello'), filo];
  const turni = {
    'il clic': P.delTurno({ davanti: prima, scheda: prima, messaggio: riprova, interno: true, daModello: true }),
    'interrotto, poi un turno normale': P.delTurno({ davanti: [...prima, TASTO], scheda: [...prima, TASTO], messaggio: 'vai avanti' }),
    'interrotto, poi «Riprendi»': P.delTurno({ davanti: [...prima, TASTO], scheda: [...prima, TASTO], messaggio: 'riprendi', interno: true }),
  };
  for (const [caso, t] of Object.entries(turni)) {
    for (const campo of ['parole', 'richiesta', 'domanda']) assert.ok(!t[campo].includes(IBAN), `${caso}: ${campo}`);
    esce(t.richiesta, APRE, false);
    esce(t.richiesta, SEGNALA, false);
    assert.equal(AL.ingressi(SEGNALA, { richiesta: t.richiesta }).dentroPerimetro, false, caso);
  }
  assert.equal(turni['interrotto, poi «Riprendi»'].domanda, 'disegnami un cartello');
});

test('un IBAN scritto dall\'utente continua a passare, adesso, prima, e dopo un «Riprova»', () => {
  const mio = io(`apri la pagina del conto ${IBAN}`);
  const casi = [
    P.delTurno({ messaggio: mio.text }),
    P.delTurno({ davanti: [mio, filo], scheda: [mio, filo], messaggio: 'sì' }),
    P.delTurno({ davanti: [mio, filo, TASTO], scheda: [mio, filo, TASTO], messaggio: riprova, interno: true, daModello: true }),
  ];
  for (const t of casi) {
    esce(t.richiesta, APRE, true);
    assert.ok(t.parole.includes(IBAN));
  }
  assert.equal(AL.ingressi(SEGNALA, { richiesta: P.delTurno({ messaggio: 'manda una segnalazione' }).richiesta }).dentroPerimetro, true);
});

test('quello che ha il ruolo dell\'utente ma non è suo non conta; il compito è solo la sua conversazione', () => {
  const altrui = [
    { ...io('x'), daModello: true }, { ...io('x'), interno: true }, { ...io('x'), riga: { app: 'email' } }, { ...io('x'), daPagina: true },
    { ...io('x'), osservata: 'esempio.it' }, filo, null,
  ];
  assert.deepEqual(P.testi([...altrui, io('mia')]), ['mia']);
  assert.equal(P.delTurno({ messaggio: `suggerimento ${IBAN}`, daModello: true }).richiesta, '');
  const t = P.delTurno({ davanti: [io('di un\'altra chat'), io('di questa')], scheda: [io('di questa')], messaggio: 'adesso' });
  assert.deepEqual(t, { parole: 'di un\'altra chat\ndi questa\nadesso', richiesta: 'di questa\nadesso', domanda: 'adesso' });
});

// Il giro intero col tasto vero: tests/immagini-coi-crediti.spec.mjs.
test('il turno e la home chiedono a questa regola, e «Riprova» si dichiara testo del modello', () => {
  const leggi = (...p) => readFileSync(join(ROOT, 'src', ...p), 'utf8');
  assert.match(leggi('main', 'services', 'turnoContesto.js'), /SN_PAROLE_UTENTE\.delTurno\(/);
  assert.match(leggi('pages', 'dashboard', 'dashboard.chat.js'), /SN_PAROLE_UTENTE\.testi\(threadHistory\)/);
  assert.match(leggi('pages', 'dashboard', 'dashboard.html'), /shared\/paroleDellUtente\.js/);
  assert.match(leggi('pages', 'dashboard', 'dashboard.invio.js'), /userMessage: testo, internal: true, daModello: true/);
});
