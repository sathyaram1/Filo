// Giro 2: più testi condivisi insieme.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r3 più testi condivisi insieme arrivano tutti', () => verde('r3 più testi condivisi insieme arrivano tutti'));
