// Giro 1, rilievo 2: con la tastiera aperta il menu della pressione lunga non deve finirci dietro.

import { test, expect } from '@playwright/test';
import { manifesto, pronto, verde } from './aiuto.mjs';

test.setTimeout(15 * 60_000);

test('r2 il menu di un risultato sta tutto sopra la tastiera', () => {
  test.skip(!pronto(), 'serve npm run android:prepara');
  verde('r2 il menu sta sopra la tastiera');
});

test('r2 la finestra dice ad Android come trattare la tastiera', () => {
  const finestra = manifesto().match(/<activity\s[^>]*AttivitaPrincipale"[^>]*>/)[0];
  expect(finestra).toMatch(/android:windowSoftInputMode="[^"]*adjustResize/);
});
