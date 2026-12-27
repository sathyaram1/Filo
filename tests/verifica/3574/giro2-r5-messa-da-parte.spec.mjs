// Giro 2: uscendo da Filo, la cosa condivisa resta con la frase lasciata a metà.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r5 uscendo da Filo la cosa condivisa resta con la frase', () => verde('r5 uscendo da Filo la cosa nella barra resta con la frase messa da parte'));
