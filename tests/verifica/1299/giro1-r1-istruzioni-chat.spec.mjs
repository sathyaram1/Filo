// #1299 giro 1 — la chat non riceve più il blocco delle frasi delle ultime 24 ore (le altre conversazioni le ha davanti
// come messaggi, fuori dal recinto): le sue istruzioni fisse non devono dirle recintate né «non richieste dell'utente».
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/constants.js');

test('r1 le istruzioni della chat non mettono le frasi delle ultime 24 ore fra i testi recintati', () => {
  const prompt = globalThis.SN_CONST.PROMPTS.filoChatStatic();
  expect(prompt).not.toMatch(/Recintati arrivano anche[^.]*frasi scambiate nelle ultime 24 ore/);
});
