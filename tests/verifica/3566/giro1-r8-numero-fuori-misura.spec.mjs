// Giro 1, rilievo 8: un numero oltre il massimo di un'impostazione non la riporta in silenzio al valore di partenza.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r8 un numero fuori misura si rifiuta o si tiene al limite', () => verde('r8 un numero fuori misura si rifiuta o si tiene al limite, non torna a quello di partenza'));
