// Verifica #1669 giro 7: la proposta di segnalazione cita al più 400 caratteri del messaggio, ma la rete che toglie il
// nome lo ripulisce intero, con un tempo che cresce col quadrato della lunghezza: un incollato lungo ferma Filo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/segnalazioneAnonima.js');
const AF = (() => { require('../../../src/shared/autoFeedback.js'); return globalThis.SN_AUTO_FEEDBACK; })();

function tempoDellaProposta(userMessage) {
  const prima = Date.now();
  const p = AF.composeProposal({ kind: 'capability-gap' }, {
    userMessage, textReply: 'Non posso farlo: non ho uno strumento per convertirlo.', identita: { nomi: ['Luca Moretti'], email: ['luca.moretti@gmail.com'] },
  });
  return { ms: Date.now() - prima, p };
}

test('r1 un codice lungo incollato in chat non blocca Filo mentre prepara la proposta di segnalazione', () => {
  // Un esadecimale di 100.000 caratteri, una riga sola: «convertimi questo» e Filo risponde che non può.
  const esadecimale = '0123456789abcdef'.repeat(6250);
  const { ms, p } = tempoDellaProposta(`Luca qui, convertimi questo in immagine: ${esadecimale}`);
  expect(p && p.testo).toBeTruthy();
  expect(p.testo).not.toMatch(/Luca/);
  // La stessa proposta su un messaggio corto ci mette pochi millisecondi: qui il messaggio citato resta di 400.
  expect(ms).toBeLessThan(500);
});
