// #1821 giro 1, r6 (#731): le etichette dei codici OTP si riconoscono per quello che chiedono, non per due parole
// attaccate. Le frasi più comuni di un modulo che chiede il codice ricevuto contano; i codici di una prenotazione,
// di un appuntamento o di un appartamento, e una domanda sull'uso del 2FA, no. Senza Electron: logica pura.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { pageHints } = require('../../../src/content/safebrowseHints.js');

const documento = (t) => ({
  querySelector: () => null,
  querySelectorAll: () => [{ getAttribute: (k) => (k === 'aria-label' ? t : null), labels: [] }],
  getElementById: () => null,
});

test('r6 un modulo che chiede il codice ricevuto con le frasi più comuni conta come credenziale', () => {
  for (const t of ['Enter the 6-digit code', 'Enter the code we sent to your phone', 'Inserisci il codice che ti abbiamo inviato',
    'Codice a 6 cifre ricevuto', 'Code reçu par SMS', 'Código enviado por SMS']) {
    expect(pageHints(documento(t)).hasPassword, t).toBe(true);
  }
});

test('r6 i codici che non aprono un accesso non contano come credenziale', () => {
  for (const t of ['Codice appuntamento', 'Codice appartamento', 'Booking confirmation code', 'Codice di conferma della prenotazione',
    'MFA program', 'Do you use 2FA?']) {
    expect(pageHints(documento(t)).hasPassword, t).toBe(false);
  }
});
