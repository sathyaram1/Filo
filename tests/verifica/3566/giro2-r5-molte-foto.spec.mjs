// Giro 2, rilievo 5: con tante foto condivise la barra lascia ancora scrivere e inviare.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r5 venti foto', () => verde('r5 con venti foto condivise si scrive e si invia ancora'));
test('r5 dodici foto con la tastiera aperta', () => verde('r5 con dodici foto e la tastiera aperta il campo si vede ancora'));
