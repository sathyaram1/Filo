// Giro 1, rilievo 4: il tasto casa premuto a menu aperto torna alla casa pulita.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r4 il tasto casa chiude il menu della pressione lunga', () => verde('r4 il tasto casa chiude il menu'));
