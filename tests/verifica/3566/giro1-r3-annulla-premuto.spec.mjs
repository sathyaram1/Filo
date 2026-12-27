// Giro 1, rilievo 3: la pressione lunga sopra «Annulla» apre il menu, e alzando il dito non deve anche annullare.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r3 la pressione lunga su Annulla apre il menu e basta', () => verde('r3 il menu aperto da Annulla non annulla quando si alza il dito'));
