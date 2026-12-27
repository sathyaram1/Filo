// Giro 2, rilievo 9: un'area rotta alla partenza non lascia il telefono senza casa.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r9 un\'area che si rompe alla partenza non ferma l\'app', () => verde('r9 un\'area che si rompe quando parte l\'app non lascia il telefono senza casa'));
