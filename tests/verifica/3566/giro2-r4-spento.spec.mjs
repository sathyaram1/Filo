// Giro 2, rilievo 4: spento l'ascolto delle notifiche, Filo non dice più di averne il permesso.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r4 spento l\'ascolto, le notifiche non risultano più lette', () => verde('r4 spento l\'ascolto, le notifiche non risultano più lette'));
