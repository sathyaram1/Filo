// Giro 1, rilievo 5: ogni messaggio del filo si tocca, e deve essere alto almeno un polpastrello (48 dp, punto 9.5).

import { test, expect } from '@playwright/test';
import { esito, pronto } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

for (const vista of ['VistaNota', 'VistaDomanda', 'VistaRisposta']) {
  test(`r5 ${vista}: almeno 48 dp`, () => {
    const [, misura] = Object.entries(esito().immagini).find(([nome]) => nome.startsWith(`${vista}_`));
    expect(misura.alto / (misura.largo / 411)).toBeGreaterThanOrEqual(47.5);
  });
}
