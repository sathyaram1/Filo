// #2187, giro 1 — un comando di posta di PowerShell scritto con le maiuscole di sempre: mittente, oggetto e corpo non
// sono destinatari.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

createRequire(import.meta.url)('../../../src/shared/destinatari.js');

test('r4 Send-MailMessage a una persona sola non dice «va a 3 destinatari»', () => {
  const D = globalThis.SN_DESTINATARI;
  const d = D.delComando('Send-MailMessage -From "io@bottega.it" -To "anna@x.it" -Subject "Preventivo" -Body "Rispondi a ordini@bottega.it" -SmtpServer smtp.bottega.it');
  expect(d.indirizzi).toEqual(['anna@x.it']);
  expect(D.parti(d)).toEqual([]);
});
