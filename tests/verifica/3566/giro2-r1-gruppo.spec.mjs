// Giro 2, rilievo 1: ciò che un'area mette nella schermata di un'altra si apre e si preme a lungo come le altre cose.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r1 il tocco su un gruppo del filo arriva a chi lo mostra', () => verde('r1 il tocco su un gruppo arriva a chi lo mostra'));
