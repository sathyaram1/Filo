// Giro 2, rilievo 7: un testo tagliato si legge intero anche quando il menu ha già la sua spiegazione.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r7 il testo intero sta nel menu accanto alla spiegazione', () => verde('r7 un testo tagliato si legge intero anche se il menu ha già una spiegazione'));
