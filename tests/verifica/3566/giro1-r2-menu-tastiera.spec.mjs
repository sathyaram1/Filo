// Giro 1, rilievo 2: con la tastiera aperta il menu della pressione lunga non deve finirci dietro.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r2 il menu di un risultato sta tutto sopra la tastiera', () => verde('r2 il menu sta sopra la tastiera'));
