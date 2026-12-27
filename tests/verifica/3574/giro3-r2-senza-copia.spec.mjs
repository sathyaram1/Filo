// Giro 3: una domanda nel filo il cui file non è mai arrivato intero.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r2 nel filo il tocco riprova', () => verde('r2 nel filo, dove c\'è scritto di toccare per riprovare, il tocco riprova'));
test('r2 un file che non c\'è più dice perché', () => verde('r2 aperto dal filo, un file che non c\'è più dice perché non si vede'));
