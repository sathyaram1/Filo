// Giro 1, rilievi 2 e 5: ciò che Filo dice di saper leggere, il modello lo riceve davvero.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r2 le pagine lette in una volta stanno nel modello', () => verde('r2 le pagine che Filo dice di leggere in una volta stanno davvero nel modello'));
test('r5 una foto per cui Filo si offre si legge', () => verde('r5 di una foto per cui Filo si offre non dice che non la sa leggere'));
