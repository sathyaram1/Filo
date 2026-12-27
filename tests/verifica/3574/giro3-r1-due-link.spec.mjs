// Giro 3: un testo che finisce con un link e ne contiene un altro.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r1 due link condivisi insieme si copiano tutti e due', () => verde('r1 due link condivisi insieme si copiano tutti e due'));
