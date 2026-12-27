// Giro 2, rilievo 6: «Incolla e chiedi» c'è ancora dopo la prima frase inviata.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r6 la barra tornata vuota ha ancora il suo menu', () => verde('r6 inviata una frase e chiusa la tastiera, la barra vuota ha ancora il suo menu'));
