// Giro 2, rilievo 2: chiusa una seconda finestra di Filo, la prima chiede ancora i permessi.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r2 la casa chiede un permesso dopo che la seconda finestra si è chiusa', () => verde('r2 chiusa la seconda finestra la casa sa ancora chiedere un permesso'));
