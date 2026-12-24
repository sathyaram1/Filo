// Una richiesta che la versione nuova non esaudisce non diventa «Arriva con l'aggiornamento» perché una riga dice le
// stesse parole di un'altra cosa. Righe vere del registro delle novità.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/patchNotes.js');
require('../../../src/shared/novitaInArrivo.js');
const N = globalThis.SN_NOVITA_IN_ARRIVO;

const CONTAGOCCE = 'Il contagocce prende il colore da tutto lo schermo: da un\'altra applicazione, dal desktop o dalla barra delle schede, anche su più schermi. Su Mac la prima volta va concesso il permesso di registrare lo schermo.';
const MEMORIA = 'Una riga della memoria cancellata per sempre sparisce anche da quello che Filo aveva appena riletto o usato in chat: dal messaggio dopo non la vede più. I messaggi in cui gliel\'avevi detta tu restano nella chat.';

const inArrivo = (testo) => N.inArrivo({
  dati: N.leggi(N.componi({ versione: '0.3.40', note: [{ version: '0.3.40', features: [{ testo }], fixes: [] }], capacita: [] }), '0.3.40'),
  inUso: '0.3.39',
  capacita: [],
});

test('r1 «registra lo schermo» non è il contagocce che chiede il permesso di registrare lo schermo', () => {
  const arriva = inArrivo(CONTAGOCCE);
  expect(arriva.righe).toHaveLength(1);
  expect(N.cerca('registra lo schermo', arriva)).toBeFalsy();
});

test('r1 «detta un messaggio» non è la riga della memoria cancellata', () => {
  const arriva = inArrivo(MEMORIA);
  expect(arriva.righe).toHaveLength(1);
  expect(N.cerca('detta un messaggio', arriva)).toBeFalsy();
});
