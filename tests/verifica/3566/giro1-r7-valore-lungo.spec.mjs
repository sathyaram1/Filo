// Giro 1, rilievo 7: in una riga col valore a destra il nome della voce resta leggibile.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r7 un valore lungo non cancella il nome della voce', () => verde('r7 un valore lungo non cancella il nome della voce'));
