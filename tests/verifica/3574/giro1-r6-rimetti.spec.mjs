// Giro 1, rilievo 6: nel filo, «Rimetti» su una cosa tolta non riporta anche le altre tolte dopo.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r6 Rimetti riporta solo la cosa toccata', () => verde('r6 Rimetti riporta solo la cosa toccata'));
